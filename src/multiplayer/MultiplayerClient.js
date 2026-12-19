export class MultiplayerClient {
  /**
   * @param {object} [options]
   * @param {string} [options.endpoint]
   * @param {string} [options.streamEndpoint]
   * @param {RequestCredentials} [options.credentials]
   * @param {typeof globalThis.fetch} [options.fetchImpl]
   * @param {((url: string, init?: EventSourceInit) => EventSource) | null} [options.eventSourceFactory]
   * @param {() => number} [options.now]
   * @param {() => number} [options.random]
   */
  constructor({
    endpoint = "./api/multiplayer.php",
    streamEndpoint = "./api/multiplayer-stream.php",
    credentials = "include",
    fetchImpl = globalThis.fetch,
    eventSourceFactory = null,
    now = Date.now,
    random = Math.random,
  } = {}) {
    this.endpoint = endpoint;
    this.streamEndpoint = streamEndpoint;
    this.credentials = credentials;
    this.fetchImpl = fetchImpl;
    this.eventSourceFactory = eventSourceFactory ?? (
      typeof globalThis.EventSource === "function"
        ? (url, init) => new globalThis.EventSource(url, init)
        : null
    );
    this.now = now;
    this.random = random;
    this.state = "offline";
    this.failures = 0;
    this.retryAt = 0;
    this.terminal = false;
    /** @type {EventSource | null} */
    this.stream = null;
    /** @type {(() => void) | null} */
    this._closeStream = null;
  }

  status() {
    return Object.freeze({
      state: this.state,
      failures: this.failures,
      retryAt: this.retryAt,
      terminal: this.terminal,
      streaming: this.stream !== null,
    });
  }

  /**
   * @param {any} payload
   * @param {{ signal?: AbortSignal }} [options]
   */
  async sync(payload, { signal } = {}) {
    if (this.terminal) return { skipped: true, reason: "session-expired" };
    if (this.now() < this.retryAt) return { skipped: true, reason: "backoff", retryAt: this.retryAt };
    if (globalThis.navigator && navigator.onLine === false) {
      this.state = "offline";
      this.scheduleRetry();
      return { skipped: true, reason: "browser-offline", retryAt: this.retryAt };
    }
    try {
      const response = await this.fetchImpl(this.endpoint, {
        method: "POST",
        credentials: this.credentials,
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify(payload),
        signal,
      });
      if (response.status === 401 || response.status === 403) {
        this.state = "session-expired";
        this.terminal = true;
        this.unsubscribe();
        return { skipped: true, reason: "session-expired", status: response.status };
      }
      if (!response.ok) throw new Error(`Multiplayer sync failed (${response.status})`);
      this.state = "online";
      this.failures = 0;
      this.retryAt = 0;
      return response.json();
    } catch (error) {
      if (signal?.aborted) throw error;
      this.state = "recovering";
      this.scheduleRetry();
      return {
        skipped: true,
        reason: "network-error",
        retryAt: this.retryAt,
        error: error instanceof Error ? error.message : String(error),
      };
    }
  }

  /**
   * Opens a real-time Server-Sent Events push stream for room updates, falling back
   * gracefully when EventSource is unavailable or the session is expired.
   * @param {object} options
   * @param {string} options.teamCode
   * @param {string} [options.campaignId]
   * @param {number} [options.sinceRevision]
   * @param {(data: any) => void} [options.onUpdate]
   * @param {(event: any) => void} [options.onError]
   */
  subscribe({ teamCode, campaignId = "initial", sinceRevision = 0, onUpdate = () => {}, onError = () => {} }) {
    if (this.terminal) return { active: false, reason: "session-expired", close() {} };
    if (typeof this.eventSourceFactory !== "function") {
      return { active: false, reason: "unsupported", close() {} };
    }
    this.unsubscribe();
    const qs = new URLSearchParams({
      teamCode: String(teamCode ?? ""),
      campaignId: String(campaignId ?? "initial"),
      since: String(Math.max(0, Math.floor(Number(sinceRevision) || 0))),
    });
    const url = `${this.streamEndpoint}?${qs.toString()}`;
    const withCredentials = this.credentials === "include" || this.credentials === "same-origin";
    const source = this.eventSourceFactory(url, { withCredentials });
    this.stream = source;

    const handleRoom = (/** @type {any} */ event) => {
      if (this.stream !== source) return;
      try {
        const data = JSON.parse(String(event?.data ?? "{}"));
        this.state = "online";
        this.failures = 0;
        this.retryAt = 0;
        onUpdate(data);
      } catch (error) {
        onError(error);
      }
    };
    const handleError = (/** @type {any} */ event) => {
      if (this.stream !== source) return;
      this.state = "recovering";
      onError(event);
    };
    source.addEventListener("room", handleRoom);
    source.addEventListener("error", handleError);

    const close = () => {
      if (this.stream === source) this.stream = null;
      source.removeEventListener?.("room", handleRoom);
      source.removeEventListener?.("error", handleError);
      source.close?.();
    };
    this._closeStream = close;
    return { active: true, close };
  }

  unsubscribe() {
    if (this._closeStream) {
      const close = this._closeStream;
      this._closeStream = null;
      close();
    } else if (this.stream) {
      const source = this.stream;
      this.stream = null;
      source.close?.();
    }
  }

  scheduleRetry() {
    this.failures = Math.min(this.failures + 1, 8);
    this.retryAt = this.now() + Math.min(30_000, 600 * (2 ** this.failures)) + Math.floor(this.random() * 250);
  }

  resumeAfterAuthentication() {
    this.state = "offline";
    this.failures = 0;
    this.retryAt = 0;
    this.terminal = false;
  }
}
