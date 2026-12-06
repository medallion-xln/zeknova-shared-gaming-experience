# ZGE-27-SCC — Sprint, construction and combat integration

Separate from `ZGE_27_RELEASE_EVIDENCE.md` (the earlier "campaign and gameplay reliability" work, also numbered ZGE-27). Evidence for this sprint lives in `docs/engine/evidence/zge27-scc/`; reproducible probes in `scripts/zge27-scc-probes/` (run as `node scripts/zge27-scc-probes/<probe>.mjs "$PWD" [...]`).

## Phase 4 — source-control baseline (done first)

* Branch `codex/zge18a-ci`, HEAD `01c1bf3` (ZGE-18A). 295 working-tree entries were already uncommitted before this sprint. Everything after ZGE-18A, from ZGE-19 onward, has never been committed.
* `src/game/OfficerPresentation.js`, `assets/experience.css`, `src/game/AimAssist.js`, `tests/aim-assist.test.mjs`: **untracked, not ignored**. No rule in `.gitignore` excludes them; they were simply never committed. `experience.css` is loaded by `packages/zeknova-compat/src/directors.js`, and `OfficerPresentation.js` by `src/main.js`, so both are in the live build.
* Byte-exact copies of the four files plus `SHA256SUMS`, `HEAD` and the full `git status` are in `artifacts/zge27/baseline/` and re-verified intact at the end of the sprint. Because these files were never tracked, `git diff` cannot show their changes. Compare against that baseline instead.
* No checkout, reset, clean, commit, merge or deploy was performed.

| File | Baseline SHA-256 | Final SHA-256 |
| --- | --- | --- |
| src/game/OfficerPresentation.js | `83b9cfa5a146028c407b7af9a6fe69b0d2e1c3712a37e01d12b3b0fc8e1e6274` | `1d5bf8c01175608356175fd594416e90459c09d67fab68f57fb54a5db4a59c63` |
| assets/experience.css | `74722032a85c78716e37845fc48709faf187f4c4644f87a0fa9de504d814791e` | unchanged |
| src/game/AimAssist.js | `073afeb86eb1ee14718890917fe3ae494c3373979e78bba9bb2599bdcdcba3fc` | `0bbef41d599d711a1e09ce452d291351d3d77f9005349888d68c9b4d35dc345f` |
| tests/aim-assist.test.mjs | `ba0222b6aaf131263b4d9f5ff14d9bc16ed4f7e200e157ef3d0939266e7e2358` | `f7ea4365495804bdc6ced48daf158887c10375a654d89635705695db3850972f` |

**Shipping-runtime re-pin.** For the single-source weapon ranges, the shipped runtime `assets/index-02987539.js` and segment 05 now import `src/game/WeaponProfiles.js`. The values are unchanged (38/42/44 m). `src/runtime-reconstructed/provenance.json` records the previous hashes under `beforeZge27`, following the existing ZGE-24/25 convention:

* source: `fd728541…` → `1e1f3a71…`
* shipping: `f489f5bd…` → `cb4e79ca…`

`tests/runtime-lineage.test.mjs` passes 2/2.

**Files to include when a commit is authorised:** `src/game/{AimAssist,OfficerPresentation,WeaponProfiles,OfficerScale}.js`, `src/game/construction/{BuildingModels,buildingGeometry}.js`, `src/game/animation/CharacterMotion.js`, `src/multiplayer/{AuthorityGame,RemoteOfficerMotion}.js`, `src/main.js`, `assets/experience.css`, `assets/index-02987539.js`, the segment-05 and provenance changes, `assets/models/buildings/*.glb` (26), `assets/source-art/buildings/*`, the tests, and these docs. None of them is git-ignored.

## Phase 1 — Shift sprint

Sprint already existed in the native player (`OFFICER_SPRINT_RATIO = 1.55`, both Shift keys, stamina 18/s drain, text-field guard, blur/visibility clear). The server already owns MP sprint speed (6.2 vs 4.0 m/s, also 1.55×). Per the brief, the existing 1.55 spec is kept rather than the 1.65 fallback, and the existing stamina is kept rather than adding a new one.

