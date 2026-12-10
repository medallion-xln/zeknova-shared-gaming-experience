// ZGE-29 D005: render-path pipelines on the WebGL2 backend must use the non-blocking link path.
import test from 'node:test';
import assert from 'node:assert/strict';
import { installWebGLParallelCompile } from '../src/game/WebGLParallelCompile.js';

function fakeRenderer({ webgpu = false, parallel = true } = {}) {
  const calls = [];
  const pipelines = { getForRender(renderObject, promises = null) { calls.push(promises); if (promises) promises.push(Promise.resolve()); return 'pipeline:' + renderObject; } };
  return { calls, renderer: { backend: { isWebGPUBackend: webgpu, parallel: parallel ? { COMPLETION_STATUS_KHR: 0x91B1 } : null }, _pipelines: pipelines } };
}

test('render-path getForRender receives a promises array on WebGL with KHR_parallel_shader_compile', () => {
  const { renderer, calls } = fakeRenderer();
  const status = installWebGLParallelCompile(renderer, { search: '' });
  assert.equal(status.installed, true);
  assert.equal(renderer._pipelines.getForRender('a'), 'pipeline:a');
  assert.ok(Array.isArray(calls[0]), 'the native call must be given a promises array');
  assert.equal(status.asyncLinks, 1);
  assert.equal(calls[0].length, 0, 'the shared array is drained after each call');
});

test('explicit compileAsync promise arrays pass through unchanged', () => {
  const { renderer, calls } = fakeRenderer(); installWebGLParallelCompile(renderer, { search: '' });
  const mine = []; renderer._pipelines.getForRender('b', mine);
  assert.equal(calls[0], mine); assert.equal(mine.length, 1);
});

test('no-op on WebGPU, without the extension, and with ?shaderCompile=sync', () => {
  for (const [opts, search, reason] of [[{ webgpu: true }, '', /WebGPU/], [{ parallel: false }, '', /unavailable/], [{}, '?shaderCompile=sync', /disabled/]]) {
    const { renderer, calls } = fakeRenderer(opts); const before = renderer._pipelines.getForRender;
    const status = installWebGLParallelCompile(renderer, { search });
    assert.equal(status.installed, false); assert.match(status.reason, reason);
    assert.equal(renderer._pipelines.getForRender, before);
    renderer._pipelines.getForRender('c'); assert.equal(calls[0], null);
  }
});

test('installation is idempotent and reversible', () => {
  const { renderer } = fakeRenderer(); const native = renderer._pipelines.getForRender;
  const a = installWebGLParallelCompile(renderer, { search: '' }), b = installWebGLParallelCompile(renderer, { search: '' });
  assert.equal(a, b); a.uninstall(); assert.equal(renderer._pipelines.getForRender, native);
});
