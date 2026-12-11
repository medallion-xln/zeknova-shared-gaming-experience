// Item 4 (frame spikes and long-session memory): renderer-side fixes.
import test from 'node:test';
import assert from 'node:assert/strict';
import { installWebGLVaoCacheRelease } from '../src/game/WebGLVaoCache.js';
import { installDeferredNodeBuild } from '../src/game/DeferredNodeBuild.js';
import { seedRestBounds } from '../src/game/RenderPrewarmDirector.js';
import { Box3, BufferGeometry, Float32BufferAttribute, Skeleton, SkinnedMesh, MeshBasicMaterial, Group } from '../assets/vendor/three.module.min.js';

function webglBackend() {
  const data = new WeakMap(); let ids = 0; const deleted = [], destroyed = [];
  const backend = {
    isWebGLBackend: true, vaoCache: {},
    get(o) { if (!data.has(o)) data.set(o, { id: ++ids }); return data.get(o); },
    gl: { deleteVertexArray: (v) => deleted.push(v) },
    state: { currentVAO: null, resetVertexState() { this.currentVAO = null; } },
    destroyAttribute(a) { destroyed.push(a); data.delete(a); },
    // What three.js does: key ':id:id', cached forever.
    draw(attrs) { const key = attrs.map((a) => ':' + this.get(a).id).join(''); return this.vaoCache[key] ??= { vao: key }; },
  };
  return { backend, deleted, destroyed };
}

test('a destroyed attribute takes every VAO that used it with it', () => {
  const { backend, deleted, destroyed } = webglBackend();
  const [pos, uv, other] = [{}, {}, {}];
  const shared = backend.draw([pos, uv]);
  const status = installWebGLVaoCacheRelease({ backend }, { search: '' });
  assert.equal(status.installed, true);
  const late = backend.draw([pos, other]);
  const keep = backend.draw([other]);
  backend.state.currentVAO = late;
  backend.destroyAttribute(pos);
  assert.deepEqual(new Set(deleted), new Set([shared, late]), 'both VAOs naming the attribute are deleted, pre-existing ones included');
  assert.equal(destroyed[0], pos, 'the original destroyAttribute still runs');
  assert.equal(backend.state.currentVAO, null, 'a deleted VAO is never left as the bound vertex state');
  assert.equal(status.cached(), 1);
  assert.equal(backend.draw([other]), keep, 'unrelated VAOs stay cached');
  assert.equal(status.released, 2);
  backend.destroyAttribute(uv); // its only VAO is already gone
  assert.equal(status.released, 2);
  status.uninstall();
  assert.equal(typeof backend.vaoCache, 'object');
});

test('VAO release is a no-op on WebGPU and with ?vaoCache=keep', () => {
  assert.equal(installWebGLVaoCacheRelease({ backend: { isWebGPUBackend: true } }, { search: '' }).installed, false);
  const { backend } = webglBackend(); const before = backend.destroyAttribute;
  assert.equal(installWebGLVaoCacheRelease({ backend }, { search: '?vaoCache=keep' }).installed, false);
  assert.equal(backend.destroyAttribute, before);
});

test('budget mode spends at most the budget on cold node builds per frame window', () => {
  let clock = 0; const drawn = [];
  const cache = new Map();
  const renderer = {
    backend: { isWebGPUBackend: true },
    _currentRenderBundle: null,
    _objects: { get: (object) => object },
    _nodes: { nodeBuilderCache: cache, get: (ro) => ro.state, getForRenderCacheKey: (ro) => ro.key },
    _renderObjectDirect(object) { clock += object.cost; object.state.nodeBuilderState = {}; drawn.push(object.key); },
  };
  const status = installDeferredNodeBuild(renderer, { search: '', now: () => clock, budgetMs: 6 });
  assert.equal(status.mode, 'budget');
  const objects = ['a', 'b', 'c'].map((key) => ({ key, cost: 4, state: {} }));
  for (const o of objects) renderer._renderObjectDirect(o);
  assert.deepEqual(drawn, ['a', 'b'], 'the third cold object waits for the next window');
  assert.equal(status.skippedDraws, 1);
  clock += 20;
  for (const o of objects) renderer._renderObjectDirect(o);
  assert.deepEqual(drawn, ['a', 'b', 'a', 'b', 'c'], 'warm objects are never skipped and the deferred one builds next frame');
  status.uninstall();
});

test('skinned meshes get bind-pose bounds instead of a per-vertex skinned pass', () => {
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute([0, 0, 0, 1, 2, 3, -1, -2, -3], 3));
  const mesh = new SkinnedMesh(geometry, new MeshBasicMaterial());
  mesh.bind(new Skeleton([]));
  let skinned = 0; mesh.computeBoundingBox = () => { skinned += 1; };
  const root = new Group(); root.add(mesh);
  seedRestBounds(root);
  assert.ok(mesh.boundingBox, 'bounding box seeded');
  assert.deepEqual(mesh.boundingBox.max.toArray(), [1, 2, 3]);
  new Box3().setFromObject(root);
  assert.equal(skinned, 0, 'Box3.setFromObject uses the seeded box');
});

