# Sentinel Grid in ZekNova · Nine experts v3 and utility planner v8

Open **Pause → Sentinel Grid** in a signed-in campaign. The planner forecasts the next three utility decisions near the officer. In R1 the first recommendation can become one actual Solar Grid, Water Works or Communications Hub. The panel shows the biome, coordinates and full resource price. Select **Build … & resume** to authorize that one placement. Returning to the game without approving spends nothing. Each additional structure requires a new review and approval.

When power is connected and both water and communications are missing, the planner checks which service you can build now. For example, if you lack biomass for water but have a suitable site and supplies for communications, the planner can suggest communications first. Future steps are estimates. The game checks each one again before offering it for approval.

## Authority and placement

- The [campaign director](SENTINEL_GRID_R1.md) consumes the officer, team and campaign grant. The additional `utility-build-once-v1` scope permits V3 to place one quoted structure per trusted button activation. Local development enables R1 by default. Production requires `ZEKNOVA_SENTINEL_R1=1`. A disabled server or release mismatch leaves the forecast read-only.
- [Utility orders](../src/game/sentinel-v3/UtilityOrders.js) searches four rings around the officer in the current biome. It excludes protected ground, checks the live building manager and requires upstream power for dependent utilities. Training, active Guardian fights, diplomacy incidents and incapacitation block orders. A changed survey, changed site, price change or missing supplies invalidates the old order. The campaign manager handles placement, resource deductions and progression callbacks. The normal save pipeline persists the result. No background purchasing or server command endpoint is involved.
- Coverage can extend across a boundary. Missions requiring a local structure still count by building location. The adviser tracks local projects separately, so a working cross-border connection can still lead to an offer for the required local building. It prefers the first feasible project in campaign order and rechecks standing structures before spending.
- **Use scripted AI for this session** stops both systems. Add `&sentinel=off` to skip both at launch. Practice, previews, expeditions, edit mode, diagnostics, collector sessions and the historical canary stay separate.

## Utility planning

[UtilityPlanner.js](../src/game/sentinel-v3/UtilityPlanner.js) uses the bounded expert vote from Sentinel Grid's ASCII v8 controllers. Its lookahead is specific to ZekNova. At each of three turns it compares the legal service sequences left in the forecast. It prefers higher final net utility, then earlier coverage. If multiple options remain tied, the nine experts break the tie. An incomplete review retains the expert system's fallback. The planner runs inside the detached worker.

During an approved campaign session, the paused panel checks native quotes for competing services. If just one can be built, it sends only that service key as a first-turn restriction. If neither is available, the panel shows the forecast and the blocker without a build button. It never sends prices, stock levels or absolute positions to the worker. Unpausing does not authorize a different order.

For compatibility the campaign exposes `ZekNovaSentinelV3.status()`. Both the status and its review identify `planner` as `zeknova-utilities-v8`. Each step keeps the original `prime` selection, expert `proposal`, final `advice` and decision `basis`. The `choices` array reports each option's best final net return and cumulative coverage, in millionths of a planning unit.

## Runtime

- [Campaign integration](../src/game/sentinel-v3/Campaign.js) checks for changed utility inputs every five seconds while playing in the foreground and when the Sentinel tab opens. The module worker receives relative positions, service types, anonymous source IDs, outstanding regional service keys and the optional first-turn service restriction. It receives no game instance, officer identity, campaign ID or access token. Inactive buildings are omitted. The review lives in memory only.
- [Utility adapter](../src/game/sentinel-v3/Utilities.js) uses ZekNova's construction catalog, credit costs and recursive service connectivity. The survey includes service sources within 102 metres, allowing for a 36-metre site radius, 36-metre connection and 30-metre upstream power link. It considers nearby habitats, hospitals, universities, capitols, commerce and transit sites.
- The three-step forecast runs 24 Prime simulations per step, followed by the joint expert review. Prime's selected action and the proposed action are recorded separately. The worker remains R0 and simulates the complete sequence privately. Only the first step is eligible for the separate R1 action. Each hypothetical service extension is centered at the survey point. Scoring awards 0.2 for power, one unit per outstanding regional project completed, one unit for full local coverage and one for each connected nearby site, less 0.001 per catalog credit. These are planning weights. Physical placement, inventory and investment returns are outside this model.
- Each forecast starts with new episode memory. A stale result is discarded. Failure or timeout stops the adviser independently. Session conflicts, expired authentication, campaign changes, the kill switch and disposal clear the review. Inspect `ZekNovaSentinelV3.status()` for the live tier, current offer, number completed, last order and the nested worker review. The nested R0 flags apply only to the worker.
- The local [module](../src/game/sentinel-v3/nine.js) is byte-identical to Sentinel Grid's `platform/game-agnostic/nine-experts-v3/bundle/nine.mjs` using a browser-served JS extension. Retain its [license](../src/game/sentinel-v3/LICENSE-noble.txt). No external model service is required. The earlier Stage 2F bridge and its certification records are separate. The synthetic relational benchmark does not measure game performance.

## Verify

From the ZekNova checkout, run these commands with Node 22, PHP and Playwright Chromium installed. Browser tests use separate temporary campaign data.

```sh
npm run check
npm run test:sentinel-v3
ZEKNOVA_SENTINEL_R1=0 node scripts/sentinel-v3-browser.mjs
npm run test:sentinel-grid
npm run test:sentinel-campaign
```

The campaign command launches the regular WebGL game with an isolated local team. It checks V3 orders, all twelve Guardian encounters, the finale and restoration after reload. It writes screenshots and a JSON report to `output/sentinel-v3/`. The automated officer uses assisted travel, staged enemies, replenished supplies and health, shortened cooldowns and additional native damage events. Use this run to verify integration and progression. Its timings and grades are unsuitable for difficulty comparisons.

From Sentinel Grid, run `node integration/verify-zeknova-v3.mjs` to compare the installed expert module with the benchmarked release, check the planner and release pins, and exercise the adapter. Pass the ZekNova root as the first argument to check a different checkout.
