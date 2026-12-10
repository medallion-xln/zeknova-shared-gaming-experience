# ZGE-21 architecture audit

Audit target: HEAD `01c1bf3edcadcec82c9cf283362ca3172f69eacd`, plus the pre-existing dirty worktree captured in `evidence/zge21/baseline-worktree.txt`. Historical certifications are not substituted for current runs. Local execution only; no deployment authorized.

## Observed dependency and lifecycle

```mermaid
flowchart TD
  Route[index.php / index.html game route] --> Main[src/main.js]
  Main --> Kernel[packages/core engine lifecycle]
  Kernel --> Compat[packages/zeknova-compat directors]
  Compat --> Bundle[assets/index-02987539.js legacy game]
  Bundle --> Local[Player controls / terrain / physics / simulation / missions]
  Bundle --> Room[api/multiplayer.php polling every 1200 ms]
  Room --> Auth[api/bootstrap.php PHP session / team enrollment]
  Room --> Files[flock room JSON]
  Bundle --> Save[api/save.php team saves]
  Save --> Board[api/leaderboard.php team summaries]
  Compat --> Directors[training / construction guidance / cooperation / canopy fading]
  SDK[packages/sdk] --> EnginePackages[reusable engine packages]
  Staging[packages/server-php SQLite gateway] --> Worker[Node worker or supervised runtime]
```

`src/game/Game.js` imports the existing asset runtime and starts `ZekNovaLegacyBridge`; the engine delegates simulation ownership. Readable reconstructed segments describe the legacy bundle but are not independently authoritative source replacements. `packages/zeknova-compat/src/directors.js` installs app-specific adapters. `src/multiplayer/MultiplayerClient.js` adds HTTP backoff/session termination; the bundle room owns world merging and remote presentation. Room presence expires after 20 seconds. `src/ui/TeamChat.js` and `CooperationDirector.js` extend that heartbeat.

## Trust and migration matrix

|System / source|Current owner and trust boundary|Observed risk|Proposed owner|Difficulty|
|---|---|---|---|---|
|Input, movement: reconstructed segment 03 `DR.update`, CharacterController|Browser controls, camera-relative acceleration and terrain collision; PHP accepts bounded final coordinates|Teleport within coordinate clamps; forged health and movement|PHP intent simulation in a server-defined calibration deck first; full terrain later|High for procedural world parity; bounded deck medium|
|World synchronization: api/multiplayer.php|Authenticated team room, client-provided clientId and world records under flock|Client IDs can replace presence; accepted records are not proof of legal actions|Session-owned player and ordered canonical revisions|Medium|
|Auth: api/session.php, bootstrap.php|Production Medallion session/enrollment; local demo email enrollment|Local demo enrollment is not account authentication; team membership alone is not action authority|Existing PHP session plus random authority principal and session-bound grant; local-only first|Medium; production identity integration deferred|
|Physics: src/game/physics, reconstructed terrain|Browser spatial queries, collision and world constraints|Server cannot validate procedural movement from coordinates alone|Server-owned, versioned collision layout; full terrain export/parity prerequisite|High|
|Combat/enemies/boss damage: BossCombat, BossEncounterDirector, multiplayer.php|Browser computes hits and submits damage event amounts and boss encounters|Forged damage, health, defeat and reward eligibility; bounded IDs only limit duplicates|Server combat rules and encounter lifecycle|High; deferred|
|Resources/inventory: game simulation and save.php|Client resource totals, harvested IDs and timestamps|Balance manipulation and fabricated harvesting|Canonical inventory transactions|High; deferred|
|Construction: Buildings, multiplayer.php, world-records.php|Client placement and cost; server shape/type/health validation and placedBy|Unaffordable/illegal placement, arbitrary health timestamps|Server cost, spatial and ownership checks|High; deferred|
|Missions/boss triggers: Missions, BossEncounterDirector|Browser mission transitions and biome rules|Fabricated completion; biome-specific boss behavior must survive migration|Server mission predicates and boss-biome rules|High; deferred|
|Shared objectives: cooperation.php|Server derives first-outpost from client-submitted structures|Consistent derivation does not establish construction legality|First migrate a cooperative relay calibration objective with server proximity and distinct participants|Medium|
|Persistence/leaderboards: save.php, team-summary.php, leaderboard.php|Session/team checks and structural record validation; submitted score remains client-derived|Forged valid-looking scores and progression|Canonical event-derived progression/score; isolate slice rewards from legacy board|High; deferred|
|Reconnect|Browser backoff, room remerge and save restore|State/reward claims may replay or overwrite newer state|Session grant renewal, durable sequence floor, snapshots and gap recovery|Medium|
|Engine/SDK|Core packages, independently built SDK; app adapters in compat|Accidental backend/game imports into reusable engine|Keep app rules under src and api; additive app adapter only|Low if boundaries preserved|
|Older engine staging service: packages/server-php|Loopback, feature-gated SQLite gateway; Node worker/supervisor; requires /tmp paths|Not the production game room; cannot infer deployment support or game-rule authority from its tests|Reuse design precedents, not its extra process or temporary project restrictions|High to integrate; unnecessary for first deck|

## Selected vertical slice and architectural assumptions

Use existing game launch, character, camera, renderer, PHP sessions and locked-file persistence, with an explicit opt-in calibration mode. A server-defined elevated outpost deck has finite bounds and static obstacles; two distinct session principals calibrate separate relay stations using accepted positions. Rewards exist only in this isolated world. Normal campaign combat, economy, mission/biome/boss behavior and leaderboards are **not migrated**. The legacy route remains available with the gate disabled.

A request-driven PHP integrator is appropriate for this limited cooperative deck: input ticks consume server elapsed time, unused credit is capped, and no simulation runs between requests. It is not evidence that real-time combat at campaign scale fits shared hosting. Full terrain collision equivalence, production identity renewal, cross-host locking and hosting capacity remain unproven. No new production service is selected.

## Baseline verification

Commands and complete outputs are retained under `evidence/zge21/baseline-*.log`: `npm test`, `npm run test:engine`, `npm run test:sdk`, `npm run test:improvements`, `npm run test:runtime:behaviours`. Final counts and failures belong in the test report after the runs finish. Browser regression is required separately. Existing tests may use their historical temporary data fixtures; ZGE-21 development and new authority fixtures stay inside this repository.
