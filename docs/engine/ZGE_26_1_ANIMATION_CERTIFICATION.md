# ZGE-26.1 character animation certification

**Verdict · PARTIAL.** The candidate improves officer ground contact, sustained weapon handling, guardian combat motions and encounter resource disposal. The test team exercised the 31-entry roster through scoped checks or recorded an explicit blocker. Full character signoff and production release remain open.

[Per-character matrix](evidence/zge261/character-matrix.md) · [Machine-readable results](evidence/zge261/character-matrix.json) · [Before-and-after gameplay](evidence/zge261/visuals/officer-before-after.jpg) · [Source fingerprints](evidence/zge261/source-snapshot.json)

## Roster and original assets

| Count | Reconciliation |
| --- | --- |
| 31 entries | 3 playable ranks, 3 rank companions, 6 enemy archetypes, 12 guardians, 2 resident roles, 1 remote officer, 3 procedural fallback groups and 1 alternate companion source. |
| 26 skinned or articulated entries | 24 skinned roles and 2 rigid articulated guardians, Max and Sentinel Prime. Local villagers and travelers reuse enemy body assets. The remote officer reuses the Ensign body. |
| 25 distinct Blender imports | The 28 entries with a file resolve to 25 distinct primary GLBs. Blender sampled animated bounds on 22 of those models. Max uses native articulated pivots and the two other models without evaluated animation are the fixed Ensign scout and the alternate Lieutenant source. |
| 5 entries without a confirmed rig | Ensign's scout is a rigid companion. The alternate Lieutenant companion is an inactive unskinned source. The three remaining entries group procedural officer, enemy and guardian fallbacks. |

The GLTFLoader audit covered 128 files, with 122 passing its structural decode checks and 6 quarantined. The six malformed standalones have zero runtime references. Six equivalent motion-only files bind to the supported run asset names and preserve all 432 original track samples. Their combined size remains **152,780 bytes**, down from **2,605,884 bytes**. All 122 original GLBs match their pre-edit SHA-256 hashes. [Blender results](evidence/zge261/blender-roster.json) · [Asset validation](evidence/zge261/assets.json) · [Exact run comparison](evidence/zge261/compact-runs.json) · [Asset integrity](evidence/zge261/asset-integrity.json)

## Officer movement and weapons

Planted feet stay anchored until the clip swings, the actor pivots, or available leg reach releases the contact. The foot solver samples weighted heel and toe geometry against the walking surface, compensates the pelvis, and steers the knees before aligning the upper body. Stops, landings and extraction have eased pose curves. Extraction now triggers on the native event even if health is restored between officer pose updates.

The weapon trace reproduced a harvest gesture interrupting minigun bursts while aim remained held. Active aim and recoil now take priority over the harvest gesture. Rifle recoil settles quickly, minigun recoil repeats within a short envelope, and the rocket launcher has a longer return. The support-hand solver rechecks its reach after each dominant wrist correction. Movement, aiming, damage, extraction costs, and network rewards still use the existing gameplay paths.

The continuous route used **W → W+Shift → release → S → D → Left Arrow → A → 2+Space** at the desert patrol, followed by the Highlands slope and **2 or 3 → right-drag → W+Shift+Z**. **X** selected rocket mode and **V** tested the Ensign rolling fire. The extraction case injected depleted health once and let the native game perform recovery. Aimed samples begin after 240 ms of held aim and exclude reload. Planted-foot slide compares consecutive grounded frames with both contact weights at least 0.75. Penetration comes from sampled skinned sole vertices below native terrain height. It is separate from ankle error against the estimated target.

| Metric | Before | Candidate |
| --- | ---: | ---: |
| Captured officer render frames | 3,707 | 4,230 |
| Walk p95 horizontal slide per planted frame, three ranks | 15.9–17.3 cm | 0.24–0.65 cm |
| Sprint p95 horizontal slide per planted frame, three ranks | 19.9–22.5 cm | 0.41–0.95 cm |
| Walk p95 boot penetration, three ranks | 14.7–19.5 cm | 0.55–8.23 cm |
| Sprint p95 boot penetration, three ranks | 17.3–22.8 cm | 2.68–6.59 cm |
| P95 held minigun reticle error, three ranks | 114.1–117.7° | 0.00–0.022° |
| P95 held rocket reticle error, three ranks | 116.7–139.2° | 0.00–0.009° |
| Exact shot callback samples | 124 | 124 |
| Maximum support-wrist gap across the sampled shot callbacks | 9.87 cm | <0.01 cm |

The largest candidate shot callback barrel error was **0.00000191°**. The result measures alignment from the muzzle to the actual endpoint. Continuous reticle alignment is measured separately from the callback. The Lieutenant's sloped route still recorded **15.37 cm** of peak boot penetration and the Ensign's sprint reached **33.8°** of knee angle change between sampled grounded frames. Hand measurements cover socket positions. Finger contact, weapon-to-armor intersections, and every reload, dodge, and interruption combination still require full visual signoff. [Before trace statistics](evidence/zge261/continuous-before.json) · [Candidate trace statistics](evidence/zge261/continuous-candidate.json)

