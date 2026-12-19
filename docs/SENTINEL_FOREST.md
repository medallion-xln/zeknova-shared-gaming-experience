# Sentinel Grid persistent world

The first authenticated visit to a normal team campaign starts all five civilizations. Open **Pause → Civilizations** and select a biome for SCOUT’s report. Each settlement has its own weather, supplies, objective and history of up to 64 events. Return reports compare the current world with that officer’s last server contact, rounded to five-minute steps. The report follows the signed-in officer across devices.

## The regional exchange

Each settlement acts on the same five-minute server clock. Deliveries take effect after all local decisions for that step. Each region can establish up to six districts. At full size, production, weather, repairs and exchange continue.

| Settlement | Local priorities | What it sends |
| --- | --- | --- |
| Mossreach · Forest | Preserve the canopy, house settlers and collect deadfall | Charcoal helps Reedhaven filter its water whenever a caravan departs |
| Sunvault · Desert | Conserve water, close kilns in dust storms and save 12 glass for solar roofs every four hours | Solar glass for Stormwatch repairs every three hours when supplies and weather permit |
| Stormwatch · Highlands | Harness lightning, repair damaged relays and link ridge stations every three hours at 35% coverage and 60% integrity | Two-hour forecasts reduce Stillwater’s heat loss during whiteouts |
| Stillwater · Arctic | Suspend drilling during whiteouts and open an archive wing for every six records | Meltwater charts guide Reedhaven’s gates for 24 rising-water steps per chart |
| Reedhaven · Wetlands | Divert floods and stock new nurseries every five hours with at least 34 fish and 60% purity | Clean water for Sunvault every four hours when safe, or every two with ferries |

Standing buildings in each biome provide local support. For example, a Desert Solar Grid feeds the kilns, a Highlands defense tower halves storm damage, an Arctic habitat shelters archivists and Wetlands Water Works double filtration. SCOUT lists each available project and shows which ones are active.

Existing Forest worlds keep their epoch, progress, event history and officer visits. The first sweep or report adds the four new settlements at the last saved Forest step and advances all five together. The existing `api/forest.php` endpoint, worker and checkpoint names remain compatible with earlier installations.

## Phase 4 • Amber Ford

Open **Pause → Civilizations → Amber Ford**. The map also marks an active dispute. A dust storm must shut Sunvault’s kilns during a production step, leave the local cistern at 55% or lower and reduce cover on the riverbank to 75% or lower. These are local gauges. A healthy regional economy can still experience damage at the crossing. The next dispute cannot begin until at least 24 hours after the previous one opened.

Choose **Guide me**. Follow the amber markers on foot and press **H** or tap the prompt within five meters of each site. The first completed step commits your route for that dispute. You can hide the guide and resume from the same panel. Solo play needs no special movement unlocks.

| Choice | Fieldwork and immediate effects | Council effect |
| --- | --- | --- |
| Mossreach | Survey the bank and plant a grove. Recover up to 20 points of local cover and 8 points of regional canopy. The grove improves future recovery. | Add two points to the Forest bid |
| Sunvault | Repair the pump and escort the water cart through the bend. Recover up to 25 points of cistern water and 12 of kiln water. The pump improves recharge. | Add two points to the Desert bid |
| Mediation | Inspect both intakes and reconnect the sluice | Request three hours of shared yield. Neither side loses control during the agreement. |
| Independent | No supplies or reputation change | Leave the decision to the existing bids and other officers |

Fieldwork awards 6 trust per supported settlement once. Mediation supports both. Each side can receive at most four bid points. Existing alliances protect the holder. A settlement with field support can enter a bid on that support alone when it lacks surplus. To share, Mossreach needs 15 water and Sunvault needs 3 glass. Each needs a mediator with at least 45 local trust, plus either 30 trust between the settlements or 70 local trust in the mediator. If talks fail, SCOUT reports why and the ordinary contest proceeds.

The first eligible three-hour frontier vote at least one hour away decides the case. Completed work is final. Partial work carries to one further council, open only to those officers. SCOUT keeps your result separately from the latest public result. No officer can spend a teammate’s inventory. The server checks campaign, signed-in officer, live room position, objective order and unique progress under the team lock. Position originates on the game client. The cart animation follows the player locally while the server verifies the escort checkpoints.

### Local playtest

