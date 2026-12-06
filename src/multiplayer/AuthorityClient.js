export const AUTHORITY_PROTOCOL = 'zeknova.authority.v1';
const clone = value => structuredClone(value);

/** Replica commits only whole, contiguous updates for its joined epoch. */
export class AuthorityReplica {
  constructor() { this.version = -1; this.worldId = null; this.epoch = null; this.state = null; this.layout = null; this.needsSnapshot = false; }
  apply(message, { joining = false } = {}) {
    if (message.protocol !== AUTHORITY_PROTOCOL || !Number.isInteger(message.version) || message.version < 0) throw new Error('Invalid authority envelope');
    if (!joining && (message.worldId !== this.worldId || message.epoch !== this.epoch)) { this.needsSnapshot = true; return false; }
    if (!joining && (message.version < this.version || (message.version === this.version && !(this.needsSnapshot && message.kind === 'snapshot')))) return false;
    let next;
    if (message.kind === 'snapshot') {
      if (!message.state?.players || !message.state?.objective || !message.layout) throw new Error('Invalid snapshot');
      next = clone(message.state);
    } else if (message.kind === 'delta') {
      if (!this.state || message.fromVersion !== this.version || !Array.isArray(message.updates)) { this.needsSnapshot = true; return false; }
      next = clone(this.state);
      let version = this.version;
      for (const update of message.updates) {
        if (update.version !== ++version || !update.players || !update.objective) { this.needsSnapshot = true; return false; }
        Object.assign(next.players, clone(update.players)); next.objective = clone(update.objective);
      }
      if (version !== message.version) { this.needsSnapshot = true; return false; }
    } else throw new Error('Invalid replication kind');
    this.worldId = message.worldId; this.epoch = message.epoch; this.version = message.version; this.state = next;
    if (message.layout) this.layout = clone(message.layout);
    this.needsSnapshot = false; return true;
  }
}

export function authorityWalkable(x, z, layout) {
  const r = layout.radius;
  return x >= layout.min + r && x <= layout.max - r && z >= layout.min + r && z <= layout.max - r
    && !layout.obstacles.some(box => x > box.minX - r && x < box.maxX + r && z > box.minZ - r && z < box.maxZ + r);
}

/** Presentation prediction mirrors the versioned PHP deck integrator; never submitted as state. */
export function predictAuthorityMove(player, input, layout) {
  const p = { ...player }, dt = layout.tickMs / 1000;
  if(p.hp===0)return p;
  const length = Math.max(1, Math.hypot(input.x, input.z));
  const speed = input.sprint ? (layout.sprintSpeed ?? layout.speed) : layout.speed;
  const dx = input.x / length * speed - p.vx, dz = input.z / length * speed - p.vz;
  const change = Math.hypot(dx, dz), scale = change ? Math.min(1, layout.acceleration * dt / change) : 0;
  p.vx += dx * scale; p.vz += dz * scale;
  for (let i = 0; i < 2; i++) {
    const x = p.x + p.vx * dt / 2, z = p.z + p.vz * dt / 2;
    if (!authorityWalkable(x, z, layout)) { p.vx = p.vz = 0; break; }
    p.x = x; p.z = z;
  }
  return p;
}

