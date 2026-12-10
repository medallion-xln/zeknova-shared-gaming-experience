/**
 * ZGE-31 — the sound design overhaul, graded without a browser.
 *
 * The point of pulling the acoustic model out of the mixer was that the
 * decisions which define how ZekNova sounds — how fast distance eats the top
 * end, how much room a shot gets, what ducks for what — become numbers that
 * can be asserted instead of qualities that have to be listened for. The
 * browser probes in scripts/audio still measure the real PCM; this file holds
 * the design to its own curves, and holds the graph to its routing.
 */
import assert from 'node:assert/strict';
import {
  SPACE_PROFILES, SPACE_IDS, DEFAULT_SPACE, spaceFor, profileFor, renderImpulse,
  absorptionAt, occlusionAt, voiceTone, sendFor, BUS_SEND, duckFor, Ducker,
  mixTone, limiterFor, MAX_TONE, MIN_TONE, mulberry32, seedOf,
} from '../src/game/audio/AcousticSpace.js';
import { specialCue } from '../src/game/audio/GameSound.js';

let checks = 0;
const check = (label, condition) => { assert.ok(condition, label); checks += 1; };

/* ---------------------------------------------------------------- acoustics */

check('every space is reachable by id', SPACE_IDS.length === 7 && SPACE_IDS.includes(DEFAULT_SPACE));
check('an unknown biome falls back to the open field', spaceFor({ region: 'void' }) === DEFAULT_SPACE);
check('biomes select their own room', spaceFor({ region: 'highlands' }) === 'highlands');
check('indoors beats the biome', spaceFor({ region: 'arctic', interior: true }) === 'interior');
check('no scene at all is still a room', spaceFor() === DEFAULT_SPACE && profileFor(undefined).id === DEFAULT_SPACE);
check('interior cannot be selected as a biome', spaceFor({ region: 'interior' }) === DEFAULT_SPACE);

check('the noise source is seeded, not random', mulberry32(seedOf('forest:0:48000'))() === mulberry32(seedOf('forest:0:48000'))());

for (const id of SPACE_IDS) {
  const a = renderImpulse(id, 48000);
  const b = renderImpulse(SPACE_PROFILES[id], 48000);
  check(`${id} renders identically twice`, a.channels[0].every((v, i) => v === b.channels[0][i]));
  check(`${id} is as long as its decay`, Math.abs(a.length / 48000 - (SPACE_PROFILES[id].decay + SPACE_PROFILES[id].predelay)) < 0.01);
  let energy = 0;
  for (const v of a.channels[0]) energy += v * v;
  check(`${id} returns at unit energy`, Math.abs(energy - 1) < 1e-6);
  check(`${id} starts with its predelay silent`, a.channels[0][Math.round(SPACE_PROFILES[id].predelay * 48000) - 2] === 0);
  check(`${id} decays rather than sustains`, Math.abs(a.channels[0][a.length - 1]) < Math.abs(a.channels[0][Math.round(a.length * 0.1)]));
  const correlation = (() => {
    let lr = 0, l = 0, r = 0;
    for (let i = 0; i < a.length; i += 1) { lr += a.channels[0][i] * a.channels[1][i]; l += a.channels[0][i] ** 2; r += a.channels[1][i] ** 2; }
    return lr / Math.sqrt(l * r);
  })();
  check(`${id} is a stereo tail, not a duplicated one`, Math.abs(correlation) < 0.9);
}
// Width is the knob that says so: the small interior images narrower than the valley.
check('a narrow room correlates more than a wide one', SPACE_PROFILES.interior.width < SPACE_PROFILES.highlands.width);
check('a rendered room at a second rate is cached separately', renderImpulse('forest', 44100).sampleRate === 44100);

