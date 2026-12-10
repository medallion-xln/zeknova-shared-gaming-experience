/**
 * Compiles what the command camera will show before the player first presses Tab.
 *
 * Command mode switches to an orthographic isometric camera above the player. From there
 * the renderer meets programs the field camera never needed: planet ecology LOD batches
 * that only the command camera's height selects (they are made on first use), distant
 * plants and settlement props, and orthographic variants of what both cameras see.
 *
 * After the world has streamed in, this asks the ecology for its unused LOD batches
 * (empty and hidden), collects the meshes inside the command camera's view at its widest
 * zoom (all LOD levels, and the hidden batches), keeps one mesh per material and vertex
 * layout that has not been warmed yet, and hands them to `renderer.compileAsync()` a few
 * at a time, at most ~4 ms per frame, from inside the scene's own render call, so the
 * programs are built for the render target the game draws into. WebGL programs then link
 * in parallel (KHR_parallel_shader_compile). It rescans while the world keeps changing
 * (staged environment, region changes) and does nothing in command mode or while paused.
 *
 * Nothing visible changes: the batch root borrows the meshes in a detached `children`
 * array, and hidden objects are visible only for the synchronous part of the compile.
 *
 * Not covered: the adaptive quality tier turns shadows off under load and back on when
 * frames recover, which often happens a few seconds into command mode; three then
 * rebuilds every shadow-receiving program. See docs/perf/frame-spikes.md.
 *
 * Disable with ?commandWarmup=0.
 */
import { Frustum, Group, Matrix4, Vector3 } from '../../assets/vendor/three.module.min.js';

export const COMMAND_OFFSET = Object.freeze([28, 42, 28]);

/** Program-relevant identity of a mesh: the same material on another vertex layout or kind of mesh compiles another program. */
export function warmKey(mesh, material) {
  const g = mesh.geometry, layout = Object.keys(g?.attributes ?? {}).sort().join(',');
  return [material.uuid, layout, g?.index ? 'x' : '', g?.morphAttributes && Object.keys(g.morphAttributes).length ? 'm' : '',
    mesh.isInstancedMesh ? 'I' : '', mesh.instanceColor ? 'ic' : '', mesh.isSkinnedMesh ? 'S' : '', mesh.isBatchedMesh ? 'B' : '',
    mesh.receiveShadow ? 'r' : ''].join('|');
}

function sceneOf(object) { let top = object; while (top.parent) top = top.parent; return top; }

export class CommandViewWarmup {
  constructor({ game, now = () => performance.now(), sliceMs = 4, batchSize = 4, rescanMs = 4000, maxScans = 40, firstScanMs = 1500 } = {}) {
    Object.assign(this, { game, now, sliceMs, batchSize, rescanMs, maxScans, firstScanMs });
    this.warmed = new Set(); this.queue = []; this.scans = 0; this.disposed = false;
    this.batch = new Group(); this.batch.matrixWorldAutoUpdate = false; this.batch.matrixAutoUpdate = false;
    this.stats = { scans: 0, queued: 0, compiled: 0, batches: 0, batchesPrepared: 0, lastScanMeshes: 0, longestSliceMs: 0, errors: 0, lastError: null };
  }

  install() {
    const renderer = this.game?.renderer;
    if (!renderer || this.native) return this;
    const native = renderer.render, warmup = this;
    this.native = native;
    this.render = function (scene, camera, ...rest) {
      if (warmup.queue.length && scene === warmup.game.scene) { try { warmup.slice(); } catch (error) { warmup.fail(error); } }
      return native.call(this, scene, camera, ...rest);
    };
    renderer.render = this.render;
    this.timer = setTimeout(() => this.scan(), this.firstScanMs);
    globalThis.ZekNovaCommandWarmup = this;
    return this;
  }

  ready() {
    const g = this.game;
    return !this.disposed && typeof g?.renderer?.compileAsync === 'function' && !!g.scene?.isScene && !!g.camera?.isCamera
      && !!g.player?.group && g.mode !== 'command' && !g.paused;
  }

