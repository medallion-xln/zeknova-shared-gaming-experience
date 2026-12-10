# ZGE-25 combat and camera certification

ZekNova uses one native firing path for the pistol, rifle, minigun and launcher. Weapon preparation now aligns the rig to the shot the gameplay system selected. The existing projectile, damage, reward and authority paths still own the outcome.

## Findings and implementation

| Finding | Change |
| --- | --- |
| Heavy weapons had a dominant hand mount and muzzle marker, with no supporting hand target | Added per-weapon support grips and barrel reference markers. OfficerWeaponIK solves each arm by its measured segment lengths, rotates the dominant hand to the target and positions the supporting hand on the weapon. |
| Burst rounds could ignore shoulder pitch and start from a pose left over from the previous frame | One native shot helper now resolves camera aim, target, endpoint and current posed muzzle for every weapon. A wrist-relative barrel-ray solve accounts for muzzle offset and improves close-range launcher alignment. Each accepted round records its input and presentation timings. Native lock-on keeps its existing guided-round behavior. |
| Whole-body heavy weapon bracing interrupted lower-body locomotion | Supported officers now aim directly over the locomotion mixer. Blend transitions, velocity-derived cadence, backward playback, and action-driven recoil keep movement and weapon handling synchronized. Legacy callers retain their bracing fallback. |
| The camera could only test the terrain and heightless obstacle proxies | The optional interior collision registry adds separate swept camera and officer tests against the same static solids. Jump ascent checks the ceiling with the character's existing height and radius. |
| Character height diagnostics conflated sampled render bounds with physical size | Diagnostics now expose the model target separately from the posed render envelope. The inventory records rank, state and height so sampling a crouched or extended posture cannot be read as a world-wide scale change. |
| Enemy feedback used a generic reaction and lacked a Saboteur-specific attack signal | Skyray aerial posture, Burrower emergence and native Saboteur sabotage timing now contribute separate skeletal action observations. |

## Changed gameplay files

- Weapon presentation and collision. [OfficerWeaponIK.js](../../src/game/OfficerWeaponIK.js) · [OfficerPresentation.js](../../src/game/OfficerPresentation.js) · [InteriorCollision.js](../../src/game/InteriorCollision.js) · [ShoulderCamera.js](../../src/game/ShoulderCamera.js)
- Shipping weapon and model runtime. [index-02987539.js](../../assets/index-02987539.js) · [model-runtime-c96327ba.js](../../assets/model-runtime-c96327ba.js)
- Reconstructed source and provenance. [Segment 03](../../src/runtime-reconstructed/compat/segments/03-world-and-game-core.js) · [Segment 05](../../src/runtime-reconstructed/compat/segments/05-legacy-bridge-and-combat.js) · [Model runtime](../../src/runtime-reconstructed/model/model-runtime.js) · [Provenance](../../src/runtime-reconstructed/provenance.json)
- Rebuilt candidates. [Compatibility runtime](../../artifacts/runtime-reconstruction/index-reconstructed.js) · [Model runtime](../../artifacts/runtime-reconstruction/model-runtime-reconstructed.js)

## Reproduction

Run the `scripts/zge25-*.mjs` browser harnesses from the repository root. The benchmarks require Playwright Chromium and a local PHP server. `node scripts/zge25-performance.mjs` starts its own isolated server and runs the full workload matrix. `node scripts/zge25-report.mjs` rebuilds the generated reports and summary from the captured data. [IK and camera tests](../../tests/zge25-combat-camera.test.mjs) · [Evidence gallery](evidence/zge25/gallery.html)

The scope remains local gameplay and test fixtures. Variant play stays visit-only. Persistent team progression in variants and a complete player-earned campaign remain production gates. [Test report](ZGE_25_TEST_REPORT.md) · [Evidence gallery](evidence/zge25/gallery.html)
