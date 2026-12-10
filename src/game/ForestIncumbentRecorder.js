const RECORDER_AUTHORITY = Object.freeze({ tier: "R0", canDispatch: false, canMutateLiveWorld: false });
const SCRIPTED_ACTION_LIMIT = 64;
export const INCUMBENT_ACTION_RECORD_CONTRACT = "SENTINEL_ZEKNOVA_INCUMBENT_ACTION_RECORD_V1";
export const INCUMBENT_PROVIDER_ID = "zeknova-incumbent-forest-command-controller-v2";
const INCUMBENT_AUTHORITY_SOURCE = "incumbent-scripted-ai";
const FOREST_ACTION_SPACE_ID = "zeknova-forest-defensive-action-space-v1";

/**
 * Build one Sentinel SENTINEL_ZEKNOVA_INCUMBENT_ACTION_RECORD_V1 from a recorder
 * ledger entry. Callers must supply the session and observation quantum from the
 * bound window; nothing here is inferred from Prime or from world state.
 */
export function toIncumbentActionRecord(entry, { sessionId, observationQuantum, sourceTimestamp = null, captureComplete = false } = {}) {
  if (typeof sessionId !== "string" || !sessionId) throw new Error("Incumbent record requires the bound sessionId.");
  if (!Number.isSafeInteger(observationQuantum) || observationQuantum < 0) throw new Error("Incumbent record requires the bound observation quantum.");
  return {
    contract: INCUMBENT_ACTION_RECORD_CONTRACT, contractVersion: 1, sessionId,
    factionId: entry.factionId, observationId: entry.observationId, observationQuantum,
    providerId: INCUMBENT_PROVIDER_ID, authoritySource: INCUMBENT_AUTHORITY_SOURCE,
    commandId: entry.commandId, commandSequence: entry.commandSequence,
    actionSpaceId: FOREST_ACTION_SPACE_ID, actionKey: entry.actionKey, actionType: entry.actionKey,
    targetId: entry.targetId ?? null, parameters: null, issuedAtQuantum: entry.issuedAtQuantum, status: entry.status,
    ledger: { ...entry.ledger }, sourceTimestamp, captureComplete: captureComplete === true,
  };
}

/** Local projection of the controller's real command ledger, with no acting surface. */
export function createForestIncumbentRecorder(runtime, game, { combatResults = null } = {}) {
  const scriptedActions = [];
  let scriptSequence = 0;
  let disposed = false;
  const recordScripted = (entry) => {
    scriptedActions.push({ eventSequence: ++scriptSequence, ...entry });
    if (scriptedActions.length > SCRIPTED_ACTION_LIMIT) scriptedActions.shift();
  };
  const fireProjectile = game?.fireEnemyProjectile;
  function observeProjectile(actor, ...args) {
    const projectileCount = this.enemyProjectiles?.length;
    // The native projectile method aims at this officer. Bind the recipient at
    // the call site, before the simulation has a chance to advance.
    const targetId = this.player?.group?.userData?.entityId ?? null;
    const result = fireProjectile.call(this, actor, ...args);
    const actorId = actor?.userData?.entityId;
    if (!disposed && actorId && this.enemies?.includes(actor) && this.enemyProjectiles?.length > projectileCount) {
      // Observe the execution seam directly. The legacy script supplies no
      // Forest observation/window ID and makes no Forest-vocabulary claim.
      recordScripted({ actorId, targetId, action: "fireEnemyProjectile", status: "projectile-created" });
    }
    return result;
  }
  if (typeof fireProjectile === "function") game.fireEnemyProjectile = observeProjectile;
  // The scripted melee strike has no dedicated method. CombatResultPublisher
  // already observes the native enemy update and attributes player damage to
  // the acting enemy, so subscribe instead of wrapping the update again.
  const unsubscribe = combatResults?.subscribe?.((result) => {
    if (disposed || !result?.damageApplied || result.targetType !== "player" || result.weaponId !== "enemy-melee") return;
    const actor = game?.enemies?.find((enemy) => enemy?.userData?.entityId === result.sourceId);
    if (!actor) return;
    recordScripted({ actorId: result.sourceId, targetId: game.player?.group?.userData?.entityId ?? null, action: "enemyMeleeStrike", status: "damage-applied" });
  });

  const view = Object.freeze({
    snapshot() {
      const { ledgerId, entries } = runtime.ledger.snapshot();
      const records = [];
      for (const event of entries) {
        const command = runtime.getCommand(event.commandId);
        if (!command) continue;
        records.push({
          observationId: command.observationId,
          factionId: command.factionId,
          commandId: event.commandId,
          commandSequence: event.commandSequence,
          commandSpaceId: command.commandSpaceId,
          actionKey: command.actionKey,
          targetId: command.targetId,
          issuedAtQuantum: command.issuedAtQuantum,
          status: event.status,
          ledger: {
            kind: "CommandEventLedger", ledgerId, eventId: event.eventId,
            eventSequence: event.eventSequence, quantum: event.quantum, snapshotHash: event.snapshotHash,
          },
        });
      }
      return {
        authority: RECORDER_AUTHORITY,
        // The legacy controller capability also serves the separately authorized
        // Prime canary. Its native ledger cannot attest who initiated a command.
        provenance: records.length ? "NATIVE_LEDGER_CALLER_UNVERIFIED" : "INCUMBENT_ACTION_UNAVAILABLE",
        records,
        scriptedActions: scriptedActions.map((entry) => ({ ...entry })),
      };
    },
    /**
     * Sentinel-format incumbent records. The Forest command ledger cannot attest
     * who issued a command (the only live caller is the separately authorized
     * Prime canary), so entries are exported only for command IDs the caller
     * attests came from the scripted incumbent. Everything else is withheld.
     */
    incumbentActionRecords({ sessionId, observationQuantumFor, attestedCommandIds = [], captureComplete = false } = {}) {
      const attested = new Set(attestedCommandIds);
      const { records: entries } = view.snapshot();
      const records = [], withheld = [];
      for (const entry of entries) {
        if (!attested.has(entry.commandId)) { withheld.push({ commandId: entry.commandId, status: entry.status, reason: "INITIATOR_UNATTESTED" }); continue; }
        const observationQuantum = observationQuantumFor?.(entry.observationId);
        if (!Number.isSafeInteger(observationQuantum)) { withheld.push({ commandId: entry.commandId, status: entry.status, reason: "OBSERVATION_QUANTUM_UNBOUND" }); continue; }
        records.push(toIncumbentActionRecord(entry, { sessionId, observationQuantum, captureComplete }));
      }
      return {
        authority: RECORDER_AUTHORITY,
        status: records.length ? "RECORDED" : "INCUMBENT_ACTION_UNAVAILABLE",
        reason: records.length ? null : entries.length ? "NO_ATTESTED_INCUMBENT_COMMAND" : "NO_SCRIPTED_FOREST_INCUMBENT",
        records, withheld,
      };
    },
  });
  return {
    view,
    dispose() {
      disposed = true;
      unsubscribe?.();
      if (game?.fireEnemyProjectile === observeProjectile) game.fireEnemyProjectile = fireProjectile;
      scriptedActions.length = 0;
    },
  };
}
