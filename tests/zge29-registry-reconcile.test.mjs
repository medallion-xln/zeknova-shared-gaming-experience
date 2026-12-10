// ZGE-29 D004: RenderModelRegistry must release despawned enemies when they leave the scene,
// not only after the record count reaches the amortised prune threshold.
import test from 'node:test';
import assert from 'node:assert/strict';
import { BoxGeometry, Group, Mesh, MeshStandardMaterial, Scene } from 'three';
import { RenderModelRegistry } from '../src/game/RenderModelRegistry.js';

globalThis.CustomEvent ??= class { constructor(type, { detail } = {}) { this.type = type; this.detail = detail; } };
globalThis.dispatchEvent ??= () => true;
const tick = () => new Promise(resolve => setTimeout(resolve, 0));

function enemy(type = 'stalker') {
  const root = new Group(), geometry = new BoxGeometry(), material = new MeshStandardMaterial();
  root.add(new Mesh(geometry, material));
  root.userData = { enemyType: type };
  const disposed = { geometry: 0, material: 0 };
  geometry.addEventListener('dispose', () => disposed.geometry++);
  material.addEventListener('dispose', () => disposed.material++);
  return { root, disposed };
}

test('a despawned enemy is released on removal, below the prune threshold', async () => {
  const scene = new Scene(), game = { scene, enemies: [] }, registry = new RenderModelRegistry({ game });
  const actors = Array.from({ length: 5 }, () => enemy());
  for (const { root } of actors) { scene.add(root); game.enemies.push(root); registry.register('enemy', root); }
  assert.equal(registry.records.size, 5);
  // despawn two the way the runtime does: leave game.enemies, then the scene
  for (const { root } of actors.slice(0, 2)) { game.enemies.splice(game.enemies.indexOf(root), 1); root.removeFromParent(); }
  await tick();
  assert.equal(registry.records.size, 3, 'despawned records must not wait for 64 registrations');
  assert.deepEqual(actors.slice(0, 2).map(a => a.disposed), [{ geometry: 1, material: 1 }, { geometry: 1, material: 1 }]);
  assert.deepEqual(actors.slice(2).map(a => a.disposed.geometry), [0, 0, 0], 'live enemies keep their resources');
  assert.equal(actors[0].root.userData.zkRegistryWatch, undefined, 'the removal listener is detached');
});

test('re-parenting within the same task is not a despawn', async () => {
  const scene = new Scene(), holder = new Group(), game = { scene, enemies: [] }, registry = new RenderModelRegistry({ game });
  scene.add(holder);
  const { root, disposed } = enemy(); scene.add(root); game.enemies.push(root); registry.register('enemy', root);
  game.enemies.length = 0; scene.remove(root); holder.add(root); // moved, still attached
  await tick();
  assert.equal(registry.records.size, 1); assert.equal(disposed.geometry, 0);
});

test('a hidden enemy still listed in game.enemies keeps its record and resources', async () => {
  const scene = new Scene(), game = { scene, enemies: [] }, registry = new RenderModelRegistry({ game });
  const { root, disposed } = enemy(); scene.add(root); game.enemies.push(root); registry.register('enemy', root);
  scene.remove(root);
  await tick();
  assert.equal(registry.records.size, 1); assert.equal(disposed.geometry, 0);
});

test('a removed building drops its record without disposing shared building resources', async () => {
  const scene = new Scene(), buildings = new Group(), game = { scene, enemies: [] }, registry = new RenderModelRegistry({ game });
  scene.add(buildings);
  const { root, disposed } = enemy(); root.userData = { buildingType: 'power' }; buildings.add(root); registry.register('building', root);
  buildings.remove(root);
  await tick();
  assert.equal(registry.records.size, 0); assert.equal(disposed.geometry, 0, 'only enemies own per-instance resources');
});

test('dispose detaches every removal listener', () => {
  const scene = new Scene(), game = { scene, enemies: [] }, registry = new RenderModelRegistry({ game });
  const { root } = enemy(); scene.add(root); registry.register('enemy', root);
  registry.dispose();
  assert.equal(root.userData.zkRegistryWatch, undefined);
  assert.equal(root._listeners?.removed?.length ?? 0, 0);
});
