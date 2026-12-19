/**
 * ZekNova — acoustic model for the game mixer (ZGE-31 sound design overhaul)
 * Location: src/game/audio/AcousticSpace.js
 *
 * ZGE-28 delivered the sample library and the event coverage: 228 cue banks,
 * every gameplay event routed, levels and priorities per asset. What it did not
 * deliver was a *mix*. Every voice played dry, straight into a panner, at full
 * bandwidth, against a score that never moved out of the way. A rifle shot
 * fired in a canyon sounded identical to one fired in a corridor, and a shot
 * forty metres away sounded like a shot two metres away, only quieter.
 *
 * This module is the acoustic half of the fix, and it is deliberately pure:
 * no AudioContext, no DOM, no clock of its own. Everything here is a number in,
 * number out, so the curves that decide how the game sounds can be tested in
 * Node instead of graded by ear in a browser. GameAudioEngine owns the nodes;
 * this file owns the decisions.
 *
 * WHY SYNTHESIZED IMPULSES. Convolution reverb normally ships as recorded
 * impulse responses. Six of them, stereo, 48 kHz, would add megabytes to a
 * download for a game whose entire effects library is 5 MiB, and would carry
 * the same licensing question the two existing MP3 score tracks already carry.
 * `renderImpulse` builds each tail from seeded noise instead: deterministic for
 * a given profile and sample rate, so two clients hear the same room, and
 * free of any third-party provenance. The cost is one OfflineAudioContext-free
 * array fill (a few milliseconds) the first time a space is entered.
 *
 * WHY ENERGY NORMALIZATION, NOT PEAK. `ConvolverNode.normalize` scales by its
 * own estimate of input power, which means a long tail and a short tail return
 * at different apparent loudness, and the wet level has to be re-trimmed per
 * space by hand. Normalizing each rendered tail to unit energy here, with
 * `normalize = false` on the node, makes one wet-send value mean the same
 * amount of room in a forest and in a canyon. The profiles then differ in
 * character — length, damping, tilt, width — and not in volume.
 */

/** Deterministic noise. The seed is derived from the profile id, so a space
 *  renders byte-identical on every machine and in every test run. */
export function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function seedOf(text) {
  let hash = 0x811C9DC5;
  for (let i = 0; i < text.length; i += 1) hash = Math.imul(hash ^ text.charCodeAt(i), 0x01000193) >>> 0;
  return hash >>> 0;
}

/**
 * The six rooms ZekNova actually has.
 *
 *   decay     RT60 in seconds — how long the tail takes to fall 60 dB.
 *   predelay  gap before the tail, which is what reads as size.
 *   damping   0 bright, 1 dark. Absorption of the surfaces in the room.
 *   tilt      Hz of a high-pass on the tail; keeps the low end for the dry signal.
 *   width     inter-channel decorrelation, 0 mono tail, 1 fully independent.
 *   wet       how much of this room the mixer uses at its default acoustics setting.
 *   air       metres at which a dry voice loses half its bandwidth to the air.
 *
 * The values are chosen against the biomes as they are built, not against a
 * physical measurement: Shattered Frontier's highlands are open rock with long
 * sightlines, so they get the long slapback; wetlands are dense and humid and
 * eat the top end; the arctic is hard, bright and reflective; interiors are
 * small boxes where the only thing that matters is that they stop sounding
 * like outdoors.
 */
export const SPACE_PROFILES = Object.freeze({
  open:      Object.freeze({ id: 'open',      decay: 1.30, predelay: 0.018, damping: 0.62, tilt: 180, width: 0.92, wet: 0.16, air: 20 }),
  forest:    Object.freeze({ id: 'forest',    decay: 1.85, predelay: 0.012, damping: 0.74, tilt: 220, width: 0.86, wet: 0.26, air: 13 }),
  desert:    Object.freeze({ id: 'desert',    decay: 1.15, predelay: 0.022, damping: 0.55, tilt: 150, width: 1.00, wet: 0.13, air: 24 }),
  highlands: Object.freeze({ id: 'highlands', decay: 3.40, predelay: 0.046, damping: 0.48, tilt: 130, width: 1.00, wet: 0.34, air: 26 }),
  arctic:    Object.freeze({ id: 'arctic',    decay: 2.60, predelay: 0.028, damping: 0.30, tilt: 190, width: 0.95, wet: 0.31, air: 30 }),
  wetlands:  Object.freeze({ id: 'wetlands',  decay: 1.45, predelay: 0.014, damping: 0.86, tilt: 240, width: 0.80, wet: 0.22, air: 11 }),
  interior:  Object.freeze({ id: 'interior',  decay: 0.58, predelay: 0.005, damping: 0.66, tilt: 260, width: 0.58, wet: 0.30, air: 34 }),
});

