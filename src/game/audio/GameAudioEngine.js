/**
 * ZekNova — game audio mixer
 * Location: src/game/audio/GameAudioEngine.js
 *
 * ZGE-28 built the library and the routing. ZGE-31 rebuilt the signal path
 * underneath it, because routing is not a mix:
 *
 *   Acoustics      Every voice now has a send to a convolution room that
 *                  follows the listener's biome and whether they are indoors.
 *                  Tails are synthesized (see AcousticSpace.js), so this costs
 *                  no download and carries no third-party provenance.
 *   Distance       Positional voices get air absorption and geometry occlusion
 *                  on one shared filter, and their wet/dry ratio rises with
 *                  range. Distance is now something the ear hears, not just a
 *                  gain curve, which is what let the 75 m hard cull go.
 *   Imaging        HRTF panning for the voices worth the CPU, equal-power for
 *                  the rest, with the split on asset priority.
 *   Dynamics       The score and the ambience bed duck for the handful of
 *                  events that matter, and the master limiter is a limiter
 *                  rather than the broad 8:1 squash that was flattening loud
 *                  scenes. Critical health closes a master filter.
 *
 * GRAPH
 *   source → level → tone (absorption ∧ occlusion) → panner ┬→ bus → trim → duck → master
 *                                                           └→ send → room ─┘ (into effects)
 *   master → masterTone → limiter → makeup → destination
 *
 * `bus[name]` stays the public input node at the same name it had in ZGE-28:
 * GameSound connects the two score <audio> elements into `bus.music`, and the
 * QA probes tap `voice.pan ?? voice.level`, so both keep working unchanged.
 */

import { SPACE_PROFILES, SPACE_IDS, DEFAULT_SPACE, spaceFor, profileFor, renderImpulse, voiceTone, sendFor, duckFor, Ducker, mixTone, limiterFor, MAX_TONE } from './AcousticSpace.js';

const LIBRARY = new URL('../../../assets/audio/v1/', import.meta.url);
const SETTINGS = 'zeknova.audio.v1';
export const BUS_NAMES = ['master', 'music', 'effects', 'ambience', 'voice', 'ui'];
/** Buses plus the acoustics amount, which is a level the player can set but
 *  not a destination anything routes to. */
export const LEVEL_KEYS = [...BUS_NAMES, 'space'];
export const FLAG_KEYS = ['muted', 'gentle', 'hrtf'];
const DEFAULTS = { master: .84, music: 1, effects: .85, ambience: .52, voice: .87, ui: .68, space: .8, muted: false, gentle: false, hrtf: false };
const BYTE_LIMIT = 24 * 1024 * 1024;
const VOICE_LIMIT = 24;
/** Beyond this nothing is admitted; low-priority detail stops much earlier.
 *  Both are further out than ZGE-28's flat 75 m, which is affordable now that
 *  a far sound is dull and mostly reverb instead of a quiet dry copy. */
const CULL_RANGE = 112;
const DETAIL_RANGE = 54;
const SPACE_CROSSFADE = .85;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export function readMix(storage) {
  const prefs = { ...DEFAULTS };
  try {
    const data = JSON.parse(storage.getItem(SETTINGS)) || {};
    for (const key of LEVEL_KEYS) if (Number.isFinite(data[key])) prefs[key] = clamp(data[key], 0, 1);
    for (const flag of FLAG_KEYS) if (typeof data[flag] === 'boolean') prefs[flag] = data[flag];
  } catch { /* Storage is optional for private sessions. */ }
  return prefs;
}

export class GameAudioEngine {
  constructor(storage) {
    if(storage===undefined){try { storage=globalThis.localStorage; } catch { storage=null; }}
    this.storage = storage;
    this.mix = readMix(storage);
    this.buffers = new Map();
    this.loading = new Map();
    this.failures = new Set();
    this.voices = new Set();
    this.slots = new Map();
    this.takes = new Map();
    this.bytes = 0;
    this.bus = {};
    this.trim = {};
    this.duck = {};
    this.duckers = { music: new Ducker(), ambience: new Ducker({ release: .6 }) };
    this.impulses = new Map();
    this.space = DEFAULT_SPACE;
    this.scene = { region: null, interior: false, health: 1, combat: false };
    this.tone = { tone: MAX_TONE, music: 1, ambience: 1, effects: 1 };
    this.events = [];
    this.peak = 0;
    this.epoch = 0;
    this.controller = new AbortController();
  }

