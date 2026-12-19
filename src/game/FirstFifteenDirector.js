import { biomeAt } from '../world/Biomes.js';
import { OPENING_STEPS, openingFacts, openingStepComplete, openingStorageKey } from './OpeningExperience.js';

const GUIDANCE = {
  move: ['Find your footing', 'Move with WASD. Turn with Left/Right or by holding right-click and dragging. Hold Shift to sprint.', 'Move 10 meters.'],
  harvest: ['Gather your first supplies', 'Approach a resource or tree and press E. Chopping trees earns the Colony Credits used in construction.', 'Harvest twice to get started.'],
  mine: ['Send your robot mining', 'Approach an iron formation and press E. Each completed formation supplies iron; your robot needs time to cool down.', 'Gather 8 iron for your Solar Grid.'],
  command: ['Plan your first outpost', 'Press Tab to open the construction matrix. Your field guide stays above the build controls.', 'Open command mode.'],
  build: ['Bring the lights online', 'Select Solar Grid, then place the green preview on clear, dry terrain. Gather more timber for credits if needed.', 'Build your first Solar Grid.'],
  connect: ['Connect fresh water', 'Place Water Works beside the river, within 30 meters of your Solar Grid. Blue and yellow utility lines show your network.', 'Connect Water Works to your power supply.'],
  ready: ['Your foothold is ready', 'Power and water are established. Invite a teammate to help expand, or begin patrol when you are ready for threats.', 'Training suppresses ambient attacks and hazards until you leave it.'],
};

export class FirstFifteenDirector {
  constructor({ game, storage = globalThis.localStorage } = {}) {
    this.game = game;
    this.storage = storage;
    this.key = openingStorageKey(game?.user);
    const training = game?.trainingCheckpoint;
    this.completedSteps = new Set(Array.isArray(training?.steps)
      ? training.steps.filter(step => step !== 'ready' && OPENING_STEPS.includes(step)) : []);
    this.done = false;
    this.stepIndex = 0;
  }

  isComplete() {
    if (this.game?.trainingCheckpoint?.complete) return true;
    try { return JSON.parse(this.storage?.getItem(this.key) || 'null')?.complete === true; }
    catch { return false; }
  }

  isProtected() { return this.installed === true && !this.done; }

  install() {
    if (!this.game || this.isComplete() || this.installed || Number(this.game.simulation?.phase ?? 1) > 1 || ['lieutenant', 'captain'].includes(this.game.user?.officerClass)) return null;
    this.installed = true;
    this.game._ffDistance = Math.max(this.game._ffDistance || 0, Math.min(10, Number(this.game.trainingCheckpoint?.distance) || 0));
    this.game.openingExperience = this;
    this.buildOverlay();
    this.timer = setInterval(() => this.tick(), 400);
    document.documentElement.dataset.zeknovaFirstFifteen = 'active-v2';
    document.documentElement.dataset.openingActive = 'true';
    this.tick();
    return this;
  }

  buildOverlay() {
    const el = document.createElement('aside');
    el.id = 'zeknova-first-fifteen';
    el.className = 'zeknova-first-fifteen';
    el.setAttribute('aria-label', 'Field training');
    el.innerHTML = `<div class="ff-card">
      <header><span>FIELD TRAINING</span><span data-ff-count></span></header>
      <div class="ff-progress" role="progressbar" aria-label="Training progress" aria-valuemin="0" aria-valuemax="7"><i data-ff-bar></i></div>
      <div aria-live="polite" aria-atomic="true"><h2 data-ff-title></h2><p data-ff-body></p></div>
      <p class="ff-hint" data-ff-hint></p>
      <p class="ff-safety">Ambient threats held · explore at your pace</p>
      <button type="button" data-ff-command hidden>Open construction · Tab</button>
      <button type="button" data-ff-patrol hidden>Begin patrol</button>
      <details><summary>Leave training early</summary><p>This ends protection from ambient threats and hazards.</p><button type="button" data-ff-dismiss>Skip training and begin patrol</button></details>
    </div>`;
    el.querySelector('[data-ff-command]').addEventListener('click', () => {
      if (this.game.mode !== 'command') document.getElementById('mode-button')?.click();
    });
    el.querySelector('[data-ff-patrol]').addEventListener('click', () => this.finish());
    el.querySelector('[data-ff-dismiss]').addEventListener('click', () => this.finish({ skipped: true }));
    document.body.append(el);
    this.overlay = el;
  }