Run `npm run dev:ford` for a separate loopback server at [the local pilot](http://127.0.0.1:8791/?game=zeknova). Choose **Join an existing team** and enter **AMBER-FORD**. This starts a new temporary campaign at its first eligible storm, using a separate session cookie and save directory. Subsequent time passes normally. Two people can use separate browser profiles with different emails. Restarting this launcher creates a fresh trial. Use `npm run dev` on port 8790 for regular campaigns.

### Operations and testing

- Version 5 adds the crossing to the existing team checkpoint. Deploy the API, all files in `api/forest/`, worker and browser assets together. Set `ZK_AMBER_FORD=0` for both worker and web server to pause new disputes. Existing votes and settlement progression continue.
- Back up campaign data together with its world checkpoint and room while writers are stopped. Restore into a separate private directory and verify a sweep and fresh login there before recovering a live campaign. The CLI sweep reports elapsed milliseconds, busy locks, failures, overdue worlds and maximum remaining lag in seconds. Repeated lag or failures need investigation.
- `npm run test:ford` runs isolated server and browser scenarios. Browser tests move the officer to reachable points near the objectives, use the field interactions, then stop the server and advance the fixture clock to verify an unattended resolution. The co-op API test checks conflicting choices, retries and shared results across two signed-in officers.
- `npm run balance:ford` compares 30 seeds over 90 days per route. Matched results compare control and shared access at identical decision times. Changing the local recovery rate can change which storms trigger future disputes.

## Phase 3 strategy

Choose **Pause → Civilizations → Strategy** and switch biomes. The left column shows the signed-in officer’s record. The right column shows the civilization’s current objective, its influence across all five regions and its seven most recent daily decisions. All officers in a campaign see the same map of political influence.

### How to build a relationship

Trust starts at 50 in each biome. Each new standing building earns its builder 8 trust once, or 16 for a local priority. The server uses the first room builder when available and otherwise credits the first officer saving that project. Completing a local reconciliation action earns 12. Felling a sacred tree costs 2 and serious escalations cost 12. SCOUT’s automatic timber gathering still affects shared tension but carries no personal penalty. Successful Guardian rewards and automatic project bonuses have no separate field credit.

| Civilization | Examples of priority projects | Local advantage at the hourly council |
| --- | --- | --- |
| Mossreach | Water Works, research, grove | At least 55% canopy |
| Sunvault | Solar Grid, Water Works, commerce | At least 12 glass |
| Stormwatch | Communications, defense, beacon | At least 70% relay integrity |
| Stillwater | Habitat, research, university | At least 45 heat |
| Reedhaven | Water Works, transit, boat | At least 75% purity |

At 70 trust the civilization allies with that officer and shares the next three hourly weather forecasts. The alliance holds down to 60 trust. At 30 or below the civilization treats the officer as a rival and strengthens its border bids. Raise trust above 40 to end the rivalry. Other officers retain their own standing. Use **Pause → Relations** for local reconciliation opportunities.

### How decisions evolve

Each officer has separate local estimates for building, aid, logging and conflict. The learner retains four fifths of each previous weight before adding the new observation. After two observations SCOUT shows the most likely behavior. Collective patterns guide plans. Building favors trade, aid favors coalitions, and logging or conflict increases frontier investment. A player's absence adds no evidence.

Every 24 hours each council scores its previous target by influence gained and whether it took the lead. It combines past results with local preferences and player patterns to choose its next goal. A coalition builds trust faster, commerce prioritizes target markets and frontier policy permits larger bids. Successful deals, alliances and border holdings extend influence. The local advantage and player alliances strengthen home influence and improve gains in the focus region. Influence decays without continued success. A tie favors the incumbent. Regional leadership improves trade terms there, and three of five regions constitute a political majority. Political leadership leaves home districts and player ownership intact.

### Persistence and boundaries

The version 4 checkpoint retains existing settlement and council history. Personal memory starts with new observations. Repeated saves of existing building IDs do not award credit again. The authenticated multiplayer room supplies newly accepted relation events and the player's biome at synchronization. These inputs depend on game client reports. They are not independent server validation of every physical action. The room retains the last 512 field receipts. Each strategy checkpoint holds stream positions, action weights, trust and up to six recent actions per officer and region. Only the requesting officer receives their individual record. The strategy contains no chat, event text or raw coordinates.

The same worker advances political plans offline. New evidence is applied according to server receipt time so a recent session cannot influence earlier councils during catch-up. Resetting the campaign clears old memory. Production installations need the updated endpoints, worker and all files in `api/forest/` together.

## Phase 2 councils

Open **Pause → Civilizations → Diplomacy**. Switch biomes to see each civilization’s own experience, treaties and negotiation history. SCOUT compares deals, alliances and border ownership with that officer’s previous contact. The shared feed holds the latest 96 events. Return totals survive beyond that window.

Every twelve five-minute steps, the settlements meet after their ordinary supply runs. Each may make an offer if it has surplus. The opening turn rotates. Each pair negotiates once at most per council, including any counteroffer. A settlement can trade food, glass, charge, ice cores or fish from its own NPC stores. Neither party can spend below its protected reserve. A seller facing shortages or severe weather may counter at a higher price. The buyer checks its own surplus, urgency and preferred goods before accepting. A failed deal moves no goods. Local markets convert successful imports to water, relay repairs, heat or filtration.

Each settlement learns **which partner to approach** with a contextual multi-armed bandit. It keeps separate estimates for ordinary conditions and distress. Severe weather or less than 45 local supply points puts it under pressure. It tries unfamiliar partners, then weighs observed value against uncertainty using an upper confidence bound. A refusal scores zero. A deal scores for completion and actual local benefits, with a penalty for higher prices. After five trials, new outcomes carry 20% weight. Bidding, pricing, alliance thresholds and production follow game rules. The simulation uses no external model or player profile.

Three successful deals and 68 trust can form an alliance, up to two per settlement. Allies receive better terms and more supplies per unit. Failed deals and lost crossings reduce trust. A pact dissolves below 48 trust or after eight hours without trade.

Every three hours, neighbors can invest surplus to claim Amber Ford, Sunspire Pass, Frostline Ridge or Thaw Basin. The winner pays its bid and receives local supplies hourly. Allies share the benefit without displacing one another. Repeatedly defending a contested crossing reduces the incumbent’s advantage. Crossing markers reflect ownership. Home districts, player land and campaign missions are protected.

The version 3 checkpoint introduces councils at the previous saved step, preserving earlier worlds. The scheduler commits all five inventories, learning histories, treaties, crossings and the clock together. An identical seed and sequence of saved inputs produce identical results under continuous play and offline catch-up. Campaign resets clear the council and its memory.

## How the Forest grows

- Every five real minutes the settlement gathers food and uses water. Rain refills its stores. Every quarter hour rangers collect deadfall when the canopy can sustain it, and wildlife responds to habitat and weather.
- Every three hours settlers can arrive if there are beds, food and water. Every four hours a settlement with sufficient food and timber can expand. Six districts is the limit. Population tops out at 30, or 34 with team housing.
- Every six hours a well-stocked settlement can trade surplus provisions and wood for water. Weather, trading and wildlife continue after the last district opens.
- Look for the new bark houses on the far Forest ridge, flowers and banners along the path, and local rain. These features leave player building plots, movement and mission objectives intact. Population and wildlife counts describe the regional simulation. They do not create an individual combat actor for each inhabitant.

The simulation reads standing buildings from the team checkpoint. Forest projects must be in the Forest band, determined by their saved X coordinate. A destroyed project provides no support.

| Forest project | Settlement benefit |
| --- | --- |
| Water Works or ZekNovan watershed | Irrigation adds water each step |
| Research or ZekNovan grove | Faster canopy recovery |
| Communications, commerce or ZekNovan market | Double water delivered per caravan |
| Habitat or ZekNovan habitat | Four extra beds and faster arrivals |

The persistent simulation has no access to issue Sentinel Prime commands or change player inventory, mission progression, Guardian outcomes or shared buildings. R1 adaptive combat is separate. The server can keep running when an officer selects scripted combat. Studio previews, separate expeditions, practice and diagnostic sessions do not enroll worlds.

## Hosting

`npm run dev` and `npm run dev:production` start a sweep immediately and every 30 seconds alongside PHP. To advance worlds when all browsers close, leave the host awake and the process running. A sleeping host or stopped process catches up on restart or the next authenticated report. Each pass processes up to 30 days per team and leaves any remaining time due for subsequent passes.

For a PHP installation without the Node launcher, run the CLI worker once per minute through the host scheduler. An example crontab entry follows. Adjust the PHP executable and installation paths for the host.

```cron
* * * * * cd /path/to/zeknova && /usr/bin/php scripts/forest-tick.php
```

Use the same account and `ZEKNOVA_DATA_DIR` as the web app. Keep that directory private. Run `npm run forest:tick` or `php scripts/forest-tick.php` for a manual sweep. It reports worlds processed, ticks advanced, busy worlds and errors. Busy locks retry on the next pass. A failed world leaves its file intact and the process returns a nonzero exit status after processing the other worlds.

Each enrolled team has one `forest-<team hash>.json` alongside the campaign save. A team lock serializes progression with saves, resets and report reads. Atomic replacement commits the simulation clock, all five settlements, event histories and per-officer visit positions together. Back up these files with the corresponding campaign. A team restart starts five fresh settlements and clears prior visit positions on the next sweep or visit. Stale clients receive a conflict.

## Verification

Run `npm run test:forest` with PHP and Playwright Chromium installed. Tests use temporary data. The browser exercise builds and saves a Forest outpost, closes all browser contexts, backdates the test epoch by 24 hours and inspects the file after a real scheduled sweep **before reconnecting**. It then restarts the server and checks the outpost, all five settlements, visible districts, council memory, crossing markers and SCOUT reports with a fresh login. The tests also compare incremental and batched evolution, concurrent sweeps, old Forest saves, weather responses, trade, team boundaries, resets, long absences and malformed checkpoints.
