# ZGE-25 acceptance report

**Verdict — PARTIAL.** Local browser combat, IK, camera fixtures, and persistence regressions passed within the boundaries below.

| Gate | Result | Evidence |
| --- | --- | --- |
| Six-world access and persistence | PASS | Live variants after restart and refresh, canonical browser engagement and six reopened Studio projects. |
| Five enemy archetypes in live combat | PASS | Twenty-five authored defeats plus role-specific native damage and sabotage observations. |
| All officer ranks | PASS for core actions | All 3 passed live locomotion, jump and firing. 3 recorded native injury. Deep directional, dodge and recovery coverage remains open. |
| Weapon grip and aim alignment | PASS in sampled poses | All 9 rank and primary weapon pairs produced live geometry. 3 validated launcher checks and 3 airborne pistol checks passed. |
| Jump and landing animation | PASS | Native takeoff, fall and landing across three ranks. |
| Enemy action animation | PARTIAL | Native role-specific action and rig traces exist. Full transition and blend certification is still open. |
| Camera collision | PARTIAL | Separate swept-proxy test and real camera clearance across the published landscapes. Exact scenery meshes remain unverified. |
| Interior character collision | PASS in fixture | The same visible wall and ceiling boxes constrained native movement and jumping. Published kit interiors were outside the fixture qualification. |
| Guardian regression | PASS | Twelve staged models and three registered phases each, live Serephina combat and a two-officer authority regression. |
| Native local construction | PASS in fixture | A mouse click placed a Solar Grid through the command HUD. The private fixture supplied 8 iron and 12 credits. The browser recorded zero API writes. |
| Engine and Studio regression | PASS | 347 engine, 16 Studio, 13 authority/combat, 5 new IK and collision tests, and 1 world registry test. |
| Canonical source integrity | PASS | Baseline digest matched across the canonical project and five world records. |
| Strict performance | FAIL | See the raw samples and methodology in the performance report. |
| Long-session stability | PARTIAL | One-minute workload samples exercise short steady-state stability. Multi-hour retention and production load remain unverified. |
| Production rollout | BLOCKED | Production release was outside scope. Earned campaign and persistent variant cooperative play are uncertified. |

## Weapon and movement observations

| Rank | Source target m | Posed envelope at rest m | Walking envelope m | Sprint envelope m | Weapon classes fired |
| --- | ---: | ---: | ---: | ---: | ---: |
| ensign | 1.82 | 1.83 | 1.92 | 2.09 | 3 |
| lieutenant | 1.82 | 1.78 | 2.16 | 2.30 | 3 |
| captain | 1.82 | 1.73 | 2.17 | 2.23 | 3 |

24 accepted round samples produced a maximum barrel error of 0.0000 degrees and a maximum supporting-hand gap of 0.0000 m at the instant of firing. The maximum observed keyboard handler to accepted shot was 16.50 ms. The maximum accepted shot to the next officer presentation frame was 15.70 ms. These are runtime observations, with display and GPU latency measured separately or unmeasured.

Supplemental rank cases cover movement with a rifle and reload (3/3), pistol fire during a jump (3/3), Thunderclaw rockets (3/3) and native injury (3/3). [Supplemental rank traces](evidence/zge25/rank-actions.json)

The first canonical harness expected the selected target to remain locked and detected a different enemy defeat. A follow-up used the native defeat event and skeletal death trace as its evidence. Initial Burrower tests exhausted their short control window before the heavy cooldown ended. The subsequent longer live retest passed all five encounters.

[Browser evidence gallery](evidence/zge25/gallery.html) · [Machine-readable summary](evidence/zge25/summary.json) · [Automated regression](evidence/zge25/automated-regression.json) · [World and Studio restart evidence](evidence/zge25/persistence.json) · [Performance](ZGE_25_PERFORMANCE_REPORT.md)