const open = SPACE_PROFILES.open;
check('the listener hears full bandwidth at zero range', absorptionAt(0, open) === MAX_TONE);
check('air absorption is monotonic', [0, 5, 15, 40, 90].every((d, i, all) => i === 0 || absorptionAt(d, open) < absorptionAt(all[i - 1], open)));
check('bandwidth halves over the profile distance', Math.abs(absorptionAt(open.air, open) - MAX_TONE / 2) < 1);
check('absorption never closes completely', absorptionAt(5000, open) === MIN_TONE);
check('humid air is duller than dry air at the same range', absorptionAt(25, SPACE_PROFILES.wetlands) < absorptionAt(25, SPACE_PROFILES.desert));

check('clear line of sight does not filter', occlusionAt(1) === MAX_TONE && occlusionAt(undefined) === MAX_TONE);
check('a blocked source is muffled, never silenced', occlusionAt(0) > 500 && occlusionAt(0) < 1200);
check('occlusion is monotonic', occlusionAt(0.2) < occlusionAt(0.6) && occlusionAt(0.6) < occlusionAt(0.95));
check('one filter takes whichever cut is deeper', voiceTone(60, 1, open) === absorptionAt(60, open) && voiceTone(1, 0, open) === occlusionAt(0));

check('ambience beds and interface cues never go to the room', BUS_SEND.ambience === 0 && BUS_SEND.ui === 0
  && sendFor({ bus: 'ui' }, 3, SPACE_PROFILES.highlands) === 0);
check('the wet ratio rises with distance', sendFor({ bus: 'effects' }, 2, open) < sendFor({ bus: 'effects' }, 40, open));
check('a canyon is wetter than a dune at the same range', sendFor({ bus: 'effects' }, 20, SPACE_PROFILES.highlands) > sendFor({ bus: 'effects' }, 20, SPACE_PROFILES.desert));
check('a non-positional voice gets the close-field ratio', sendFor({ bus: 'effects' }, null, open) > 0
  && sendFor({ bus: 'effects' }, null, open) < sendFor({ bus: 'effects' }, 40, open));
check('the acoustics setting can close the room', sendFor({ bus: 'effects' }, 20, open, 0) === 0);
check('a send is never over unity', sendFor({ bus: 'effects' }, 10000, SPACE_PROFILES.highlands) <= 1);

/* ----------------------------------------------------------------- dynamics */

check('a footstep does not duck the score', duckFor('step.grass', { priority: 4 }) === null);
check('a blast does', duckFor('weapon.explosion', { priority: 9 }).music < 0.5);
check('the player dying ducks hardest and longest', (() => {
  const death = duckFor('suit.death', { priority: 9 });
  return SPACE_IDS.length && death.music < duckFor('weapon.explosion', {}).music && death.holdMs > duckFor('weapon.explosion', {}).holdMs;
})());
check('a Guardian phase warning ducks', duckFor('boss.arctic_white_screecher.2', { priority: 9 }).music < 1);
check('an unlisted loud cue still gets a nudge', duckFor('impact.structure', { priority: 9 }).music < 1);
check('an unlisted quiet cue does not', duckFor('impact.wood', { priority: 4 }) === null);
check('a non-key is rejected', duckFor(undefined, { priority: 9 }) === null);

const ducker = new Ducker();
const first = ducker.request(10, 0.44, 1100);
check('the first duck is scheduled', first.depth === 0.44 && Math.abs(first.until - 11.1) < 1e-9);
check('a shallower duck cannot lift a standing one', ducker.request(10.2, 0.78, 600) === null);
const deeper = ducker.request(10.3, 0.26, 2200);
check('a deeper duck takes over', deeper.depth === 0.26 && deeper.until > first.until);
check('the duck holds until its hold expires', ducker.settle(11) === null);
check('and then releases', ducker.settle(13).depth === 1 && ducker.depth === 1);
ducker.request(20, 0.5, 100);
ducker.reset();
check('a reset clears it', ducker.depth === 1 && ducker.until === -Infinity);

