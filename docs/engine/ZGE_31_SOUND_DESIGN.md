# ZGE-31 sound design overhaul

ZekNova had a sound library. It did not have a mix.

[ZGE-28](ZGE_28_AUDIO.md) delivered 227 original cue banks, 497 takes, and a gameplay mapping for every one of them: footsteps per surface, every weapon, all twelve Guardians, all 26 building types. What it routed those cues through was a gain node and a panner. Every voice played dry, at full bandwidth, with no room around it and nothing moving out of its way. A rifle shot in the Shattered Frontier canyons sounded exactly like the same shot in a corridor. A shot seventy metres away sounded like a shot two metres away, only quieter — and at seventy-six metres it stopped existing, because the engine culled anything past 75 m rather than let it recede.

This pass rebuilt the signal path under the library. No new cue banks, no new assets of any kind: the same 228 files, mixed.

## What changed

| | Before | After |
| --- | --- | --- |
| Acoustics | None. Every voice dry. | Seven convolution rooms, selected by biome and by whether the player is indoors, crossfaded on entry. |
| Distance | Inverse gain rolloff, hard 75 m cull. | Air absorption per room, wet/dry ratio rising with range, cull at 112 m (54 m for detail voices). |
| Occlusion | Installation loops only, as an on/off low-pass. | Every world voice, as a continuous clip fraction from the interior collision model. |
| Imaging | `equalpower` for everything. | Unchanged by default; optional HRTF for cues at priority ≥ 5 (see below). |
| Dynamics | None. | The score and the ambience bed duck for blasts, phase warnings, player death and promotions. |
| Master stage | A 8:1 compressor at −9 dB, squashing loud scenes. | A limiter at −3.2 dB, 18:1, 1.8 ms, with makeup gain. |
| Health | A heartbeat and a breath cue. | Those, plus a master filter that closes and a world that pulls back as health falls. |
| Score transitions | Linear crossfade, ~3 dB dip in the middle. | Equal-power crossfade. |
| Player controls | Six faders, mute, reduced intensity. | Those, plus an **Acoustics** level and a **Headphone 3D sound** switch. |

## Synthesized rooms

Convolution reverb normally ships as recorded impulse responses. Six stereo 48 kHz recordings would have added megabytes to a game whose entire effects library is 5.1 MiB, and would have carried the same licensing question the two existing MP3 score tracks already carry. [`AcousticSpace.js`](../../src/game/audio/AcousticSpace.js) synthesizes each tail instead, from seeded noise with early reflections, progressive damping and a spectral tilt — deterministic for a given room and sample rate, so two clients hear the same space, and free of third-party provenance.

Each tail is normalized to unit energy and the convolver's own normalization is switched off, so one wet-send value means the same *amount of room* in a forest and in a canyon. The rooms then differ in character rather than in loudness.

| Room | RT60 | Predelay | Damping | Character |
| --- | ---: | ---: | ---: | --- |
| Open field | 1.30 s | 18 ms | 0.62 | The default outdoors. |
| Forest | 1.85 s | 12 ms | 0.74 | Dense and close; eats the top end. |
| Desert | 1.15 s | 22 ms | 0.55 | Wide, dry, almost no return. |
| Highlands | 3.40 s | 46 ms | 0.48 | Open rock, long sightlines, real slapback. |
| Arctic | 2.60 s | 28 ms | 0.30 | Hard and bright. |
| Wetlands | 1.45 s | 14 ms | 0.86 | Humid and damped. |
| Interior | 0.58 s | 5 ms | 0.66 | Small, boxy, narrow image. |

Rendering a room costs one array fill — the longest, Highlands, is 165 k frames per channel — and is cached per room and sample rate thereafter. All seven cost about 30 ms in total on this machine, 1–10 ms each once warm, so the mixer renders the listener's own room at unlock and then warms the remaining six one per idle slice. Paying for them in the opening seconds is better than paying for one at a biome border, which is the single moment the crossfade is meant to be inaudible.

## Signal path

```text
source → level → tone (air absorption ∧ occlusion) → panner ┬→ bus → trim → duck → master
                                                            └→ send → room ──┘ (returns on effects)
master → master tone (health) → limiter → makeup → speakers
```

`bus[name]` is still the public input node it was in ZGE-28, so GameSound's two score `<audio>` elements connect to `bus.music` unchanged and the QA probes that tap `voice.pan ?? voice.level` keep measuring at the same point. Trim and duck sit *after* the player's fader: neither can undo what the player set, and the fader stays where they left it.

