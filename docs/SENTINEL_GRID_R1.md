# Sentinel Grid in the campaign

Run `npm run dev`, open [ZekNova](http://127.0.0.1:8790/?game=zeknova), sign in and finish field training. Open **Pause → Sentinel Grid** to see the current response, what each of the five regions remembers and the recent decisions. **Use scripted AI for this session** returns control to the normal game until the next launch. Add `&sentinel=off` to the game URL to start with scripted AI.

## How the world responds

The director samples the game once per simulated second. It uses the existing 19 × 19 Goban planner for residents and diplomacy, and a small rule-based model of recent behavior for each biome. A change of tactics gradually replaces a strong pattern. Training, respawn jumps and failed actions do not train the model. The inputs come from campaign state, including shared construction and gathering counts.

| What Sentinel observes | How it can respond | What the player can try |
| --- | --- | --- |
| Repeated fire from one position | An eligible ground patrol approaches from the side. A solo Guardian can bring forward a tracking attack. | Relocate between volleys. |
| Sustained movement | A pursuing patrol can lead the current route by up to 3.2 metres. A solo Guardian can prioritize an area pattern. | Turn or slow down before the patrol arrives. |
| Gathering and construction | The next hostile patrol can choose a regional specialist. Weather can intensify along a watched gathering route. | Change gathering sites or protect the new outpost. |
| Danger near civilians | Residents can head for a nearby shelter or home that increases their distance from the threat. | Draw the threat away from the settlement. |
| A ceasefire or low health | A ceasefire holds ordinary patrols and stops new ambient deployments. Low health gives an eight-second buffer after recovery for new deployments. | Hold fire during the ceasefire, or use the recovery window to regroup. |

The game still sets contact timing, population caps, damage, speed, terrain legality, boss phases, attack cues and recovery windows. The first contact and mission encounters retain their scripted roles. In solo battles Sentinel can exchange two upcoming patterns from the same phase. The shared Guardian sequence takes priority when another active officer joins.

## What R1 controls

The local campaign runs the `zeknova-world-v1` session policy. A signed-in GET to `api/sentinel-grid.php` checks the release hashes in `api/sentinel-policy.php` and returns a grant tied to the current officer, team and campaign. It accepts no commands. The grant is consumed at installation. A deployment with changed pinned files falls back to R0 until the hashes are reviewed and updated.

Sentinel Prime uses the existing legal mask, faction identity, freshness and W0-P.2 executor checks. This policy allows one `stabilize` order per encountered NPC settlement per session. Once the perimeter hold completes, the settlement can coordinate ordinary patrols and sheltering. The other five Prime commands stay masked. The game applies the regional decisions through its existing spawn, pathfinding, resident, weather and Guardian systems. Prime has no authority to edit player inventory, saves, rewards, mission progress or multiplayer administration. The separate [V3 utility scope](SENTINEL_GRID_V3.md) lets the officer approve one priced construction order through the regular building manager. Costs, campaign credit and saving follow the game’s construction and persistence systems.

Decisions run in each officer's browser. Pattern strengths are saved locally by world, campaign and officer every ten simulated seconds and on page exit. The decision log is session-only. Clearing browser storage clears learned patterns. Other devices and teammates have independent observations. Normal campaign saves and shared encounter data use their existing transports.

## Operation and verification

- Local development enables R1 by default. Set `ZEKNOVA_SENTINEL_R1=0` on the server to disable grants. Production defaults to R0 and requires an explicit `ZEKNOVA_SENTINEL_R1=1` to allow campaign grants.
- Studio previews, practice, expeditions, collectors, R0 diagnostics and the historical canary are separate. This policy leaves the external Stage 2F-Z evaluation bridge and its evidence unchanged.
- `ZekNovaSentinelGrid.status()` returns the current tier, order counts, observations and activity. `ZekNovaSentinelGrid.killSwitch()` releases the hooks. Authorization failures, conflicting saves, expired authentication and runtime errors fall back to scripted play.
- Run `npm run test:sentinel-grid` for policy and PHP tests plus an isolated Playwright campaign. The browser test stages a second player count and a conflict event. It does not use a live team save.
