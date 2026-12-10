import test from 'node:test';
import assert from 'node:assert/strict';
import { BoxGeometry, Group, Mesh, MeshStandardMaterial, Scene, SkinnedMesh } from 'three';
import { RenderModelRegistry } from '../src/game/RenderModelRegistry.js';
import { RenderPerformanceDirector } from '../src/game/RenderPerformanceDirector.js';

globalThis.CustomEvent ??= class { constructor(type, { detail } = {}) { this.type = type; this.detail = detail; } };
globalThis.dispatchEvent ??= () => true;

function enemyActor({ hq = false } = {}) {
  const root = new Group();
  const body = new Mesh(new BoxGeometry(), new MeshStandardMaterial());
  root.add(body);
  root.userData = { enemyType: 'stalker', fallbackParts: [body] };
  const disposed = { geometry: false, material: false, hq: 0, sharedGeometry: false };
  body.geometry.addEventListener('dispose', () => { disposed.geometry = true; });
  body.material.addEventListener('dispose', () => { disposed.material = true; });
  if (hq) {
    const shared = new BoxGeometry(), hqRoot = new Group(), skinned = new Mesh(shared, new MeshStandardMaterial());
    hqRoot.add(skinned); root.add(hqRoot);
    shared.addEventListener('dispose', () => { disposed.sharedGeometry = true; });
    root.userData.hqModel = { root: hqRoot, dispose() { disposed.hq++; } };
  }
  return { root, disposed };
}

test('registry forgets despawned enemies and releases what each one owned', () => {
  const scene = new Scene(), game = { scene, enemies: [], residentNPCs: [], buildings: { group: { children: [] } } };
  const registry = new RenderModelRegistry({ game });
  const live = enemyActor(), gone = enemyActor({ hq: true }), boss = enemyActor();
  boss.root.userData.isMissionBoss = true;
  for (const a of [live, gone, boss]) { scene.add(a.root); registry.register(a.root.userData.isMissionBoss ? 'boss' : 'enemy', a.root); }
  game.enemies.push(live.root);
  assert.equal(registry.snapshot().models, 3);
  scene.remove(gone.root); scene.remove(boss.root);                 // defeat path: removed, never disposed
  assert.equal(registry.snapshot().models, 1, 'snapshot reflects only objects still in the scene');
  assert.deepEqual([gone.disposed.geometry, gone.disposed.material, gone.disposed.hq], [true, true, 1]);
  assert.equal(gone.disposed.sharedGeometry, false, 'model-owned (shared GLB) geometry is left to the model instance');
  assert.equal(boss.disposed.geometry, false, 'bosses are managed by the boss lifecycle, not released here');
  assert.equal(live.disposed.geometry, false);
  registry.prune();
  assert.equal(gone.disposed.hq, 1, 'release is idempotent');
});

test('registry stays bounded under a long spawn/despawn workload', () => {
  const scene = new Scene(), game = { scene, enemies: [], residentNPCs: [], buildings: { group: { children: [] } } };
  const registry = new RenderModelRegistry({ game });
  for (let i = 0; i < 2000; i++) {
    const { root } = enemyActor(); scene.add(root); game.enemies.push(root); registry.register('enemy', root);
    if (game.enemies.length > 12) { const old = game.enemies.shift(); scene.remove(old); }
  }
  assert.ok(registry.records.size <= 64 + 12, `records ${registry.records.size}`);
  assert.equal(registry.snapshot().models, 12);
});

test('non-scene-graph entries are kept (attachment cannot be judged)', () => {
  const registry = new RenderModelRegistry({ game: { scene: {}, enemies: [] } });
  registry.register('enemy', { userData: { enemyType: 'spitter' } });
  assert.equal(registry.snapshot().models, 1);
});

test('performance director forgets detached objects but still restores ones that remain', () => {
  const scene = new Scene();
  const kept = new Mesh(new BoxGeometry(), new MeshStandardMaterial()), removed = new Mesh(new BoxGeometry(), new MeshStandardMaterial());
  scene.add(kept, removed);
  const game = { scene, player: { group: { position: { x: 0, y: 0, z: 0 } } }, enemies: [], residentNPCs: [], renderer: { info: { render: {}, memory: {} } } };
  const director = new RenderPerformanceDirector({ game, now: () => 0 });
  director.remember(kept, 'visible'); director.remember(removed, 'visible');
  kept.visible = false;
  scene.remove(removed);
  director.optimize();
  assert.equal(director.original.has(removed), false, 'detached object no longer retained');
  assert.equal(director.original.has(kept), true);
  director.dispose();
  assert.equal(kept.visible, true, 'present objects are restored on dispose');
});

test('scene audits preserve the culling setting of an animated officer', () => {
  const scene = new Scene();
  const officer = new SkinnedMesh();
  officer.frustumCulled = false;
  scene.add(officer);
  const director = new RenderPerformanceDirector({ game: { scene } });
  director.optimize();
  assert.equal(officer.frustumCulled, false);
});