  arm() {
    const { signal } = this.controller;
    this.manifest = fetch(new URL('manifest.json', LIBRARY), { signal }).then(async response => {
      if (!response.ok) throw Error('Audio manifest '+response.status);
      this.assets = (await response.json()).assets;
    }).catch(() => { if (!signal.aborted) this.failures.add('manifest'); });
    const unlock = () => this.unlock();
    for (const type of ['pointerdown', 'keydown', 'click']) document.addEventListener(type, unlock, { capture: true, signal });
  }

  unlock() {
    if (this.controller.signal.aborted) return;
    const Context = globalThis.AudioContext || globalThis.webkitAudioContext;
    if (!Context) return;
    if (!this.context) {
      try { this.context = new Context({ latencyHint: 'interactive' }); } catch { return; }
      const c = this.context;
      for (const name of BUS_NAMES) this.bus[name] = c.createGain();
      // Trim and duck sit after the player's fader so neither can be undone by
      // the fader, and so the fader stays the thing the player set it to.
      for (const name of BUS_NAMES.slice(1)) {
        this.trim[name] = c.createGain();
        this.duck[name] = c.createGain();
        this.bus[name].connect(this.trim[name]).connect(this.duck[name]).connect(this.bus.master);
      }
      this.masterTone = c.createBiquadFilter();
      this.masterTone.type = 'lowpass';
      this.masterTone.frequency.value = MAX_TONE;
      this.masterTone.Q.value = .4;
      this.limiter = c.createDynamicsCompressor();
      this.makeup = c.createGain();
      this.bus.master.connect(this.masterTone).connect(this.limiter).connect(this.makeup).connect(c.destination);
      this.buildRoom();
      this.apply();
      this.setSpace(this.space, 0);
      this.warmRooms();
      this.preload(['weapon.pulse','weapon.rifle','weapon.minigun','weapon.spinup','weapon.rocket',
        'weapon.explosion','step.rock','step.grass','step.dirt','step.sand','move.takeoff','move.land',
        'resource.wood','resource.stone','suit.light','ui.select']);
    }
    if (this.context.state === 'suspended') this.context.resume().catch(()=>{});
  }

  /**
   * Two slots so a space can change without a click: the incoming room fades
   * up while the outgoing one fades down. Each slot is fed by a send gain, and
   * a room is a ConvolverNode of its own, kept in `rooms` once built: assigning
   * a ConvolverNode's buffer prepares its kernels on the main thread (13–37 ms
   * measured on world visits), so that is done once per room while the game is
   * idle and a space change only re-patches the idle slot.
   */
  buildRoom() {
    const c = this.context;
    this.roomIn = c.createGain();
    this.roomOut = c.createGain();
    this.rooms = new Map();
    this.sends = [c.createGain(), c.createGain()];
    this.convolvers = [c.createConvolver(), c.createConvolver()];
    this.wet = [c.createGain(), c.createGain()];
    for (let i = 0; i < 2; i += 1) {
      this.convolvers[i].normalize = false;
      this.wet[i].gain.value = 0;
      this.roomIn.connect(this.sends[i]);
      this.sends[i].connect(this.convolvers[i]).connect(this.wet[i]).connect(this.roomOut);
    }
    this.roomOut.gain.value = this.mix.space;
    // The room returns through the effects fader: effects is where almost all
    // of the wet signal originates, and a player pulling effects down expects
    // its reflections to come down with it.
    this.roomOut.connect(this.bus.effects);
    this.active = 0;
  }

  /** The prepared convolver for a room, built (and cached) on first use. */
  room(id) {
    const hit = this.rooms.get(id);
    if (hit) return hit;
    const node = this.context.createConvolver();
    node.normalize = false;
    node.buffer = this.impulse(id);
    this.rooms.set(id, node);
    return node;
  }

  /** Puts a prepared room into a slot, unpatching whatever room was there. */
  seat(slot, node) {
    const old = this.convolvers[slot];
    if (old === node) return;
    this.sends[slot].disconnect();
    old.disconnect();
    this.sends[slot].connect(node).connect(this.wet[slot]);
    this.convolvers[slot] = node;
  }

