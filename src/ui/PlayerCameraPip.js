const STORAGE_KEY = "zeknova.playerCam.v1";

/**
 * Optional circular webcam thumbnail anchored at the bottom-right of the game
 * viewport. Disabled by default until enabled from the Pause Menu (or persisted
 * preference), and stops all media tracks cleanly on disable or disposal.
 */
export class PlayerCameraPip {
  /**
   * @param {object} [options]
   * @param {Document | null} [options.doc]
   * @param {Storage | null} [options.storage]
   * @param {MediaDevices | null} [options.mediaDevices]
   */
  constructor({
    doc = globalThis.document ?? null,
    storage = (() => { try { return globalThis.localStorage ?? null; } catch { return null; } })(),
    mediaDevices = globalThis.navigator?.mediaDevices ?? null,
  } = {}) {
    this.doc = doc;
    this.storage = storage;
    this.mediaDevices = mediaDevices;
    this.enabled = false;
    this.status = "off";
    this.lastError = null;
    /** @type {MediaStream | null} */
    this.stream = null;
    /** @type {HTMLElement | null} */
    this.container = null;
    /** @type {HTMLVideoElement | null} */
    this.video = null;
    /** @type {Set<() => void>} */
    this.listeners = new Set();
  }

  readStoredPreference() {
    try {
      return this.storage?.getItem?.(STORAGE_KEY) === "1";
    } catch {
      return false;
    }
  }

  writeStoredPreference(enabled) {
    try {
      this.storage?.setItem?.(STORAGE_KEY, enabled ? "1" : "0");
    } catch {}
  }

  onChange(fn) {
    if (typeof fn !== "function") return () => {};
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  _notify() {
    for (const fn of this.listeners) {
      try { fn(); } catch {}
    }
  }

  mount(host = this.doc?.getElementById?.("game-shell") ?? this.doc?.body ?? null) {
    if (!this.doc || !host || this.container) return this.container;
    const wrap = this.doc.createElement("aside");
    wrap.id = "zk-player-cam";
    wrap.className = "zk-player-cam";
    wrap.setAttribute("aria-label", "Player camera");
    wrap.hidden = true;

    const video = this.doc.createElement("video");
    video.autoplay = true;
    video.muted = true;
    video.playsInline = true;
    video.setAttribute("playsinline", "");
    video.setAttribute("muted", "");

    const badge = this.doc.createElement("span");
    badge.className = "zk-player-cam-badge";
    badge.textContent = "CAM";

    wrap.append(video, badge);
    host.append(wrap);
    this.container = wrap;
    this.video = video;

    if (this.readStoredPreference()) {
      void this.enable({ persist: false });
    }
    return wrap;
  }

  async enable({ persist = true } = {}) {
    if (persist) this.writeStoredPreference(true);
    this.enabled = true;
    this.lastError = null;
    if (!this.mediaDevices || typeof this.mediaDevices.getUserMedia !== "function") {
      this.status = "unavailable";
      this.lastError = "Camera API unavailable in this browser.";
      if (this.container) this.container.hidden = true;
      this._notify();
      return false;
    }
    if (this.stream) {
      this.status = "live";
      if (this.container) this.container.hidden = false;
      this._notify();
      return true;
    }
    this.status = "starting";
    this._notify();
    try {
      const stream = await this.mediaDevices.getUserMedia({
        video: { facingMode: "user", width: { ideal: 320 }, height: { ideal: 320 } },
        audio: false,
      });
      if (!this.enabled) {
        for (const track of stream.getTracks?.() ?? []) track.stop?.();
        return false;
      }
      this.stream = stream;
      if (this.video) {
        this.video.srcObject = stream;
        void this.video.play?.().catch(() => {});
      }
      if (this.container) this.container.hidden = false;
      this.status = "live";
      this._notify();
      return true;
    } catch (error) {
      this.status = "error";
      this.lastError = error instanceof Error ? error.message : "Camera permission denied.";
      if (this.container) this.container.hidden = true;
      this._notify();
      return false;
    }
  }

  disable({ persist = true } = {}) {
    if (persist) this.writeStoredPreference(false);
    this.enabled = false;
    this.status = "off";
    this.lastError = null;
    if (this.stream) {
      for (const track of this.stream.getTracks?.() ?? []) {
        try { track.stop?.(); } catch {}
      }
      this.stream = null;
    }
    if (this.video) {
      this.video.srcObject = null;
    }
    if (this.container) {
      this.container.hidden = true;
    }
    this._notify();
  }

  async toggle() {
    if (this.enabled) {
      this.disable();
      return false;
    }
    return this.enable();
  }

  snapshot() {
    return Object.freeze({
      enabled: this.enabled,
      status: this.status,
      lastError: this.lastError,
      visible: Boolean(this.container && !this.container.hidden),
    });
  }

  dispose() {
    this.disable({ persist: false });
    this.container?.remove?.();
    this.container = null;
    this.video = null;
    this.listeners.clear();
  }
}
