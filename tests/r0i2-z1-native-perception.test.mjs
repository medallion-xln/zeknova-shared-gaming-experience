// R0I-2 Z1 acceptance fixture: a native perception event from the opt-in local
// producers enters faction knowledge and produces a known target slot. Includes
// out-of-view controls and a noninterference check on the wrapped native seam.
import assert from "node:assert/strict";
import test from "node:test";
import { IdentityIntegration } from "../src/game/IdentityIntegration.js";
import { PerceptionEventIntegration } from "../src/game/PerceptionEventIntegration.js";
import { FactionKnowledgeIntegration } from "../src/game/FactionKnowledgeIntegration.js";
import { FactionObservationIntegration } from "../src/game/FactionObservationIntegration.js";
import { ForestDefensiveActionIntegration } from "../src/game/ForestDefensiveActionIntegration.js";
import { NativePerceptionProducers } from "../src/game/NativePerceptionProducers.js";

const INTERCEPT = 3, REPAIR = 6;

function memory() { const d = new Map(); return { getItem: (k) => d.get(k) ?? null, setItem: (k, v) => d.set(k, String(v)), removeItem: (k) => d.delete(k) }; }
const object = (x = 0, y = 0, z = 0) => ({ position: { x, y, z }, userData: {} });

function fixture() {
  let clock = 0;
  const listeners = new Set();
  const game = {
    user: { id: "user-1", teamCode: "FOREST ALPHA", officerClass: "ensign" }, biomeSeed: 5207,
    player: { group: object(0, 0, 0) }, perceptionQuantum: 4, mode: "explore", paused: false, disposed: false,
    terrain: { localTerritories: [{ x: 50, y: 0, z: 20 }, { x: -45, y: 0, z: -28 }], harvestableTrees: [], powerUpNodes: [], mineableRocks: [], resourceNodes: [] },
    buildings: { records: [], utilityOperational: new Map(), addRecord(r) { this.records.push(r); return r; } },
    enemies: [], multiplayerRoom: { clientId: "local", remotePlayers: new Map() },
    interactionCalls: 0,
    updateResourceInteraction(tag) { this.interactionCalls += 1; return `native:${tag}`; },
    spawnEnemy(x, z, hostile = true) { const e = object(x, 0, z); Object.assign(e.userData, { health: 50, hostile, enemyType: "stalker" }); this.enemies.push(e); return e; },
  };
  const s = memory();
  const quantum = () => game.perceptionQuantum;
  const identity = new IdentityIntegration({ game, storage: s }).install();
  const perception = new PerceptionEventIntegration({ game, identityIntegration: identity, storage: s, quantumProvider: quantum }).install();
  const knowledge = new FactionKnowledgeIntegration({ game, identityIntegration: identity, perceptionIntegration: perception, storage: s, quantumProvider: quantum }).install();
  const observation = new FactionObservationIntegration({ game, identityIntegration: identity, knowledgeIntegration: knowledge, quantumProvider: quantum }).install();
  const forest = new ForestDefensiveActionIntegration({ game, identityIntegration: identity, observationIntegration: observation }).install();
  const combatResults = { subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); }, publish(result, target) { for (const fn of listeners) fn(result, target); } };
  const errors = [];
  const producers = new NativePerceptionProducers({ game, identity, perception, combatResults, now: () => clock, onError: (m) => errors.push(m) }).install();
  const tick = (tag = "t") => { clock += 1000; return game.updateResourceInteraction(tag); };
  const events = () => perception.captureSnapshot().events;
  const dispose = () => { producers.dispose(); forest.dispose?.(); observation.dispose?.(); knowledge.dispose?.(); perception.dispose(); identity.dispose(); };
  return { game, identity, perception, forest, producers, combatResults, errors, tick, events, dispose, listeners };
}

test("in-view hostile contact enters faction knowledge and yields an intercept target", (t) => {
  const f = fixture(); t.after(f.dispose);
  const empty = f.forest.captureLocalActionSet();
  assert.equal(empty.candidateSet.entries[INTERCEPT].legal, false);
  const enemy = f.game.spawnEnemy(6, 0);
  f.tick();
  const [event] = f.events();
  assert.equal(event.eventType, "enemy_sighted");
  assert.equal(event.sourceType, "proximity_sensor");
  assert.equal(event.observerFactionId, f.identity.humanFactionId);
  assert.equal(event.subjectId, enemy.userData.entityId);
  const set = f.forest.captureLocalActionSet();
  assert.equal(set.candidateSet.entries[INTERCEPT].legal, true);
  assert.equal(set.candidateSet.entries[INTERCEPT].targets[0].subjectId, enemy.userData.entityId);
});