  /**
   * Renders the rooms the player has not reached yet, one per idle slice.
   *
   * A tail costs 1–10 ms to synthesize once warm, which is a frame to half a
   * frame if it happens the moment the player crosses a biome border — the one
   * moment the crossfade is meant to be inaudible. Seven rooms cost about
   * 30 ms in total, so they are better paid for during the opening seconds
   * than at a border. Cached by room and sample rate, so this is the only time
   * any of them is built.
   */
  warmRooms() {
    const queue = SPACE_IDS.filter(id => id !== this.space);
    const idle = globalThis.requestIdleCallback ?? (fn => setTimeout(fn, 60));
    const next = () => {
      if (this.controller.signal.aborted || !this.context) return;
      const id = queue.shift();
      if (!id) return;
      try { this.room(id); } catch { /* A room that will not build is simply built on entry. */ }
      idle(next);
    };
    idle(next);
  }

  impulse(id) {
    const c = this.context, rate = c.sampleRate, cacheKey = id+'@'+rate;
    const hit = this.impulses.get(cacheKey);
    if (hit) return hit;
    const rendered = renderImpulse(profileFor(id), rate, 2);
    const buffer = c.createBuffer(2, rendered.length, rate);
    for (let channel = 0; channel < 2; channel += 1) buffer.copyToChannel(rendered.channels[channel], channel);
    this.impulses.set(cacheKey, buffer);
    return buffer;
  }

  setSpace(id, fade = SPACE_CROSSFADE) {
    const next = Object.hasOwn(SPACE_PROFILES, id) ? id : DEFAULT_SPACE;
    if (!this.context || !this.convolvers) { this.space = next; return next; }
    if (this.space === next && this.wet[this.active].gain.value > 0) return next;
    const now = this.context.currentTime;
    let node;
    try { node = this.room(next); } catch { return this.space; }
    // A room already live in the active slot (the first call, before its wet
    // has risen) only needs its wet brought up.
    const idle = node === this.convolvers[this.active] ? this.active : 1 - this.active;
    if (idle === this.active) {
      this.wet[idle].gain.setValueAtTime(1, now);
      this.space = next;
      return next;
    }
    this.seat(idle, node);
    if (fade > 0) {
      this.wet[idle].gain.setTargetAtTime(1, now, fade / 3);
      this.wet[this.active].gain.setTargetAtTime(0, now, fade / 3);
    } else {
      this.wet[idle].gain.setValueAtTime(1, now);
      this.wet[this.active].gain.setValueAtTime(0, now);
    }
    this.active = idle;
    this.space = next;
    return next;
  }

  /**
   * Where the listener is and how they are doing. GameSound calls this on its
   * mixer tick; everything dramatic in the mix is derived here rather than
   * being scattered through the gameplay wrappers.
   */
  observe(scene = {}) {
    Object.assign(this.scene, scene);
    this.setSpace(spaceFor(this.scene));
    if (!this.context) return this.tone;
    const wanted = mixTone({ ...this.scene, gentle: this.mix.gentle });
    const now = this.context.currentTime;
    if (Math.abs(wanted.tone - this.tone.tone) > 40) this.masterTone.frequency.setTargetAtTime(wanted.tone, now, .25);
    for (const name of ['music', 'ambience', 'effects']) {
      if (Math.abs(wanted[name] - this.tone[name]) > .01) this.trim[name].gain.setTargetAtTime(wanted[name], now, .3);
    }
    this.tone = wanted;
    for (const name of ['music', 'ambience']) {
      const release = this.duckers[name].settle(now);
      if (release) this.duck[name].gain.setTargetAtTime(1, now, release.release / 3);
    }
    return this.tone;
  }

  /** A loud event steps the score and the bed back. Depth and hold come from
   *  the rules in AcousticSpace; a shallower request never lifts a deeper one. */
  ducked(key, meta) {
    const rule = duckFor(key, meta);
    if (!rule || !this.context) return null;
    const now = this.context.currentTime, applied = {};
    for (const name of ['music', 'ambience']) {
      const gentle = this.mix.gentle ? 1 - (1 - rule[name]) * .5 : rule[name];
      const request = this.duckers[name].request(now, gentle, rule.holdMs);
      if (!request) continue;
      this.duck[name].gain.cancelScheduledValues(now);
      this.duck[name].gain.setTargetAtTime(request.depth, now, request.attack / 3);
      // The release is scheduled here rather than waited for on the mixer tick.
      // `observe` still settles the bookkeeping, but a tick that stops — a
      // paused game, a hidden tab, a GameSound that never installed — must not
      // be able to leave the score pinned under a duck that never lifts.
      this.duck[name].gain.setTargetAtTime(1, request.until, this.duckers[name].release / 3);
      applied[name] = request.depth;
    }
    return applied;
  }

