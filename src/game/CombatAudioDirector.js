/**
 * ZekNova — procedural combat stingers
 * Location: src/game/CombatAudioDirector.js
 *
 * ZGE-31: this director may now be handed the shared GameAudioEngine, in which
 * case its oscillators land on that mixer's effects bus and inherit the master
 * fader, the mute, the room and the limiter like everything else. Without one
 * it keeps its own context and its ZEK-22 behaviour, which is what the
 * choreography test exercises. The reason to offer the seam at all: a stinger
 * wired straight to `context.destination` is a sound the player cannot turn
 * down, and that is a mixing bug waiting for whoever wires this up next.
 */
export const COMBAT_AUDIO_POLICY = Object.freeze({ maxVoices: 16, maxLayersPerEvent: 3, assetFilesAvailable: 0, source: "project-owned-procedural-synthesis" });
const PROFILES = Object.freeze({ normal:{frequencies:[310],duration:.045,gain:.012},heavy:{frequencies:[125,260],duration:.075,gain:.016},kill:{frequencies:[110,170,340],duration:.11,gain:.014},boss:{frequencies:[82,205],duration:.07,gain:.014},"boss-stagger":{frequencies:[58,116,232],duration:.13,gain:.017},defense:{frequencies:[420,620],duration:.06,gain:.01},player:{frequencies:[72,92],duration:.08,gain:.015},phase:{frequencies:[55,110,220],duration:.18,gain:.014} });

export class CombatAudioDirector {
  constructor({ windowRef = globalThis, engine = null } = {}) { this.window = windowRef; this.engine = engine; this.voices = new Set(); this.events = []; this.peakVoices = 0; }

  /** The shared mixer when there is one, else this director's own context. */
  target() {
    const shared = this.engine;
    if (shared?.context?.state === "running" && shared.bus?.effects) {
      if (shared.mix?.muted === true) return null;
      return { context: shared.context, destination: shared.bus.effects, shared: true };
    }
    if (shared) return null;
    const AudioContext = this.window?.AudioContext || this.window?.webkitAudioContext;
    if (!AudioContext) return null;
    this.context ||= new AudioContext();
    if (this.context.state !== "running") return null;
    return { context: this.context, destination: this.context.destination, shared: false };
  }
  play(event) {
    const route = this.target();
    if (!route) return false;
    try {
      const context = route.context;
      const role = event.target === "player" ? "player" : event.kind || "normal", profile = PROFILES[role] || PROFILES.normal;
      let layers = 0;
      for (const frequency of profile.frequencies) {
        if (this.voices.size >= COMBAT_AUDIO_POLICY.maxVoices) break;
        const oscillator = context.createOscillator(), gain = context.createGain();
        oscillator.type = layers === 0 ? "triangle" : layers === 1 ? "sine" : "square";
        oscillator.frequency.setValueAtTime(frequency, context.currentTime);
        gain.gain.setValueAtTime(profile.gain / profile.frequencies.length, context.currentTime);
        gain.gain.exponentialRampToValueAtTime(.0001, context.currentTime + profile.duration);
        oscillator.connect(gain).connect(route.destination); this.voices.add(oscillator); this.peakVoices = Math.max(this.peakVoices, this.voices.size);
        oscillator.onended = () => { this.voices.delete(oscillator); oscillator.disconnect?.(); gain.disconnect?.(); };
        oscillator.start(); oscillator.stop(context.currentTime + profile.duration); layers += 1;
      }
      this.events.push(Object.freeze({ id: event.id, role, layers })); if (this.events.length > 64) this.events.shift(); return layers > 0;
    } catch { return false; }
  }
  phase(id) { return this.play({ id, kind: "phase", target: "boss" }); }
  snapshot() { return Object.freeze({ activeVoices: this.voices.size, peakVoices: this.peakVoices, events: this.events.length, routed: this.engine ? "shared-mixer" : "own-context", policy: COMBAT_AUDIO_POLICY }); }
  dispose() {
    const context = this.context; this.context = null;
    for (const voice of this.voices) { try { voice.stop?.(); } catch {} }
    this.voices.clear();
    if (context && context.state !== "closed") context.close?.()?.catch?.(() => {});
  }
}

export default CombatAudioDirector;
