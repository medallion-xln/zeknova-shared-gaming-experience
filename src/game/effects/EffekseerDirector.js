const VENDOR = new URL("../../../assets/vendor/effekseer/", import.meta.url);
const EFFECTS = new URL("../../../assets/effects/effekseer/", import.meta.url);
const WEBGPU_COORDINATE_SYSTEM = 2001;
const INITIALIZATION_TIMEOUT_MS = 12000;
const MAX_QUEUE_AGE_MS = 180;
const MAX_PENDING = 12;
const CUES = Object.freeze({
  impact: { file: "impact.efk", scale: .52, speed: 1.5, duration: 520 },
  explosion: { file: "explosion.efk", scale: 1, speed: 1.2, duration: 1000 },
  guardian: { file: "guardian.efk", scale: .75, speed: 1.3, duration: 750 },
});
const now = () => performance.now();
let runtime;

function loadRuntime(doc, win) {
  runtime ??= new Promise((resolve, reject) => {
    const script = doc.createElement("script");
    const timeout = win.setTimeout(() => reject(new Error("Effekseer initialization timed out")), INITIALIZATION_TIMEOUT_MS);
    const finish = (error, api) => {
      win.clearTimeout(timeout);
      if (error) reject(error);
      else resolve(api);
    };
    script.src = new URL("effekseer.min.js", VENDOR).href;
    script.onload = () => {
      const api = win.effekseer;
      if (!api) return finish(new Error("Effekseer runtime did not load"));
      api.initRuntime(new URL("effekseer.wasm", VENDOR).href,
        () => finish(null, api), () => finish(new Error("Effekseer WebAssembly failed to initialize")));
    };
    script.onerror = () => finish(new Error("Effekseer script could not be loaded"));
    doc.head.append(script);
  });
  return runtime;
}

export function webGLProjection(target, camera) {
  target.set(camera.projectionMatrix.elements);
  if (camera.coordinateSystem === WEBGPU_COORDINATE_SYSTEM) {
    for (let column = 0; column < 16; column += 4) target[column + 2] = target[column + 2] * 2 - target[column + 3];
  }
  return target;
}

/** Plays world-space detail effects on a separate transparent canvas. */
export class EffekseerDirector {
  constructor({ game, documentRef = globalThis.document, windowRef = globalThis, runtimeLoader = loadRuntime } = {}) {
    this.game = game;
    this.document = documentRef;
    this.window = windowRef;
    this.runtimeLoader = runtimeLoader;
    this.state = "idle";
    this.pending = [];
    this.active = [];
    this.restores = [];
    this.resources = [];
    this.effects = {};
    this.played = { impact: 0, explosion: 0, guardian: 0 };
    this.projection = new Float32Array(16);
    this.view = new Float32Array(16);
  }

  install() {
    const game = this.game;
    const params = new URLSearchParams(this.window.location?.search);
    if (!this.document?.body || !game?.renderer?.domElement
      || this.document.documentElement?.dataset?.studioMode === "edit"
      || params.get("effekseer") === "0" || params.has("safe")
      || this.window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches) {
      this.state = "disabled";
      return this;
    }
    game.effekseer = this;
    this.after(game, "spawnImpactPulse", (point, color) => {
      const type = game.zkPicassoResolvedImpact;
      if (type === "boss_phase_threshold") this.play("guardian", point, { color, scale: 1.55 });
      else this.play("impact", point, { color, scale: type === "critical_hit" ? 1.4 : 1 });
    });
    this.after(game, "spawnWeaponExplosion", (point, color, radius = 6) => {
      this.play("explosion", point, { color, scale: radius / 5 });
    });
    const manager = game.bossManager;
    this.wrap(manager, "addTelegraph", (original, receiver, args) => {
      const [position, duration, patternId, onFire, options] = args;
      // Warm the native runtime during the existing danger preview.
      void this.prepare();
      const director = this;
      return original.call(receiver, position, duration, patternId, function (point) {
        const result = onFire?.call(this, point);
        director.play("guardian", point, { color: options?.color ?? manager.config?.color, scale: options?.radius });
        return result;
      }, options);
    });
    return this;
  }