  async preload(keys) {
    await this.manifest;
    for (const key of keys) {
      if (this.controller.signal.aborted) return;
      if (this.assets?.[key]) await this.buffer(key);
    }
  }

  set(key, value) {
    if (!(key in DEFAULTS)) return;
    if (LEVEL_KEYS.includes(key) && !Number.isFinite(Number(value))) return;
    this.mix[key] = LEVEL_KEYS.includes(key) ? clamp(Number(value),0,1) : value === true;
    try { this.storage.setItem(SETTINGS, JSON.stringify(this.mix)); } catch {}
    this.apply();
  }

  apply() {
    if (!this.context) return;
    const now = this.context.currentTime;
    for (const name of BUS_NAMES) {
      const param = this.bus[name]?.gain;
      if (!param) continue;
      const value = name === 'master' && this.mix.muted ? 0 : this.mix[name];
      param.setTargetAtTime(value, now, .015);
    }
    this.roomOut?.gain.setTargetAtTime(this.mix.muted ? 0 : this.mix.space, now, .05);
    const settings = limiterFor(this.mix.gentle);
    if (this.limiter) {
      this.limiter.threshold.value = settings.threshold;
      this.limiter.knee.value = settings.knee;
      this.limiter.ratio.value = settings.ratio;
      this.limiter.attack.value = settings.attack;
      this.limiter.release.value = settings.release;
      this.makeup.gain.setTargetAtTime(settings.makeup, now, .05);
    }
  }

  async buffer(key) {
    const hit = this.buffers.get(key);
    if (hit) {
      this.buffers.delete(key); this.buffers.set(key,hit);
      return hit;
    }
    if (this.loading.has(key)) return this.loading.get(key);
    if (!this.context || this.loading.size >= 8 || this.failures.has(key)) return null;
    const c = this.context, signal = this.controller.signal;
    const request = (async () => {
      try {
        const asset = this.assets[key];
        const decode = async url => {
          const response = await fetch(url, {signal});
          if (!response.ok) throw Error('Unavailable sample');
          return c.decodeAudioData(await response.arrayBuffer());
        };
        let buffer;
        try { buffer = await decode(new URL(asset.file, LIBRARY)); }
        catch (error) {
          if (signal.aborted) throw error;
          buffer = await decode(new URL('../../source-art/audio/v1/'+asset.master, LIBRARY));
        }
        if (signal.aborted) return null;
        const size = buffer.length * buffer.numberOfChannels * 4;
        if (size > BYTE_LIMIT) return null;
        while (this.bytes + size > BYTE_LIMIT) {
          const [oldest, value] = this.buffers.entries().next().value;
          this.buffers.delete(oldest); this.bytes -= value.length * value.numberOfChannels * 4;
        }
        this.buffers.set(key,buffer); this.bytes += size;
        return buffer;
      } catch {
        if (!signal.aborted) this.failures.add(key);
        return null;
      } finally { this.loading.delete(key); }
    })();
    this.loading.set(key,request);
    return request;
  }

  listener(position, camera) {
    if (!this.context || !position || !camera) return;
    this.position = position;
    const l = this.context.listener, m = camera.matrixWorld.elements;
    if (l.positionX) {
      l.positionX.value=position.x; l.positionY.value=position.y+1.4; l.positionZ.value=position.z;
      l.forwardX.value=-m[8]; l.forwardY.value=-m[9]; l.forwardZ.value=-m[10];
      l.upX.value=m[4]; l.upY.value=m[5]; l.upZ.value=m[6];
    } else {
      l.setPosition(position.x,position.y+1.4,position.z);
      l.setOrientation(-m[8],-m[9],-m[10],m[4],m[5],m[6]);
    }
  }

  /** Straight-line range from the listener, or null for a non-positional voice. */
  range(point) {
    if (!point || !this.position) return null;
    return Math.hypot(point.x-this.position.x, (point.y??0)-(this.position.y+1.4), point.z-this.position.z);
  }

