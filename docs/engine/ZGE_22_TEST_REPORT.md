# ZGE-22 test report and release verdict

**Overall verdict — PARTIAL. Production release is blocked.**

| Gate | Result | What the evidence establishes |
| --- | --- | --- |
| Original Forest slice | PASS locally | The server accepts movement and combat intents from authenticated officers. Real browser sessions and a solo rules run complete the three health bands. Warning, flight and resolution captures use the actual gameplay camera and Serephina asset. |
| Twelve guardians | PASS for staged encounters | The browser loads each model, stages its mission, drives the native manager across health thresholds, observes live projectile objects, waits for recovery and resolves the encounter. The emitted forms are compared with the authored phase. All 36 phases and 61 distinct phase/form combinations matched the authored scores. Each guardian produced one local reward claim. Damage staging is explicit. |
| Shared authority | PARTIAL | Forest has verified server-owned damage, transitions, completion and reconnect. All twelve persistent campaign bosses still depend on the legacy reward and damage boundary. |
| Fresh-team campaign | BLOCKED for the new shared profiles | A new Ensign enrolled through the UI, reached the Highlands, moved with keyboard controls, harvested through the native field action, verified the harvest in the team save, opened construction and selected Solar Grid. The candidate profiles are gated from the persistent team route. The separate twelve-mission lifecycle suite uses prepared objectives and passed 470 assertions, including 12 duplicate reward cases and 20 restore checkpoints. A continuous earned finale is outstanding. |
| Colony systems | PASS for covered regressions | Main game aggregate passed, including mission feasibility, rank, construction, diplomacy, boss lifecycle, duplicate reward protection, restore/reset and finale checks. The rehearsal and solo practice produced no legacy team-save or room files in their fixtures. |
| Engine and Studio unit suites | PASS | 347 engine checks and 16 Studio/game checks passed. The focused combat command passed its PHP simulation and 13 Node tests. |
| 60 FPS tail budget | FAIL | Measured 95th-percentile frame intervals exceeded 16.67 ms. Supported hardware evidence is limited to this M1 Pro and Chromium. |
| Extended Studio browser workflow | PASS on final software WebGL and Metal runs | Includes enrollment, native construction controls, editing, saving, reopening and completing a three-objective Studio playtest with isolated rewards. |

## Reproduce

Run from the repository root with PHP, Node, the project’s dependencies and its Playwright Chromium installed. The browser scripts launch temporary local PHP servers and remove their fixture directories when finished. Run hardware measurements alone in the foreground.

```sh
npm run test:combat22
node scripts/zge22-fresh-browser.mjs
node scripts/zge22-campaign-browser.mjs
node scripts/zge22-arena-profile.mjs
node scripts/zge22-forest-browser.mjs
node scripts/zge22-forest-browser.mjs --webgl
npm test
npm run test:engine
npm run test:studio:game
ZGE_EVIDENCE_DIR=/tmp/zge22-studio npm run test:browser:smoke
ZGE_BROWSER_BACKEND=metal ZGE_EVIDENCE_DIR=/tmp/zge22-studio-metal npm run test:browser:smoke
```

## Evidence and failures encountered

The rules suite drives the PHP world directly and compares the visual and collision footprints of every note in every formation over 144 flight ticks. It also checks session isolation, request replay, process restart, malformed combat results, rescue, dash collision and cooldown, and absent-player recovery. Candidate profile tests exercise reachable pockets, bounded geometry and regional role selection.

The initial campaign survey found a real terrain defect. Sampling an escape route from a guardian standing in water collapsed some wetland attacks to the same vertical curtain. The updated planner samples from the officer and aligns the authored attack to a reachable refuge. The browser assertion now checks the actual emitted forms against each phase’s score, including the Drowned Tremor.

Visual review caught a separate staging problem. The project spawn could move the officer back to the Highlands after a QA guardian had loaded. Practice now places a staged officer on clear ground near the guardian after startup. The staged checks compare officer, guardian and arena coordinates with the mission biome. Pre-placement timing is retained as diagnostic evidence and excluded from the Forest benchmark.

An earlier two-browser pilot stood firing while its teammate reloaded and both suits fell. Its recorded result is forest-passive-wipe.json. The encounter correctly ended the round. The playable control test now follows the displayed opening, keeps one officer moving during reload and attempts a rescue when a teammate is down. Results from the final runs are in forest-browser.json and forest-browser-webgl.json.

One WebGL2 reconnect run reached the correct outcome but failed the zero-exception check with four fetch errors. The instrumented repeat passed without page errors. The cause remains open and the earlier report is preserved in webgl-reconnect-errors.json.

The initial software Studio smoke timed out reading the health HUD on both root and subpath. The first Metal rerun passed the complete subpath authoring and playtest workflow, including source isolation and 35 credits plus 10 iron in preview. Root timed out waiting for the construction dock to open. Initial reports are studio-software-initial.json and studio-metal-initial.json. The subsequent readiness check waits for actual planet placement and the startup cover to clear before exercising the HUD. The Metal rerun then passed both root and subpath, including the edited playtest and isolated rewards. The software WebGL rerun also passed both paths, including restart, reward isolation and source-project integrity. See studio-metal.json and studio-software.json.

The [combat audit](./ZGE_22_COMBAT_AUDIT.md), [encounter design](./ZGE_22_ENCOUNTER_DESIGN.md), [twelve-guardian matrix](./ZGE_22_BOSS_MATRIX.md), [implementation and rollback](./ZGE_22_COMBAT_IMPLEMENTATION.md), [performance report](./ZGE_22_PERFORMANCE_REPORT.md) and [co-op certification](./ZGE_22_COOP_CERTIFICATION.md) cover the individual gates.

Raw evidence is under docs/engine/evidence/zge22. The staged and fresh runs are separate. Neither a screenshot nor a staged victory establishes that a new team earned the twelfth mission in normal play.
