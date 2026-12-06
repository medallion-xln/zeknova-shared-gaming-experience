const RECORDER_AUTHORITY = Object.freeze({ tier: "R0", canDispatch: false, canMutateLiveWorld: false });
const SCRIPTED_ACTION_LIMIT = 64;

/** Local projection of the controller's real command ledger, with no acting surface. */
export function createForestIncumbentRecorder(runtime, game) {
  const scriptedActions = [];
  let scriptSequence = 0;
  let disposed = false;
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
      scriptedActions.push({
        eventSequence: ++scriptSequence, actorId, targetId, action: "fireEnemyProjectile", status: "projectile-created",
      });
      if (scriptedActions.length > SCRIPTED_ACTION_LIMIT) scriptedActions.shift();
    }
    return result;
  }
  if (typeof fireProjectile === "function") game.fireEnemyProjectile = observeProjectile;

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
  });
  return {
    view,
    dispose() {
      disposed = true;
      if (game?.fireEnemyProjectile === observeProjectile) game.fireEnemyProjectile = fireProjectile;
      scriptedActions.length = 0;
    },
  };
}