  place(voice, point) {
    if (!voice?.pan || !point) return;
    const {x,y,z} = point, pan = voice.pan;
    if (pan.positionX) { pan.positionX.value=x; pan.positionY.value=y??0; pan.positionZ.value=z; }
    else pan.setPosition(x,y??0,z);
    this.shade(voice, point);
  }

  /**
   * Re-derives a positional voice's tone and wet amount from where it now is.
   * Called on every placement, so a rocket in flight dulls and wets as it goes
   * out instead of staying a dry point source until it detonates.
   */
  shade(voice, point) {
    if (!voice || !this.context) return;
    const profile = profileFor(this.space), now = this.context.currentTime;
    const distance = this.range(point) ?? voice.distance ?? null;
    voice.distance = distance;
    if (voice.tone) {
      const wanted = voiceTone(distance ?? 0, voice.clip, profile);
      voice.tone.frequency.setTargetAtTime(wanted, now, .07);
    }
    if (voice.send) {
      const wanted = sendFor(voice.meta, distance, profile);
      voice.send.gain.setTargetAtTime(wanted, now, .09);
    }
  }

  async play(key, options = {}) {
    const c = this.context, meta = this.assets?.[key], {point, slot, loop = false} = options;
    if (!meta || c?.state !== 'running' || this.mix.muted || document.hidden || this.controller.signal.aborted) return;
    // `obstructed` was a boolean in ZGE-28; a clip fraction says how much of the
    // line of sight survives, and the boolean still maps onto it.
    const clip = options.clip !== undefined ? clamp(Number(options.clip), 0, 1)
      : options.obstructed === undefined ? undefined : options.obstructed ? .3 : 1;
    const distance = this.range(point);
    if (distance !== null && (distance > CULL_RANGE || (meta.priority < 5 && distance > DETAIL_RANGE))) return;
    const previous = slot && this.slots.get(slot);
    if (previous?.key === key && loop) {
      if (previous.voice) { previous.voice.clip = clip; this.place(previous.voice, point); }
      return previous.voice;
    }
    if (slot) this.stop(slot);
    const ticket = {key};
    if (slot) this.slots.set(slot,ticket);
    const requested = performance.now(), epoch = this.epoch;
    try {
      const buffer = await this.buffer(key);
      if (!buffer || this.epoch!==epoch || c.state !== 'running' || this.controller.signal.aborted || this.mix.muted || document.hidden ||
          (slot && this.slots.get(slot)!==ticket) || (!loop && performance.now()-requested>(meta.priority>=9?550:240))) return;
      if (this.voices.size >= VOICE_LIMIT) {
        let lowest;
        for (const voice of this.voices) if (!lowest || voice.priority < lowest.priority) lowest = voice;
        if (!lowest || lowest.priority > meta.priority) return;
        this.release(lowest);
      }
      const source = c.createBufferSource(), level=c.createGain();
      const voice = {key, meta, source, level, priority:meta.priority, slot, clip, distance};
      let index = Math.floor(Math.random()*meta.regions.length);
      if (meta.regions.length>1 && index===this.takes.get(key)) index=(index+1)%meta.regions.length;
      this.takes.set(key,index);
      const [start,length] = meta.regions[index], now=c.currentTime;
      source.buffer=buffer;
      source.playbackRate.value=(options.pitch??1)*(.974+Math.random()*.052);
      const gentle = this.mix.gentle && meta.priority>=5 ? .62 : 1;
      const gain=meta.gain*(options.gain??1)*gentle*(.92+.08*Math.random());
      level.gain.setValueAtTime(0,now);
      level.gain.linearRampToValueAtTime(gain,now+(loop ? .22 : .002));
      source.connect(level);
      let tail=level;
      if (point) {
        // One filter carries both air absorption and geometry occlusion: they
        // are the same kind of cut and the ear cannot tell them apart anyway.
        voice.tone=c.createBiquadFilter();
        voice.tone.type='lowpass';
        voice.tone.Q.value=.25;
        voice.tone.frequency.value=voiceTone(distance??0, clip, profileFor(this.space));
        tail=tail.connect(voice.tone);
        voice.pan=c.createPanner();
        // HRTF is the better externalization on headphones, but it is off by
        // default on purpose: its interaural crosstalk cuts raw channel
        // separation to well under the 3:1 the ZGE-28 spatial contract
        // measures, and on speakers that crosstalk is a loss, not a gain. It
        // is offered as "Headphone 3D sound" and, when on, applies only to
        // cues worth the extra cost — the detail layer stays equal-power.
        Object.assign(voice.pan,{panningModel:this.mix.hrtf && meta.priority>=5?'HRTF':'equalpower',
          distanceModel:'inverse',refDistance:4,maxDistance:CULL_RANGE,rolloffFactor:1.2});
        this.place(voice,point);
        tail=tail.connect(voice.pan);
      }
      tail.connect(this.bus[meta.bus]);
      const send = sendFor(meta, distance, profileFor(this.space));
      if (send > 0 && this.roomIn) {
        voice.send=c.createGain();
        voice.send.gain.value=send;
        tail.connect(voice.send).connect(this.roomIn);
      }
      this.voices.add(voice); this.peak=Math.max(this.peak,this.voices.size);
      ticket.voice=voice;
      source.onended=()=>this.release(voice);
      if (loop) {
        source.loop=true; source.loopStart=start; source.loopEnd=start+length; source.start(now,start);
      } else source.start(now,start,length);
      if (!loop) this.ducked(key, meta);
      this.events.push({key,t:Math.round(performance.now()),take:index,slot});
      if (this.events.length>96) this.events.shift();
      return voice;
    } finally { if (slot && !ticket.voice && this.slots.get(slot)===ticket) this.slots.delete(slot); }
  }

