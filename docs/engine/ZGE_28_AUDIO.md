# ZGE-28 game audio

> The signal path described here was rebuilt in [ZGE-31](ZGE_31_SOUND_DESIGN.md): acoustics, distance, occlusion, ducking and the master stage. The library, the cue mapping and the coverage below are unchanged.

ZekNova now plays sampled effects through the shared Web Audio mixer. Open **Pause → Sound settings** for master, effects, ambience, voice and interface levels, mute and reduced intensity. The **Score** control sets the music level. The first click or keypress unlocks browser audio.

## Listen

| Capture | What to listen for |
| --- | --- |
| [Before](evidence/zge28/before-gameplay.webm) and [after](evidence/zge28/after-gameplay.webm) | Comparable campaign runs with the previous score and the new mix. Walking, sprinting, jump, landing and rifle fire. |
| [Arsenal](evidence/zge28/arsenal-gameplay.webm) | One Voidsting discharge, ten Singularity rounds, thirty Thunderclaw rounds, rotor release, rocket flight, explosion and reload. [Committed rounds](evidence/zge28/arsenal-gameplay.json) |
| Human review | The listener described footsteps and rifle fire against the music as “Clearly distinguishable at a comfortable level.” The feedback covers the first after recording. |

The arsenal recording contains 13 seconds of canvas video and stereo loopback audio. FFmpeg measured −13.2 LUFS integrated and −1.1 dBTP. In the arsenal capture, the first audio packet starts 33 ms after the first video frame. The final audio and video packet timestamps differ by 24 ms. Those offsets describe the recording timeline. Individual animation-to-sound delays were not independently measured. Human listening on other devices and across the full roster remains ungraded.

## Inventory and rights

The starting implementation had two MP3 score tracks and synthesized combat, phase and weather cues. It lacked a sampled movement, weapon, harvesting or construction library. The two score tracks retain their original exploration and boss selection, transitions and volume control.

The versioned library contains 227 original cue banks with 497 takes. Each bank has an Ogg/Opus delivery file and a 48 kHz, 24-bit FLAC master. Timings, individual takes, gain, priority, bus, source and delivery hashes are recorded alongside the two retained score tracks. The generator builds the new sounds from oscillators, filtered noise, transients and envelopes. It uses no external samples. The embedded artist credit for both MP3s is guerrilla_venture and their metadata identifies Suno. Commercial distribution entitlement for those existing tracks was not established. [Asset manifest](../../assets/audio/v1/manifest.json) · [Masters](../../assets/source-art/audio/v1/) · [Generator](../../scripts/audio/render-library.py)

The [coverage matrix](evidence/zge28/coverage.json) lists all 31 roster entries, all three rank loadouts, all 26 building types, all six worlds and every cue. Browser measurements detected all 224 routed keys. Each cue distinguishes a measured playback from a source mapping or a reserved sample. The roster includes alternate art and fallback representations of the same logical actor.

## Integration

| System | Player-facing behavior and evidence |
| --- | --- |
| Officers | Planted-foot transitions drive steps. Sprint changes timing, weight and gain. Bridge and hydro traversal can use rendered ankle motion. The primitive fallback reads its animated body-bob trough. Jump, fall, landing, dodge, turn, stop and contact have separate sounds. Landing gain follows vertical impact speed. |
| Weapons | Pulse, burst rifle and minigun discharge use the same committed rounds that spend ammo. The minigun shares one rotor. Rocket propulsion follows the live projectile and stops when the projectile returns to its pool. Ranked weapons and all three specials have distinct cues. [Officer and weapon output](evidence/zge28/officer-audio.json) |
| Damage | Accepted damage chooses suit pain, death, mechanical or organic impact, defense or stagger. Pain has a cooldown. Critical health adds quiet breathing and heartbeat. A missed shot and rejected damage generated no confirmation or pain in the officer probe. |
| Enemies and Guardians | Six enemy roles have distinct identities. Serephina uses harmonic layers, Sentinel Prime uses servo textures, Max uses heavy forge transients and the Juggernaut has low footsteps and charge cues. All twelve Guardians have phase warnings, strikes, movement and defeat cues. Encounter geometry supplies positions. |
| Harvesting | An accepted chop produces the tool swing and wood impact. The tree begins to crack and fall when its gameplay state changes. Ground contact follows the end of the visible fall. Rock tier selects stone or ore, with fracture and collection on depletion. Ammo crafting sounds when the inventory increases. |
| Construction | Selection, rejection and completed placement have distinct cues. The nearest operating, intact installation supplies the positional loop. Damage, destruction and repair follow health changes. The engine checks sabotage and utility availability. Each of the 26 building types produced output in a restored-record fixture with utility availability staged. |
| Worlds | The campaign follows the five biome bands. The five authored variants each contribute their own local ambience. A ceiling collision probe crossfades to the interior mix. Operational machinery attenuates with distance and can be low-pass filtered through geometry. [Spatial, interior, world and construction measurements](evidence/zge28/acoustic-scene.json) |
| UI | Selection, confirmation, refusal, mission start/completion, promotion and warnings use the interface bus. Existing HUD telegraphs and directional indicators remain available. |
| Multiplayer | Native campaign rooms carry short-lived movement and shot sequences on the existing 1.2 s heartbeat. The authority deck uses accepted shots and rendered peer feet. Reconnect establishes fresh sequence baselines. The deck gives the firing officer local feedback and confirms damage only after acceptance. [Campaign room](evidence/zge28/room-audio.json) · [Authority rehearsal](evidence/zge28/authority-audio.json) |
| Mixer | One context supplies music, effects, ambience, voice and interface into a master limiter. Shared decodes are bounded to 24 MiB and eight concurrent loads. A 24-voice priority limit bounds active nodes. Loop slots crossfade, pause clears active effects, and dispose disconnects nodes and closes the context. A failed Opus fetch successfully fell back to its FLAC master. |