export class AuthorityClient {
  constructor({ endpoint = './api/authority.php', worldId, campaign, fetchImpl = globalThis.fetch.bind(globalThis), onChange = () => {} } = {}) {
    Object.assign(this, { endpoint, worldId, campaign, fetchImpl, onChange });
    this.createdAt = new Map();
    this.replica = new AuthorityReplica(); this.pending = []; this.sequence = 0; this.accumulator = 0;
    this.state = 'connecting'; this.disposed = false; this.inFlight = false; this.failures = 0; this.retryAt = 0;
    this.metrics = { startedAt: performance.now(), requests: 0, bytesSent: 0, bytesReceived: 0, latencyMs: [], inputLatencyMs: [], correctionM: [], server: [] };
  }
  async request(payload) {
    const controller = new AbortController(); this.controller = controller;
    const timer = setTimeout(() => controller.abort(), 2500), start = performance.now();
    const body = JSON.stringify({ protocol: AUTHORITY_PROTOCOL, worldId: this.worldId, campaign: this.campaign, ...payload });
    this.metrics.requests++; this.metrics.bytesSent += new TextEncoder().encode(body).length;
    try {
      const response = await this.fetchImpl(this.endpoint, { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json', 'X-ZGE-Authority': '1' }, body, signal: controller.signal });
      const raw = await response.text(); this.metrics.bytesReceived += new TextEncoder().encode(raw).length;
      const message = JSON.parse(raw);
      if (!response.ok) { const error = new Error(message.error || `Authority HTTP ${response.status}`); error.status = response.status; throw error; }
      if (message.metrics) { this.metrics.server.push(message.metrics); this.metrics.server = this.metrics.server.slice(-256); }
      this.metrics.latencyMs.push(performance.now() - start); this.metrics.latencyMs = this.metrics.latencyMs.slice(-256);
      return message;
    } finally { clearTimeout(timer); if (this.controller === controller) this.controller = null; }
  }
  async join() {
    const message = await this.request({ action: 'join' });
    if (this.campaign) {
      const release = message.campaign;
      if (!release?.digest || Object.keys(this.campaign).some(key => this.campaign[key] !== release[key])
          || (this.release && this.release.digest !== release.digest)) throw Error('Mismatched cooperative release');
      this.release = Object.freeze({ ...release });
    }
    this.replica.apply(message, { joining: true }); this.playerId = message.playerId; this.token = message.grant.token;
    this.sequence = message.selfSeq; this.pending = []; this.createdAt.clear(); this.predicted = { ...this.replica.state.players[this.playerId] };
    this.state = 'online'; this.onChange(this); return this;
  }
  advance(dt, direction = { x: 0, z: 0 }, sprint = false) {
    if (this.disposed || this.state !== 'online') { this.accumulator = 0; return; }
    this.accumulator = Math.min(200, this.accumulator + Math.max(0, dt) * 1000);
    const movementSlots=this.replica.layout?.id==='forest-choir-v1'?3:4;
    while (this.accumulator >= 50 && this.pending.length < movementSlots) {
      this.accumulator -= 50;
      const input = { seq: ++this.sequence, kind: 'move', x: direction.x, z: direction.z };
      if (sprint && this.replica.layout.sprintSpeed) input.sprint = true;
      this.pending.push(input); this.createdAt.set(input.seq, performance.now()); this.predicted = predictAuthorityMove(this.predicted, input, this.replica.layout);
    }
    // Backpressure drops elapsed presentation time, never queues an offline catch-up burst.
    if (this.pending.length >= movementSlots) this.accumulator = 0;
  }
  calibrate(station) {return this.intent({kind:'calibrate',station});}
  intent(action) {
    if (this.state !== 'online' || this.pending.length >= 4) return false;
    this.pending.push({ seq: ++this.sequence, ...action }); this.createdAt.set(this.sequence, performance.now()); return true;
  }
  async pump() {
    if (this.disposed || this.inFlight || this.state === 'session-expired' || Date.now() < this.retryAt) return;
    this.inFlight = true;
    try {
      const payload = { action: this.pending.length ? 'input' : 'sync', epoch: this.replica.epoch, token: this.token };
      if (!this.replica.needsSnapshot) payload.afterVersion = this.replica.version;
      if (this.pending.length) payload.inputs = clone(this.pending);
      const message = await this.request(payload);
      if (this.disposed) return;
      const accepted = this.replica.apply(message);
      if (this.replica.needsSnapshot) { this.pending = []; this.createdAt.clear(); return; }
      const old = this.predicted;
      for (const [seq, at] of this.createdAt) if (seq <= message.selfSeq) {
        this.metrics.inputLatencyMs.push(performance.now()-at); this.createdAt.delete(seq);
      }
      this.metrics.inputLatencyMs = this.metrics.inputLatencyMs.slice(-256);
      this.pending = this.pending.filter(input => input.seq > message.selfSeq);
      this.sequence = Math.max(message.selfSeq, ...this.pending.map(i => i.seq));
      this.predicted = { ...this.replica.state.players[this.playerId] };
      for (const input of this.pending) if (input.kind === 'move') this.predicted = predictAuthorityMove(this.predicted, input, this.replica.layout);
      if (accepted && old) { this.metrics.correctionM.push(Math.hypot(old.x-this.predicted.x, old.z-this.predicted.z)); this.metrics.correctionM = this.metrics.correctionM.slice(-256); }
      this.state = 'online'; this.failures = 0; this.retryAt = 0; this.lastError = null; this.onChange(this);
    } catch (error) {
      if (this.disposed) return;
      this.lastError = error.message;
      if ((error.status === 401 && error.message === 'session-expired') || (error.status === 409 && error.message === 'epoch-mismatch')) {
        try { await this.join(); } catch { this.state = 'session-expired'; }
      } else if ([401, 403, 404].includes(error.status)) this.state = 'session-expired';
      else if (error.status === 409 || error.status === 422) {
        this.pending = []; this.createdAt.clear(); this.replica.needsSnapshot = true; this.state = 'recovering'; this.retryAt = Date.now() + 150;
      } else if (error.status === 429 && this.state === 'online' && this.replica.layout?.id === 'forest-choir-v1') {
        // The server refused this batch before commit. Keep its sequence and
        // held controls while waiting for the next input credit.
        this.retryAt = Date.now() + 150;
      } else {
        // A lost reply leaves acceptance unknown. Request an authoritative
        // snapshot and its sequence before accepting new movement.
        if (this.replica.layout?.id === 'forest-choir-v1') {
          this.pending = []; this.createdAt.clear(); this.replica.needsSnapshot = true;
        }
        this.state = 'recovering'; this.retryAt = Date.now() + Math.min(5000, 200 * 2 ** Math.min(++this.failures, 5));
      }
      this.onChange(this);
    } finally { this.inFlight = false; }
  }
  start() { this.timer = setInterval(() => this.pump(), 100); return this; }
  dispose() { this.disposed = true; clearInterval(this.timer); this.controller?.abort(); this.pending = []; this.createdAt.clear(); this.token = null; this.state = 'disposed'; }
}

export async function authorityWorldId(teamCode, activity='calibration') {
  const normalized = teamCode.replace(/[^a-z0-9_-]/gi, '').toUpperCase();
  const value = typeof activity === 'object' ? [normalized, activity.world, activity.run].join('|') : normalized;
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  const digest = Array.from(new Uint8Array(bytes), b => b.toString(16).padStart(2, '0')).join('');
  if (typeof activity === 'object') return 'campaign-' + digest.slice(0, 40);
  return (activity==='forest'?'forest-':'calibration-') + digest.slice(0, 24);
}
