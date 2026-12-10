# ZGE-24 test report

**Release verdict — PARTIAL.** The normal local launch passed the six-world smoke matrix. Persistent variant co-op, full campaign progression, comprehensive animation and camera coverage, and the strict 60 FPS frame-time budget remain open.

| Gate | Result | Evidence |
| --- | --- | --- |
| Six-world accessibility | PASS | Six normal library launches, five variation refreshes and six Studio reopenings after a PHP restart. |
| Enemy AI initialization | PASS | Five authored regional contacts in each variation and one native canonical contact. All 26 loaded their qualified model. |
| Enemy navigation and combat | PARTIAL | Native control defeats and removal in all six worlds. Patrol and pursuit traces across the five variations. Full role-by-role combat coverage and canonical biome traversal remain open. |
| Player physical proportions | PASS | Existing Ensign rig measured near 1.82 m at rest, with a neutral target of 1.82 m across officer ranks. Matched before/after capture at Verdant Reclamation. |
| Collider/model consistency | PARTIAL | Shared 0.34 m radius contract across movement and compatibility capsule. Six measured jump tests and zero observed foot gap at baseline. Exact interior door clearance remains unverified. |
| Third-person camera | PARTIAL | Orbit input and positive ground clearance in all six launches. Dense foliage, tight interiors, and ceiling collision lack comprehensive testing. |
| Jump and landing animation | PASS | Real Space input and an approximately 0.78 m apex in every world. Bone-bearing ascent, fall and grounded landing transitions. |
| Shooting and aiming animation | PARTIAL | Native shot timestamps, real damage and upper-body recoil in live combat. Two-handed IK, target alignment across elevations and all weapon/rank combinations remain open. |
| Enemy action animations | PARTIAL | Five variant archetypes loaded in-browser. Existing skinned locomotion and action reactions plus a new Burrower skin. Full clip and attack coverage per archetype remains open. |
| Guardian regression | PASS | Twelve canonical routing checks and twelve staged model/phase registrations. Live Serephina takeoff, firing, damage and projectile sequence. |
| World data integrity | PASS | Canonical world SHA-256 agrees with the baseline. Revision 4 content digests are preserved. The five patrol definitions were published as revision 5. |
| Studio persistence | PASS | Studio authoring and publication in all variants. Matching revision reopened in all six Studio projects after restart. |
| Existing automated tests | PASS | 347 engine, 16 Studio and 13 authority/combat tests. Registry lifecycle, reconstruction lineage, canonical routes and physics checks passed. |
| Performance p95 | FAIL | p95 16.70–16.80 ms and worst frame 33.30 ms over 26 scenes. The target was 16.67 ms. |
| Browser gameplay certification | PARTIAL | Real combat and controls across the normal launch paths. Full cooperative, canonical biome and all-rank coverage remain open. |

## Live gameplay results

| World | Native defeat | Damage received | Model height m | Jump apex m | Qualified contacts |
| --- | --- | ---: | ---: | ---: | ---: |
| zeknova | stalker | 6 | 1.83 | 0.78 | 1 |
| zeknova-verdant-reclamation | spitter | 67.76 | 1.73 | 0.78 | 5 |
| zeknova-shattered-frontier | spitter | 59.84 | 1.83 | 0.78 | 5 |
| zeknova-ashfall-meridian | spitter | 78.76 | 1.83 | 0.78 | 5 |
| zeknova-ancient-convergence | spitter | 67.76 | 1.83 | 0.78 | 5 |
| zeknova-eclipse-basin | spitter | 67.76 | 1.83 | 0.78 | 5 |

Combat used native keyboard firing and health. No scripted health changes or forced victories were used for the six-world combat sample or the live Guardian recording. The separate guardian asset test used staged selection and cleanup to verify registration.

## Performance

Apple M1 Pro with Playwright Chromium, Metal and a 1280 × 800 viewport. Each scene records 89 frame intervals after 13 leading requests. These tests used the new follow camera and measured active contact. The ZGE-23 published numbers used survey views. This is useful recovery evidence with a changed camera workload. It does not establish a controlled performance delta.