## Verification scope

Chromium and WebKit decoded all 227 banks and 497 takes. Each take passed a PCM silence and clipping check. The maximum absolute decoded sample was 0.99785. The full gameplay probes ran in Chromium on verified WebGL2 and WebGPU contexts. The probes tapped actual stereo PCM downstream of voice gain and spatialization. Capture and human review also checked the combined speaker mix. [Decode results](evidence/zge28/library-decode.json) · [WebGL gameplay](evidence/zge28/campaign-webgl.json) · [WebGPU gameplay](evidence/zge28/campaign-webgpu.json)

Guardian tests stage saved-health checkpoints and exercise the real phase and pattern handlers. Construction tests stage utility availability. These are controlled listening positions and encounter states. Campaign progression still has its own acceptance tests. The server-room check used two independent signed-in clients. A receiver heard one initial shot, zero shots replayed on reconnection and one fresh shot afterwards. In the authoritative rehearsal only the firing officer heard confirmation for the accepted hit. Music, bus levels, global mute and reduced intensity survived a page reload.

| Renderer | Audio | Post-GC heap change | Worst block p99 | Longest frame | Frames ≥250 ms | Peak voices |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| WebGL2 | Off | +2.52 MiB | 233.4 ms | 383.3 ms | 4 | — |
| WebGL2 | On | +2.62 MiB | 250.0 ms | 349.9 ms | 8 | 14 |
| WebGPU | Off | +2.70 MiB | 16.8 ms | 16.8 ms | 0 | — |
| WebGPU | On | +2.79 MiB | 16.8 ms | 16.8 ms | 0 | 14 |

Each arm ran for about three minutes in Verdant Reclamation. The four runs were sequential, with the other browser QA probes stopped. The control disabled the new mixer and kept the existing score. Garbage collection ran outside frame sampling. Peak decoded cache residency reached 11.53 MiB for each renderer. Disposal left zero buffers, pending decodes and active voices. Post-GC heap grew in all four runs, with slightly higher growth in the effects-enabled runs. WebGL recorded eight frames of at least 250 ms with effects enabled and four with effects disabled. A single pair per renderer leaves causality and long-session stability unresolved. [WebGL A/B](evidence/zge28/soak-webgl.json) · [WebGPU A/B](evidence/zge28/soak-webgpu.json) · [Prior release assessment](ZGE_27_SCC_RELEASE_CLOSURE.md)

## Gameplay boundaries

Construction completes immediately. The game exposes no construction-progress timeline, free-swimming stroke, independently playable alternate companion or universal ballistic surface-contact result for misses. Shooting past an enemy therefore produces no material impact or hit confirmation. Shield hits require an accepted mitigation result. A Skyray has no grounded stride. The registry retains its unused stride, a generic special and a terrain-impact asset for tools and future gameplay. The matrix identifies the three unused entries. No independent 10-point listening grade was collected.

## Audio result