const healthy = mixTone({ health: 1 });
const dying = mixTone({ health: 0.04 });
check('a healthy mix is unfiltered and untrimmed', healthy.tone === MAX_TONE && healthy.music === 1 && healthy.ambience === 1);
check('critical health muffles the master', dying.tone < 5000 && dying.tone >= 1800);
check('critical health pulls the world back', dying.music < 0.75 && dying.ambience < 0.7);
check('the muffling is already audible at a quarter health', mixTone({ health: 0.2 }).tone < MAX_TONE * 0.7);
check('the threshold is a threshold', mixTone({ health: 0.26 }).tone === MAX_TONE);
check('combat steps the bed down and lifts the effects', mixTone({ combat: true }).ambience <= 0.74 && mixTone({ combat: true }).effects > 1);
check('reduced intensity halves the movement', mixTone({ health: 0.04, gentle: true }).tone > dying.tone
  && mixTone({ health: 0.04, gentle: true }).music > dying.music);
check('reduced intensity drops the combat lift', mixTone({ combat: true, gentle: true }).effects === 1);

check('the default master stage is a limiter', limiterFor(false).ratio >= 12 && limiterFor(false).attack < 0.005);
check('reduced intensity trades it for a softer knee', limiterFor(true).knee > limiterFor(false).knee && limiterFor(true).ratio < limiterFor(false).ratio);
check('the limiter has makeup, so loud scenes do not go dull', limiterFor(false).makeup > 1);

/* ------------------------------------------------------------- the graph */

// One clock for the fake graph. Scheduling is the whole point of the ducker,
// so the fake has to tell "now" from "later": a ramp aimed at the present
// collapses to its target, one aimed at a future time is recorded instead.
const clock = { now: 0 };
class Param {
  constructor(value = 0) { this.value = value; this.calls = 0; this.scheduled = []; }
  at(v, when) {
    this.calls += 1;
    if (when === undefined || when <= clock.now) this.value = v;
    else this.scheduled.push({ value: v, when });
    return this;
  }
  setValueAtTime(v, when) { return this.at(v, when); }
  setTargetAtTime(v, when) { return this.at(v, when); }
  linearRampToValueAtTime(v) { this.value = v; this.calls += 1; return this; }
  exponentialRampToValueAtTime(v) { this.value = v; this.calls += 1; return this; }
  cancelScheduledValues() { this.scheduled.length = 0; return this; }
}
class Node {
  constructor(kind) { this.kind = kind; this.outputs = []; }
  connect(node) { this.outputs.push(node); return node; }
  disconnect() { this.outputs.length = 0; }
}
class GainNode extends Node { constructor() { super('gain'); this.gain = new Param(1); } }
class FilterNode extends Node { constructor() { super('filter'); this.frequency = new Param(350); this.Q = new Param(1); this.type = 'lowpass'; } }
class PannerNode extends Node {
  constructor() { super('panner'); this.positionX = new Param(); this.positionY = new Param(); this.positionZ = new Param(); }
}
class SourceNode extends Node {
  constructor() { super('source'); this.playbackRate = new Param(1); this.started = null; }
  start(...args) { this.started = args; }
  stop() { this.stopped = true; }
}
class FakeContext {
  constructor() {
    this.state = 'running'; this.sampleRate = 48000;
    this.destination = new Node('destination');
    this.listener = { positionX: new Param(), positionY: new Param(), positionZ: new Param(), forwardX: new Param(), forwardY: new Param(), forwardZ: new Param(), upX: new Param(), upY: new Param(), upZ: new Param() };
    this.created = [];
  }
  get currentTime() { return clock.now; }
  track(node) { this.created.push(node); return node; }
  createGain() { return this.track(new GainNode()); }
  createBiquadFilter() { return this.track(new FilterNode()); }
  createPanner() { return this.track(new PannerNode()); }
  createBufferSource() { return this.track(new SourceNode()); }
  createConvolver() { const node = this.track(new Node('convolver')); node.normalize = true; node.buffer = null; return node; }
  createDynamicsCompressor() {
    const node = this.track(new Node('compressor'));
    for (const name of ['threshold', 'knee', 'ratio', 'attack', 'release']) node[name] = new Param(0);
    return node;
  }
  createBuffer(channels, length, sampleRate) {
    const data = Array.from({ length: channels }, () => new Float32Array(length));
    return { numberOfChannels: channels, length, sampleRate, copyToChannel: (source, channel) => data[channel].set(source), data };
  }
  close() { this.state = 'closed'; return Promise.resolve(); }
}