Changes:
* `canSprint()` (in `OfficerScale.js`): backpedalling never sprints. Shift+S keeps normal speed and spends no stamina. Forward, diagonal-forward and A/D strafe sprint as before. The same rule is used in single-player (`OfficerPresentation` hides Shift from the native step) and in the MP client.
* Remote officers now play at a speed-matched stride (`CharacterMotion` `playbackRate`) relative to the authority layout's own walk speed, and report `sprint` state. Before this, a sprinting teammate foot-slid at walk cadence.

Verified in the browser:

| Check | Result |
| --- | --- |
| Measured speed (Ensign, Verdant) | walk 4.27 m/s, Shift+W 6.62 m/s (both Shift keys), Shift+D 6.61, Shift+S 4.25 (no sprint, 0 stamina) |
| Release Shift | 6.59 → 4.27 m/s within 350 ms |
| Sprint + jump | 6.59 m/s carried through ascent/fall |
| Blur mid-sprint / Shift while typing | controls cleared / no movement, text typed |
| Death → respawn | no movement while down; controls cleared; sprint works again at 6.59 |
| Pause mid-sprint | paused, speed 0 |
| Six survey worlds × three ranks | 18/18 sprint at exactly 1.55× rank walk speed (Ens 4.25→6.59, Lt 4.05→6.28, Capt 3.90→6.04); Shift+S never sprints |
| Multiplayer, two clients | Bob sees Alice at the server-accepted 4.0 (walk), 6.2 (sprint, remote state `sprint`), 4.0 (Shift+S) |
| Server anti-exploit (`tests/authority.test.mjs`) | peak = server sprintSpeed; direction ×500 clamped; non-boolean `sprint` → `invalid-sprint`; \|x\|>1 rejected; no state mutation |

Animation sync: the officer run clip's reference is 6.5 m/s against a sprint of 6.59, so playback is about 1.01×. Walk, run and idle blends are the existing ZGE-25/26 motion controller.

## Phase 2 — construction buildings (Blender MCP)

**Inventory.** 26 types: the 17 colony buildings in `HUMAN_BUILDINGS` (Ensign 7, Lieutenant 6, Captain 4) plus 9 ZekNovan aid projects. The full manifest (purpose, rank, cost, utilities, placement, footprint, collision radius, LOD triangles, previous visual, certification run) is in `docs/engine/ZGE_27_SCC_BUILDING_MANIFEST.json`. Before this sprint every building was runtime primitives, and **11 of the 17 colony types rendered as the same generic tower**: communications, capitol, hospital, university, transit, commerce, planetary_capitol, war_economy, defense_contractor, corporate_hq and stock_exchange.

**Blender production.** Blender 5.2.1 was driven through Blender MCP (`execute_blender_code`, `look`):
* Source: a reproducible kit plus one design function per building, in `assets/source-art/buildings/zge27_kit.py` and `zge27_designs.py`.
* Scene: `zeknova-buildings-zge27.blend`.
* Each GLB contains LOD0 (1.1k–6.6k tris), LOD1 (about 30–40% of LOD0), `COL_n` wall boxes, glTF extras (type, radius, height, kit `zge27-2`), shared PBR materials (metal/roughness plus emissive strength), per-primitive UVs, and a 2.4 m foundation skirt so pads never hover on slopes. The Habitat also has a level-2 module.
* Output: 26 GLBs, 4.92 MB total, in `assets/models/buildings/`.

**Integration** (`src/game/construction/BuildingModels.js`, installed from `src/main.js`; `?buildingModels=0` restores the procedural set). The native building manager stays authoritative, so records, costs, placement rules, utility links, damage, repair, persistence and MP sync are unchanged. On top of it, the layer:
* swaps each building group's contents for the GLB, including saves restored before the layer loaded;
* shows a placement hologram tinted valid or invalid;
* adds footprint-overlap validation;
* applies damaged visuals (emissive flicker) and destroyed visuals (flatten and fade, matching native);
* shows the upgrade module when `level >= 2`;
* tints for biome weathering;
* runs LOD switching at 55 m;
* lazy-loads each type on first use through the shared `getThreeAssetService` leases;
* releases leases on dispose (27 → 1 references).

