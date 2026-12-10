// ZGE-29 D006: release destroyed bind groups from long-lived textures.
//
// Root cause (V8 sampling heap profiler, allocations still alive after GC across equivalent
// travel rotations): Bindings._update() records every bind group that samples a texture in
// textureData.bindGroups so a later texture dispose can invalidate them, but
// Bindings._destroyBindings() never removes a destroyed group from that Set. Shared textures
// (cached GLB actor textures, terrain, environment atlases) outlive the actors that use them, so
// every despawned enemy, resident or effect left its bind groups (bindings, uniform group objects
// and their arrays) reachable for the rest of the session — about 0.75 MB per six-world rotation.
// Present in the embedded three.js renderer (r185 common Bindings), for WebGPU and WebGL alike.
//
// The repair keeps the native destroy and afterwards removes each group that was actually deleted
// from the Sets of the textures it sampled (captured before release() clears the bindings).

export function installBindGroupRelease(renderer) {
  const bindings = renderer?._bindings;
  const status = { installed: false, reason: null, released: 0 };
  if (!bindings?._destroyBindings || !bindings.textures?.has) return { ...status, reason: 'renderer bindings unavailable' };
  if (bindings._destroyBindings.zkBindGroupRelease) return bindings._destroyBindings.zkBindGroupRelease;
  const native = bindings._destroyBindings;
  const destroy = function (groups) {
    const pending = [];
    for (const group of groups) {
      if (!this.has(group) || this.get(group).usedTimes !== 1) continue; // only groups this call will delete
      for (const binding of group.bindings ?? []) if (binding.isSampledTexture && binding.texture) pending.push(group, binding.texture);
    }
    const result = native.call(this, groups);
    for (let i = 0; i < pending.length; i += 2) {
      const group = pending[i], texture = pending[i + 1];
      if (this.has(group) || !this.textures.has(texture)) continue;
      if (this.textures.get(texture).bindGroups?.delete(group)) status.released++;
    }
    return result;
  };
  destroy.zkBindGroupRelease = status;
  bindings._destroyBindings = destroy;
  status.installed = true;
  status.uninstall = () => { if (bindings._destroyBindings === destroy) bindings._destroyBindings = native; status.installed = false; };
  return status;
}