  /** The command camera: the officer presentation's isometric camera at its widest zoom, or the classic command pose. */
  camera() {
    const g = this.game;
    if (typeof g.commandViewCamera === 'function') return g.commandViewCamera();
    const camera = g.camera.clone(), target = g.player.group.position, [x, y, z] = COMMAND_OFFSET;
    camera.position.copy(target).add(new Vector3(x, y, z));
    camera.lookAt(target);
    camera.updateMatrixWorld(true);
    return camera;
  }

  scan() {
    if (this.disposed) return;
    if (this.ready() && this.queue.length === 0) {
      try { this.stats.batchesPrepared += this.game.planetArt?.ecology?.prepareBatches?.() ?? 0; } catch (error) { this.fail(error); }
      const camera = this.camera();
      const frustum = new Frustum().setFromProjectionMatrix(new Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
      const fresh = new Map(); let meshes = 0;
      const consider = (mesh) => {
        if (!(mesh.isMesh || mesh.isPoints || mesh.isLine) || !mesh.material || !mesh.geometry) return;
        meshes++;
        const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        const keys = materials.map((m) => warmKey(mesh, m)).filter((k) => !this.warmed.has(k) && !fresh.has(k));
        if (!keys.length) return;
        if (mesh.frustumCulled !== false) {
          let inside = false;
          try { inside = frustum.intersectsObject(mesh); } catch { inside = true; }
          if (!inside) return;
        }
        for (const k of keys) fresh.set(k, mesh);
      };
      const walk = (object, hiddenByLod) => {
        if (!object.visible && !hiddenByLod && !object.userData?.warmWhenHidden) return;
        if (object.isLOD) { for (const level of object.levels ?? []) walk(level.object, true); consider(object); return; }
        consider(object);
        for (const child of object.children) walk(child, false);
      };
      walk(this.game.scene, false);
      this.stats.lastScanMeshes = meshes;
      for (const [key, mesh] of fresh) this.queue.push({ key, mesh, camera });
      this.stats.queued += fresh.size;
      this.stats.scans = ++this.scans;
    }
    clearTimeout(this.timer);
    if (!this.disposed && this.scans < this.maxScans) this.timer = setTimeout(() => this.scan(), this.rescanMs);
  }

  /** One frame's share of compiles; called just before the scene renders. */
  slice() {
    if (!this.ready()) return;
    const start = this.now(), renderer = this.game.renderer, scene = this.game.scene;
    while (this.queue.length && this.now() - start < this.sliceMs) {
      const items = this.queue.splice(0, this.batchSize).filter(({ mesh }) => sceneOf(mesh) === scene);
      if (!items.length) continue;
      const shown = [], counts = [];
      for (const { mesh } of items) {
        // Hidden LOD levels and empty ecology batches take part only in the synchronous compile pass.
        for (let o = mesh; o && o !== scene; o = o.parent) if (!o.visible) { o.visible = true; shown.push(o); }
        if (mesh.isInstancedMesh && mesh.count === 0) { mesh.count = 1; counts.push(mesh); }
      }
      this.batch.children = items.map(({ mesh }) => mesh);
      try {
        renderer.compileAsync(this.batch, items[0].camera, scene).catch((error) => this.fail(error));
        this.stats.compiled += items.length; this.stats.batches++;
      } catch (error) { this.fail(error); } finally {
        this.batch.children = [];
        for (const o of shown) o.visible = false;
        for (const mesh of counts) mesh.count = 0;
      }
      for (const { key } of items) this.warmed.add(key);
    }
    this.stats.longestSliceMs = Math.max(this.stats.longestSliceMs, Math.round(this.now() - start));
  }

  fail(error) { this.stats.errors++; this.stats.lastError = String(error?.message ?? error).slice(0, 200); }

  dispose() {
    this.disposed = true; clearTimeout(this.timer); this.queue.length = 0;
    if (this.native && this.game?.renderer?.render === this.render) this.game.renderer.render = this.native;
    if (globalThis.ZekNovaCommandWarmup === this) delete globalThis.ZekNovaCommandWarmup;
  }
}