**Collision.** The native circular footprint (`src/world/Collision.js`) stays the gameplay authority, shared with enemies. The GLB wall boxes (≥ 1 m tall, so steps stay walkable) are added to the officer and camera collision chain to cover walls that extend beyond the circle. Measured on a hospital wall on a 1.7 m slope: the officer stops 0.34 m outside the wall with colliders and penetrates 0.76 m without them. The camera clips at 0.48 of a ray into a wall. An officer inside a footprint (for example from an old overlapping save) can always walk out.

**Certification.** Real UI clicks drove the build dock and canvas in campaign sessions:
* **Coverage:** all 26 types placed with the final `zge27-2` assets across four sessions, each with model, LOD0+LOD1 and colliders confirmed.
* **Costs:** minerals and iron (which the economy doesn't produce) were deducted exactly for every placement. Produced resources drift by fractions from passive income during measurement.
* **Overlap:** overlap was rejected for every land type.
* **Persistence:** save → reload restored 42/42 records, and all 42 upgraded to the Blender models after reload.
* **Errors:** no load errors or fallbacks.

Screenshots: `colony-a-command.png`, `colony-b-*.png`, `zeknovan-aid-*.png`.

## Phase 3 — crosshair aiming

* Weapon ranges now live in one module (`src/game/WeaponProfiles.js`), consumed by the combat runtime and by the crosshair.
* Line of fire was added from the muzzle against terrain, building walls and world-kit solids. It applies to aim-assist acquisition, retained locks and the non-aim auto-target fallback. Assistance never targets an occluded enemy.
* Locks are dropped immediately when the target is defeated or despawned.
* **Thresholds:** acquisition is ≤ 7° to the **body edge**, retention ≤ 15° for 1.2 s.
* **The earlier "9° hit":** that offset was measured to the enemy's centre. At 14–18 m with a 0.7 m body radius, it is a 6.1–6.8° edge gap, inside the cone.

Live browser cases (isolated: only two QA enemies, no spawns, every pick and damage event logged, setup failures reported separately). Every case below passed, with the reticle agreeing with the outcome and zero wrong-target hits:
* 0°, 3°, 6° and 9° hit; 13° and 20° miss.
* Out of range (48 m) misses; 30 m hits.
* A peaceful creature (flags held for the shot) is not locked.
* Of two overlapping enemies, the nearer one is hit.
* An enemy behind a Solar Grid is not locked.
* A Singularity burst landed 10/10 on target with real knockback.
* Aiming while walking, jumping, strafe-sprinting, sprinting forward (6.57 m/s) and after movement all hit.
* Crosshair direction error was 0.000° in every state.

Two placements repeatedly fell inside terrain and are reported as setup failures, not results. Combat in the campaign is client-side; the only server-authoritative combat is the MP Forest encounter (PHP: 14 m, cone, line of sight), which is unchanged.

## Phase 5 — tests and performance

* **Unit:** aim-assist 13/13 (the original 6 preserved, 7 new); construction/sprint 6/6; authority 9/9 (1 new); runtime-lineage 2/2; runtime-required-behaviours 33/33; engine packages 347/347; combat ZEK-20/21/22 pass; game-mode, officer-rank and physics pass.
* **Performance:** headless Chromium on Metal, 20-building colony, Blender models vs `?buildingModels=0`:

| Metric | Result |
| --- | --- |
| Frame time | p50/p95/p99 16.7/16.7–16.8/16.8 ms in all four configurations (WebGPU and WebGL2 backend). This is the vsync cap, so GPU headroom is not measured. |
| Officer animation | about 0.22 ms per frame, unchanged |
| Triangles | within about ±3% |
| Boot heap | +2.4 MB (lazy loading) |
| Heap near the 20-type colony | **transient +22 MB**; settled heap after 15 s was not higher (GC-noisy) |
| Model load | 77 ms on WebGPU, 359 ms on WebGL for all 26 |

## Known limits

* No building upgrade gameplay exists (records are always level 1), so upgrade behaviour cannot be certified. Construction is instant, so no in-progress state is rendered.
* Biome weathering is implemented. Native-UI placements were certified in the highlands, desert and forest bands; wetlands were rendered via screenshots. Arctic was only covered by an earlier run on the pre-skirt assets.
* Trees and small rocks are not line-of-fire occluders.
* Not tested: multiplayer reconnect mid-sprint, and sessions longer than about 40 s of continuous sprinting.
* The colliders are axis-aligned boxes around rotated walls, so they're conservative by up to about 30% on diagonals.

```text
=== ZGE-27 GAMEPLAY & CONSTRUCTION RESULT ===

VERDICT=PARTIAL

SHIFT_SPRINT=PASS (both Shift keys; forward/strafe sprint; Shift+S backpedals at normal speed; text, blur, pause, death and respawn handled)
SPRINT_SPEED_VALIDATION=PASS (1.55x accepted movement on all 18 world x rank combinations; matches server 6.2/4.0)
SPRINT_ANIMATION=PASS (run clip ~1.01x at sprint speed; remote stride now speed-matched)
SPRINT_MULTIPLAYER=PASS (second client observes server-accepted 6.2 m/s and remote "sprint"; exploits rejected server-side)

BUILDINGS_DISCOVERED=26 (17 colony + 9 ZekNovan aid)
BUILDINGS_REBUILT_IN_BLENDER=26 (Blender 5.2.1 via Blender MCP; LOD0/LOD1, colliders, PBR, source .blend + kit)
BUILDINGS_INTEGRATED=26
BUILDINGS_CERTIFIED=26 (native UI placement with final assets)
CONSTRUCTION_PLACEMENT=PASS (native dock + canvas clicks; hologram valid/invalid; costs unchanged)
CONSTRUCTION_COLLISION=PASS (native footprint authority + wall colliders: stops 0.34 m outside vs 0.76 m inside without)
CONSTRUCTION_PERSISTENCE=PASS (42/42 records restored and upgraded after reload)
UPGRADE_FUNCTIONALITY=NOT AVAILABLE IN GAME (no upgrade path exists; level>=2 visual hook only)

AIM_ASSIST=PASS (7 deg edge-gap acquisition, 15 deg / 1.2 s retention, line of fire)
CROSSHAIR_ALIGNMENT=PASS (0.000 deg error stationary/walk/sprint/jump; reticle centred)
BURST_LOCK_RETENTION=PASS (10/10 Singularity rounds on target with knockback)
PEACEFUL_TARGET_EXCLUSION=PASS
WEAPON_RANGE_SINGLE_SOURCE=PASS (src/game/WeaponProfiles.js imported by runtime and crosshair; lineage re-pinned)
COMBAT_AUTHORITY=UNCHANGED (campaign combat client-side as before; MP Forest combat server-authoritative)

WORLDS_TESTED=6 survey worlds for sprint; buildings in highlands/desert/forest (UI) + wetlands (render)
OFFICER_RANKS_TESTED=3
BROWSER_TESTS=sprint, 18-cell matrix, multiplayer, death/respawn, 4 construction sessions, wall collision, 17 combat cases, 6 perf runs
UNIT_TESTS=aim 13/13, zge27 6/6, authority 9/9, lineage 2/2, runtime behaviours 33/33, engine 347/347
PERFORMANCE_REGRESSION=none in frame time (vsync-capped); transient JS heap +22 MB near a 20-type colony

REMAINING_BLOCKERS=nothing committed (authorisation required); upgrade gameplay absent; MP reconnect and long sessions untested; arctic/wetlands UI placement not certified on final assets
PRODUCTION_RELEASE_READY=NO (uncommitted working tree spanning ZGE-19..27; needs review and an authorised commit)
```