export const SPACE_IDS = Object.freeze(Object.keys(SPACE_PROFILES));
export const DEFAULT_SPACE = 'open';

/** Which room the listener is standing in. Interior wins over biome: a player
 *  inside a structure in the arctic hears the structure, not the ice field. */
export function spaceFor(scene = {}) {
  if (scene.interior === true) return 'interior';
  const region = scene.region;
  return region && Object.hasOwn(SPACE_PROFILES, region) && region !== 'interior' ? region : DEFAULT_SPACE;
}

export function profileFor(id) {
  return SPACE_PROFILES[id] ?? SPACE_PROFILES[DEFAULT_SPACE];
}

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

/**
 * Builds one stereo tail for a profile.
 *
 * Shape: predelay silence, a handful of discrete early reflections whose
 * spacing carries the size, then exponentially decaying noise. A one-pole
 * low-pass runs along the tail with a coefficient that rises over time, so the
 * room gets darker as it decays — the single cue that most separates a real
 * space from a noise burst. A one-pole high-pass then clears the rumble that
 * would otherwise fight the dry signal's low end.
 *
 * Returns plain Float32Arrays; the engine copies them into an AudioBuffer.
 */
export function renderImpulse(profile, sampleRate, channelCount = 2) {
  const space = typeof profile === 'string' ? profileFor(profile) : profile;
  const rate = Number(sampleRate) > 0 ? Number(sampleRate) : 48000;
  const predelay = Math.round(space.predelay * rate);
  const tail = Math.max(1, Math.round(space.decay * rate));
  const length = predelay + tail;
  const channels = [];
  // -60 dB at the stated decay.
  const tau = space.decay / 6.9078;
  const tiltCoefficient = Math.exp((-2 * Math.PI * space.tilt) / rate);
  for (let channel = 0; channel < channelCount; channel += 1) {
    const data = new Float32Array(length);
    const random = mulberry32(seedOf(space.id + ':' + channel + ':' + rate));
    // Decorrelate the second channel by its own noise stream, scaled by width:
    // at width 0 both channels read the same stream and the tail collapses to
    // the centre, which is what a small interior should do.
    const shared = mulberry32(seedOf(space.id + ':shared:' + rate));
    let lowpass = 0;
    for (let i = 0; i < tail; i += 1) {
      const t = i / rate;
      const envelope = Math.exp(-t / tau);
      const independent = random() * 2 - 1;
      const common = shared() * 2 - 1;
      const noise = common * (1 - space.width) + independent * space.width;
      // Damping rises with time: 0.08 of the final coefficient at the onset,
      // all of it by the end of the tail.
      const progress = i / tail;
      const coefficient = clamp(space.damping * (0.22 + 0.78 * progress), 0, 0.985);
      lowpass = noise * (1 - coefficient) + lowpass * coefficient;
      data[predelay + i] = lowpass * envelope;
    }
    // Early reflections. Odd prime-ish spacing so they do not comb.
    const reflections = [1, 1.7, 2.6, 3.9, 5.3, 7.1, 9.4];
    for (let r = 0; r < reflections.length; r += 1) {
      const offset = predelay + Math.round(reflections[r] * space.predelay * rate * (channel === 0 ? 1 : 1.07));
      if (offset >= length) break;
      const sign = (r + channel) % 2 === 0 ? 1 : -1;
      data[offset] += sign * 0.42 * Math.exp(-r * 0.46) * (1 - space.damping * 0.5);
    }
    // One-pole high-pass for the tilt.
    let previousIn = 0;
    let previousOut = 0;
    for (let i = 0; i < length; i += 1) {
      const input = data[i];
      previousOut = tiltCoefficient * (previousOut + input - previousIn);
      previousIn = input;
      data[i] = previousOut;
    }
    channels.push(data);
  }
  // Unit energy per channel, so one wet-send value means the same amount of
  // room in every profile. See the header note.
  for (const data of channels) {
    let energy = 0;
    for (let i = 0; i < data.length; i += 1) energy += data[i] * data[i];
    const scale = energy > 0 ? 1 / Math.sqrt(energy) : 0;
    for (let i = 0; i < data.length; i += 1) data[i] *= scale;
  }
  return { id: space.id, sampleRate: rate, length, channels };
}