  wrap(owner, name, around) {
    const original = owner?.[name];
    if (typeof original !== "function") return;
    const wrapper = function (...args) { return around(original, this, args); };
    owner[name] = wrapper;
    this.restores.push(() => {
      if (owner[name] === wrapper) owner[name] = original;
    });
  }

  after(owner, name, effect) {
    this.wrap(owner, name, (original, receiver, args) => {
      const result = original.apply(receiver, args);
      effect(...args);
      return result;
    });
  }

  prepare() {
    if (this.state !== "idle") return this.loading;
    this.state = "loading";
    this.loading = this.load().catch(error => this.fail(error)).finally(() => {
      this.loading = null;
      if (this.state !== "ready") this.releaseGraphics();
    });
    return this.loading;
  }

  async load() {
    const canvas = this.document.createElement("canvas");
    canvas.setAttribute("aria-hidden", "true");
    canvas.dataset.zeknovaEffekseer = "";
    Object.assign(canvas.style, { position: "fixed", zIndex: "2", pointerEvents: "none", display: "none" });
    const gl = canvas.getContext("webgl2", { alpha: true, premultipliedAlpha: true, antialias: false });
    if (!gl) throw new Error("Effekseer requires WebGL 2");
    this.canvas = canvas;
    this.gl = gl;
    const api = await this.runtimeLoader(this.document, this.window);
    if (this.state !== "loading") return;
    this.api = api;
    const context = api.createContext();
    if (!context) throw new Error("Effekseer did not create a graphics context");
    this.context = context;
    // Effekseer 1.80.8 resolves its GL pointer while uploading asynchronous
    // textures too. Keep it in place until this director releases the context.
    this.previousGl = this.window.gl;
    context.init(gl, { instanceMaxCount: 1250, squareMaxCount: 2400, enablePremultipliedAlpha: true });
    context.setRestorationOfStatesFlag(false);
    canvas.addEventListener("webglcontextlost", this.contextLost);
    // Wait for every native load before releasing the shared effect context.
    const settled = await Promise.allSettled(Object.entries(CUES).map(([kind, cue]) => new Promise((resolve, reject) => {
      const effect = context.loadEffect(new URL(cue.file, EFFECTS).href, 1,
        () => { this.effects[kind] = effect; resolve(); },
        (reason, url) => reject(new Error(`${reason}: ${url || cue.file}`)));
      this.resources.push(effect);
    })));
    if (this.state !== "loading") return;
    if (settled.some(result => result.status === "rejected")) {
      throw settled.find(result => result.status === "rejected").reason;
    }
    this.document.body.append(canvas);
    this.state = "ready";
    this.terrain = this.game.terrain;
    for (const cue of this.pending.splice(0)) {
      if (cue.terrain === this.terrain && now() - cue.createdAt < MAX_QUEUE_AGE_MS) this.emit(cue);
    }
  }

  contextLost = () => this.fail(new Error("Effekseer graphics context was lost"));

  fail(error) {
    if (this.state === "disposed") return;
    this.state = "fallback";
    this.error = error.message;
    this.pending.length = 0;
    if (this.canvas) this.canvas.style.display = "none";
    if (!this.loading) this.releaseGraphics();
  }

  play(kind, point, options = {}) {
    if (!Object.hasOwn(CUES, kind) || !point || ![point.x, point.y, point.z].every(Number.isFinite)
      || !["idle", "loading", "ready"].includes(this.state)) return false;
    const cue = { kind, position: { x: point.x, y: point.y, z: point.z }, options, createdAt: now(), terrain: this.game.terrain };
    if (this.state === "ready") return this.emit(cue);
    if (this.pending.length >= MAX_PENDING) this.pending.shift();
    this.pending.push(cue);
    void this.prepare();
    return false;
  }

