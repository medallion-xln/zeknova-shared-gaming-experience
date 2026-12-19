const DEFAULT_MAX_ERRORS = 50;

function detectRendererBackend(game) {
  const renderer = game?.renderer;
  if (!renderer) return "unknown";
  const ctorName = String(renderer.constructor?.name ?? "").toLowerCase();
  if (renderer.backend?.isWebGPUBackend || ctorName.includes("webgpu")) return "webgpu";
  if (renderer.backend?.isWebGLBackend || ctorName.includes("webgl")) return "webgl2";
  if (renderer.isWebGLRenderer) return "webgl2";
  return "unknown";
}

function summarizeError(value) {
  if (value instanceof Error) return `${value.name}: ${value.message}`.slice(0, 300);
  if (typeof value === "string") return value.slice(0, 300);
  try {
    return JSON.stringify(value).slice(0, 300);
  } catch {
    return String(value).slice(0, 300);
  }
}

export class RuntimeTelemetry {
  constructor({ game = null, target = globalThis.window ?? null, maxErrors = DEFAULT_MAX_ERRORS, now = () => Date.now() } = {}) {
    this.game = game;
    this.target = target;
    this.maxErrors = Math.max(1, maxErrors);
    this.now = now;
    this.errors = [];
    this.startupMs = null;
    this.extensionIds = [];
    this.disposed = false;
    this.onError = (event) => this.recordError("error", event?.error ?? event?.message ?? "Unknown error");
    this.onRejection = (event) => this.recordError("unhandledrejection", event?.reason ?? "Unhandled rejection");
  }

  install() {
    if (this.disposed) return this;
    this.target?.addEventListener?.("error", this.onError);
    this.target?.addEventListener?.("unhandledrejection", this.onRejection);
    return this;
  }

  setExtensions(ids) {
    this.extensionIds = Array.isArray(ids) ? [...ids] : [];
  }

  recordStartup(elapsedMs) {
    const value = Number(elapsedMs);
    if (Number.isFinite(value) && value >= 0) this.startupMs = Math.round(value * 100) / 100;
  }

  recordError(kind, detail) {
    if (this.disposed) return;
    this.errors.push({
      kind: String(kind || "error"),
      message: summarizeError(detail),
      at: this.now(),
    });
    if (this.errors.length > this.maxErrors) {
      this.errors.splice(0, this.errors.length - this.maxErrors);
    }
  }

  snapshot() {
    return Object.freeze({
      renderer: detectRendererBackend(this.game),
      startupMs: this.startupMs,
      extensionCount: this.extensionIds.length,
      extensions: Object.freeze([...this.extensionIds]),
      errorCount: this.errors.length,
      errors: Object.freeze(this.errors.map((entry) => Object.freeze({ ...entry }))),
      disposed: this.disposed,
    });
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    this.target?.removeEventListener?.("error", this.onError);
    this.target?.removeEventListener?.("unhandledrejection", this.onRejection);
  }
}