export const MAX_TONE = 20000;
export const MIN_TONE = 320;

/**
 * Air absorption. Distant sound is not just quieter, it is duller — the
 * reason a far rifle reads as a crack and a near one as a slap. Bandwidth
 * halves every `profile.air` metres, which is short in the wetlands and long
 * over open ice.
 */
export function absorptionAt(distance, profile = SPACE_PROFILES[DEFAULT_SPACE]) {
  const metres = Math.max(0, Number(distance) || 0);
  const span = profile.air > 0 ? profile.air : 20;
  return clamp(MAX_TONE * Math.pow(0.5, metres / span), MIN_TONE, MAX_TONE);
}

/**
 * Geometry occlusion. `clip` is the fraction of a ray from the listener to the
 * source that survives, as the interior collision model reports it: 1 is clear
 * line of sight, 0 is fully blocked. A blocked source is muffled, never
 * silent, because something audible behind a wall is a gameplay cue.
 */
export function occlusionAt(clip) {
  const value = clip === undefined || clip === null ? 1 : clamp(Number(clip) || 0, 0, 1);
  if (value >= 0.995) return MAX_TONE;
  return clamp(900 + (MAX_TONE - 900) * Math.pow(value, 2.2), 700, MAX_TONE);
}

/** One filter per voice, so the engine takes whichever of the two cuts more. */
export function voiceTone(distance, clip, profile) {
  return Math.min(absorptionAt(distance, profile), occlusionAt(clip));
}

/** Reverb send per bus. Ambience beds are already recorded wet and interface
 *  sounds live outside the world, so neither goes to the room. */
export const BUS_SEND = Object.freeze({ effects: 1, voice: 0.62, ambience: 0, ui: 0, music: 0 });

/**
 * How much of a voice goes to the room.
 *
 * The ratio rises with distance: a sound at arm's length is almost all dry,
 * one across the valley is mostly reflections. That ratio, not the dry level,
 * is what the ear reads as distance, and it is the reason the previous hard
 * 75 m cull sounded like sounds switching off rather than receding.
 */
export function sendFor(meta, distance, profile = SPACE_PROFILES[DEFAULT_SPACE], acoustics = 1) {
  // Point sources outdoors travel through the room. The diffuse looping
  // ambience already contains its own space and should remain dry.
  const bus = meta?.bus==='ambience' && distance!=null ? .72 : BUS_SEND[meta?.bus] ?? 0;
  if (!bus) return 0;
  const scale = clamp(Number(acoustics), 0, 1);
  if (!scale) return 0;
  const metres = distance === undefined || distance === null ? null : Math.max(0, Number(distance) || 0);
  // Non-positional voices (UI-adjacent cues, the player's own weapon) get the
  // close-field ratio: present, with just enough room to sit in the scene.
  const ratio = metres === null ? 0.45 : clamp(0.30 + metres / 42, 0.30, 1.6);
  return clamp(bus * profile.wet * ratio * scale, 0, 1);
}

/**
 * Ducking rules. The score and the ambience bed step back for the events the
 * player must not miss, and only those: a Guardian's phase warning, a blast,
 * their own death, a promotion. Everything else fights for its place on level
 * alone, which is how it should be — a mixer that ducks for a footstep has no
 * dynamics left when it matters.
 *
 * Depths are the floor the bus falls to, not the amount removed.
 */
export const DUCK_RULES = Object.freeze([
  Object.freeze({ test: /^suit\.death$/,            music: 0.26, ambience: 0.34, holdMs: 2200 }),
  Object.freeze({ test: /^weapon\.explosion$/,      music: 0.44, ambience: 0.40, holdMs: 1100 }),
  Object.freeze({ test: /^boss\..+\.defeat$/,       music: 0.40, ambience: 0.42, holdMs: 1800 }),
  Object.freeze({ test: /^boss\..+\.(?:1|2|3)$/,    music: 0.58, ambience: 0.50, holdMs: 1200 }),
  Object.freeze({ test: /^boss\..+\.strike$/,       music: 0.70, ambience: 0.62, holdMs: 700 }),
  Object.freeze({ test: /^ui\.(?:rank|complete)$/,  music: 0.46, ambience: 0.38, holdMs: 1500 }),
  Object.freeze({ test: /^ui\.mission$/,            music: 0.62, ambience: 0.50, holdMs: 1000 }),
  Object.freeze({ test: /^weapon\.(?:rocket|minigun)$/, music: 0.78, ambience: 0.70, holdMs: 600 }),
]);

