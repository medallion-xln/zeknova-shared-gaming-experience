# ZGE-22 combat implementation

## Running the encounters

From the repository root, run `npm run dev:authority`. The launcher prints three loopback URLs. Open the Forest choir URL in two independent browser profiles, enroll distinct officers under the same team code, launch, and select **Begin rehearsal**. A single officer can also finish. The launcher stores its private checkpoint under .local/zge21/manual. Restarting the launcher reuses that store.

The solo practice URL runs the existing campaign world with the twelve encounter profiles. Add `&boss=10` for Max or `&boss=11` for Sentinel Prime to inspect their arenas. Omit the boss argument to use ordinary mission routing. Browser storage and save, multiplayer and progression requests are isolated for the visit. Production campaign, Studio preview and authority deck selection bypass the profile installer. Each new lane is opt-in.

## Changed-file inventory

| Path or group | Ownership |
| --- | --- |
| api/authority.php, api/authority/WorldAuthority.php, api/authority/ForestEncounter.php | Team-bound world selection, request-driven 20 Hz simulation, movement and intent validation, sequenced changes, atomic private checkpoint, combat outcomes |
| src/main.js, src/multiplayer/AuthorityGame.js, src/multiplayer/AuthorityClient.js | Explicit selection, isolated storage and transport, bounded input queue, snapshot/delta replica, camera and input attachment, teardown |
| src/game/encounters/forest-score.json, ForestPattern.js, ForestChoirView.js, forest-choir.css | Shared phrase data, rendering parity, real local GLBs, character clips, instancing, visual and synthesized cues, button and keyboard controls |
| src/game/encounters/CampaignScores.js, CampaignCombatDirector.js, RegionalPressure.js | Twelve phase profiles, finite geometry, native pool and warning integration, terrain-aware dodges, weak points, special resolutions and regional pacing |
| scripts/zge21-local.mjs, scripts/zge22-forest-browser.mjs, scripts/zge22-campaign-browser.mjs, scripts/zge22-fresh-browser.mjs, scripts/zge22-arena-profile.mjs | Local launcher, two-client Forest test and profiling, staged guardian and unstaged landing checks, full Forest arena profiling |
| package.json | Named combat rules regression command |
| scripts/project-browser-smoke.mjs | Optional Metal backend for the existing Studio smoke on macOS. Software WebGL remains its default. |
| tests/forest-encounter.php, tests/forest-pattern.test.mjs, tests/forest-transport.test.mjs, tests/campaign-scores.test.mjs | Server rules, render/collision parity, canonical profile coverage, refuge geometry and seeded role selection |
| docs/engine/ZGE_22_*.md, docs/engine/evidence/zge22/ | Review, verdict, measurements, reproduction and browser evidence |

The implementation uses the rebuilt assets in place. The native bundle still owns the persistent campaign and its rewards. Local profile practice uses its existing idempotent reward ledger inside isolated storage. Promotion of these scores to shared persistent play requires a server-owned arena manifest, hit validation and an idempotent encounter-to-campaign reward transaction.

## Rollback

Remove the practice query to return to the ordinary campaign. Stop the local PHP launcher to stop the rehearsal. A deployment with the authority gate disabled rejects the endpoint before opening its storage. Keep private checkpoints if investigating a rehearsal. For a source rollback, remove the two opt-in boot branches, their modules and Forest dispatch at the authority endpoint while retaining the existing calibration branch. The working tree contains earlier world, boss-art, Studio and networking work. Revert only the scoped ZGE-22 changes. No asset migration or settlement data conversion is required.