Ambience beds never go to the room — they are already recorded wet, and sending a bed through a convolver smears it. Interface cues never go either: they are not in the world. The room returns through the effects fader, because that is where almost all of the wet signal originates and a player pulling effects down expects its reflections to come down too.

## Distance is now audible

Distance used to be gain alone. It is now three things at once, which is what the ear actually reads:

| Range | Low-pass | Reverb send (Highlands) |
| ---: | ---: | ---: |
| 3 m | 18.5 kHz | 0.13 |
| 20 m | 10.9 kHz | 0.26 |
| 70 m | 3.1 kHz | 0.54 |

Bandwidth halves every `air` metres, which is 11 m in the wetlands and 30 m over open ice. The rising wet/dry ratio is what makes a far shot *recede* instead of merely quieting, and it is the reason the 75 m cull could go: a distant rifle is now a dull crack with a tail, which is both more honest and more useful as a cue about where a fight is.

## Headphone imaging, and why it is off

HRTF panning is the better externalization on headphones and it is wired in, but it ships **off**. Its interaural crosstalk cuts raw channel separation to well under the 3:1 ratio ZGE-28's spatial probe measures and treats as the contract — and on speakers that crosstalk is a loss rather than a gain. Turning it on by default would have meant weakening an existing acceptance criterion to suit a taste call, so instead it is a player switch (**Headphone 3D sound**) that applies to cues at priority ≥ 5 while the detail layer stays on equal-power. The default path measures exactly as it did before this pass.

Occlusion uses the same filter. The interior collision model already answered "how much of this line of sight survives" for installation loops; every world voice asks it now, so an enemy calling out from behind a wall is muffled rather than fully present. A blocked source is never silenced — something audible behind a wall is a gameplay cue.

## Dynamics

The score and the ambience bed step back only for the events the player must not miss. A mixer that ducks for a footstep has nothing left when it matters, so the rules list is short and explicit: player death (to 0.26 for 2.2 s), blasts (0.44), Guardian defeats and phase warnings, promotions and mission completion, with a shallow 0.84 nudge for anything else at priority 9. A shallower request can never lift a deeper one — a rifle round fired during a Guardian's defeat cannot pull the score back up over it.

The release is scheduled at the same moment as the duck rather than waited for on the mixer tick, so a paused game, a hidden tab or a GameSound that never installed cannot leave the score pinned under a duck that never lifts.

Critical health closes a filter across the master bus and pulls the score and the bed back with it. The curve is exponential, so the muffling is already obvious at a fifth of health rather than arriving only in the last few points, and it bottoms out at 2.8 kHz. The heartbeat and breathing ZGE-28 already played are considerably more effective when everything around them goes distant. **Reduced sound intensity** halves all of this movement rather than only lowering level, and softens the limiter instead of hardening it.

## Verification

| Check | Result |
| --- | --- |
| [Model and routing](../../tests/audio-mix.test.mjs) — `npm run test:audio` | 150 assertions on seven rooms, the absorption and occlusion curves, send ratios, every ducking rule, the ducker's precedence, the health curve, the limiter settings, and the whole node graph against a fake context. PASS |
| [Mix probe](../../scripts/audio/zge31-mix.mjs) — `npm run test:audio:browser` | Real Chromium, real `AudioContext`, real decoded banks, PCM tapped at the last node before the speakers. PASS. [Measurements](evidence/zge31/mix.json) |
| `npm run check` | PASS |
| [ZGE-28 acoustic scene](evidence/zge28/acoustic-scene.json) — the existing probe, re-run | PASS. Channel separation 86 vs 2.6e-6, far attenuation, occlusion, the interior crossfade, all 26 installation loops audible, and the mix — including the two new controls — persisted across a reload. |
| ZEK-22 choreography, music director | PASS, unchanged |
| [ZGE-28 suite, re-run in full](evidence/zge28/) — officer, campaign (WebGL and WebGPU), traversal, field, contact, room, authority, library decode | PASS. 28 campaign exercises per backend; every rank's weapons and special; eight surfaces; the shared room and the authority path. |
| [Cue coverage](evidence/zge28/coverage.json) — `node scripts/audio/coverage.mjs` | 227 registered cues, 224 routed and PCM-measured, 3 documented reserves (`weapon.special`, `impact.terrain`, `enemy.skyray.stride`). |
| [Performance A/B](evidence/zge28/soak-webgl.json) — `node scripts/audio/soak.mjs webgl` | PASS. Identical frame pacing with the audio layer on and off: see below. |
| [Gameplay capture](evidence/zge28/after-gameplay.webm) — `node scripts/audio/record-gameplay.mjs after` | Recorded, no page errors. |