  stop(slot, fade=.09) {
    const entry=this.slots.get(slot);
    this.slots.delete(slot);
    if (!entry?.voice) return;
    const {source,level}=entry.voice, now=this.context.currentTime;
    level.gain.cancelScheduledValues(now); level.gain.setTargetAtTime(.0001,now,fade/4);
    try { source.stop(now+fade); } catch {}
  }

  release(voice) {
    if (!this.voices.delete(voice)) return;
    if (this.slots.get(voice.slot)?.voice===voice) this.slots.delete(voice.slot);
    voice.source.onended=null;
    try { voice.source.stop(); } catch {}
    for (const node of [voice.source,voice.level,voice.tone,voice.pan,voice.send]) node?.disconnect();
    voice.source.buffer=null;
    voice.meta=null;
  }

  silence() {
    this.epoch++;
    this.slots.clear();
    for (const voice of this.voices) this.release(voice);
    if (!this.context) return;
    const now = this.context.currentTime;
    for (const name of ['music','ambience']) {
      this.duckers[name].reset();
      this.duck[name]?.gain.setTargetAtTime(1, now, .05);
    }
  }

  snapshot() {
    return {running:this.context?.state==='running',voices:this.voices.size,peak:this.peak,bytes:this.bytes,
      buffers:this.buffers.size,pending:this.loading.size,failed:[...this.failures],events:[...this.events],
      space:this.space,rooms:this.impulses.size,tone:Math.round(this.tone.tone),
      duck:{music:+(this.duckers.music.depth.toFixed(3)),ambience:+(this.duckers.ambience.depth.toFixed(3))}};
  }

  dispose() {
    this.controller.abort(); this.silence();
    for (const node of [...Object.values(this.bus),...Object.values(this.trim),...Object.values(this.duck)]) node.disconnect();
    const convolvers=new Set([...(this.convolvers??[]),...(this.rooms?.values()??[])]);
    for (const node of [this.roomIn,this.roomOut,...(this.sends??[]),...convolvers,...(this.wet??[])]) node?.disconnect();
    for (const convolver of convolvers) convolver.buffer=null;
    this.rooms?.clear(); this.rooms=null; this.sends=null;
    this.convolvers=null; this.wet=null; this.roomIn=null; this.roomOut=null;
    this.masterTone?.disconnect(); this.masterTone=null;
    this.limiter?.disconnect(); this.limiter=null;
    this.makeup?.disconnect(); this.makeup=null;
    this.bus={}; this.trim={}; this.duck={};
    this.buffers.clear(); this.loading.clear(); this.takes.clear(); this.impulses.clear(); this.bytes=0;
    this.context?.close().catch(()=>{}); this.context=null; this.position=null;
  }
}
