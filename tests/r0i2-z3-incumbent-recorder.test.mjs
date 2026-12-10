// R0I-2 Z3: read-only incumbent recorder. Records the scripted enemy's native
// projectile and melee actions, and exports Sentinel incumbent records only for
// commands whose initiator is attested. Set ZGE_SENTINEL_ROOT to also validate
// against Sentinel Grid's SENTINEL_ZEKNOVA_INCUMBENT_ACTION_RECORD_V1 validator.
import assert from "node:assert/strict";
import test from "node:test";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { createForestIncumbentRecorder, toIncumbentActionRecord, INCUMBENT_ACTION_RECORD_CONTRACT } from "../src/game/ForestIncumbentRecorder.js";

const ledgerEntry = (commandId, eventSequence, status = "active") => ({ commandId, commandSequence: 1, status, eventId: `ev-${eventSequence}`, eventSequence, quantum: 7, snapshotHash: `hash-${eventSequence}` });
const command = (commandId) => ({ observationId: "obs-1", factionId: "zkid:v1:faction:human:alpha", commandSpaceId: "zeknova-forest-defensive-command-space-v2", actionKey: "repair_known_structure", targetId: "target-1", issuedAtQuantum: 7 });

function fixture(entries = []) {
  const runtime = { ledger: { snapshot: () => ({ ledgerId: "ledger-1", entries }) }, getCommand: (id) => command(id) };
  const listeners = new Set();
  const combatResults = { subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); }, publish(r) { for (const fn of listeners) fn(r); } };
  const actor = { userData: { entityId: "enemy-1" } };
  const game = {
    player: { group: { userData: { entityId: "player-1" } } }, enemies: [actor], enemyProjectiles: [],
    fireEnemyProjectile(enemy) { this.enemyProjectiles.push({ from: enemy }); return "fired"; },
  };
  const recorder = createForestIncumbentRecorder(runtime, game, { combatResults });
  return { runtime, game, actor, combatResults, listeners, recorder };
}

test("records native projectile and melee actions without changing their results", () => {
  const f = fixture();
  assert.equal(f.game.fireEnemyProjectile(f.actor), "fired");
  assert.equal(f.game.enemyProjectiles.length, 1);
  f.combatResults.publish({ damageApplied: true, targetType: "player", weaponId: "enemy-melee", sourceId: "enemy-1" });
  f.combatResults.publish({ damageApplied: true, targetType: "player", weaponId: "enemy-projectile", sourceId: "enemy-1" });
  f.combatResults.publish({ damageApplied: true, targetType: "player", weaponId: "enemy-melee", sourceId: "not-an-enemy" });
  f.combatResults.publish({ damageApplied: false, targetType: "player", weaponId: "enemy-melee", sourceId: "enemy-1" });
  const { scriptedActions, authority } = f.recorder.view.snapshot();
  assert.deepEqual(authority, { tier: "R0", canDispatch: false, canMutateLiveWorld: false });
  assert.deepEqual(scriptedActions.map((a) => [a.eventSequence, a.action, a.actorId, a.targetId]), [
    [1, "fireEnemyProjectile", "enemy-1", "player-1"],
    [2, "enemyMeleeStrike", "enemy-1", "player-1"],
  ]);
  f.recorder.dispose();
});

test("with no scripted Forest incumbent, export reports the action as unavailable", () => {
  const f = fixture();
  const out = f.recorder.view.incumbentActionRecords({ sessionId: "s-1", observationQuantumFor: () => 7 });
  assert.equal(out.status, "INCUMBENT_ACTION_UNAVAILABLE");
  assert.equal(out.reason, "NO_SCRIPTED_FOREST_INCUMBENT");
  assert.deepEqual(out.records, []);
  f.recorder.dispose();
});

test("unattested ledger commands are withheld, never exported", () => {
  const f = fixture([ledgerEntry("cmd-prime", 1)]);
  const out = f.recorder.view.incumbentActionRecords({ sessionId: "s-1", observationQuantumFor: () => 7 });
  assert.equal(out.status, "INCUMBENT_ACTION_UNAVAILABLE");
  assert.equal(out.reason, "NO_ATTESTED_INCUMBENT_COMMAND");
  assert.deepEqual(out.withheld, [{ commandId: "cmd-prime", status: "active", reason: "INITIATOR_UNATTESTED" }]);
  f.recorder.dispose();
});

test("attested commands export with the window's quantum; unbound windows are withheld", () => {
  const f = fixture([ledgerEntry("cmd-a", 1), ledgerEntry("cmd-b", 2)]);
  const out = f.recorder.view.incumbentActionRecords({ sessionId: "s-1", attestedCommandIds: ["cmd-a", "cmd-b"],
    observationQuantumFor: (id) => (id === "obs-1" ? 7 : undefined), captureComplete: true });
  assert.equal(out.status, "RECORDED");
  assert.equal(out.records.length, 2);
  assert.equal(out.records[0].contract, INCUMBENT_ACTION_RECORD_CONTRACT);
  assert.equal(out.records[0].observationQuantum, 7);
  const unbound = f.recorder.view.incumbentActionRecords({ sessionId: "s-1", attestedCommandIds: ["cmd-a"], observationQuantumFor: () => undefined });
  assert.equal(unbound.withheld.find((w) => w.commandId === "cmd-a").reason, "OBSERVATION_QUANTUM_UNBOUND");
  f.recorder.dispose();
});

test("builder refuses records without a bound session or observation quantum", () => {
  const entry = { ...command("c"), commandId: "c", commandSequence: 1, status: "active", ledger: { kind: "CommandEventLedger", eventSequence: 1, snapshotHash: "h" } };
  assert.throws(() => toIncumbentActionRecord(entry, { observationQuantum: 7 }), /sessionId/);
  assert.throws(() => toIncumbentActionRecord(entry, { sessionId: "s" }), /observation quantum/);
});

test("dispose restores the native projectile method and unsubscribes", () => {
  const f = fixture();
  const wrapped = f.game.fireEnemyProjectile;
  f.recorder.dispose();
  assert.notEqual(f.game.fireEnemyProjectile, wrapped);
  assert.equal(f.listeners.size, 0);
});

test("exported records pass Sentinel Grid's incumbent validator", { skip: !process.env.ZGE_SENTINEL_ROOT && "ZGE_SENTINEL_ROOT not set" }, async () => {
  const contract = resolve(process.env.ZGE_SENTINEL_ROOT, "platform/game-agnostic/stage3h-r0i-observatory-v1/contract/incumbent-action.mjs");
  const { validateIncumbentRecord, matchIncumbent } = await import(pathToFileURL(contract).href);
  const f = fixture([ledgerEntry("cmd-a", 1, "accepted"), ledgerEntry("cmd-a", 2, "active")]);
  const { records } = f.recorder.view.incumbentActionRecords({ sessionId: "s-1", attestedCommandIds: ["cmd-a"], observationQuantumFor: () => 7, captureComplete: true });
  for (const record of records) assert.equal(validateIncumbentRecord(record), true);
  const match = matchIncumbent({ sessionId: "s-1", factionId: records[0].factionId, observationId: "obs-1", quantum: 7, nextQuantum: 8, actionSpaceId: "zeknova-forest-defensive-action-space-v1" }, records);
  assert.equal(match.status, "RECORDED_INCUMBENT_ACTION");
  assert.equal(match.provenanceLevel, "EXECUTION_STARTED");
  assert.equal(match.comparable, true);
  f.recorder.dispose();
});
