/**
 * Releases vertex array objects with the geometry they were built for.
 *
 * three.js r185's WebGL backend (the WebGPURenderer fallback the game runs on
 * when WebGPU is unavailable or `?webgl=1` is set) caches one VAO per
 * combination of buffer attributes in `backend.vaoCache`, keyed ":id:id:…",
 * and never removes an entry. `destroyAttribute` deletes the attribute's
 * WebGLBuffer, but a VAO that references a buffer keeps it alive in the
 * driver, so every disposed geometry left a VAO, its JS wrapper, and the GPU
 * storage behind it. Over a long session of world visits and Guardian fights
 * that is a steady climb (heap snapshots: +985 WebGLVertexArrayObject and
 * +2,831 WebGLBuffer wrappers between minute 3 and 14 of a soak).
 *
 * This indexes each cached VAO by the attribute ids in its key and deletes
 * the VAOs that name an attribute when the backend destroys it.
 * Kill switch: `?vaoCache=keep`.
 */
export function installWebGLVaoCacheRelease(renderer, { search = globalThis.location?.search ?? '' } = {}) {
  const backend = renderer?.backend;
  const status = { installed: false, reason: null, released: 0, uninstall() {} };
  if (new URLSearchParams(search).get('vaoCache') === 'keep') { status.reason = 'disabled by ?vaoCache=keep'; return status; }
  if (!backend?.isWebGLBackend || typeof backend.destroyAttribute !== 'function' || !backend.vaoCache) {
    status.reason = 'not a WebGL backend with a VAO cache';
    return status;
  }

  const byAttribute = new Map(); // attribute id → Set of cache keys
  const index = (key) => {
    for (const id of String(key).split(':')) {
      if (!id) continue;
      let keys = byAttribute.get(id);
      if (!keys) byAttribute.set(id, keys = new Set());
      keys.add(key);
    }
  };
  const original = backend.vaoCache;
  const target = Object.create(null);
  for (const key of Object.keys(original)) { target[key] = original[key]; index(key); }
  backend.vaoCache = new Proxy(target, {
    set(cache, key, value) { cache[key] = value; index(key); return true; },
  });

  const destroyAttribute = backend.destroyAttribute;
  backend.destroyAttribute = function releaseVaos(attribute) {
    const id = backend.get?.(attribute)?.id;
    const keys = id === undefined ? null : byAttribute.get(String(id));
    if (keys) {
      byAttribute.delete(String(id));
      for (const key of keys) {
        const vao = target[key];
        if (vao === undefined) continue;
        delete target[key];
        for (const other of String(key).split(':')) if (other && other !== String(id)) byAttribute.get(other)?.delete(key);
        if (backend.state?.currentVAO === vao) backend.state.resetVertexState?.();
        try { backend.gl?.deleteVertexArray(vao); } catch { /* a lost context has already released it */ }
        status.released += 1;
      }
    }
    return destroyAttribute.call(this, attribute);
  };

  status.installed = true;
  status.cached = () => Object.keys(target).length;
  status.uninstall = () => {
    backend.destroyAttribute = destroyAttribute;
    backend.vaoCache = target;
    status.installed = false;
  };
  return status;
}