  tick() {
    if (!this.installed || this.done || this.game.paused) return;
    const position = this.game.player?.group?.position ?? this.game.player?.position;
    if (position) {
      if (this.lastPosition) {
        const distance = Math.hypot(position.x - this.lastPosition.x, position.z - this.lastPosition.z);
        if (distance < 10) this.game._ffDistance = Number(this.game._ffDistance ?? 0) + distance;
      }
      this.lastPosition = { x: position.x, z: position.z };
    }
    const facts = openingFacts(this.game);
    for (const step of OPENING_STEPS) if (openingStepComplete(step, facts)) this.completedSteps.add(step);
    this.stepIndex = OPENING_STEPS.findIndex(step => !this.completedSteps.has(step));
    this.game.trainingCheckpoint = {
      steps: [...this.completedSteps], distance: Math.min(10, facts.distance), complete: false,
    };
    this.render(facts);
  }

  render(facts = openingFacts(this.game)) {
    if (!this.overlay) return;
    const step = OPENING_STEPS[this.stepIndex] ?? 'ready';
    const [title, body, hint] = GUIDANCE[step];
    const signature = `${step}:${facts.harvested}:${facts.iron}:${facts.credits}:${Math.floor(facts.distance)}:${this.game.mode}`;
    if (signature === this.signature) return;
    this.signature = signature;
    this.overlay.querySelector('[data-ff-title]').textContent = title;
    this.overlay.querySelector('[data-ff-body]').textContent = body;
    this.overlay.querySelector('[data-ff-hint]').textContent = step === 'mine'
      ? `Iron ${Math.min(facts.iron, 8)}/8 · Colony Credits ${facts.credits}/12`
      : step === 'harvest' ? `${Math.min(2, facts.harvested)}/2 gathered · Press E beside a tree or resource.`
      : step === 'build' && facts.credits < 12 ? `Chop trees for ${Math.ceil(12 - facts.credits)} more Colony Credits.`
      : step === 'move' ? `${Math.min(10, Math.floor(facts.distance))}/10 meters · ${biomeAt(this.game.player?.group?.position?.x ?? 0).name}` : hint;
    this.overlay.querySelector('[data-ff-count]').textContent = `${this.stepIndex + 1} / ${OPENING_STEPS.length}`;
    this.overlay.querySelector('[data-ff-bar]').style.width = `${this.stepIndex / OPENING_STEPS.length * 100}%`;
    this.overlay.querySelector('[role="progressbar"]').setAttribute('aria-valuenow', String(this.stepIndex));
    this.overlay.querySelector('[data-ff-command]').hidden = !['command', 'build', 'connect'].includes(step) || this.game.mode === 'command';
    this.overlay.querySelector('[data-ff-patrol]').hidden = step !== 'ready';
    this.overlay.dataset.step = step;
  }

  finish({ skipped = false } = {}) {
    this.done = true;
    this.game.trainingCheckpoint = {complete:true, skipped};
    if (this.game.campaignId) this.game.save?.();
    try { this.storage?.setItem(this.key, JSON.stringify({ complete: true, skipped, at: Date.now() })); } catch {}
    this.teardown();
    document.documentElement.dataset.zeknovaFirstFifteen = skipped ? 'skipped-v2' : 'complete-v2';
    this.game.enemyTimer = 0;
    this.game.enemySpawnDelay = Math.max(14, Number(this.game.enemySpawnDelay ?? 14));
    this.game.ui?.showToast?.('Patrol begins', 'Training complete. Watch for marked threats and keep your new outpost supplied.', 'success');
    window.dispatchEvent(new CustomEvent('zeknova:training-complete', { detail: { skipped } }));
  }

  dismiss() { this.finish({ skipped: true }); }

  teardown() {
    this.installed = false;
    clearInterval(this.timer);
    this.timer = null;
    this.overlay?.remove();
    this.overlay = null;
    if (this.game?.openingExperience === this) delete this.game.openingExperience;
    delete document.documentElement.dataset.openingActive;
  }
}