```text
=== ZGE-28 UNIVERSAL AUDIO RESULT ===

VERDICT=PARTIAL
SOUND_EVENTS_DISCOVERED=227 distinct catalog keys, including 3 reserved keys
SOUND_EVENTS_IMPLEMENTED=224 gameplay mappings with measured PCM for all 224
AUDIO_ASSETS_CREATED=227 Opus delivery banks, 227 FLAC masters, 497 rendered takes
AUDIO_ASSETS_LICENSED=227 original project banks; 0 imported effects; 2 pre-existing scores with unverified distribution entitlement

FOOTSTEP_SYSTEM=Animation contacts with primitive body-bob fallback
SHIFT_SPRINT_AUDIO=Same WebGPU test course, 6 walking footfalls and 11 sprinting footfalls in matched input windows
SURFACE_DETECTION=Grass, dirt, sand, rock, snow, metal deck, interior floor and hydro traversal measured
JUMP_AND_LANDING=Separate takeoff, airborne and weighted landing cues; no footfalls in the isolated jump capture

RIFLE_AUDIO=10 committed rounds in the recorded burst, plus empty and reload feedback
MINIGUN_AUDIO=30 committed rounds, single rotor slot, spin-up and spin-down
ROCKET_LAUNCHER_AUDIO=Launch, moving propulsion and endpoint blast measured
WEAPON_IMPACT_AUDIO=Accepted hit, organic, mechanical, defense and stagger routing; generic ballistic misses carry no surface result

PLAYER_DAMAGE_AUDIO=Accepted light/heavy pain, directional impact, low-health breath and pulse, death and extraction
ENEMY_AUDIO_COVERAGE=6 native roles, all 6 hurt and defeat pairs measured
BOSS_AUDIO_COVERAGE=12 Guardians, 36 phase warnings and 12 defeats measured on each renderer

TREE_CHOPPING_AUDIO=Swing, wood impact, crack, fall, ground contact and collection
MINING_AUDIO=Stone and ore impacts, fracture and depletion feedback
RESOURCE_COLLECTION_AUDIO=Harvest payout, pickup and ammo fabrication

BUILDING_AUDIO_COVERAGE=26 distinct operational loops measured; preview, rejection, completion, damage, wreck and repair
WORLD_AMBIENCE_COVERAGE=Campaign plus 5 authored worlds; interior and exterior transitions measured
UI_AUDIO=Selection, confirmation, refusal, mission start/completion, rank and warnings

POSITIONAL_AUDIO=Stereo direction, near/far rolloff and an obstruction filter exercised
MULTIPLAYER_AUDIO=Two-client campaign and authoritative reconnect tests; fresh peer shots play once, accepted hit confirmation stays local
AUDIO_SETTINGS=Master, music, effects, ambience, voice and interface; global mute, score mute and reduced intensity; settings reload verified

WEBGPU_AUDIO=28 Chromium campaign exercises passed on GPUCanvasContext
WEBGL_AUDIO=28 Chromium campaign exercises passed on WebGL2RenderingContext
MEMORY_REGRESSION=Three-minute post-GC heap growth, off/on: WebGL +2.52/+2.62 MiB, WebGPU +2.70/+2.79 MiB. Long-session growth unresolved
FRAME_TIME_REGRESSION=WebGPU worst block p99 16.8 ms in both runs. WebGL rose from 233.4 to 250.0 ms with effects enabled. Frames ≥250 ms rose from 4 to 8

REAL_BROWSER_AUDIO_TESTS=Stereo PCM taps, gameplay recordings, both Chromium renderers, Chromium and WebKit decode, two network transports
HUMAN_LISTENING_REVIEW=Footsteps and rifle clearly distinguishable at a comfortable level against music in the first after recording
MISSING_SOUNDS=0 silent or unmeasured routed keys in the combined fixtures. Three reserved banks have no supported trigger.

AUDIO_QUALITY_RATING=Unscored/10; listener feedback covers one mix and supplies no numeric grade
AUDIO_COVERAGE_RATING=10/10 for measured registry coverage (224/224 routed keys)
PRODUCTION_RELEASE_READY=NO
REMAINING_BLOCKERS=Long-session heap growth, WebGL frame spikes, existing score distribution rights and broader human mix review
```

The [contact probe](evidence/zge28/contact-audio.json) measured five enemy idle vocalizations in a stationary fixture, officer wall contact and a four-hit guardian stagger. The [traversal probe](evidence/zge28/traversal-audio.json) visited all eight surface types. The hydro course staged the late-campaign research gate. The [field probe](evidence/zge28/field-audio.json) exercised repairs and fabrication, including both a damaged and a wrecked building. Damage and wreck health were staged before invoking the native repair action. The [officer probe](evidence/zge28/officer-audio.json) exercised native weapon and special actions after applying each rank in a private world.
