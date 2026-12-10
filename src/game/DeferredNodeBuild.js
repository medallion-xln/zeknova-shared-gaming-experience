// Item 4 (frame spikes): stop new TSL node materials from being built all in one frame.
//
// Profiled on Apple M1 Pro (scripts/perf/boss-stall-profile.mjs, CPU samples + trace):
// after ZGE-29 D005 moved WebGL program *linking* off the frame, the remaining
// 130–190 ms Serephina frames were the renderer generating shader code for ~30 new
// render objects at once (NodeBuilder build/generate for the Guardian's projectile,
// ring and wall effects) inside Renderer._renderObjectDirect.
//
// Two strategies:
//  - "budget" (default, both backends): see below.
//  - "async" (opt-in, ?nodeBuild=async, WebGL2 only): three.js r185 ships NodeManager.getForRenderDeferred(),
//    which queues one async build at a time (NodeBuilder.buildAsync yields after every
//    shader stage) and returns null until it is ready. The render loop never calls it;
//    we do, and skip drawing an object whose state is still being built.
//  - "budget": on WebGPU the deferred path produced "writeBuffer: parameter 1 is
//    not of type 'GPUBuffer'" in the Serephina fight, so there the build stays
//    synchronous, but at most `budgetMs` of cold builds run per frame; further objects
//    with no cached node state are skipped until a later frame. A skipped object has
//    had nothing initialised, exactly like an object whose pipeline is not ready yet.
// In both cases objects with cached node state are untouched, and a new effect simply
// appears 1–3 frames later.
//
// Kill switch: ?nodeBuild=sync.
export function installDeferredNodeBuild(renderer, { search = globalThis.location?.search ?? '', now = () => performance.now(), budgetMs = 6 } = {}) {
  const status = { installed: false, mode: null, reason: null, deferred: 0, skippedDraws: 0, slowBuilds: [] };
  if (new URLSearchParams(search).get('nodeBuild') === 'sync') return { ...status, reason: 'disabled by ?nodeBuild=sync' };
  const nodes = renderer?._nodes, objects = renderer?._objects, native = renderer?._renderObjectDirect;
  if (typeof objects?.get !== 'function' || typeof native !== 'function' || !nodes) return { ...status, reason: 'renderer internals unavailable' };
  if (native.zkDeferredNodeBuild) return native.zkDeferredNodeBuild;
  const webgpu = !!renderer.backend?.isWebGPUBackend;
  // 'async' is opt-in (?nodeBuild=async): its queued builds can outlive the render object
  // they were queued for, and long soaks then logged "used but unbound uniform buffer".
  const wantAsync = new URLSearchParams(search).get('nodeBuild') === 'async';
  const mode = wantAsync && !webgpu && typeof nodes.getForRenderDeferred === 'function' ? 'async'
    : (typeof nodes.getForRenderCacheKey === 'function' && nodes.nodeBuilderCache instanceof Map ? 'budget' : null);
  if (!mode) return { ...status, reason: 'renderer has no node build hooks' };
  const own = Object.prototype.hasOwnProperty.call(renderer, '_renderObjectDirect');
  const pending = new WeakSet();
  let windowStart = -Infinity, spent = 0;
  const skip = (renderObject) => { if (!pending.has(renderObject)) { pending.add(renderObject); status.deferred++; } status.skippedDraws++; };
  const renderObjectDirect = function (object, material, scene, camera, lightsNode, group, clippingContext, passId) {
    if (this._currentRenderBundle != null) return native.call(this, object, material, scene, camera, lightsNode, group, clippingContext, passId);
    const renderObject = this._objects.get(object, material, scene, camera, lightsNode, this._currentRenderContext, clippingContext, passId);
    if (mode === 'async') {
      if (this._nodes.getForRenderDeferred(renderObject) === null) return skip(renderObject);
      return native.call(this, object, material, scene, camera, lightsNode, group, clippingContext, passId);
    }
    const data = this._nodes.get(renderObject);
    const cold = data.nodeBuilderState === undefined && !this._nodes.nodeBuilderCache.has(this._nodes.getForRenderCacheKey(renderObject));
    if (!cold) return native.call(this, object, material, scene, camera, lightsNode, group, clippingContext, passId);
    const t = now();
    if (t - windowStart > 12) { windowStart = t; spent = 0; }
    if (spent >= budgetMs) return skip(renderObject);
    try { return native.call(this, object, material, scene, camera, lightsNode, group, clippingContext, passId); } finally {
      const ms = now() - t; spent += ms;
      if (ms > 5 && status.slowBuilds.length < 40) status.slowBuilds.push({ ms: Math.round(ms), material: `${material?.type ?? '?'}:${material?.name ?? ''}`, object: object?.name ?? object?.type ?? '?' });
    }
  };
  renderObjectDirect.zkDeferredNodeBuild = status;
  renderer._renderObjectDirect = renderObjectDirect;
  status.installed = true; status.mode = mode;
  status.uninstall = () => { if (renderer._renderObjectDirect === renderObjectDirect) { if (own) renderer._renderObjectDirect = native; else delete renderer._renderObjectDirect; } status.installed = false; };
  return status;
}