## Creature and guardian motion

Juggernaut braces before charging or slamming, drives the upper body into contact, and recovers on a longer return. Burrower uses its own jaw, tail and foreclaw joints for emergence. A browser loaded all six native enemies with changing joints. Stalker, Saboteur, Spitter, Skyray and Burrower passed **25 patrol outcomes** across the five published worlds. A separate Juggernaut fight exercised a native defeat and sampled its motion. Resident tests observed skeletal playback and displacement using the existing paths. [Enemy loads](evidence/zge261/enemy-archetypes.json) · [Published patrols](evidence/zge261/published-patrols.json) · [Juggernaut fight](evidence/zge261/juggernaut.json) · [Residents](evidence/zge261/residents.json)

All 12 guardians produced native attack formations and changing joint or pivot poses in each of their three phases. The fixture staged each health threshold once and let the browser run the normal renderer and input loop. It staged defeat for 11 guardians and used the native G action to stand Max down after a staged diplomatic prerequisite. All 12 exits released the rendered model and emptied the projectile pool in practice mode. Authored victory and defeat motion remain separate gates.

| Reviewed guardian | Motion observed |
| --- | --- |
| Serephina | Resonance, Rising Chorus and Full Canticle play on their respective phases. The latter two vary the free-arm sweep, head accent and cadence from the local authored cast while preserving the staff-side authored keys. Repeated warning cues preserve active playback. |
| Sentinel Prime | Observation, Adaptation and Prime Ascension remain the phase stances. Spiral, cross and pocket formations produced Null Discharge, Aegis Pulse and Simulation Zero respectively in the tested route. |
| Max | The native bracing cue drives anticipation, recoil and recovery through the thorax, shoulders and knees. The back cannon is part of the Thorax mesh and follows that articulation. Independent cannon elevation, tracking and collision review need a separate pivot. |

[36 phase and 12 exit receipts](evidence/zge261/guardian-phases.json) · [Selected joint motion statistics](evidence/zge261/guardian-joint-motion.json) · [Representative visual frames](evidence/zge261/visuals/guardian-comparison.jpg)

## Gameplay and visual review

- All three officer ranks were exercised in each of the **six world variations**. The Ancient Convergence Ensign was retested successfully after an initial extraction timeout. The interior fixture passed doorway and camera clearance checks and measured a **0.37 m** ceiling-limited jump. [World matrix](evidence/zge261/native-worlds.json) · [Interior](evidence/zge261/interior.json)
- Both Forest officers saw the peer walk and fire and observed all three Serephina cues. The expedition survived a PHP restart and an independent phase-two offline reconnect. Each officer received **100 credits, 25 timber and 15 iron** once. Repeat intents and fresh authentication retained the same receipts. [Forest authority](evidence/zge261/forest-expedition.json)
- Studio captured 84 front, side and rear views of 28 asset-backed roster entries, including their shared variants and inactive source. Inspecting those views verifies silhouette, visible armor and pose presentation in that sample. They supplement the normal-camera gameplay captures. [Studio 1](evidence/zge261/visuals/roster-1.jpg) · [Studio 2](evidence/zge261/visuals/roster-2.jpg) · [Studio 3](evidence/zge261/visuals/roster-3.jpg) · [Studio 4](evidence/zge261/visuals/roster-4.jpg)
- The three native rank companions moved with the officer and both full-size mechs changed their skeletal poses. The three procedural fallback groups passed focused unavailable-model fixtures. [Companions and officer fallback](evidence/zge261/companions.json) · [Enemy and guardian fallback](evidence/zge261/fallbacks.json)
- The focused rigging, camera and authority suite passed 26 tests. Source structure, the gameplay release suite, animation decode and reverse patch checks also passed.

**Visual quality 7/10** reflects the recognizable silhouettes and preserved rig appearance in the inspected views, with contact and armor intersections still open. **Animation quality 7/10** reflects the measured foot and grip improvements, observed phase variety and remaining deformation and authored-motion gaps. **Gameplay readiness 7/10** reflects the world, interior and reconnect passes. Long-session retained memory and unresolved character gates keep the candidate below release readiness.

## Long-session performance and disposal

The matched runs launch the native Chromium renderer on an Apple M1 Pro and use the same 30-minute workload on both backends. Every minute they travel through published Verdant waypoints, request a stock enemy role, use normal movement and firing keys, and stage one guardian in the native World Survey after 29 seconds. The reproducibility fixture removes those scripted encounters between passes. The separate timeline records display frame intervals, native frame CPU, render-submission CPU, animation costs, live skeletons, renderer resources, post-GC heap and repeated GLB requests.