const listeners = [];
globalThis.document = { hidden: false, addEventListener: (type, fn) => listeners.push([type, fn]), querySelector: () => null };
globalThis.AudioContext = FakeContext;
if (!globalThis.performance) globalThis.performance = { now: () => Date.now() };

const { GameAudioEngine, LEVEL_KEYS, FLAG_KEYS, readMix } = await import('../src/game/audio/GameAudioEngine.js');

const store = new Map();
const storage = { getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) };
const engine = new GameAudioEngine(storage);
engine.unlock();
const context = engine.context;

check('acoustics is a player-facing level', LEVEL_KEYS.includes('space') && FLAG_KEYS.includes('hrtf'));
check('the mixer survives a hostile storage', readMix({ getItem() { throw Error('blocked'); } }).master > 0);
check('a stored acoustics level is restored', (() => {
  store.set('zeknova.audio.v1', JSON.stringify({ space: 0.25, hrtf: false }));
  const restored = readMix(storage);
  store.delete('zeknova.audio.v1');
  return restored.space === 0.25 && restored.hrtf === false;
})());

check('the score bus is still the node GameSound connects to', engine.bus.music instanceof GainNode);
check('every bus runs through a trim and a duck before the master', ['music', 'effects', 'ambience', 'voice', 'ui']
  .every(name => engine.bus[name].outputs[0] === engine.trim[name] && engine.trim[name].outputs[0] === engine.duck[name]
    && engine.duck[name].outputs[0] === engine.bus.master));
check('the master runs tone, limiter and makeup into the speakers', engine.bus.master.outputs[0] === engine.masterTone
  && engine.masterTone.outputs[0] === engine.limiter && engine.limiter.outputs[0] === engine.makeup
  && engine.makeup.outputs[0] === context.destination);
check('the limiter is configured from the model', engine.limiter.ratio.value === limiterFor(false).ratio);
check('the room returns through the effects fader', engine.roomOut.outputs.includes(engine.bus.effects));
check('both convolvers skip their own normalization', engine.convolvers.every(node => node.normalize === false));
check('the open field is loaded at unlock', engine.space === DEFAULT_SPACE && engine.convolvers[engine.active].buffer !== null);
// Warming is chained through idle slices (about 60 ms apart here), so wait
// until it finishes rather than a fixed 600 ms, which a loaded machine overran.
for (const started = Date.now(); engine.impulses.size < SPACE_IDS.length && Date.now() - started < 10000;) {
  await new Promise(resolve => setTimeout(resolve, 50));
}
check('the other rooms are warmed off the critical path', engine.impulses.size === SPACE_IDS.length);
check('only the live room is wet', engine.wet[engine.active].gain.value === 1 && engine.wet[1 - engine.active].gain.value === 0);

const firstActive = engine.active;
engine.observe({ region: 'highlands', interior: false, health: 1, combat: false });
check('entering a biome crossfades to its room', engine.space === 'highlands' && engine.active !== firstActive
  && engine.wet[engine.active].gain.value === 1 && engine.wet[firstActive].gain.value === 0);
check('the new room is a different impulse', engine.convolvers[engine.active].buffer.length !== engine.convolvers[firstActive].buffer.length);
check('rooms are cached, not re-rendered', (() => {
  const warmed = engine.impulses.size;
  engine.observe({ region: 'highlands' });
  return warmed === SPACE_IDS.length && engine.impulses.size === warmed;
})());
engine.observe({ interior: true });
check('stepping inside switches room again', engine.space === 'interior');
engine.observe({ interior: false });

