# ZGE-29 end-to-end baseline and repair

**Verdict: PARTIAL.** The baseline found eight defects, all of them now fixed. Six were confirmed in the browser before and after the fix, and two were test-only. The fixes include two genuine long-session memory leaks, the WebGL frame stalls and a respawn kill loop. Nothing was committed, pushed, merged or deployed. Production release stays **NO** because of the open items under [What remains](#what-remains).

Start: HEAD `01c1bf3` on `codex/zge18a-ci`, with 3,155 changed or untracked paths left in place. The Phase 0 hash manifest covers 4,680 files (`artifacts/zge29/phase0/tree-sha256.txt`). Before ZGE-29 edited any file, it saved a byte copy in `artifacts/zge29/phase0/originals/`. [Rollback](evidence/zge29/ROLLBACK.md) · [Defect registry](evidence/zge29/defect-registry.json) · [Fixed-file manifest](evidence/zge29/fixed-file-manifest.json)

## How it was tested

All runs used Playwright Chromium on this Mac (Metal ANGLE) against the PHP application server from `tests/helpers/authority-server.mjs`. They followed the player routes: the title screen and **LAUNCH ZEKNOVA** for the campaign, the published world `zeknova-verdant-reclamation` rev 5, and its **World survey** selector for the six worlds and the patrol, landmark and arena entries.

Before/after comparisons used A/B request routing: the probe serves the original file for `src/main.js` and `RenderModelRegistry.js` without reverting the working tree (`ZGE29_ORIGINALS`). Memory was always measured after three forced collections, between blocks of identical workload. Frame and long-task samples are read *before* those collections, so a collector pause is never counted as a gameplay stall.

The test suites were rerun rather than quoted. Old ZGE-25/27/28 probes that write into historical evidence directories were copied and redirected, so the historical evidence is unchanged.

## Defects found and fixed

| ID | Sev | Defect | Root cause | Before → after (measured in the game) |
| --- | --- | --- | --- | --- |
| D004 | P0 | Despawned enemies kept alive | `RenderModelRegistry.records` reconciled only on registration, once the count doubled (heap-snapshot retainer path) | Six-world travel rotation: +48 Object3D, +43 geometries, +30 materials each → flat (2048 → 2026) |
| D006 | P0 | Destroyed bind groups pinned by shared textures | three.js r185 `Bindings._destroyBindings` never removes groups from `textureData.bindGroups` (found with the sampling heap profiler) | Travel heap +1.59 MB/min → **+0.16 MB/min**; live allocations 2.09 → 0.91 MB |
| D005 | P1 | WebGL stalls of 140 ms–3.4 s | Render path linked shaders synchronously (`getProgramParameter`, 14,216 trace samples) and never used `KHR_parallel_shader_compile` | 12.6-min soak: long tasks 205 → 50, worst 3,408 → 425 ms, p99 73.4 → 33.3 ms |
| D008 | P1 | Respawn kill loop | Both Highlands world-Juggernaut slots resolved 0.4–15 m from the extraction point (engage range 15 m) | Lieutenant idle at spawn: 21 hits (HP 7), then 48 hits and death after extraction → 1 hit (HP 94) both times; slots 16–25 m away |
| D007 | P2 | Lieutenant model 404s | `model-lod-manifest.js` declared LOD tiers that were never built | 4× 404 and fallback warnings per lieutenant boot → none |
| D002 | P2 | ZGE-27.1 soak probe produced false failures | Dereferenced a by-design null aim, spun on skipped steps, let the 52 s first-contact modal pause death steps, removed buildings behind the manager, counted GC pauses as stalls | New probes: 0 step failures across six 12-minute mixed soaks |
| D001 | P3 | 5 engine tests failing | VM sandbox lacked `document` after the input-modal guard was added | Engine 342/347 → 348/348 |
| D003 | P3 | Mutation tests failing | Anchors drifted after the authored-environment guard | M3–M10 all killed, controls pass |

Each fix has a regression test (`tests/zge29-*.test.mjs`, 17 cases). The D004, D007 and D008 tests fail against the original files. The D006 test runs three.js's own `Bindings` class and documents the defect.

The fixes stay small and local:

- D005 and D006 are runtime installers in `src/game/`, wired from `src/main.js`. `?shaderCompile=sync` turns D005 off. They do not edit the vendored three.js segment.
- D008 is the only bundle change. The same edit went into segment 08 and the shipping bundle, and provenance gained a `beforeZge29` entry. The lineage tests pass.

**D005 tradeoff:** on WebGL, a material variant seen for the first time can appear a few frames late instead of freezing the frame.

## Memory and frame time

Workload: published world, captain. A *travel rotation* is the six survey worlds in order; *mixed* is travel, sprint course, three shots, construction menu selection, and death plus extraction every third cycle.

| Run (WebGPU unless noted) | Post-GC heap trend | Notes |
| --- | --- | --- |
| Travel, original | +2.67 MB/min, +1.10 MB per rotation | Three objects 2096 → 2382 |
| Travel, D004 only | +1.59 MB/min, +0.80 MB per rotation | 14 rotations |
| Travel, D004 + D006 | **+0.16 MB/min, +0.07 MB per rotation** | 14 rotations, 37.7 → 38.9 MB |
| No-travel mixed (sprint/combat/build/death) | Flat after warm-up (43.31 → 43.98 → 43.98 MB) | Renderer memory map shrank |

**Mixed soak, about 12.5 minutes per run, 10 blocks of 5 cycles, run in pairs:**

| Run | Post-GC heap (blocks 1→10) | Slope | Three objects | Long tasks (>100 ms) | Worst task | p99 frame | Worst frame |
| --- | --- | --- | --- | --- | --- | --- | --- |
| WebGPU original | 43.6 → 61.3 MB | +1.51 MB/min | 2168 → 2231 | 51 (38) | 364 ms | 31.7 ms | 1567 ms |
| WebGPU D004 only | 42.9 → 61.4 MB | +1.60 MB/min | 2085 → 2007 | 48 (35) | 415 ms | 26.7 ms | 1717 ms |
| **WebGPU final** | **41.9 → 40.9 MB** | **−0.08 MB/min** | 2111 → 2012 | **37 (22)** | 359 ms | **18.5 ms** | **683 ms** |
| WebGL original | 39.9 → 47.2 MB | +0.52 MB/min | 2186 → 2249 | 205 (188) | 3408 ms | 73.4 ms | 3400 ms |
| WebGL D004 + D005 | 40.0 → 45.9 MB | +0.45 MB/min | 2120 → 2020 | 50 (31) | 425 ms | 33.3 ms | 1333 ms |
| **WebGL final** | **39.5 → 38.7 MB** | **−0.10 MB/min** | 2097 → 2014 | **35 (21)** | 391 ms | **20.1 ms** | **383 ms** |

p50 and p95 were 16.7 and 16.8 ms in every run. Every run had 0 step failures, and the probes fired 69–99 shots per run with 54–77 hits.

**Memory is stable** under the repeated mixed workload on both renderers.

**Frame-time comparison caveat:** the original and intermediate runs included the probe's forced collection pauses in their frame and long-task samples; the final runs exclude them. The frame and long-task improvement is therefore directional. The memory comparison is exact.

**Remaining stalls:** the final runs still had 21–22 long tasks over 100 ms in 12 minutes, about one for every two world travels, plus 7 (WebGPU) and 3 (WebGL) frames of at least 250 ms. These were not individually attributed. In the one-rotation WebGL trace after D005, the two remaining long tasks were node-material code generation (100 ms) and a UI timer (158 ms) (O04).

The historical 3.7 and 2.7 MB/min figures came from 32-minute ZGE-27.1 soaks, which combined both leaks with probe-made building churn.

**Remaining memory growth** comes from bounded caches (animation trace capped at 160, pause history at 200, sound buffers by bank) and one by-design item: the AZL identity contract keeps every retired enemy id (O03).

## Gameplay matrix (post-fix, final code)

| Area | Result | Evidence |
| --- | --- | --- |
| Boot | Every rank playable. WebGPU campaign 3.4–4.3 s, published world 2.2–3.1 s. WebGL campaign 16.6 s (27.3 s before the fixes). 0 page errors. 0 HTTP 4xx after D007 | `gameplay/boot-worlds-*` |
| Worlds | The six survey worlds plus landmark, arena and five patrol variants (13 destinations) for ensign, lieutenant and captain on WebGPU, and captain on WebGL. Travel ~2.5 s | same |
| Movement | Walk 3.9–4.3 m/s by rank. Shift sprint 6.0–6.6 m/s, about 1.55× walk, in every open world. Release drops to walk within 350 ms. Backpedal, strafe, jump 0.77 m with a clean landing, sprint-jump. Blur and text entry clear held keys. Arena and Wetlands samples were limited by walls and water as expected | `probe-sprint-*`, `boot-worlds-*` |
| Combat | 17/17 cases correct, 17/17 reticle agreement: offsets 0–20° (hit up to 9°, miss from 13°, within the 7° acquisition plus edge gap), range 30 m hit / 48 m miss, overlap picks the nearer target, building cover blocks, Singularity 10-round burst with knockback, aim while walking, sprinting, jumping and strafe-sprinting. Tree trunks block, canopy does not | `probe-combat-*`, `probe-trees-post` |
| Peaceful creatures | Never damaged (11/11). The reticle once reported a lock on one, at the 1.2 s lock-lapse boundary (O05) | `probe-combat-peaceful-post` |
| Guardians | **12/12 on WebGPU and 12/12 on WebGL.** Each loaded its HQ model, showed the HUD, attacked (projectiles or officer damage) and moved, transitioned at about 65% and 30% health, and was defeated with nothing left behind | `gameplay/guardians-*` |
| Enemy archetypes | All six (stalker, saboteur, spitter, skyray, burrower, juggernaut) loaded and produced hurt and defeat audio. Travel and soak runs exercised spawn, despawn and patrols | audio and soak runs |
| Construction | **26/26 types placed through the real menu and restored after reload.** 19 placed in one session; the ZekNovan aid types each needed a fresh session because of the team-wide aid cooldown (O06). In all six survey worlds, cost was deducted exactly and an overlapping re-click was rejected; in Wetlands, enemy interrupts cleared the selection twice (designed). Damaged and destroyed states use private materials and leak nothing | `gameplay/construction-26-types.json`, `probe-worlds-survey-post`, `probe-states-post` |
| Audio (ZGE-28) | 28/28 exercises on each renderer with measured stereo PCM: 140 (WebGPU) and 144 (WebGL) distinct cue keys, no silent exercise, 0 errors | `gameplay/audio-campaign-*` |
| Multiplayer | Two authenticated officers on the pinned world release. PHP restarted mid-combat, then each officer disconnected and reconnected, with the same server-owned outcome. Retry intents were idempotent and the reward receipt restored. In the mid-sprint reconnect, the remote officer stops while offline and resumes sprint on reconnect | `coop-forest-expedition.json`, `probe-mp-reconnect-post` |
| Persistence | Campaign buildings saved and reloaded (19/19 plus 7 targeted). Published-world files match their recorded hashes and visits write nothing (intended non-persistence) | `persistence.json` |

**Authority model:** Forest expedition combat is server-authoritative in multiplayer, with an authority epoch, receipts and idempotent retries. Campaign combat is still client-side. ZGE-29 did not change either.

## Test receipts

| Suite | Baseline | Post-fix |
| --- | --- | --- |
| `npm test` chain, run step by step | 43/43 steps pass | 43/43 |
| Engine (`node --test packages/*/test`) | 342 pass, 5 fail | **348 pass, 0 fail** |
| Previously unwired `tests/` files | 47/48 (mutation anchors) | 48/48 |
| ZGE-29 regression tests | n/a | 5 files, 17 cases, all pass |
| Runtime lineage and hash-pinned tests | pass | pass with the D008 provenance update |

## What remains

- **O07, P2:** world Juggernauts still patrol near the colony after spawning clear. D008 removed the spawn-on-top case, but whether to add a patrol exclusion zone is a design decision.
- **O04, P2:** WebGL still spends about 100 ms generating node-material shader code the first time a variant appears. WebGL campaign boot (16.6 s) is far slower than WebGPU (about 4 s).
- **O05, P3:** the reticle can show a lock on a peaceful creature at the lock-lapse boundary. No damage is applied.
- **O02, P3:** whether the HUD refreshes after an enemy interrupt forces explore mode was not verified.
- **O03:** retired identity ids grow by contract.
- Character rigs: ZGE-29 observed no load, calibration or dimension-guard failures for the three officer ranks, six enemy archetypes and twelve guardians across the boot, travel, guardian and audio runs, after D007. Companions, residents and the remote officer were seen only incidentally. Full per-character rig sign-off for the 31-entry roster remains PARTIAL, as in ZGE-26.1, and was not redone.
- Not run: human listening review, a real-device WebGL GPU profile, an over-30-minute soak on the final code, and Safari or Firefox.
- Source control: this work layers on the never-committed ZGE-19…28 tree. It cannot be committed alone until the owner commits that base (see ZGE-27-SCC closure).

{{RESULT_BLOCK}}
