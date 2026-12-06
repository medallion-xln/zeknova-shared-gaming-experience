import assert from "node:assert/strict";
import test from "node:test";
import { JoltProjectileQueries, loadJoltProjectileQueries } from "../src/game/physics/JoltProjectileQueries.js";
import { sweepSphere } from "../src/game/physics/Narrowphase.js";
import { OFFICER_HEIGHT, OFFICER_RADIUS } from "../src/game/OfficerScale.js";
import { PhysicsBody } from "../src/game/physics/PhysicsBody.js";
import { PhysicsRuntimeBridge } from "../src/game/physics/PhysicsRuntimeBridge.js";

const center = OFFICER_HEIGHT / 2;
const capsule = (id, z, radius = OFFICER_RADIUS) => new PhysicsBody({
  id, type: "kinematic", position: { x: 0, y: center, z },
  shape: { kind: "capsule", radius, halfHeight: center - OFFICER_RADIUS },
});
const start = { x: 0, y: center, z: 0 };
const end = { ...start, z: 20 };
const grazes = (point) => ({ ...point, x: .8 });
const acceptsAll = () => true;

test("Jolt returns the capsule surface, keeps near-misses clear, and sees updated or retired actors", async () => {
  const first = await loadJoltProjectileQueries();
  const second = new JoltProjectileQueries(first.jolt);
  const near = capsule("officer", 5);
  const far = capsule("guardian", 10, 1);
  try {
    assert.equal(first.sync([near, far]), true);
    assert.equal(second.sync([capsule("independent scene", 15)]), true);
    const hits = first.sweep(start, end, .35, acceptsAll);
    assert.deepEqual(hits.map((hit) => hit.body.id), ["officer", "guardian"]);
    assert.ok(Math.abs(hits[0].point.z - 4.31) < .00001);
    assert.ok(Math.abs(hits[0].normal.z + 1) < .00001);
    assert.equal(first.sweep(near.position, near.position, .35, acceptsAll)[0].fraction, 0);
    assert.ok(sweepSphere(grazes(start), grazes(end), .35, near), "bounding-sphere approximation reports a collision beside the officer");
    assert.deepEqual(first.sweep(grazes(start), grazes(end), .35, (body) => body === near), []);
    assert.equal(second.sweep(start, end, .35, acceptsAll)[0].body.id, "independent scene");
    near.position.z = 18;
    first.sync([near, far]);
    assert.deepEqual(first.sweep(start, end, .35, acceptsAll).map((hit) => hit.body.id), ["guardian", "officer"]);
    far.tier = "T4";
    first.sync([far]);
    assert.deepEqual(first.sweep(start, end, .35, acceptsAll), []);
  } finally {
    first.dispose();
    second.dispose();
  }
});

test("Jolt's campaign bridge covers fast officers', enemies', and Guardians' projectiles", async (t) => {
  const vector = (x, y, z) => ({
    x, y, z,
    clone() { return vector(this.x, this.y, this.z); },
    set(nx, ny, nz) { Object.assign(this, { x: nx, y: ny, z: nz }); },
  });
  const projectile = (x, y, options = {}) => ({
    mesh: { position: vector(x, y, 0) }, damage: 10, ...options,
  });
  const playerCenterline = projectile(0, center);
  const playerNearMiss = projectile(.8, center);
  const enemyCenterline = projectile(0, 1.8);
  const guardianBolt = projectile(0, center, { id: "fast-bolt", patternId: "fixture", radius: .5 });
  const move = (item) => { item.mesh.position.z += 20; };
  const impacts = [], damages = [], bossDamages = [];
  const enemy = { uuid: "enemy", visible: true, position: vector(0, 0, 12), userData: { health: 70 } };
  const pacified = { uuid: "pacified", visible: true, position: vector(0, 0, 9), userData: { health: 70, hostile: false } };
  const pool = {
    active: [guardianBolt],
    update() { this.active.forEach(move); },
    release(item) { this.active.splice(this.active.indexOf(item), 1); },
  };
  const game = {
    player: { group: { position: vector(0, 0, 5) }, health: 100 },
    enemies: [pacified, enemy],
    enemyProjectiles: [playerCenterline, playerNearMiss],
    projectiles: [enemyCenterline],
    bossManager: { pool },
    updateEnemyProjectiles() { this.enemyProjectiles.forEach(move); },
    updateProjectiles() { this.projectiles.forEach(move); },
    spawnImpactPulse(position) { impacts.push(position); },
    removeEnemyProjectile(index) { this.enemyProjectiles.splice(index, 1); },
    removeProjectile(index) { this.projectiles.splice(index, 1); },
    damageWeaponTarget(actor, damage) { damages.push([actor, damage]); },
  };
  const originalEnemyUpdate = game.updateEnemyProjectiles;
  const originalGuardianUpdate = pool.update;
  const previousFrame = globalThis.requestAnimationFrame;
  const previousCancel = globalThis.cancelAnimationFrame;
  const previousLocation = globalThis.location;
  globalThis.requestAnimationFrame = () => 1;
  globalThis.cancelAnimationFrame = () => {};
  t.after(() => {
    globalThis.requestAnimationFrame = previousFrame;
    globalThis.cancelAnimationFrame = previousCancel;
    if (previousLocation === undefined) delete globalThis.location;
    else globalThis.location = previousLocation;
  });

  const bridge = new PhysicsRuntimeBridge({ game }).install();
  t.after(() => bridge.dispose());
  assert.equal(bridge.report().projectileBackend, "loading");
  await bridge.ready;
  assert.equal(bridge.report().projectileBackend, "jolt");
  game.updateEnemyProjectiles(1 / 60);
  assert.deepEqual(game.enemyProjectiles, [playerNearMiss]);
  assert.equal(game.player.health, 90);
  assert.ok(Math.abs(impacts[0].z - 4.31) < .00001);
  game.updateProjectiles(1 / 60);
  assert.deepEqual(damages, [[enemy, 10]]);
  assert.equal(game.projectiles.length, 0);
  pool.update(1 / 60, { damagePlayer: (...args) => bossDamages.push(args) });
  assert.deepEqual(bossDamages, [[10, "fixture", "fast-bolt"]]);
  assert.equal(pool.active.length, 0);
  assert.equal(bridge.report().projectileSweeps, 4);
  bridge.dispose();
  assert.equal(game.updateEnemyProjectiles, originalEnemyUpdate);
  assert.equal(pool.update, originalGuardianUpdate);

  const fallback = new PhysicsRuntimeBridge({ game, loadQueries: async () => { throw new Error("Wasm unavailable"); } }).install();
  t.after(() => fallback.dispose());
  await fallback.ready;
  assert.equal(fallback.report().projectileBackend, "fallback");
  game.enemyProjectiles = [projectile(0, center)];
  game.updateEnemyProjectiles(1 / 60);
  assert.equal(game.player.health, 80);
});
