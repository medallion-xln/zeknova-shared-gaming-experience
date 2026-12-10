# ZGE-30 companion drone and energy cannon

**Verdict: PARTIAL.** The companion is now proportionate, sits beside the officer and out of the aim zone, has a single bounded rotation controller, and the ensign/lieutenant super is a straight companion cannon that stops at cover. All of this was measured in the running game, not just in source tests. It stays PARTIAL because of the open items under [What remains](#what-remains), including two owner decisions. Nothing was committed, pushed, merged or deployed.

Start: HEAD `01c1bf3` with the uncommitted ZGE-19…29 tree left in place. The runtime bundle `assets/index-02987539.js` was **not** edited; it is byte-identical before and after (`0242e0ab…`). Original `src/main.js` saved in `artifacts/zge30/phase0/originals/`, with hashes in `artifacts/zge30/phase0/hashes-before.txt`.


## Scope after owner decision (2026-11-23): drone only

The owner chose **drone only**. ZGE-30 now manages only the ensign support scout and its super. The lieutenant and captain walking mechs are back to the bundle's own size (4.45/4.75 m), placement, motion and supers (Prismatic Laser Sweep, Command Missile Storm). Their profiles are kept in `CompanionMath.js` with `managed: false` so the walker paths stay available. A rank that isn't managed is handed back to native each frame (`releaseToNative`), which also covers a mid-session rank change. That handoff was exercised by the scope check, not by a live promotion.

Re-verified on the drone-only code (`artifacts/zge30/drone-only/`):
- Ensign: same results as the final pass below. Default camera 16.3%, aim-zone overlap 0, idle yaw 0. Cannon: 0° beam axis change, 0° barrel error, one damage application, cover and peaceful rules hold.
- Lieutenant and captain: machine scale 1 at native local (-3, 0.72/1.12, -2.4), native HUD titles, native supers fired (0 cannon fires), no chest emitter.
- Lieutenant worlds: 13/13 destinations, 0 page errors, 0 HTTP 4xx, death → respawn works.
- Tests: 32/32.

Consequence: the walker obstruction is back, because it is the native behaviour. The lieutenant's mech is 100% of viewport height at the right edge. The captain's mech crosses the camera plane and overlaps the aim zone.

The walker figures in the sections below describe the earlier managed-walker build. They are kept as a record of what was measured; they no longer describe the current code.

## Phase 1: what the companion was

| Item | Finding (bundle `assets/index-02987539.js`) |
| --- | --- |
| Model | `player.machine`, a child of the officer group. Ensign: `ensign-support-scout.glb`, one quantized mesh with no muzzle node, calibrated to 1.8 m tall and about 2.6 m wide. Lieutenant/captain: skinned walking mechs calibrated to 4.45 m and 4.75 m. |
| Why it looked oversized | Scale *and* placement. The ensign scout hovered at local (-2.2, 2.8, -1.3): to the camera's right **and behind the officer, between the officer and the lens**, 3.2 m from the camera. The walkers stood at (-3, 0.7/1.1, -2.4), also between officer and camera. Before: ensign 45–66% of viewport height (top clipped) with 74% aim-zone overlap; captain crossed the camera's near plane. |
| Rotation | `Player#animateMachine`: ensign `rotation.y += dt*0.8` (perpetual spin) plus a spinning torus; walkers `rotation.y = sin(t)*0.18` (wobble); mining `rotation.z` shake at ~7 Hz. Frame-accumulated, no target logic. |
| Follow | Rigid child offset, so it inherited every officer turn. |
| Targeting/attacks | `updateMechAssist` (auto beam every 0.9–1.45 s from the machine **body centre**). Supers: ensign "Solar Repulsor" (spinning charge VFX, beam from body centre, then radial AOE with **no cover check**), lieutenant "Prismatic Laser Sweep" (sequential beams that sweep round the officer), captain "Command Missile Storm". |
| Collision | None. Camera collision existed for the officer only. |

## What changed

New: `src/game/companion/CompanionDrone.js` (runtime installer) and `src/game/companion/CompanionMath.js` (pure rules). `src/main.js` gained six lines that install it after the ZGE-28 sound layer, never in authority expeditions or the editor. Runtime switch: `?companion=native` restores the old behaviour without a code change.

- **Size.** Measured per content with the model runtime's calibration contract. CPU skinned bounds are off by a unit factor for these rigs, so they were not used. Targets: ensign scout 0.60 m, lieutenant mech 0.80 m, captain mech 0.70 m (officer 1.82 m).
- **Follow.** The slot is to the camera frame's **left**, slightly behind (the officer already stands left of the reticle with the right-shoulder camera). It is rigid in the camera frame around a velocity-led anchor, and only the offset is smoothed, so camera turns and strafes never swing it toward the lens. As the boom shortens it tucks ahead of the officer. If the shoulder camera swaps to the left shoulder in a tight spot, it mirrors. Each candidate slot is fit-tested against walls, ceilings, trunks and rocks, with fallbacks to behind, above the head, the right side, and finally **stowed and faded**. Walkers need standable ground (no ledges or water). It fades below 2.2 m from the lens, and a screen guard ghosts it if it ever reaches the central aim zone.
- **Rotation.** One controller. Idle faces the officer; following faces the travel direction; combat yaws (drone also pitches) toward the assist target, using the same priority as the mech assist with acquisition dwell and range hysteresis. It is first-order, rate-capped (2–4.5 rad/s), takes the shortest path, and keeps its direction on a 180° request. The native spin, wobble and roll shake are gone. A late sync after the camera update means a same-frame officer turn cannot twist it.
- **Cannon (ensign + lieutenant).**
  - Stabilize 0.28 s, align and charge 0.9 s (aim tracks until 92% of the charge, then locks), fire 0.62 s, shut down 0.45 s, return. A 4 s watchdog backs it up, and it aborts on death, command mode or flight.
  - The beam is a white-hot core with a cyan sheath and electric-blue haze, starting at the real muzzle: the scout's front emitter, or a chest emitter added to the walkers.
  - VFX: muzzle flash, subtle charge arcs, a shockwave ring at the first hit, a fake ground light (no dynamic light), 22 instanced sparks and 8 debris.
  - Everything is allocated once at install, shown and hidden per fire, and disposed with the game.
- **Damage.**
  - The ray starts at the muzzle and stops at the first cover: terrain (bisection), trunks and rocks, world-kit solids, and walls/structures via `interiorCollision`.
  - Each valid hostile whose body the beam enters before cover takes damage **once**, through the game's own `damageWeaponTarget`.
  - Damage keeps the existing super values (`zkSpecialProfiles`: 120/155) and falloff, plus the bundle's Juggernaut facing armour. Bosses go through the boss branch of the same path.
  - Peaceful creatures are excluded (`isHostileTarget`), and the beam passes through them.
- **Audio.** Existing ZGE-28 banks on the shared engine, positional at the muzzle:
  - charge: `support.<rank>` plus a `weapon.rotor` loop ramped 0.55→1.35 for rising tension
  - discharge: `weapon.<rank>.special`
  - sustained beam: the loop at 1.65 plus `weapon.pulse`
  - impact: `impact.armor`/`stone`/`wood`/`structure`/`terrain`, plus `weapon.explosion`
  - shutdown: fade, then `support.<rank>` at a low pitch

  The loop slot is released on finish and on every interrupt. No new sound files were generated.
- **HUD.** The special panel reads SCOUT/MECH ENERGY CANNON and "24 m / 30 m straight beam" instead of "Laser Sweep / AOE".

**Authority:** campaign combat is client-authoritative, and the cannon is too. Expedition (`authority=1`) sessions never install the module, and their specials stay disabled by `AuthorityGame`. No server authority is claimed.

## Measured in the running game

Playwright Chromium (Metal ANGLE), PHP fixture server, real title-screen launch, real keys and mouse. The evidence is in `artifacts/zge30/final/`, written by `scripts/zge30/{snapshot,certify,worlds,perf}.mjs`.

**Before vs after, same spawn and same default camera** (`final/snap/{before,after}-<rank>-default.png`; the "before" arm serves the original `src/main.js` via request routing, without reverting the tree). Heights are a conservative projected calibrated box:

| Rank | Height before → after | Aim-zone overlap before → after | Idle yaw travel (3 s) |
| --- | --- | --- | --- |
| Ensign scout | 66.2% (top clipped) → **16.3%** | 0.738 → **0** | 2.29 rad → **0** |
| Lieutenant mech | 100% → **18.4%** | 0 → 0.024 (touches the zone's bottom edge at a ledge spawn) | 0.36 → 0 |
| Captain mech | 100%, crossing the camera plane → **18.3%** | 1 → **0** | 0.37 → 1.29 (a legitimate turn toward a world Juggernaut) |

**Movement** (`final/cert/certify-<rank>-<renderer>.json`). Officer at a common open test site, real WASD/Shift/Space and a right-drag camera turn:

| | Ensign WebGPU | Ensign WebGL | Lieutenant | Captain |
| --- | --- | --- | --- | --- |
| Idle / walk / sprint height | 16.3 / 16.1 / 16.3% | 16.3 / 16.2 / 16.3% | 17.4 / 17.4 / 17.5% | 17.5 / 17.5 / 19.1% |
| Strafe / backpedal / jump | 17.3–25.2% | 17.4–23.8% | 20.1–20.3% | 20.4–24.9% |
| Camera turn (boom compressed to ~3.1 m) | 21.3% | 20.4% | 22.6% | 22.7% |
| Aim-zone overlap while ≥50% opaque | **0** in every segment | 0 | 0 | 0 |
| Follow lag (max) | 0.05–0.95 m (0.95 only with the camera jammed at 0.9 m) | ≤0.72 m | ≤0.16 m | ≤0.57 m |
| Yaw rate cap / sign flips | ≤2.6 rad/s, ≤1 flip (backpedal reversal) | same | same | same |

Values above 20% occur only while the camera boom is compressed by terrain (camera 0.9–3.6 m from the officer's head), when the officer grows too. At 0.9 m the ensign mirrors to the far side and fades to 0.67–0.77 opacity.

**Rotation and tracking.**
- Walkers: final yaw error **0.01°**; a 171–175° target switch takes the shortest path with **0** direction flips; release returns to forward within 0.8–0.9°.
- Ensign drone: residual **5–9°** with one flip in the switch. Not root-caused; see What remains.

**Cannon** (ensign WebGPU and WebGL, lieutenant WebGPU; 6 fires each):

| Check | Result |
| --- | --- |
| Phases | stabilize → charge → fire → shutdown → idle every time; beam visible 1.04–1.07 s; total 2.23–2.26 s |
| Straight beam | beam axis change **0.0000°**, origin shift **0.0000 m** across all fire/shutdown frames; locked yaw drift 0° |
| Muzzle | origin 0.29 m (scout) / 0.41 m (mech) from the body centre; barrel error **0°**, yaw error 0° |
| Damage | one application: 1000 → 913.6 (ensign, stalker), 986 → 865.3 (lieutenant); no repeat over the following 1.2 s; 40-HP target killed (0 HP) |
| Cover | wall in the lane: beam stopped at the structure (5.1 m), hostile untouched; terrain and rock stops recorded |
| Peaceful | in real peace, a guardian stalker in the lane stays at 100 HP; the beam passes through it and hits a defense-objective hostile behind it |
| Death mid-charge | aborted, VFX removed, audio slot released |
| VFX/audio cleanup | VFX group out of the scene after every fire; `zge30.cannon` slot absent after every fire |

**Six worlds × three ranks** (`final/worlds/`; 13 destinations per rank: six survey worlds, landmark, arena and five patrols; captain plus lieutenant on WebGL as well):
- 0 page errors and 0 HTTP 4xx.
- 52 cannon fires: all fired, all reached `done`, no VFX or audio slot left behind.
- Death → respawn worked for all three ranks on the published route, and the companion snapped back beside the officer.
- At an uncompressed camera (8 of 13 destinations per rank), maximum height was ensign 21.4%, lieutenant 20.1–20.2%, captain 20.8%.
- With a compressed camera (desert, settlement, landmark: camera 0.9–2.9 m from the head), walkers reached 25–30%.

**Guardians:**
- The Mire Siren and the Obsidian Demon Knight were hit by the cannon on both cannon ranks (1069 → 1054, through the boss damage path).
- The Sunscar Colossus was not hit; see What remains.

**Captain:** Missile Storm is unchanged (gauge consumed, target damaged, HUD title intact, 0 cannon fires).

**Interior** (ZGE-25 doorway, corridor and 2.2 m ceiling fixture):
- Ensign: a ceiling or door forced the stow state in 19–23% of samples; maximum height while opaque 18.4–19.1%; up to **0.23 m** body penetration in 2–4 visible samples during transitions.
- Captain: 0.10 m penetration in 1 sample, and 27.5% height while the camera was 1.4 m from the head.
- Lieutenant: the run was **invalid** (the officer did not enter the corridor).

**Performance** (`artifacts/zge30/perf/`; 20 supers with walk/backpedal between them, post-GC after 3 forced collections, one run per arm, A/B against `?companion=native`):

| Arm | Heap Δ | Geometries / textures Δ | Frame p50 / p99 / max | Long tasks |
| --- | --- | --- | --- | --- |
| WebGPU ZGE-30 | −0.88 MB | −9 / 0 | 16.7 / 16.8 / 33.4 ms | 0 |
| WebGPU native | +6.05 MB | −11 / 0 | 16.7 / 16.8 / 16.8 ms | 0 |
| WebGL ZGE-30 | +5.04 MB | −9 / 0 | 16.7 / 16.8 / 33.4 ms | 0 |
| WebGL native | +16.42 MB | −9 / 0 | 16.7 / 16.8 / 33.4 ms | 0 |

There was no dynamic light, no shader added per fire, and no growth in geometry or texture counts. Heap deltas come from a single short run per arm, so they are directional. The ZGE-29 12-minute mixed soak was **not** rerun.

**Tests** (rerun, not quoted):
- `npm test` chain step by step: **44/44**.
- Engine: **348/0**.
- `tests/zge30-companion.test.mjs` plus ZGE-29 tests: **31/31**. The ZGE-30 file has 14 cases: controller bounds, shortest path, beam/cover/vertical extent, timeline, `zkSpecialProfiles` parity read from the bundle, Juggernaut armour parity that **runs the bundle's own function**, and source guards.
- Four mutations (armour factor, super damage, controller dead-band, cover stop) were each caught; the source was restored byte-identical.

## What remains

- **Walker mechs (owner decision: drone only).** The lieutenant and captain mechs are native again, so their camera obstruction is back.
- **Supers.** Only the ensign's super is the cannon. The lieutenant keeps Prismatic Laser Sweep, which still sweeps; the captain keeps Missile Storm.
- **Compressed camera:** at uncompressed cameras height reaches 21.4% (ensign) and 20.1–20.8% (walkers) in a few worlds; walkers reach 25–30% when terrain or buildings compress the boom. Aim-zone overlap while opaque stays 0. The 15–20% target holds at the default camera at spawn and in normal movement; it is not guaranteed under compression.
- **Interior:** up to 0.23 m transient body penetration during doorway transitions (2–4 samples). The lieutenant interior run was invalid.
- **Ensign drone tracking** settles 5–9° off a staged stalker with one direction flip (walkers 0.01°). Not root-caused.
- **Sunscar Colossus:** the cannon targets it but registers no hit (it moved 0.16 m). Likely its body extents or burrowed state; not investigated.
- **Mech assist** (the existing auto-fire, unchanged) still damages through walls (seen in the cover test: 1000 → 986 → 972). It is outside the super, but it is the companion's own fire.
- **Ensign campaign** ignores `player.health = 0` (Field Training). This is pre-existing and the same with `?companion=native`; death was tested on the published route.
- **Audio:** composed from existing ZGE-28 banks with pitch ramps. No new samples and no human listening review.
- Not run: the 12-minute soak on the final code, a real-device GPU profile, Safari or Firefox, multiplayer rooms (the module never installs under `authority=1`).
- Source control: layered on the uncommitted ZGE-19…29 tree. Nothing was committed.

## Rollback

`?companion=native` disables the module at runtime. To remove it, restore `src/main.js` from `artifacts/zge30/phase0/originals/src/main.js` and delete `src/game/companion/`. The bundle was never touched.

## Result

```
=== ZGE-30 DRONE & LASER RESULT ===
VERDICT=PARTIAL
DRONE_SCALE=PASS (ensign scout 1.8 m -> 0.60 m; lieutenant/captain mechs native by owner decision)
DRONE_SCREEN_OCCUPANCY=PASS at default camera (ensign 66.2% -> 16.3%); PARTIAL under compressed camera (up to 25%)
CAMERA_OBSTRUCTION=PASS for the drone (aim-zone overlap 0.738 -> 0; opaque overlap 0 in every movement segment); walker mechs native and still obstruct (captain crosses the camera plane)
FOLLOW_POSITION=PASS (camera-frame left/behind slot, velocity-led; lag <=0.1 m at normal camera)
IDLE_ROTATION=PASS (2.29 rad/3 s -> 0; spin and roll shake removed for the drone)
COMBAT_ROTATION=PARTIAL (bounded, shortest path; drone settles 5-9 deg off a staged stalker with 1 flip)
INTERIOR_COLLISION=PARTIAL (fit-tested slots + stow; up to 0.23 m transient penetration in 2-4 samples)
SUPER_LASER=PASS (ensign scout cannon; lieutenant/captain supers native by owner decision)
STRAIGHT_BEAM_ALIGNMENT=PASS (axis change 0.0000 deg, origin shift 0.0000 m, locked yaw drift 0)
CANNON_MUZZLE_ORIGIN=PASS (front emitter 0.29 m off body centre; barrel error 0 deg)
LASER_TARGETING=PARTIAL (reticle-near then nearest visible hostile; Mire Siren + Obsidian Knight hit, Sunscar Colossus not)
LASER_DAMAGE=PASS (existing 120 + falloff + Juggernaut armour via damageWeaponTarget; once per hostile; client-authoritative, no server authority claimed)
LASER_OCCLUSION=PASS (wall/terrain/rock/tree stop the beam; hostile behind wall untouched; peaceful untouched)
LASER_VFX=PASS (core/sheath/haze, flash, arcs, shockwave, fake light, pooled sparks/debris; nothing left in scene)
LASER_AUDIO=PARTIAL (six phases from existing ZGE-28 banks, positional, slot released; no new samples, no listening review)
WORLDS_TESTED=6/6 survey worlds + landmark, arena, 5 patrols (13 destinations)
OFFICER_RANKS_TESTED=3/3 (ensign managed; lieutenant/captain verified native)
BROWSER_TESTS=final pass (4 certify, 4 worlds, 6 snapshots) + drone-only pass (3 snapshots, 3 certify, 1 worlds); 0 page errors, 0 HTTP 4xx
REGRESSION_TESTS=npm test 44/44 steps; engine 348/0; zge29+zge30 32/32; 4/4 mutations killed
WEBGPU_PERFORMANCE=PASS (p99 16.8 ms, 0 long tasks, heap -0.88 MB vs native +6.05 MB over 20 supers)
WEBGL_PERFORMANCE=PASS (p99 16.8 ms, 0 long tasks, heap +5.04 MB vs native +16.42 MB)
MEMORY_REGRESSION=NONE DETECTED (geometry/texture counts flat; single short run per arm; 12-min soak not rerun)
REMAINING_BLOCKERS=compressed-camera occupancy; interior transient penetration; drone tracking residual; Sunscar Colossus miss; mech-assist fire through walls (pre-existing); native walker obstruction (owner-accepted); no listening review; 12-min soak not rerun
PRODUCTION_RELEASE_READY=NO
```

## Follow-up: no respawn next to water (2026-11-23)

The owner reported getting stuck in water. An in-game A/B showed the shoreline block is identical with and without ZGE-30; it is the game's own deep-water rule.

The cause of landing there: base extraction for every rank teleports to a hard-coded point (0, 6) with no water check, and the bundle's `findSafeSpawn` only keeps clear of the river.

Fix: `src/game/SafeRespawn.js`, wired from `src/main.js`. After any extraction (health restored from 0) or Position reset (R), if the officer is within 8 m of water, it moves them to the nearest dry, walkable, obstacle-free spot with 8 m clearance. The bundle is untouched. `?safeRespawn=0` turns it off. It is never installed in expeditions or the editor.

Measured in the game (`artifacts/zge30/respawn/`):

| Case | Before | After |
| --- | --- | --- |
| Lieutenant, campaign extraction ×3 | (0, 6), 1 m from water | (−3.1, 13.4), 9 m |
| Captain, campaign extraction ×3 | (0, 6) | 9 m |
| R reset from a shoreline (campaign) | 5 m | 9 m |
| R reset (published Verdant) | 1 m | 10 m |
| Published Verdant extraction | already more than 12 m from water | unchanged (not moved) |

- Tests: `tests/safe-respawn.test.mjs` 4/4; with the ZGE-29/30 tests, 36/36; `npm run check` passes.
- Not covered: the ensign campaign Field Training ignores `health = 0` (pre-existing), so its extraction could not be exercised there. Initial deployment and saved positions are not moved.