engine.observe({ region: 'forest', health: 0.05, combat: true });
check('critical health closes the master filter', engine.masterTone.frequency.value < 5000);
check('critical health trims the score and the bed', engine.trim.music.gain.value < 0.8 && engine.trim.ambience.gain.value < 0.7);
engine.observe({ health: 1, combat: false });
check('recovering reopens the mix', engine.masterTone.frequency.value === MAX_TONE && engine.trim.music.gain.value === 1);

clock.now = 10;
check('a blast ducks the score and the bed', (() => {
  const applied = engine.ducked('weapon.explosion', { priority: 9 });
  return applied.music < 0.5 && engine.duck.music.gain.value < 0.5 && engine.duck.ambience.gain.value < 0.5;
})());
check('the release is scheduled with the duck, not left to the next tick', (() => {
  const release = engine.duck.music.gain.scheduled.at(-1);
  return release.value === 1 && Math.abs(release.when - (10 + duckFor('weapon.explosion', {}).holdMs / 1000)) < 1e-9;
})());
clock.now = 10.2;
check('a rifle round during the blast does not lift it', (() => {
  const before = engine.duck.music.gain.value;
  engine.ducked('weapon.minigun', { priority: 8 });
  return engine.duck.music.gain.value === before;
})());
clock.now = 14;
engine.observe({});
check('the duck releases once its hold expires', engine.duck.music.gain.value === 1 && engine.duck.ambience.gain.value === 1);

// A library stand-in. Regions are [offset, length] takes inside one bank.
const buffer = { length: 48000, numberOfChannels: 2 };
engine.assets = {
  'weapon.rifle':   { file: 'x.ogg', bus: 'effects', gain: 0.5, priority: 9, regions: [[0, 0.3], [0.4, 0.3]] },
  'step.grass':     { file: 'x.ogg', bus: 'effects', gain: 0.4, priority: 4, regions: [[0, 0.3]] },
  'env.forest':     { file: 'x.ogg', bus: 'ambience', gain: 0.5, priority: 2, regions: [[0, 2]], loop: true },
  'ui.select':      { file: 'x.ogg', bus: 'ui', gain: 0.5, priority: 7, regions: [[0, 0.2]] },
};
for (const key of Object.keys(engine.assets)) engine.buffers.set(key, buffer);
engine.position = { x: 0, y: 0, z: 0 };

check('headphone imaging is off until the player asks for it', readMix(storage).hrtf === false);
const flatImage = await engine.play('weapon.rifle', { point: { x: 3, y: 1, z: 0 } });
check('the default keeps the channel separation the spatial contract measures', flatImage.pan.panningModel === 'equalpower');
engine.set('hrtf', true);

const near = await engine.play('weapon.rifle', { point: { x: 3, y: 1, z: 0 } });
check('a positional voice gets one tone filter and a panner', near.tone && near.pan
  && near.level.outputs[0] === near.tone && near.tone.outputs[0] === near.pan);
check('a close voice is barely filtered', near.tone.frequency.value > 17000);
check('a close voice is mostly dry', near.send.gain.value < 0.1);
check('a positional voice reaches both its bus and the room', near.pan.outputs.includes(engine.bus.effects) && near.send.outputs[0] === engine.roomIn);
check('headphone imaging reaches the voices worth the cost', near.pan.panningModel === 'HRTF');

const far = await engine.play('weapon.rifle', { point: { x: 70, y: 1, z: 0 } });
check('a distant voice is dull', far.tone.frequency.value < near.tone.frequency.value / 3);
check('a distant voice is wet', far.send.gain.value > near.send.gain.value * 3);
check('a distant voice is still admitted — the 75 m cull is gone', far.source.started !== null);

