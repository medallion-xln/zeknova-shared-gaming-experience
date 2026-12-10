# ZGE-21 certification

**Overall status: PARTIAL. Full milestone certification: NO-GO.** The bounded local server-authoritative vertical slice is verified; the extended regression gate remains incomplete, and full campaign authority is not implemented. No production deployment or activation is authorized or performed.

## Acceptance gates

|Gate|Result|Evidence and scope|
|---|---|---|
|1 Architectural integrity|PASS for audited slice|Lifecycle/trust audit, dependency diagram/migration matrix; 14 packages/119 source files scanned with zero forbidden engine-to-game imports. No new package public interfaces or renderer changes.|
|2 Functional authority|PASS for calibration deck|Two independently authenticated browser contexts use actual keyboard controls, share canonical movement and complete one two-part relay objective. Real PHP owns speed, acceleration, collision, contribution predicates and rewards.|
|3 Synchronization/recovery|PASS for calibration deck|Snapshots/deltas/epochs, contiguous replica updates, actual PHP process restart and browser reload, lost acknowledgments, 40–250 ms injected jitter and offline/reconnect converge without duplicate rewards.|
|4 Security|PASS for admitted slice operations|8 grouped tests include adversarial HTTP requests with complete checkpoint byte comparisons, session/world isolation, replay, conflicting actions, strict payload limits and bounded history. Unsupported campaign mutations reject; legacy APIs remain outside this security certification.|
|5 Regression|PARTIAL — blocks full certification|Main aggregate, engine 347, SDK 70, improvements 15, runtime behaviors 32, Studio/game 16 and reconstruction pass. Focused legacy browser check passes all 5 checks. Extended root/subpath Studio mission-authoring smoke fails on button actionability timeouts, so this lane is not certified.|
|6 Release safety|PASS for local execution|Flag defaults disabled; production environment refuses even an enabled flag. Separate private local data/session/checkpoint directories; ordinary launch makes no authority requests. No push, merge, deployment, live migration or activation. Rollback uses ordinary launch/reload and preserves prior files.|

## Reproduced evidence

- `evidence/zge21/commands.json`: completed command statuses and environment.
- `baseline-*.log`, `final-*.log`: full baseline and regression output.
- `authority-tests.log`: 8/8 grouped authority tests, zero failures.
- `browser/report.json` and `browser.log`: final **9/9** real-browser checks, zero page exceptions.
- `legacy-game/report.json` and `legacy-game.log`: **5/5** focused legacy browser checks with the feature disabled, including real signal delivery and map guidance.
- `legacy-browser/report.json`: both extended deployments **FAIL** later in mission authoring; root waits on `Apply objective`, subpath on `Add objective`. Earlier baseline could not reach these checks because of selector case mismatch; their baseline status is unknown. No engine/game editor implementation was changed to hide the failure.
- `performance.json`: measurements derived directly from final browser samples, with sample counts and definitions.
- `boundaries.json`: literal import scan and explicit existing compat exceptions.
- `manifest.json`: SHA-256 inventory of ZGE-21 implementation/docs and the pre-existing files edited by this work.

## Actual local measurements

These runs used software WebGL and overlapped broader local regressions. They are observations, not clean capacity benchmarks or hosting guarantees. Rings retain the most recent 256 samples.

|Metric|Observed|
|---|---|
|Normal input creation → acknowledgment|Medians 55.5 / 57.55 ms; p95 102.8 / 103.1 ms; maxima **1.208 / 6.469 s**, including browser/queue stalls|
|Normal successful HTTP RTT|Medians 3.05 / 3.30 ms; p95 19.8 / 21.5 ms; maximum 215.6 ms|
|Degraded client input → acknowledgment|Median 351.3 ms; p95 2.124 s; max **7.991 s**, including loss/offline/backoff and browser stalls; 5 samples|
|Degraded successful HTTP RTT|Median 71.4 ms; p95 256.7 ms; max 1.620 s; 18 samples|
|Reconciliation / convergence|0 m observed correction and 0 m final self-prediction error for both clients in this deterministic layout; replicas agree after queues drain|
|Normal JSON traffic|Client A 508,376 bytes / 127.53 s ≈3,986 B/s; client B 123,210 bytes / 90.27 s ≈1,365 B/s; excludes headers, TLS and asset downloads|
|PHP validation/simulation/projection p95|0.0333 / 0.0453 ms in normal samples; excludes checkpoint I/O|
|Changed-checkpoint p95|0.904 / 1.181 ms in normal samples; maximum 10.667 ms|
|PHP total post-bootstrap processing|Normal p95 1.078 / 1.447 ms; maximum **213.286 ms**; not a hard upper bound|
|Capacity exercised|2 rendered browser clients, 3 concurrent HTTP participants, configured 4 PHP CLI workers; synthetic admission limit of 16 principals verified. No sustained throughput certification.|

Second-scale browser/input outliers are a known limitation. Prediction freezes during recovery, drops excess elapsed presentation time and bounds pending inputs at four. The slice demonstrates consistency under degradation, not production-quality real-time latency.

## Implementation inventory

Modified pre-existing files: `src/main.js`, `package.json`, `.gitignore`, and the pre-existing untracked `scripts/project-browser-smoke.mjs` (three accessible-name selectors only). Other pre-existing dirty files were preserved; they are not attributed to ZGE-21.

New code/test/CI files:

- `api/authority.php`, `api/authority/WorldAuthority.php`
- `src/multiplayer/AuthorityClient.js`, `src/multiplayer/AuthorityGame.js`
- `tests/authority.test.mjs`, `tests/helpers/authority-server.mjs`
- `scripts/zge21-local.mjs`, `scripts/zge21-browser.mjs`, `scripts/zge21-legacy-browser.mjs`, `scripts/zge21-boundaries.mjs`
- `.github/workflows/zge21.yml` (configured; hosted execution unverified)

Eight requested documents and local evidence are under `docs/engine/`. Private runtime artifacts are ignored under `.local/zge21/`. HEAD remains `01c1bf3edcadcec82c9cf283362ca3172f69eacd`; no commit/push/merge was performed.

## Remaining blockers and untested properties

Full certification requires resolving/reproducing the extended Studio mission-authoring actionability failures and rerunning that lane. Its mission completion/restart/source-isolation checks are not certified. The focused game improvements have separate passing evidence, but that does not erase the broader failure.

Full authority migration remains deferred: procedural terrain/water/flight and dynamic collisions; combat/cooldown/range/damage/enemy death; inventory/resource costs and construction ownership; campaign mission transitions and boss activation/established biome rules; canonical campaign rewards and event-derived leaderboards. Existing client-authoritative campaign endpoints are not secured by this slice. The relay is a new cooperative calibration activity, not the existing campaign first-outpost objective.

Also untested/unimplemented: production Medallion identity renewal/account-level recovery after cookie loss, distributed locking, power-loss durability, disk exhaustion, internet hosting, malicious/Sybil load, world garbage collection, hardware GPU performance, full campaign playthrough and sustained capacity. No production feature flag was enabled. Hosted CI has not run.

**Recommended next milestone: ZGE-21A — close the browser regression gate and establish canonical terrain/entity manifests, then migrate combat and inventory transactions in separately certified increments.**