export function duckFor(key, meta) {
  if (typeof key !== 'string') return null;
  for (const rule of DUCK_RULES) if (rule.test.test(key)) return { music: rule.music, ambience: rule.ambience, holdMs: rule.holdMs };
  if ((meta?.priority ?? 0) >= 9) return { music: 0.84, ambience: 0.76, holdMs: 500 };
  return null;
}

/**
 * Holds the current duck. A quieter, longer request always wins; a shallower
 * one is dropped rather than cutting the deeper duck short, so a rifle round
 * fired during a Guardian's defeat cannot pull the score back up over it.
 */
export class Ducker {
  constructor({ attack = 0.05, release = 0.42 } = {}) {
    this.attack = attack;
    this.release = release;
    this.depth = 1;
    this.until = -Infinity;
  }

  /** Returns the duck to schedule, or null when the standing one is deeper. */
  request(now, depth, holdMs) {
    const target = clamp(Number(depth), 0, 1);
    const until = now + Math.max(0, Number(holdMs) || 0) / 1000;
    if (now < this.until && target >= this.depth && until <= this.until) return null;
    this.depth = now < this.until ? Math.min(this.depth, target) : target;
    this.until = Math.max(this.until > now ? this.until : -Infinity, until);
    return { depth: this.depth, until: this.until, attack: this.attack };
  }

  /** Called on the mixer tick; returns the release to schedule, or null. */
  settle(now) {
    if (this.until === -Infinity || now < this.until) return null;
    this.depth = 1;
    this.until = -Infinity;
    return { depth: 1, release: this.release };
  }

  reset() {
    this.depth = 1;
    this.until = -Infinity;
  }
}

/**
 * The master tone and bus trims for a game state — the part of a mix that is
 * dramatic rather than physical.
 *
 * Critical health closes the master filter down and pulls the world back: the
 * heartbeat and breathing ZGE-28 already plays are a lot more effective when
 * everything around them goes muffled and distant. Combat lifts the effects
 * bus a little and steps the ambience bed down so the bed is not competing
 * with gunfire for the same midrange.
 */
export function mixTone({ health = 1, combat = false, interior = false, gentle = false } = {}) {
  const hurt = clamp(Number(health), 0, 1);
  let tone = MAX_TONE;
  let music = 1;
  let ambience = 1;
  let effects = 1;
  if (hurt <= 0.26) {
    const severity = 1 - hurt / 0.26;
    // Exponential, so the muffling is already obvious at a quarter health
    // rather than only arriving in the last few points.
    tone = MAX_TONE * Math.pow(0.14, severity);
    music = 1 - severity * 0.36;
    ambience = 1 - severity * 0.44;
  }
  if (combat) {
    ambience = Math.min(ambience, 0.74);
    effects = 1.08;
  }
  if (interior) ambience = Math.min(ambience, 0.9);
  if (gentle) {
    // Reduced intensity should mean less dynamic movement, not just less level.
    tone = Math.max(tone, 4200);
    music = 1 - (1 - music) * 0.5;
    ambience = 1 - (1 - ambience) * 0.5;
    effects = 1;
  }
  return { tone: clamp(tone, 1800, MAX_TONE), music: clamp(music, 0, 1), ambience: clamp(ambience, 0, 1), effects: clamp(effects, 0, 1.2) };
}

/** Master limiter settings. Reduced intensity trades headroom for a softer
 *  knee; the default is a limiter, not the broad 8:1 squash ZGE-28 shipped. */
export function limiterFor(gentle = false) {
  return gentle
    ? { threshold: -10, knee: 10, ratio: 8, attack: 0.006, release: 0.22, makeup: 1.06 }
    : { threshold: -3.2, knee: 2, ratio: 18, attack: 0.0018, release: 0.11, makeup: 1.22 };
}

export default { SPACE_PROFILES, spaceFor, renderImpulse, absorptionAt, occlusionAt, voiceTone, sendFor, duckFor, Ducker, mixTone, limiterFor };
