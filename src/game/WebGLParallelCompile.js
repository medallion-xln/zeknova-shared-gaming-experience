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
//
// Item 4 follow-up: when several background links finish in the same frame, the
// backend's _completeCompile() runs for each of them in that frame, and its uniform
// block / location queries are synchronous GPU round trips (profiled at up to 24 ms
// each for Serephina's effect materials). Completions are now spread across frames
// with a small per-frame budget; a pipeline is simply drawn one frame later.

export const COMPLETE_BUDGET_MS = 4;

export function installWebGLParallelCompile(renderer, { search = globalThis.location?.search ?? '', now = () => performance.now(), defer = (fn) => requestAnimationFrame(fn), budgetMs = COMPLETE_BUDGET_MS } = {}) {
  const status = { installed: false, reason: null, asyncLinks: 0, deferredCompletes: 0 };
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
  // Budget synchronous completions per frame (window = one ~16 ms frame).
  const nativeComplete = backend._completeCompile;
  let windowStart = -Infinity, spent = 0;
  const completeCompile = typeof nativeComplete === 'function' ? function (renderObject, pipeline) {
    const t = now();
    if (t - windowStart > 12) { windowStart = t; spent = 0; }
    if (spent >= budgetMs) {
      // Bind the uniform blocks against the bindings this render object has now: by the
      // next frame it may have been disposed or rebuilt, and binding the program against
      // an empty list leaves its blocks unbound ("used but unbound uniform buffer").
      const bindings = renderObject.getBindings();
      status.deferredCompletes++;
      defer(() => completeCompile.call(this, { getBindings: () => bindings }, pipeline));
      return;
    }
    try { return nativeComplete.call(this, renderObject, pipeline); } finally { spent += now() - t; }
  } : null;
  if (completeCompile) backend._completeCompile = completeCompile;
  status.installed = true;
  status.uninstall = () => {
    if (pipelines.getForRender === getForRender) pipelines.getForRender = native;
    if (completeCompile && backend._completeCompile === completeCompile) backend._completeCompile = nativeComplete;
    status.installed = false;
  };
  return status;
}
