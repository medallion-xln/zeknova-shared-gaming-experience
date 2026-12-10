// ZGE-29 D006: destroyed bind groups must not stay referenced by long-lived textures.
// Runs three.js's own common Bindings implementation (r185, the version embedded in the runtime bundle).
import test from 'node:test';
import assert from 'node:assert/strict';
import Bindings from '../node_modules/three/src/renderers/common/Bindings.js';
import DataMap from '../node_modules/three/src/renderers/common/DataMap.js';
import { installBindGroupRelease } from '../src/game/RendererBindGroupRelease.js';

function fixture() {
  const calls = [], textures = new DataMap(), texture = { name: 'shared-atlas' };
  textures.get(texture).bindGroups = new Set();
  const backend = { destroyUniformBuffer: () => calls.push('ub'), destroySampler: () => calls.push('sampler'), deleteBindGroupData: () => calls.push('group') };
  const bindings = new Bindings(backend, {}, textures, {}, {}, { destroyUniformBuffer() {} });
  const group = name => {
    const g = { name, bindings: [{ isSampler: true, isSampledTexture: true, texture, release() { this.texture = null; } }, { isUniformBuffer: true, release() {} }] };
    bindings.get(g).usedTimes = 1; textures.get(texture).bindGroups.add(g); return g;
  };
  return { bindings, textures, texture, group, calls, renderer: { _bindings: bindings } };
}

test('unpatched three.js keeps destroyed bind groups in the texture set (documents the defect)', () => {
  const { bindings, textures, texture, group } = fixture();
  const g = group('enemy'); bindings._destroyBindings([g]);
  assert.equal(bindings.has(g), false, 'the bind group itself was destroyed');
  assert.equal(textures.get(texture).bindGroups.has(g), true, 'but the shared texture still references it');
});

test('installed release removes destroyed groups and keeps live ones', () => {
  const { bindings, textures, texture, group, renderer } = fixture();
  const status = installBindGroupRelease(renderer); assert.equal(status.installed, true);
  const dead = group('despawned'), shared = group('shared'); bindings.get(shared).usedTimes = 2;
  bindings._destroyBindings([dead, shared]);
  const set = textures.get(texture).bindGroups;
  assert.equal(set.has(dead), false); assert.equal(set.has(shared), true, 'a group still used elsewhere stays');
  assert.equal(status.released, 1);
  bindings._destroyBindings([shared]); assert.equal(set.has(shared), false); assert.equal(status.released, 2);
});

test('native destroy behaviour is preserved and install is idempotent/reversible', () => {
  const { bindings, group, calls, renderer } = fixture();
  const native = bindings._destroyBindings, a = installBindGroupRelease(renderer), b = installBindGroupRelease(renderer);
  assert.equal(a, b);
  bindings._destroyBindings([group('x')]); assert.deepEqual(calls, ['ub', 'group']);
  a.uninstall(); assert.equal(bindings._destroyBindings, native);
});