| World | Biome | Median ms | p95 ms | Worst ms | Reported MiB |
| --- | --- | ---: | ---: | ---: | ---: |
| zeknova | current | 16.70 | 16.80 | 16.80 | 175.8 |
| zeknova-verdant-reclamation | desert | 16.70 | 16.80 | 16.80 | 114.4 |
| zeknova-verdant-reclamation | forest | 16.70 | 16.70 | 16.80 | 114.5 |
| zeknova-verdant-reclamation | highlands | 16.70 | 16.80 | 16.80 | 115.0 |
| zeknova-verdant-reclamation | arctic | 16.70 | 16.80 | 16.80 | 115.9 |
| zeknova-verdant-reclamation | wetlands | 16.70 | 16.70 | 16.80 | 117.0 |
| zeknova-shattered-frontier | desert | 16.70 | 16.80 | 16.80 | 115.8 |
| zeknova-shattered-frontier | forest | 16.70 | 16.70 | 16.80 | 115.8 |
| zeknova-shattered-frontier | highlands | 16.70 | 16.80 | 16.80 | 116.6 |
| zeknova-shattered-frontier | arctic | 16.70 | 16.70 | 16.80 | 117.1 |
| zeknova-shattered-frontier | wetlands | 16.70 | 16.70 | 16.80 | 118.0 |
| zeknova-ashfall-meridian | desert | 16.70 | 16.80 | 16.80 | 117.4 |
| zeknova-ashfall-meridian | forest | 16.70 | 16.80 | 16.80 | 117.8 |
| zeknova-ashfall-meridian | highlands | 16.70 | 16.80 | 33.30 | 118.1 |
| zeknova-ashfall-meridian | arctic | 16.70 | 16.80 | 16.80 | 120.4 |
| zeknova-ashfall-meridian | wetlands | 16.70 | 16.70 | 33.30 | 121.4 |
| zeknova-ancient-convergence | desert | 16.70 | 16.80 | 16.80 | 113.4 |
| zeknova-ancient-convergence | forest | 16.70 | 16.80 | 16.80 | 115.6 |
| zeknova-ancient-convergence | highlands | 16.70 | 16.80 | 16.80 | 116.0 |
| zeknova-ancient-convergence | arctic | 16.70 | 16.80 | 16.80 | 116.5 |
| zeknova-ancient-convergence | wetlands | 16.70 | 16.80 | 16.80 | 117.3 |
| zeknova-eclipse-basin | desert | 16.70 | 16.70 | 16.80 | 120.9 |
| zeknova-eclipse-basin | forest | 16.70 | 16.70 | 16.80 | 121.3 |
| zeknova-eclipse-basin | highlands | 16.70 | 16.70 | 16.80 | 121.8 |
| zeknova-eclipse-basin | arctic | 16.70 | 16.80 | 16.80 | 122.3 |
| zeknova-eclipse-basin | wetlands | 16.70 | 16.70 | 16.80 | 122.9 |

No captured browser page exception was reported. Chromium logged existing Three.js version and clock warnings and the canonical world reported missing UV attributes on some geometry. The route, camera, animation, enemy and timing logs retain the raw values.

Native construction placement was repeated at revision 5 in all five worlds through the live game's resource and building APIs. Each world placed a Solar Grid and Water Works and emitted no API writes. This was a construction integration check. The separate two-officer Forest authority rehearsal verified movement, dodge, joining, reconnecting, firing, three phases, and one shared resolution. It produced no legacy team-save or room records and measured 17.70 ms p95 over 240 foreground frames. [Construction integration](evidence/zge24/construction-regression.json) · [Forest authority regression](evidence/zge24/authority-regression/forest-browser.json)

[Machine-readable summary](evidence/zge24/summary.json) · [Restart evidence](evidence/zge24/restart.json) · [Staged guardian registrations](evidence/zge24/guardian-asset-staging.json) · [Live guardian input and damage](evidence/zge24/guardian-live.json)