Measured in the browser, at 48 kHz, in the Highlands room:

```text
room tail         wet 3.84e-4 vs dry 0.00e+0 (noise floor 4.77e-5)
brightness        near 2343 Hz vs far 1714 Hz   (spectral centroid)
voice filter      near 18450 Hz vs far 3094 Hz
reverb send       near 0.1265 vs far 0.544
score under blast 2.12e-1 → 9.31e-2 → 2.12e-1  (ducks 56%, recovers fully)
```

The control for the tail measurement is the same shot with the Acoustics level at zero, which leaves no measurable energy after the sample ends; the room leaves energy an order of magnitude above the noise floor. Stepping indoors and back out switched the room and restored it.

### What the mix costs

Two 180-second blocks of identical published scene and identical input schedule, WebGL, garbage collected only at block boundaries, with the whole audio layer stubbed out of `main.js` for the control arm:

```text
                 frames    p50      worst frame   stalls >=250ms   heap (first -> last)
audio off        10,934    16.70ms  16.8ms        0                34.3 -> 35.9 MB
audio on         10,934    16.70ms  16.8ms        0                35.2 -> 37.1 MB
```

Convolution is not free, but it is not visible either: the two arms are indistinguishable at 60 fps, and the whole layer — two convolvers, 12.3 MiB of decoded banks, up to 15 concurrent voices and their filters — costs about 1.2 MB of retained heap. The eight 250 ms frames ZGE-28 recorded with audio on did not reappear in either arm. What this soak does not exercise is a biome border: the scene never changes room, so the one-off impulse render (1.4-27.9 ms, sliced across idle callbacks) is outside the measurement.

### The cue this suite found

Re-running [officer-audio.mjs](../../scripts/audio/officer-audio.mjs) failed on `weapon.ensign.special`, and the cause was not the mix. The cue hung off a wrap of `game.specialAttack`, and [CompanionDrone.js](../../src/game/companion/CompanionDrone.js) replaces that method and fires the companion cannon **without calling through** — so for all three authored ranks the loudest cue in the kit had been requested by nothing at all. It now reads the special gauge's falling edge on the mixer tick instead (`specialCue` in [GameSound.js](../../src/game/audio/GameSound.js)), which no later override can route around; nine assertions cover the gate and the probe measures all three ranks' specials.

Two probes also lost their first keyboard gesture and attached the meter to an `AudioContext` that did not exist yet. That race was in the harness, not the engine: `arm()` in [pcm-probe.mjs](../../scripts/audio/pcm-probe.mjs) now presses until the context is running.

## Boundaries

What this pass did not do, stated plainly:

- **No listening grade.** Every number here is a measurement, not a judgement. No independent listener has graded the new mix, in either direction, and the ZGE-28 human review covers the old one.
- **The performance A/B covers one scene on one machine.** The WebGL arm is measured and clean; the WebGPU arm of the soak was not re-run, no biome border is crossed inside the measurement, and nothing here speaks for a slower machine than this one.
- **No rooms for the five authored worlds.** Verdant Reclamation and the others keep their own ambience bed but share the biome rooms. Whether, say, Eclipse Basin wants an acoustic of its own is a design question nobody has asked yet.
- **Combat stingers are still unwired.** `CombatAudioDirector` can now be handed the shared mixer and will route through it, inheriting the fader, the mute and the room. Nothing constructs it in the live game, so this is a seam for whoever wires it up, not a change the player hears.
- **HRTF is unmeasured.** The switch is wired and tested for routing, but no probe grades what it does to the image, and it breaks the 3:1 separation contract by design when enabled.
- **The library decode ran in Chromium only.** `verify-library.mjs` grades all 227 banks and 497 takes in both Chromium and WebKit; the Chromium arm passes with no failures, and the WebKit arm could not run because that browser is not installed here (`npx playwright install webkit`).
- **Nothing committed.** These changes sit in the working tree alongside the uncommitted ZGE-28/29 work.
