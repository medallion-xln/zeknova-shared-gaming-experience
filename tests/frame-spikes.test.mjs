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