test("out-of-view control: a contact beyond sensor range emits nothing and changes no menu", (t) => {
  const f = fixture(); t.after(f.dispose);
  const before = f.forest.captureLocalActionSet().candidateSet.candidateSetId;
  f.game.spawnEnemy(30, 0);
  f.tick();
  assert.equal(f.events().length, 0);
  const after = f.forest.captureLocalActionSet();
  assert.equal(after.candidateSet.entries[INTERCEPT].legal, false);
  assert.equal(after.candidateSet.candidateSetId, before);
});

test("hidden or dead contacts and non-explore modes emit nothing", (t) => {
  const f = fixture(); t.after(f.dispose);
  const hidden = f.game.spawnEnemy(4, 0); hidden.visible = false;
  const dead = f.game.spawnEnemy(5, 0); dead.userData.health = 0;
  f.tick();
  f.game.mode = "command"; f.game.spawnEnemy(3, 0); f.tick();
  assert.equal(f.events().length, 0);
});

test("damaged structure in range yields a repair target; out-of-range structure does not", (t) => {
  const f = fixture(); t.after(f.dispose);
  f.game.buildings.addRecord({ id: "hub-far", type: "communications", x: 40, y: 0, z: 0, health: 300, maxHealth: 1000 });
  f.tick();
  assert.equal(f.events().length, 0);
  assert.equal(f.forest.captureLocalActionSet().candidateSet.entries[REPAIR].legal, false);
  f.game.buildings.addRecord({ id: "hub-near", type: "communications", x: 3, y: 0, z: 2, health: 300, maxHealth: 1000 });
  f.tick();
  const [event] = f.events();
  assert.equal(event.eventType, "structure_observed");
  assert.equal(event.payload.statusBand, "damaged");
  const set = f.forest.captureLocalActionSet();
  assert.equal(set.candidateSet.entries[REPAIR].legal, true);
  assert.equal(set.candidateSet.entries[REPAIR].targets[0].subjectId, event.subjectId);
});

test("incoming native combat damage becomes an attacker combat alert", (t) => {
  const f = fixture(); t.after(f.dispose);
  const enemy = f.game.spawnEnemy(30, 0);
  f.combatResults.publish({ damageApplied: true, targetType: "player", sourceId: enemy.userData.entityId });
  f.combatResults.publish({ damageApplied: false, targetType: "player", sourceId: enemy.userData.entityId });
  const alerts = f.events().filter((e) => e.eventType === "combat_alert");
  assert.equal(alerts.length, 1);
  assert.equal(alerts[0].payload.contactRole, "attacker");
  assert.equal(alerts[0].subjectId, enemy.userData.entityId);
});

test("noninterference: the native seam keeps its result, receiver and world state", (t) => {
  const f = fixture(); t.after(f.dispose);
  f.game.spawnEnemy(6, 0); f.game.spawnEnemy(30, 4);
  f.game.buildings.addRecord({ id: "hub", type: "communications", x: 3, y: 0, z: 2, health: 300, maxHealth: 1000 });
  const world = () => JSON.stringify({ enemies: f.game.enemies.map((e) => [e.position, e.userData.health, e.userData.hostile]), records: f.game.buildings.records, player: f.game.player.group.position });
  const before = world();
  assert.equal(f.tick("a"), "native:a");
  assert.equal(f.tick("b"), "native:b");
  assert.equal(f.game.interactionCalls, 2);
  assert.equal(world(), before);
});

test("a producer failure is isolated from the game update and reported once", (t) => {
  const f = fixture(); t.after(f.dispose);
  f.perception.append = () => { throw new Error("boom"); };
  f.game.spawnEnemy(6, 0);
  assert.equal(f.tick("x"), "native:x");
  assert.equal(f.tick("y"), "native:y");
  assert.deepEqual(f.errors, ["Local R0 perception producer failed"]);
});

test("dispose restores the native method and unsubscribes from combat results", () => {
  const f = fixture();
  const wrapped = f.game.updateResourceInteraction;
  f.producers.dispose();
  assert.notEqual(f.game.updateResourceInteraction, wrapped);
  assert.equal(f.game.updateResourceInteraction.call(f.game, "z"), "native:z");
  assert.equal(f.listeners.size, 0);
  f.dispose();
});
