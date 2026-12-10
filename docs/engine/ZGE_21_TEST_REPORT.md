# ZGE-21 test report

Local test date: 2026-11-18 (America/Los_Angeles). Node 22.22.2, PHP 8.5.9, macOS arm64. Playwright 1.65.1 / Chromium 159.0.8154.6, headless software WebGL. The matching browser executable was initially missing; `npx playwright install chromium` installed it. No production URL, live database or external multiplayer service was used.

## Baseline and final regression

Starting HEAD: `01c1bf3edcadcec82c9cf283362ca3172f69eacd`. The existing dirty worktree was preserved. `evidence/zge21/baseline-worktree.txt` records its status. `commands.json` records completed commands, environment and exit status; complete logs are adjacent.

|Command|Baseline|Final|Evidence|
|---|---|---|---|
|`npm test` main game aggregate|PASS, exit 0|PASS, exit 0|baseline-game.log / final-game.log; script includes source checks, animation audit, gameplay/campaign, persistence, networking, rendering, combat and identity suites|
|`npm run test:engine`|347 passed, 0 failed|347 passed, 0 failed|baseline-engine.log / final-engine.log|
|`npm run test:sdk`|70 passed, 0 failed|70 passed, 0 failed|baseline-sdk.log / final-sdk.log|
|`npm run test:improvements`|15 passed, 0 failed|15 passed, 0 failed|baseline-improvements.log / final-improvements.log|
|`npm run test:runtime:behaviours`|32 passed, 0 failed|32 passed, 0 failed|baseline-runtime.log / final-runtime.log|
|`npm run runtime:reconstruct:test`|Included in main aggregate|PASS, exit 0 separately|final-reconstruction.log; no historical 34-check count inferred|
|`npm run test:studio:game`|Not separately rerun before edits|16 passed, 0 failed|final-studio.log|
|`node scripts/zge21-boundaries.mjs`|Audit of baseline boundaries|PASS: 119 source files, 14 packages; zero forbidden imports|boundaries.json / boundaries.log; compat's existing game imports explicitly reported|
|`npm run test:authority`|New suite|8 grouped tests passed, 0 failed|authority-tests.log|

`npm test` is a chained set of heterogeneous scripts, not one homogeneous test-runner count. Its exit status and full output are reported instead of inventing a combined test number. The static boundary scan checks literal imports and does not prove absence of computed loads. SDK public sources and generated distribution were not changed by ZGE-21. Existing suites retain their historical isolated temporary fixtures; new authority development/test data resides inside the repository under `.local/zge21/`.

## New automated coverage

`tests/authority.test.mjs` starts real PHP with four CLI workers and separate cookie jars. Three HTTP participants share one world; another team and a same-email separate session test isolation. Both distinct-session concurrent claims and persisted state after actual PHP process restart are exercised. Every malicious-request assertion compares checkpoint bytes before/after rejection.

Coverage includes: unauthorized/anonymous and cross-session tokens; world/epoch spoofing; sequence gaps, invalid sequence types, replay conflicts and old receipt eviction; forged positions/dt/player IDs; impossible direction magnitude; unsupported damage/defeat/construction/inventory/mission intents; calibration proximity and duplicate claims/rewards; oversized/malformed/deep schema admission; wrong Origin/header; atomic mixed-valid/invalid batches; server elapsed-time and offline-credit ceilings; collision and world bounds; 16-principal admission; 128-event/32-receipt retention; lock admission timeout; corruption failing closed; ignored incomplete pending writes; grant expiry and rotation; logout; legacy-room writes unable to mutate authority state; lost acknowledgments retried without duplicate effects; stale/foreign/gapped/malformed replica updates; disposal stopping requests. JS prediction and PHP integration agree within 1e-10 over a 400-input reversal/collision path.

Expiry is accelerated by modifying only an isolated fixture's persisted expiry timestamp. Corruption/lock/pending-file failures are explicit local fault injections. Process restart is actual PHP termination/restart using the same private checkpoint/session directory. Power cuts, disk exhaustion and production authentication are not tested.

