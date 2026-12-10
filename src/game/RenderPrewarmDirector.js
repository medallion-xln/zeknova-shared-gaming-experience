/**
 * Removes first-use stalls when a Guardian or enemy model enters the scene.
 *
 * Profiled on Apple M1 Pro / ANGLE-Metal (scripts/perf/boss-stall-profile.mjs):
 * the 150–200 ms Serephina animation-frame tasks were the main thread waiting
 * for ANGLE to finish compiling and linking the freshly cloned model's shader
 * programs (four 275–407 ms worker compiles started inside the frame), plus
 * ~20–37 ms computing a SkinnedMesh bounding box vertex-by-vertex through
 * applyBoneTransform the first time anyone measured the new model. Guardian
 * materials are cloned per encounter and disposed when it ends, so the
 * programs were released and the stall came back on every repeat; the cold
 * Mire Siren hitch (79 ms) is the same compile on first selection.
 *
 * Before each render this director looks for model roots that have not been
 * seen yet (the active Guardian's bossHqModel/hqModel and every enemy
 * hqModel). For each new root it:
 *   1. seeds rest-pose bounds on its skinned meshes (geometry bounds, shared by
 *      every clone of the asset), so Box3.setFromObject() stops re-skinning
 *      every vertex;
 *   2. (WebGL2 backend) hides the root and asks the renderer to compile its
 *      materials with compileAsync() against the live scene and camera, which
 *      links through KHR_parallel_shader_compile instead of blocking a frame;
 *   3. uploads its textures one per frame while hidden (initTexture);
 *   4. reveals the root when both finish, or after `maxHiddenMs` regardless.
 * Roots whose programs are already compiled are revealed on the next frame.
 * Gameplay state is untouched: only `visible` of the presentation root changes.
 *
 * Disable with ?prewarm=0.
 */
import { Sphere } from '../../assets/vendor/three.module.min.js';

const restBoxes = new WeakMap();

/** Give skinned meshes their geometry (bind-pose) bounds instead of per-vertex skinned bounds. */
export function seedRestBounds(root) {
  let seeded = 0;
  root?.traverse?.((part) => {
    if (!part.isSkinnedMesh || part.boundingBox || !part.geometry?.attributes?.position) return;
    const geometry = part.geometry;
    let box = restBoxes.get(geometry);
    if (!box) {
      if (!geometry.boundingBox) geometry.computeBoundingBox();
      box = geometry.boundingBox.clone();
      restBoxes.set(geometry, box);
    }
    part.boundingBox = box.clone();
    if (!part.boundingSphere && part.frustumCulled !== false) {
      // Generous margin: animated limbs may leave the bind pose; culling must not pop.
      part.boundingSphere = box.getBoundingSphere(new Sphere());
      part.boundingSphere.radius *= 1.5;
    }
    seeded++;
  });
  return seeded;
}

function textureList(material, into) {
  for (const value of Object.values(material)) if (value?.isTexture && value.image) into.add(value);
  if (material.uniforms) for (const u of Object.values(material.uniforms)) if (u?.value?.isTexture && u.value.image) into.add(u.value);
  return into;
}

function sceneOf(object) { let top = object; while (top.parent) top = top.parent; return top; }

export class RenderPrewarmDirector {
  constructor({ game, maxHiddenMs = 1500, now = () => performance.now() } = {}) {
    this.game = game; this.maxHiddenMs = maxHiddenMs; this.now = now;
    this.seen = new WeakSet(); this.pending = new Map(); this.textureQueue = [];
    this.stats = { roots: 0, compiled: 0, revealed: 0, timedOut: 0, texturesUploaded: 0, boundsSeeded: 0, longestHiddenMs: 0 };
  }

  install() {
    const renderer = this.game?.renderer;
    if (!renderer || this.nativeRender) return this;
    const native = renderer.render, director = this;
    this.nativeRender = native;
    renderer.render = function (scene, camera, ...rest) {
      try { director.beforeRender(scene, camera); } catch (error) { director.error = error; }
      return native.call(this, scene, camera, ...rest);
    };
    globalThis.ZekNovaRenderPrewarm = this;
    return this;
  }

  *roots() {
    const boss = this.game?.bossManager?.boss;
    if (boss) { const u = boss.userData ?? {}; const root = u.bossHqModel?.root ?? u.hqModel?.root; if (root) yield root; }
    for (const enemy of this.game?.enemies ?? []) { const root = enemy?.userData?.hqModel?.root; if (root) yield root; }
  }

  beforeRender(scene, camera) {
    if (!scene?.isScene || !camera) return;
    for (const root of this.roots()) if (!this.seen.has(root) && sceneOf(root) === scene) this.prepare(root, scene, camera);
    if (this.textureQueue.length) this.uploadNextTexture();
    if (this.pending.size) {
      const now = this.now();
      for (const [root, entry] of this.pending) {
        if (entry.compiled && entry.textures === 0) this.reveal(root, entry, false);
        else if (now - entry.at > this.maxHiddenMs) this.reveal(root, entry, true);
      }
    }
  }

  prepare(root, scene, camera) {
    this.seen.add(root);
    this.stats.roots++;
    this.stats.boundsSeeded += seedRestBounds(root);
    const renderer = this.game.renderer;
    // On the WebGPU backend compileAsync() builds every node material of the root
    // synchronously (10–24 ms each for Serephina, ~150 ms in one task), and the render
    // path rebuilds them under its own cache key anyway; there DeferredNodeBuild's
    // per-frame budget spreads the builds instead, so only bounds are seeded here.
    if (typeof renderer.compileAsync !== 'function' || renderer.backend?.isWebGPUBackend || root.visible === false) return;
    const textures = new Set();
    root.traverse((part) => { if (!part.material) return; for (const m of Array.isArray(part.material) ? part.material : [part.material]) textureList(m, textures); });
    const entry = { at: this.now(), compiled: false, textures: 0 };
    root.visible = false;
    this.pending.set(root, entry);
    if (typeof renderer.initTexture === 'function') {
      const properties = renderer.properties;
      for (const texture of textures) {
        if (properties?.get?.(texture)?.__webglTexture) continue; // already uploaded
        entry.textures++; this.textureQueue.push({ texture, entry });
      }
    }
    Promise.resolve().then(() => renderer.compileAsync(root, camera, scene))
      .catch((error) => { this.error = error; })
      .finally(() => { entry.compiled = true; this.stats.compiled++; });
  }

  uploadNextTexture() {
    const { texture, entry } = this.textureQueue.shift();
    try { this.game.renderer.initTexture(texture); this.stats.texturesUploaded++; } catch (error) { this.error = error; }
    entry.textures--;
  }

  reveal(root, entry, timedOut) {
    this.pending.delete(root);
    if (root.visible === false) root.visible = true;
    this.stats.revealed++;
    if (timedOut) this.stats.timedOut++;
    this.stats.longestHiddenMs = Math.max(this.stats.longestHiddenMs, Math.round(this.now() - entry.at));
  }

  dispose() {
    for (const [root, entry] of this.pending) this.reveal(root, entry, false);
    this.textureQueue.length = 0;
    if (this.nativeRender && this.game?.renderer) this.game.renderer.render = this.nativeRender;
    this.nativeRender = null;
    if (globalThis.ZekNovaRenderPrewarm === this) delete globalThis.ZekNovaRenderPrewarm;
  }
}