// Item 6 (command-mode first entry): compile what the command camera will see, ahead of Tab.
test('command warm-up compiles the command view once per material and layout, hidden parts included, from inside the scene render', async () => {
  const { CommandViewWarmup, warmKey } = await import('../src/game/CommandViewWarmup.js');
  const { Scene, Mesh, InstancedMesh, LOD, BoxGeometry, MeshStandardMaterial, OrthographicCamera, PerspectiveCamera } = await import('../assets/vendor/three.module.min.js');
  const scene = new Scene(), shared = new MeshStandardMaterial(), other = new MeshStandardMaterial();
  const near = new Mesh(new BoxGeometry(), shared), twin = new Mesh(new BoxGeometry(), shared), far = new Mesh(new BoxGeometry(), other);
  far.position.set(5000, 0, 0);
  const lod = new LOD(), high = new Mesh(new BoxGeometry(), new MeshStandardMaterial()), low = new Mesh(new BoxGeometry(), new MeshStandardMaterial());
  lod.addLevel(high, 0); lod.addLevel(low, 50); low.visible = false;
  const batch = new InstancedMesh(new BoxGeometry(), new MeshStandardMaterial(), 4); batch.count = 0; batch.visible = false; batch.frustumCulled = false;
  batch.userData.warmWhenHidden = true;
  scene.add(near, twin, far, lod, batch);
  scene.updateMatrixWorld(true);
  const compiled = [], rendered = [];
  const renderer = {
    compileAsync(root, camera, target) {
      compiled.push({ names: root.children.map((m) => m.uuid), visible: root.children.map((m) => m.visible && (m.count ?? 1) > 0), camera, target });
      return Promise.resolve();
    },
    render(s) { rendered.push(s); },
  };
  const player = { group: { position: new (near.position.constructor)(0, 0, 0) } };
  const game = { renderer, scene, camera: new PerspectiveCamera(), player, mode: 'explore', paused: false,
    planetArt: { ecology: { prepareBatches: () => 1 } },
    commandViewCamera() { const c = new OrthographicCamera(-60, 60, 40, -40, 0.1, 600); c.position.set(32, 32, 32); c.lookAt(0, 0, 0); c.updateMatrixWorld(true); return c; } };
  const warmup = new CommandViewWarmup({ game, firstScanMs: 1e9, sliceMs: 1e9, batchSize: 2 });
  warmup.install();
  try {
    warmup.scan();
    assert.equal(warmup.stats.batchesPrepared, 1, 'the ecology is asked for its unused LOD batches first');
    assert.equal(compiled.length, 0, 'nothing compiles outside a frame');
    game.renderer.render(new Scene());
    assert.equal(compiled.length, 0, 'other scenes (UI, previews) do not carry the work');
    game.renderer.render(scene);
    assert.equal(rendered.at(-1), scene, 'the frame still renders');
    const all = compiled.flatMap((c) => c.names);
    assert.ok(all.includes(near.uuid) !== all.includes(twin.uuid), 'one mesh per material and layout');
    assert.ok(!all.includes(far.uuid), 'objects outside the command view are left alone');
    assert.ok(all.includes(low.uuid) && all.includes(high.uuid), 'every LOD level is compiled, not only the visible one');
    assert.ok(all.includes(batch.uuid), 'empty hidden ecology batches are compiled too');
    assert.ok(compiled.every((c) => c.visible.every(Boolean)), 'hidden parts are visible (and non-empty) during the compile');
    assert.ok(compiled.every((c) => c.camera.isOrthographicCamera && c.target === scene), 'compiled from the command camera against the live scene');
    assert.equal(low.visible, false); assert.equal(batch.visible, false); assert.equal(batch.count, 0);
    assert.notEqual(warmKey(near, shared), warmKey(batch, shared), 'instancing is part of the key');
    compiled.length = 0; warmup.scan(); game.renderer.render(scene);
    assert.equal(compiled.length, 0, 'a rescan of an unchanged world compiles nothing');
    game.mode = 'command'; scene.add(new Mesh(new BoxGeometry(), new MeshStandardMaterial())); warmup.scan(); game.renderer.render(scene);
    assert.equal(compiled.length, 0, 'nothing is compiled while command mode is open');
  } finally { warmup.dispose(); }
  assert.equal(typeof game.renderer.render, 'function');
  assert.equal(game.renderer.render.name, 'render', 'dispose restores the original render');
});