  emit({ kind, position, options, createdAt, terrain }) {
    if (terrain !== this.terrain) return false;
    const camera = this.game.camera;
    const { x, y, z } = position;
    if (camera?.position && Math.hypot(x - camera.position.x, y - camera.position.y, z - camera.position.z) > 70) return false;
    const preset = CUES[kind];
    const budget = this.game.graphicsQuality === "low" ? 8 : 18;
    if (this.active.length >= budget) {
      const oldImpact = this.active.findIndex(track => track.kind === "impact");
      if (oldImpact < 0 || kind === "impact") return false;
      this.active.splice(oldImpact, 1)[0].handle.stop();
    }
    try {
      const handle = this.context.play(this.effects[kind], x, y, z);
      if (!handle?.exists) return false;
      const authoredScale = Number.isFinite(options.scale) ? Math.max(.25, Math.min(2.25, options.scale)) : 1;
      const scale = preset.scale * authoredScale;
      handle.setScale(scale, scale, scale);
      handle.setSpeed(preset.speed);
      if (Number.isInteger(options.color)) {
        const color = options.color;
        handle.setAllColor(150 + ((color >>> 16) & 255) * .41, 145 + ((color >>> 8) & 255) * .43, 145 + (color & 255) * .43, 235);
      }
      this.active.push({ kind, handle, expireAt: createdAt + preset.duration });
      this.played[kind] += 1;
      return true;
    } catch (error) {
      this.fail(error);
      return false;
    }
  }

  draw(time) {
    if (this.state !== "ready") return;
    const game = this.game;
    const source = game.renderer?.domElement;
    if (!source || game.disposed) { this.dispose(); return; }
    if (game.terrain !== this.terrain) {
      this.terrain = game.terrain;
      this.context.stopAll();
      this.active.length = 0;
    }
    const previous = this.frameAt ?? time - 16.67;
    this.frameAt = time;
    if (game.paused || !this.active.length) {
      this.canvas.style.display = "none";
      return;
    }
    try {
      const { gl, canvas, context } = this;
      const rect = source.parentElement?.getBoundingClientRect() ?? source.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      const resolution = Math.min(this.window.devicePixelRatio || 1, game.graphicsQuality === "low" ? .75 : 1.25);
      const width = Math.max(1, Math.round(rect.width * resolution));
      const height = Math.max(1, Math.round(rect.height * resolution));
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
      }
      Object.assign(canvas.style, {
        display: "block", left: `${rect.left}px`, top: `${rect.top}px`,
        width: `${rect.width}px`, height: `${rect.height}px`, transform: source.style.transform,
      });
      const camera = game.camera;
      if (!camera) return;
      this.view.set(camera.matrixWorldInverse.elements);
      context.setProjectionMatrix(webGLProjection(this.projection, camera));
      context.setCameraMatrix(this.view);
      gl.viewport(0, 0, width, height);
      gl.disable(gl.SCISSOR_TEST);
      gl.colorMask(true, true, true, true);
      gl.depthMask(true);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      const clock = now();
      for (let index = this.active.length - 1; index >= 0; index--) {
        const track = this.active[index];
        if (clock < track.expireAt && track.handle.exists) continue;
        if (track.handle.exists) track.handle.stop();
        this.active.splice(index, 1);
      }
      context.update(Math.min(3, Math.max(.25, (time - previous) * .06)));
      if (this.active.length) context.draw();
    } catch (error) {
      this.fail(error);
    }
  }

  snapshot() {
    return { state: this.state, active: this.active.length, played: { ...this.played }, error: this.error ?? null };
  }

  releaseGraphics() {
    if (this.context) {
      try {
        this.context.stopAll();
        for (const effect of this.resources) this.context.releaseEffect(effect);
        this.api.releaseContext(this.context);
      } catch { /* A graphics context may already be lost. */ }
      this.context = null;
    }
    this.resources.length = 0;
    this.active.length = 0;
    this.effects = {};
    this.canvas?.removeEventListener("webglcontextlost", this.contextLost);
    this.canvas?.remove();
    if (this.gl && this.window.gl === this.gl) {
      if (this.previousGl === undefined) delete this.window.gl;
      else this.window.gl = this.previousGl;
    }
    this.previousGl = undefined;
    this.gl?.getExtension("WEBGL_lose_context")?.loseContext();
    this.canvas = null;
    this.gl = null;
  }

  dispose() {
    this.state = "disposed";
    for (const restore of this.restores.splice(0).reverse()) restore();
    if (this.game?.effekseer === this) delete this.game.effekseer;
    this.pending.length = 0;
    if (this.loading) this.canvas?.remove();
    else this.releaseGraphics();
  }
}
