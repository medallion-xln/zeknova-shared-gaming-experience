// ZGE-29 D005: non-blocking shader linking on the WebGL2 backend.
//
// Root cause of the recurring 140–780 ms WebGL frame stalls (Chrome trace, V8 samples):
// the render path creates a pipeline the first time a new material/object variant is drawn
// and the WebGL backend then waits for the link on the main thread (getProgramParameter
// LINK_STATUS, then getUniformBlockIndex). WebGPU does not block there, which is why only
// WebGL stalled.
//
// The backend already has a non-blocking path: with KHR_parallel_shader_compile and a
// promises array it links in the background, polls COMPLETION_STATUS_KHR each frame and
// completes the pipeline when the driver is done. The render loop calls getForRender()
// without a promises array, so it never used that path. Passing one here routes every
// render-path pipeline through it. Renderer._renderObjectDirect draws only when
// Pipelines.isReady() is true, so a new variant appears a few frames later instead of
// freezing the frame. Cached pipelines are unaffected (no new link is requested).
//
// Kill switch: ?shaderCompile=sync restores the blocking behaviour.

export function installWebGLParallelCompile(renderer, { search = globalThis.location?.search ?? '' } = {}) {
  const status = { installed: false, reason: null, asyncLinks: 0 };
  if (new URLSearchParams(search).get('shaderCompile') === 'sync') return { ...status, reason: 'disabled by ?shaderCompile=sync' };
  const backend = renderer?.backend, pipelines = renderer?._pipelines;
  if (!backend || !pipelines?.getForRender) return { ...status, reason: 'renderer not initialised' };
  if (backend.isWebGPUBackend) return { ...status, reason: 'WebGPU backend links without blocking' };
  if (!backend.parallel) return { ...status, reason: 'KHR_parallel_shader_compile unavailable' };
  if (pipelines.getForRender.zkParallelCompile) return pipelines.getForRender.zkParallelCompile;
  const native = pipelines.getForRender;
  const pending = [];
  const getForRender = function (renderObject, promises = null) {
    if (promises !== null) return native.call(this, renderObject, promises);
    const result = native.call(this, renderObject, pending);
    if (pending.length) { status.asyncLinks += pending.length; pending.length = 0; } // promises settle via the backend's own polling
    return result;
  };
  getForRender.zkParallelCompile = status;
  pipelines.getForRender = getForRender;
  status.installed = true;
  status.uninstall = () => { if (pipelines.getForRender === getForRender) pipelines.getForRender = native; status.installed = false; };
  return status;
}
