# ZGE-21 migration matrix

|Stage|Implemented authority|Evidence|Status / next prerequisite|
|---|---|---|---|
|A audit|Lifecycle, ownership, risks, dependency diagram|Architecture audit; source inspection|Complete for assessed systems; procedural parity remains unproven|
|B design/protocol|Request-driven PHP, isolated canonical checkpoints, session principals|Design and actual protocol spec|Complete for calibration scope|
|C1 identity|PHP-session principal, world binding, expiring session-bound grant, durable sequence|HTTP abuse, expiry and process restart tests|Implemented locally; production account identity deferred|
|C2 movement|Directions, fixed time budget, bounded speed/acceleration, static collisions|PHP movement/parity tests and live keyboard browser checks|Calibration deck only; campaign terrain, water, boats, flight deferred|
|C3 objective|Two distinct principals calibrate different server-owned relay pads|HTTP conflicting actions and two-browser completion|Calibration objective only; existing campaign first-outpost not migrated|
|C4 replication|Epoch/version snapshots, bounded delta log, gap recovery|Replica fault injection, PHP history tests, browser convergence|Implemented within slice|
|C5 persistence|Atomic checkpoint on accepted batch, replay/reward flags and PHP session recovery|Actual restart/reload, dropped response and duplicate tests|Implemented locally; account recovery and power-loss durability untested|
|D1 combat|No damage/defeat inputs admitted by slice|Unsupported intent abuse tests|DEFERRED: legacy combat still client-authoritative|
|D2 resources/construction|No inventory/build input admitted by slice|Unsupported intent abuse tests|DEFERRED: legacy cost, placement, structure health and ownership still partial|
|D3 missions/bosses|Calibration completion predicate only|Slice tests; existing boss regression suites|DEFERRED: campaign transitions/rewards and established boss-biome rules remain client-owned|
|D4 cooperative progression|Canonical calibration participants/rewards, replay and reconnect|Slice tests|PARTIAL: legacy colony progression still client-authored|
|D5 leaderboards|No calibration reward export to existing scores|Browser legacy-write isolation check|DEFERRED: legacy board values remain client-derived despite structural validation|
|E reliability/performance|Prediction/replay, remote smoothing, bounded queues/history, timeouts/backoff and metrics|HTTP tests and browser degradation report|Local scope only; hosting throughput, dynamic entities, slow consumers at scale untested|
|F security|Strict schema, session/world isolation, atomic mutation, deduplication|Negative tests and browser forged-teleport check|Slice only; does not secure deferred legacy endpoints|
|G engine/SDK|No package source/interface changes|Engine/SDK suites and import-boundary scan|Preserved; no new engine abstraction justified yet|
|H certification|Local regression and slice evidence|Test report/certification|Only observed passing gates can be certified|

Campaign saves, room files and APIs are not silently upgraded. Rejecting unsupported intents in the slice is not certification of those systems. Full platform authority is incomplete.