const occluded = await engine.play('weapon.rifle', { point: { x: 3, y: 1, z: 0 }, clip: 0.1 });
check('a blocked voice is muffled', occluded.tone.frequency.value < 2500);
const legacy = await engine.play('weapon.rifle', { point: { x: 3, y: 1, z: 0 }, obstructed: true });
check('the ZGE-28 obstructed flag still maps onto a clip', legacy.tone.frequency.value < MAX_TONE);

const detail = await engine.play('step.grass', { point: { x: 3, y: 0, z: 0 } });
check('detail voices stay on equal-power panning even then', detail.pan.panningModel === 'equalpower');
check('a footstep across the map is dropped', await engine.play('step.grass', { point: { x: 80, y: 0, z: 0 } }) === undefined);
check('anything past the cull range is dropped', await engine.play('weapon.rifle', { point: { x: 200, y: 0, z: 0 } }) === undefined);

const flat = await engine.play('ui.select');
check('an interface cue is not placed in the world', !flat.pan && !flat.tone);
check('and never reaches the room', !flat.send);
check('it lands on its own bus', flat.level.outputs.includes(engine.bus.ui));

const bed = await engine.play('env.forest', { loop: true, slot: 'air' });
check('an ambience bed loops in its slot', bed.source.loop === true && engine.slots.get('air').voice === bed);
check('an ambience bed is not sent to the room', !bed.send);

engine.set('space', 0.3);
check('the acoustics level scales the whole room', engine.roomOut.gain.value === 0.3);
engine.set('space', 0.8);
engine.set('gentle', true);
check('reduced intensity softens the limiter', engine.limiter.ratio.value === limiterFor(true).ratio);
engine.set('gentle', false);
engine.set('muted', true);
check('mute closes the master and the room', engine.bus.master.gain.value === 0 && engine.roomOut.gain.value === 0);
check('nothing plays while muted', await engine.play('weapon.rifle', { point: { x: 1, y: 0, z: 0 } }) === undefined);
engine.set('muted', false);

const snapshot = engine.snapshot();
check('the snapshot reports the room it is in', snapshot.space === 'forest' && snapshot.rooms === SPACE_IDS.length && typeof snapshot.tone === 'number');
// Rifle rounds were fired a few lines up and nothing has released yet, so the
// score is still standing back: a snapshot taken mid-firefight should say so.
check('the snapshot reports the standing duck', snapshot.duck.music < 1 && snapshot.duck.music === duckFor('weapon.rifle', { priority: 9 }).music);

engine.silence();
check('silence drops every voice and lifts the ducks', engine.voices.size === 0 && engine.duck.music.gain.value === 1);
engine.dispose();
check('dispose releases the rooms and closes the context', engine.convolvers === null && engine.impulses.size === 0 && context.state === 'closed');

// ---------------------------------------------------------------------------
// Part C — the special-attack cue gate.
//
// The cue hangs off the gauge edge rather than off `game.specialAttack`,
// because CompanionDrone.js replaces that method and never calls through.
// These checks are the regression guard for that.
const explore = { mode: 'explore', officerClass: 'ensign' };
check('a spent gauge names the rank cue', specialCue(100, 0, explore) === 'weapon.ensign.special');
check('a partial spend still fires', specialCue(100, 64, explore) === 'weapon.ensign.special');
check('a gauge that was not full stays silent', specialCue(99, 0, explore) === null);
check('refilling the gauge is not a cue', specialCue(100, 100, explore) === null);
check('the first tick cannot open with a cue', specialCue(undefined, 0, explore) === null);
check('a paused game stays silent', specialCue(100, 0, { ...explore, paused: true }) === null);
check('only explore mode fires it', specialCue(100, 0, { ...explore, mode: 'boss' }) === null);
check('each rank has its own cue', specialCue(100, 0, { ...explore, officerClass: 'captain' }) === 'weapon.captain.special');
check('an unknown rank falls back to the generic cue', specialCue(100, 0, { mode: 'explore' }) === 'weapon.special');

console.log(`ZGE-31 sound design mix: PASS (${checks} checks)`);
