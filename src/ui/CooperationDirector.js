const SIGNALS = Object.freeze({ rally: 'Rally here', supplies: 'Need supplies', build: 'Build here', defend: 'Defend here' });
const STEPS = Object.freeze({ power: 'Solar Grid', water: 'Connected water', relay: 'Communications', defense: 'Powered defense' });

/** Team coordination rides the existing heartbeat; no additional polling/writers. */
export class CooperationDirector {
  constructor({ game, now = Date.now } = {}) { this.game = game; this.now = now; this.pendingSignal = null; this.signals = []; }
  install() {
    const host = document.getElementById('multiplayer-status');
    if (!host || this.root) return this;
    this.root = document.createElement('details');
    this.root.className = 'zk-cooperation';
    this.root.innerHTML = `<summary>TEAM OBJECTIVE <span data-progress>First outpost</span></summary>
      <p>Establish power, fresh water, communications, and defense together.</p><ul data-steps></ul>
      <div class="zk-team-signals" aria-label="Send a team location signal"></div>
      <p data-feedback role="status"></p><div data-signals></div>`;
    for (const [kind, label] of Object.entries(SIGNALS)) {
      const button = document.createElement('button'); button.type = 'button'; button.textContent = label;
      button.addEventListener('click', () => this.signal(kind));
      this.root.querySelector('.zk-team-signals').append(button);
    }
    host.after(this.root);
    globalThis.ZekNovaCooperation = this;
    this.paint();
    return this;
  }
  signal(kind) {
    if (!SIGNALS[kind]) return false;
    if (this.pendingSignal || this.now() < (this.cooldownUntil ?? 0)) {
      this.root.querySelector('[data-feedback]').textContent = this.pendingSignal ? 'Sending your signal…' : 'Wait a moment before sending another signal.';
      return false;
    }
    const position = this.game.player?.group?.position;
    if (!position) return false;
    this.pendingSignal = { id: crypto.randomUUID(), kind, x: position.x, z: position.z };
    this.root.querySelector('[data-feedback]').textContent = 'Sending your location to the team…';
    return true;
  }
  receive(state) {
    if (!state || !this.root) return;
    if (state.ack === this.pendingSignal?.id) {
      this.pendingSignal = null; this.cooldownUntil = this.now() + 5000;
      this.root.querySelector('[data-feedback]').textContent = 'Team signal delivered.';
    } else if (state.reason && this.pendingSignal) {
      this.pendingSignal = null; this.cooldownUntil = this.now() + 5000;
      this.root.querySelector('[data-feedback]').textContent = state.reason === 'signal-cooldown' ? 'Wait a moment before sending another signal.' : 'That signal could not be delivered.';
    }
    this.signals = (state.signals ?? []).filter(signal => signal.expiresAt * 1000 > this.now());
    const wasComplete = this.objective?.complete;
    this.objective = state.objective;
    if (this.objective?.complete && !wasComplete) this.game.ui?.showToast?.('First outpost online', 'Your team has connected power, water, communications and defense.', 'success');
    this.paint();
  }
  paint() {
    const signature = JSON.stringify({ objective: this.objective, signals: this.signals });
    if (signature === this.signature) return;
    this.signature = signature;
    const steps = this.objective?.steps ?? {};
    this.root.querySelector('[data-progress]').textContent = this.objective?.complete ? 'Outpost online ✓' : `${Object.values(steps).filter(Boolean).length}/4 online`;
    const list = this.root.querySelector('[data-steps]'); list.replaceChildren();
    for (const [key, label] of Object.entries(STEPS)) {
      const row = document.createElement('li'); row.textContent = `${steps[key] ? '✓' : '○'} ${label}`; row.dataset.complete = String(Boolean(steps[key])); list.append(row);
    }
    const host = this.root.querySelector('[data-signals]'); host.replaceChildren();
    for (const signal of this.signals) {
      if (!SIGNALS[signal.kind]) continue;
      const button = document.createElement('button'); button.type = 'button';
      button.textContent = `${signal.displayName}: ${SIGNALS[signal.kind]}`;
      button.addEventListener('click', () => {
        if (signal.expiresAt * 1000 <= this.now()) { this.root.querySelector('[data-feedback]').textContent = 'That team signal has expired.'; return; }
        const guided = globalThis.ZekNovaMissionClarity?.setGuide?.({ x: signal.x, z: signal.z, label: `${signal.displayName} · ${SIGNALS[signal.kind]}` });
        this.root.querySelector('[data-feedback]').textContent = guided ? 'Team location marked on your map.' : 'Navigation is unavailable. Try again after the world finishes loading.';
      });
      host.append(button);
    }
  }
  dispose() { this.root?.remove(); this.root = null; this.pendingSignal = null; if (globalThis.ZekNovaCooperation === this) delete globalThis.ZekNovaCooperation; }
}