All four baseline and candidate sessions completed. Typical-window main-thread frame p95 went from **6.90 to 4.70 ms on WebGPU** and **6.70 to 4.40 ms on WebGL**. The candidate still retained **61.19 MiB on WebGPU** and **50.00 MiB on WebGL** above the warm-start JS heap after GC. The separate GPU timestamp probes rose from 1.90 to 2.88 ms p95 on WebGPU and 5.86 to 5.99 ms on WebGL. The WebGL candidate also recorded a 2.32 s main-thread outlier. The CPU improvement and encounter disposal results support the changes, with GPU performance and allocation budgets still open.

The six-cycle Serephina reproduction kept the waypoint and encounter fixed and sampled each inactive state after browser GC. Between cycles 1 and 6, reported renderer geometry growth fell from **154 to 30**, textures from **20 to 1**, and JS backing storage growth from **19.3 to 5.2 MiB**. The fix releases withdrawn patrol model leases and per-actor fallback geometry and materials at native encounter boundaries. The detached guardian's leased HQ model continues to use its existing cleanup. The parsed asset cache was stable at 19 entries during repeated cycles.

A follow-up Chromium heap query found **15 → 81** reachable `AnimationMixer` objects before the cleanup fix. The first cleanup pass reduced this to **15 → 21**. The six extra objects belonged to detached Serephina rigs and had zero cached actions. Clearing the retired model reference reduced the same six-cycle run to **15 → 15**, with every remaining mixer attached to the scene. The query covers the shared Three.js module. Pause history contributes to the growing DOM until its 200-entry cap. Other reachable heap growth still needs allocation attribution before certification.

[Performance comparison](evidence/zge261/performance.md) · [Targeted disposal before](evidence/zge261/lifecycle-before-disposal.json) · [First disposal retest](evidence/zge261/lifecycle-candidate.json) · [Mixer counts before](evidence/zge261/mixers-before-disposal.json) · [Detached mixer ownership](evidence/zge261/mixer-ownership-before-reference-clear.json) · [Final mixer counts](evidence/zge261/mixers-candidate.json)

## Unresolved blocker register

| Gate | Evidence and remaining blocker |
| --- | --- |
| Authoring and action completeness | Runtime poses cover some missing named motions. Every rank still needs authored directional, stop, dodge, hit, defeat and extraction review for its supported actions. Several enemy and guardian attack and defeat cases rely on procedural layers or shared locomotion. The matrix distinguishes those from clips. |
| Mixamo | Three Blender-exported neutral FBXs were retained and verified against their hashes. An authorized Adobe session and returned animation assets are needed for the external handoff. [Prepared file manifest](evidence/zge26-rigging/blender-handoff.json) |
| Contact and deformation | Lieutenant slope and stop contacts, high knee changes, reload and finger contact, cloth and armor clearance, and Max's integrated cannon need deeper review. The static views and sampled Blender poses cover selected orientations and poses. |
| Scope and persistence | The six worlds are verified for playable ranks. Other roles have focused published, practice or Forest coverage. The alternate Lieutenant asset has no active runtime role, and each grouped fallback has limited fixture coverage. This milestone uses staged health in the guardian review. |
| Memory and budgets | The encounter disposal fix reduces repeated renderer resource growth. Remaining retained memory and renderer work need a stable budget and allocation ownership review before device-wide release. [Performance comparison](evidence/zge261/performance.md) |
| Full production signoff | Every character is below the full certification threshold. The records report which gates were exercised and which remain open. |

## Reproduce and roll back

```sh
WORK=.local/zge261
node scripts/zge26-rigging/continuous.mjs "$WORK/replay" "$WORK/candidate-release-source"
node scripts/zge26-rigging/phase-frames.mjs "$WORK/phases" "$WORK/candidate-release-source" --verify-exit
node scripts/zge26-rigging/browser.mjs "$WORK/worlds" --all-ranks
node scripts/zge26-rigging/gallery.mjs "$WORK/gallery-replay"
node scripts/zge26-rigging/lifecycle.mjs "$WORK/lifecycle-replay.json"
node scripts/zge26-rigging/soak.mjs "$WORK/replay-WebGPU.json" WebGPU "$WORK/candidate-release-source"
node scripts/zge26-rigging/soak.mjs "$WORK/replay-WebGL.json" WebGL "$WORK/candidate-release-source"
node scripts/zge26-coop-browser.mjs "$WORK/forest-replay"
npm run test:gameplay-release
```

The before and candidate source snapshots are kept under `.local/zge261/` in this workspace. The runtime patch contains the exact differences between those snapshots. To roll back only the ZGE-26.1 runtime, run the check first. Apply the reversal only if the check succeeds on the intended checkout.

```sh
PATCH=docs/engine/evidence/zge261/runtime-rollback.patch
git apply --reverse --check "$PATCH"
git apply --reverse "$PATCH"
npm run check
```

All candidate changes and experiments remain in the local workspace. The protected GLBs match their original hashes.