## Browser regression and integration

The initial existing `project-browser-smoke.mjs` run failed before gameplay at exact accessible-name selectors (`CALLSIGN` instead of actual `Callsign`). Screenshots and the initial report are retained in `legacy-browser-initial-failure.json`; only the test's three label selectors were corrected. Product enrollment routing was not changed for this failure.

An early authority browser attempt exposed an adapter bug: omitting `deployed:true` in the isolated progression response caused repeated legacy redeployment. This was fixed in the adapter. `browser-initial-failure.json` preserves the failed attempt. The subsequent preflight passed eight browser checks, including two independent sessions, actual keyboard movement, shared reward convergence, teleport rejection, reload recovery, lost acknowledgment/jitter/offline recovery, no legacy team/room writes and no page exceptions (`browser-preflight-pass.json`).

The final browser run adds input-to-ack timing, complete normal/degraded measurements, memory-only fallback save isolation and adapter-disposal checks. The final run passed all **nine** checks (`browser/report.json`, `browser.log`), including disposal stopping requests/removing owned UI. It produced actual input-to-ack and normal/degraded measurements in `performance.json`.

The extended legacy browser smoke rerun **failed in both root and subpath deployments**, later in Studio mission authoring: root timed out clicking `Apply objective`; subpath timed out clicking `Add objective`, waiting for visible/enabled/stable actionability. It had already exercised enrollment, protected training, construction viewport/overlap, source editing/save/reload and native Studio playtests. No missing local resources or page exceptions were recorded. These later failures were not reached in the initial baseline selector failure, so their pre-existence is **not proven**. The editor implementation was not changed by ZGE-21, and this work does not claim that extended lane passed. Gate 5 remains PARTIAL.

A focused legacy-game browser lane (`scripts/zge21-legacy-browser.mjs`) separately exercises protected live training, construction guidance, real authenticated signal delivery and map guidance, leaderboard API and no authority requests with the flag disabled. It passed all five checks (`legacy-game/report.json`, `legacy-game.log`). Full authored mission completion/restart remains unverified while the broader lane fails.

## Measurement definitions and limits

Browser RTT measures POST start to parsed successful response. Input latency measures local intent creation to authoritative acknowledgment; retries/offline time are included. Bandwidth counts JSON payload bytes, excludes HTTP/TLS framing and asset downloads, and must be normalized by that client's observed lifetime. Server update cost includes validation, simulation and response projection; processing starts after bootstrap/auth. Checkpoint cost includes serialization plus file write/fsync/rename when changed. Reconciliation error is prediction correction distance after applying canonical state and replaying outstanding inputs; final convergence error is sampled after queues drain.

Capacity evidence is two rendered browser clients, three concurrent API participants, four PHP worker processes and a deterministic 16-principal admission bound. No internet latency guarantee, throughput threshold, sustained load certification, hardware GPU benchmark or hosting scalability claim is made. Dynamic combat, procedural terrain, account-level recovery, campaign rewards and leaderboard integrity remain deferred and uncertified.

## Final measured results

See `ZGE_21_CERTIFICATION.md` for the gate decisions and measured values; raw measurements and sample counts are in `evidence/zge21/performance.json`. Normal input-to-ack p95 was approximately 103 ms, with a 6.469 s maximum; degraded input-to-ack maximum was 7.991 s. Zero correction distance was observed in the deterministic deck. These browser/input outliers remain a limitation, and the experiment is not a production latency/capacity certification.

After the passing browser run, test-harness teardown was hardened so an already-closed browser cannot skip PHP cleanup, and fixture close became idempotent. A real closed-browser/repeated-close probe passed (`teardown-check.log`), and the 8-test authority suite passed again. Browser UI behavior was unchanged by this teardown-only update. The superseded interrupted fixture was stopped; no ZGE-21 test service was intentionally left running.
