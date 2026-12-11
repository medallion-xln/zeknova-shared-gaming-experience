# Item 4: frame spikes and long-session memory

Machine: Apple M1 Pro, headless Chromium on the real GPU (ANGLE/Metal). The host was shared with
other heavy sessions during these runs (load average 40–220), so every comparison below is an
**interleaved A/B**: the baseline worktree (`perf/3-sturdy-tests`) and this branch ran back to back
on the same lane, and absolute numbers move with load. Raw results are in `artifacts/perf/`.

## Tools

- `scripts/perf/boss-stall-profile.mjs <WebGL|WebGPU> <serephina|cold-mire> <out>`: a warm round, then a
  traced round (Chrome trace + V8 sampling profile). Every main-thread task ≥ 50 ms is attributed to the
  JS that was on-CPU during it.
- `scripts/perf/memory-soak.mjs <WebGL|WebGPU> <minutes> <out> [--snapshots]`: cycles world visits and
  Guardian fights, records the post-GC heap each minute (OLS slope from minute 3), counts WebGL warnings,
  and with `--snapshots` diffs heap snapshots (minute 3 → end) by constructor.

## What caused the stalls and what changed

| Cause (profiled) | Fix | File |
|---|---|---|
| Shader programs for a new Guardian/enemy model compiled and linked inside a frame | `RenderPrewarmDirector`: hide a new model root, `compileAsync()` it (parallel link), upload its textures one per frame, reveal it when done or after 1.5 s. WebGL only; `?prewarm=0` disables | `src/game/RenderPrewarmDirector.js`, `RenderPerformanceDirector.js` |
| `Box3.setFromObject` on skinned meshes re-skinned every vertex (18–43 ms) in the explore camera | Seed bind-pose bounds once per geometry before measuring | `RenderPrewarmDirector.js` (`seedRestBounds`), `OfficerPresentation.js` |
| `refreshSkinnedBounds` ran a second per-vertex skinning pass for the bounding sphere (~20 ms per enemy) | Derive the sphere from the box it just computed | the three model-runtime copies (see below) |
| ~30 new TSL node materials built in one frame (Serephina's VFX) | `DeferredNodeBuild` "budget" mode: at most 6 ms of cold node builds per frame, further objects draw 1–3 frames later. `?nodeBuild=sync` disables | `src/game/DeferredNodeBuild.js`, `src/main.js` |
| Many `_completeCompile` (uniform block lookups, 24 ms) in one frame | Budget 4 ms of completions per frame; later ones finish next frame, bound against the bindings captured when deferred | `src/game/WebGLParallelCompile.js` |
| `ConvolverNode.buffer =` on a room change (13–37 ms on the main thread) | One prepared convolver per room, built in idle slices; a room change only re-patches a slot | `src/game/audio/GameAudioEngine.js` |
| **Memory**: three.js r185's WebGL backend never removes entries from `backend.vaoCache`; every disposed geometry left a VAO that also kept its deleted buffers alive in the driver | `WebGLVaoCache`: index VAOs by attribute id and delete them when the attribute is destroyed. `?vaoCache=keep` disables | `src/game/WebGLVaoCache.js`, `src/main.js` |

The node-build module also has an opt-in `?nodeBuild=async` mode (three.js `getForRenderDeferred`). It is
**not** the default: its queued builds can outlive the render object they were queued for, and soaks with it
logged `GL_INVALID_OPERATION … used but unbound uniform buffer` (bisected: present with it, absent with the
budget mode, absent on baseline).

## Results

Longest main-thread task in the traced round (ms), tasks ≥ 50 ms in brackets.

| Lane | Before | After |
|---|---|---|
| Serephina, WebGL, r3 / r4 (load ≈ 40–75) | 200.2 [4] / 168.7 [3] | 101.8 [1] / 82.3 [1] |
| Serephina, WebGL, r1 / r2 (load ≈ 105–180) | 211.5 [4] / 1511 [11] | 103.7 [2] / 89.0 [1] |
| Serephina, WebGPU, r3 / r4 | 199.5 [1] / 170.0 [2] | 133.0 [1] / 140.1 [2] |
| Cold Mire Siren first select, WebGL, r3 / r4 | 51.5 [1] / none | none / 53.4 [2] |
| Cold Mire Siren first select, WebGL, r1 / r2 (heavy load) | 239.6 / 280.5 | 94.9 / 153.7 |

WebGPU r1/r2 ran at load 145–190 and were dominated by 120–355 ms major GCs and tasks with no CPU
samples (the renderer thread was not scheduled), in both arms; they are in `artifacts/perf/` but not
comparable.

What is left: on WebGL the remaining ~80–100 ms Serephina task has only ~12 ms of JavaScript in it; the
rest is the GPU process (ANGLE) finishing work. On WebGPU ~65 ms of the remaining task is
`Pipelines.getForRender` creating render pipelines synchronously; three.js r185 has no budgeted path for
that.

Memory, 14-minute WebGL soaks (post-GC JS heap, slope from minute 3):

| Run | Slope MiB/min | First → last MiB | VAOs created minute 3 → 14 | WebGL buffer wrappers minute 3 → 14 |
|---|---|---|---|---|
| Before (with snapshots) | +0.352 | 37.7 → 47.6 | +985 | +2,831 |
| Before (no snapshots) | +0.085 | 37.8 → 49.1 | — | — |
| After, final code (10 min, no snapshots, two runs) | −0.256 / −0.365 | — | — | — |
| After, VAO release, async node build (with snapshots) | +0.064 | 37.5 → 49.4 | 0 (2,520 released) | +629 |

The JS heap tracks the renderer's geometry cache, which rises to ~1,300 geometries and drops when regions
unload. In these runs it does not climb steadily, so the ~0.5 MiB/min seen in the ZGE-35 30-minute runs was
mostly not JS heap. (That harness also kept ~108,000 frame samples in the page.) The leak these soaks did
find is the VAO cache. It grew with every visited region, and each VAO held its deleted vertex buffers in the
driver, which is GPU and process memory that `usedSize` does not show. With the fix, VAOs are released as
geometry is disposed (1,700–2,500 per run) and no warnings are logged.

## Command mode, first entry (perf/6)

Profiled with `scripts/perf/command-mode-profile.mjs` (real player path: enlist, LAUNCH ZEKNOVA, wait for
the world and the staged environment, press Tab, watch 8 s).

What builds on the first Tab:

1. **Command-only programs.** Command mode switches to an orthographic isometric camera. Planet ecology
   instance batches are made per type × LOD on first use, and the command camera's height selects LOD
   levels the field camera never does; with distant plants and props that is 9–17 program links.
2. **Shadows switching back on (the large one).** Under load the adaptive quality tier turns shadows off
   in the field (`Performance`/`Emergency` tiers). The command view is cheaper, frames recover, and a few
   seconds after Tab the tier turns shadows back on: three.js then rebuilds the program of every shadow
   receiver in view (~45 links, a 400–580 ms frame). This was the 433 ms frame in the first profile. It is
   not specific to command mode: it happens wherever the tier re-enables shadows.

Fix for 1: `CommandViewWarmup` (`?commandWarmup=0` disables). After the world streams in it asks the
ecology for its unused LOD batches (`PlanetEcology.prepareBatches()`: empty, hidden), collects what the
real command camera sees at its widest zoom (`game.commandViewCamera()`, provided by
`OfficerPresentation`), all LOD levels and the hidden batches included, and compiles one mesh per material
and vertex layout with `compileAsync()`, at most ~4 ms per frame, from inside the scene's own render call
so the programs match the render target the game draws into. It rescans every 4 s while the world changes.

Cause 2 could not be pre-compiled (compiling the shadows-on variants with `compileAsync()` while shadows
were off built nothing usable; a hidden real render built the right programs but took 5–27 s in one
frame). It is fixed at the source in perf/7, below.

Results, Apple M1 Pro, WebGL, interleaved A/B in one branch (`?commandWarmup=0` as control), three
runs each, runs where shadows did not switch during the window:

| | Warm-up on | Control |
|---|---|---|
| Program links after Tab | 12 / 13 / 9 | 16 / 17 / 15 |
| Longest frame (ms) | 117 / 117 / 133 | 217 / 83 / 167 |
| Total blocking time (ms) | 0 / 9 / 0 | 51 / 0 / 7 |
| Longest warm-up slice (ms) | 6 / 9 / 7 | — |

Software GL (SwiftShader) gave no usable comparison: frames there take 0.5–6 s regardless, boot takes
2–3 minutes, and in both control runs the game never entered command mode within the window
(`cmd-control-swgl-1/2.json`, mode `explore`), so there is nothing to compare the warm-up run
(`cmd-after-swgl-1.json`: 23 links, longest frame 6.1 s) against. The first profile's
`cmd-before-WebGL-1.json` (433 ms, 52 links) was a run where shadows switched back on.

## Steady shadows (perf/7)

Two automatic controllers switched `renderer.shadowMap.enabled` at runtime, and every switch changes the
program of every shadow receiver (three.js r185 keys the lighting part of each program on
`shadowMap.enabled` and `shadowMap.type`), so switching shadows back on rebuilt ~60 programs at once:

- the adaptive simulation tiers (`Performance` and `Emergency` had `shadows: false`);
- the FPS-driven graphics tier in the compatibility runtime (balanced → low after two windows under 42 FPS,
  back up after four windows over 57 FPS); 'low' turned shadows off.

Now neither changes `shadowMap.enabled` (`src/game/ShadowQuality.js`). Under load the shadow maps stay on
and are re-rendered every Nth frame (`shadow.autoUpdate = false`, `shadow.needsUpdate` on every Nth frame,
ticked by the adaptive director): N = 1 for Ultra/High/Balanced, 2 for Performance, 4 for Emergency and for
an automatic drop to 'low'. Shadows are off only when the game starts in 'low' (`?quality=low`, or a
low-power device), which never flips at runtime. Shadow map resolution is unchanged.
`?adaptiveShadows=toggle` restores the old on/off behaviour. `ZekNovaAdaptiveRuntime` gained
`quality()` / `stepQuality(±1)` for QA.

Visible change: on the low tiers shadows move in steps of 2–4 frames instead of switching off; the cost
of drawing them every 2nd/4th frame replaces the saving of not drawing them at all.

Results, Apple M1 Pro, WebGL, interleaved A/B (`?adaptiveShadows=toggle` as "before"), three runs each.

Shadow re-enable (`ZGE_SCENARIO=reenable`: tier forced to Performance, 4 s, back to Balanced):

| | Before | After |
|---|---|---|
| Longest frame (ms) | 1467 / 1583 / 1767 | 50 / 50 / 50 |
| Total blocking time (ms) | 438 / 202 / 333 | 0 / 0 / 0 |
| Program links | 56 / 61 / 64 | 2 / 2 / 2 |
| `shadowMap.enabled` writes during the run | 3 / 3 / 3 | 0 / 0 / 0 |

First Tab (machine lightly loaded: in the "before" runs shadows were already off and did not switch back
on inside the window, so this compares steady states, not the freeze):

| | Before | After |
|---|---|---|
| Longest frame (ms) | 100 / 217 / 67 | 117 / 133 / 150 |
| Program links | 11 / 15 / 7 | 9 / 10 / 7 |
| Total blocking time (ms) | 0 / 0 / 0 | 0 / 0 / 4 |

Test: `tests/shadow-quality.test.mjs` (now in `npm test` via `test:frame-spikes`) walks the adaptive tiers
up and down and the graphics tier to 'low' and back and asserts `shadowMap.enabled`/`type` are never
written, that refreshes happen every Nth frame, and that the flag restores the old writes.

## Runtime copies touched

The bounding-sphere fix is in all three copies of the model runtime (still byte-identical):
`assets/model-runtime-c96327ba.js`, `src/runtime-reconstructed/model/model-runtime.js`,
`artifacts/runtime-reconstruction/model-runtime-reconstructed.js`. Lineage hashes are updated in
`src/runtime-reconstructed/provenance.json` (`model.beforePerf4`). The compatibility runtime
(`index-02987539.js` and segments) was not changed.

## Behaviour changes to know about

- A new Guardian or enemy model on WebGL can appear up to ~1.5 s after it is spawned, while its shaders compile.
- New effects can appear 1–3 frames late on first use.
- The explore camera and `bodyOf()` measure skinned models by their bind-pose box instead of the animated
  pose.
- On the low adaptive tiers shadows update every 2nd–4th frame instead of switching off (perf/7).
- About 90 empty ecology instance batches exist from the start instead of on first use (one per type × LOD).
- `npm test` now includes `test:frame-spikes`. The audio-mix room-warming check waits for warming to finish
  (up to 10 s) instead of a fixed 600 ms, which failed once under load.
