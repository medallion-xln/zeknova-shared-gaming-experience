# ZGE-27 campaign and gameplay reliability

## Verification scope

The earned run began at the World Library with a new Ensign on an isolated local save. The officer gathered supplies, placed a Solar Grid and a Water Works, and selected **Begin patrol** after reaching the final training step. The driver used normal mouse and keyboard events to move, interact, build, and fight. It read live state for navigation and assertions. The save was preserved across retries.

Guardian rehearsals used a separate local session. Each rehearsal checked three phases and the encounter's resolution path. Max's rehearsal exercised the stand-down option. These checks exercised the encounter logic under controlled conditions. The earned campaign status is recorded separately in the mission table.

## Reproductions and fixes

| Issue | Input sequence | Before | Retest |
| --- | --- | --- | --- |
| First-contact dialog left combat running | Complete training and select **Begin patrol**. Leave the first-contact dialog open. | The modal captured movement while patrols kept attacking. The officer was extracted and lost credits while the dialog was still open. | The prompt opens after training and pauses the world. Holding W and pressing P while it is open preserves position and health. Selecting **Negotiate a Safe Zone** restores canvas focus, and W works again. |
| Failed repair blocked gathering | With insufficient repair materials, stand next to a resource and within 5.5 m of a damaged structure. Press E. | The repair attempt consumed the interaction. The nearby resource action never ran. | The same E press harvested the nearby tree. The destroyed grid kept its existing health and the failed repair consumed no credits. |
| An ambient Juggernaut attacked in Civilian Mode | In a high-tension save, select **Civilian Mode** from the mode badge, resume, and stand within melee range of an ambient Juggernaut. | The officer lost 30 health despite the mode selection. | The same setup left the officer at full health. Scripted encounters still use their normal combat logic. |
| A logistics failure wiped early construction credits | Accumulate 11 credits before building any transport infrastructure. Trigger the logistics hazard in a separate test fixture with a fixed hazard roll. | The treasury dropped from 11 credits to zero despite having no transport route. | Eleven credits remained with no route. The same roll still deducted 12 from 20 credits when an operational route was present. |
| Required pickups were missing after the startup optimization | Clear Sunscar, enter the Water Works mission, and look for the orange Wetlands filtration pickups. Inspect the relay markers for the following mission. | Both sets had zero mission pickups because the startup path skipped their creation. | A fresh browser launch generated two dry-ground filtration pickups and two dry-ground relay pickups. Decorative boundary markers stayed out of the startup path. |
| Recovery objectives gave construction instructions | Open the Regional Capitol or Fortune 500 Headquarters mission and inspect a regional preparation row that tracks recovered supplies. | The row asked the officer to complete a ZekNovan infrastructure build. | Recovery rows name the supplies to recover. The designated aid region still displays its construction objective. Campaign feasibility checks passed with both copy changes. |
| Construction could trap the officer | Place Water Works with its collider overlapping the officer, then save and reload. | The saved officer was only 1.40 m from the center of the structure and could not take a normal step. | Solid buildings require clearance from the officer. The same save recovered to a nearby open position and the officer continued to the Wetlands. |
| A defense objective offered no enemies after diplomacy | In the Mission 4 checkpoint, leave training, maintain low diplomatic tension, and enter a region with an incomplete defense objective. | There were no eligible hostiles in the Highlands and the required count stayed at zero. | The region deployed one independent raider. It stayed hostile through the next simulation updates while ordinary patrols kept their diplomatic behavior. |
| Campaign construction exhausted the local credit supply | Build the five Regional Capitols, then earn hospital construction credits through normal field activities. | The fresh save used all 336 trees and reached the final hospital site with 8 credits. It needed 30 credits. Recurring credit income was gated behind the corporate tier. | Operational Regional Capitols and Trade and Civic Centers now generate 7.2 and 12 credits per minute at the standard rate. The same officer resumed, built the fifth hospital, and defeated the Archive Shade. |
| Aid placement stopped before applying its diplomatic benefits | In Build Mode, choose the **ZekNovan** filter, select **Field Clinic**, and click a valid site. | The clinic was placed and the cost and cooldown registered. An undefined effect handler threw before applying diplomacy, awarding construction XP, or saving through the usual placement path. | One clinic cost 8 credits, lowered tension by 12, increased trust by 8, and awarded 14 XP. The cooldown stayed active. Re-invoking the effect on the same record had no further effect in the regression test. |
| Forest co-op loaded two landscapes | In the World Library, open a published Forest expedition and select **Launch ZekNova**. | The native project mounted a campaign landscape before the expedition mounted its arena. | The expedition loads its own arena. The published release remains pinned by the server. |

[Control and launch trace](evidence/zge27/controls-optimized.json) · [Repair before](evidence/zge27/repair-before.json) · [Repair after](evidence/zge27/repair-after.json) · [Civilian Mode before](evidence/zge27/civilian-before.json) · [Civilian Mode after](evidence/zge27/civilian-after.json) · [Logistics before](evidence/zge27/logistics-before.json) · [Logistics after](evidence/zge27/logistics-after.json) · [Mission pickup comparison](evidence/zge27/pickup-launch-ab.json) · [Saved position recovery](evidence/zge27/saved-clearance.json) · [Defense checkpoint before](evidence/zge27/defense-checkpoint-before.json) · [Defense checkpoint after](evidence/zge27/defense-checkpoint-after.json) · [Credit shortage before](evidence/zge27/campaign-economy-before.json) · [Hospital mission after](evidence/zge27/campaign-economy-after.json) · [Aid placement comparison](evidence/zge27/aid-placement-ab.json)

## Control walkthrough

- Hold W and Shift, add Right, and release Right first. The sprint input stays held and the model and camera turn together.
- Hold A, add Left, and release Left first. Strafing stays active and the camera matches the model's turn.
- Hold right-click, drag horizontally, and left-click. One aimed shot fires during the turn.
- Press Tab, turn with J in Build Mode, press Tab again, and turn with L in Explore mode.
- Press P, press W while paused, press P again, then hold W. Movement resumes.
- Stand still during field training. Civilians and patrols move, and the officer takes no damage from ambient attacks. After ending training and resolving First Contact, a normal patrol resumed.
- After emergency extraction, turn again and return to the encounter using movement keys. This passed on the earned run and in an isolated fixture. In a separate finale preview, press Escape and turn again to verify the dismissal path.

[Patrol and input retest](evidence/zge27/controls-patrol-retest.json)

## Loading on the local browser

Measured on the same local machine with Chromium. The published visit starts from page navigation. The campaign and expedition samples start at the Launch button. The usable milestone waits for the game and its controllers plus dismissal of the startup cover. Native ready measures the earlier terrain and renderer milestone. These are sampled runs, and browser contention affected some timings.

| Entry point | Baseline usable | Updated usable | Updated native ready |
| --- | ---: | ---: | ---: |
| Fresh campaign | 3.05 s | 3.38 s | 0.65 s |
| Saved-game resume | 2.55 s | 3.15 s | 0.51 s |
| Verdant Reclamation published visit | 1.77 s | 2.21 s | 0.36 s |
| Forest expedition join | 2.15 s | 2.09 s | 0.37 s |

A separate unoptimized pass produced a 16.40 s Forest join while the campaign harness was running. The optimized path removes the full campaign landscape mount and loads the Forest score alongside the required boss and arena models. In the controlled comparison, three local trials per variant gave median Forest join times of **2.18 s before** and **1.77 s after**. The required boss model response reached a median of 1.77 s before and 1.32 s after. Campaign surface requests fell from eight to one. The remaining surface is used by the arena. The required asset response and scenery requests overlap, so these times cannot be added together.

Additional resource-timing samples show when the start-up scene files finished transferring and when later model and scenery requests ran. Times are relative to Launch or navigation. The scene transfer window excludes asset decoding and geometry processing. The late request window covers requests observed during the seven seconds after controls became usable.

| Entry point | Required scene transfers | Controls usable | Later model and scenery transfers |
| --- | ---: | ---: | ---: |
| Fresh campaign | 0.93–0.96 s | 3.10 s | 3.61–9.50 s |
| Saved-game resume | 0.69–0.71 s | 2.67 s | 3.53–9.48 s |
| Published world | 1.17–1.19 s | 2.01 s | 3.53–3.79 s |
| Forest expedition | 1.18–1.23 s | 1.68 s | 3.54–3.79 s |

[Baseline trace](evidence/zge27/controls-baseline.json) · [Concurrent-run trace](evidence/zge27/controls-after.json) · [Optimized trace](evidence/zge27/controls-optimized.json) · [Co-op launch comparison](evidence/zge27/coop-launch-ab.json) · [Required and streamed asset trace](evidence/zge27/asset-stream-timings.json)

## Co-op certification

Two independently authenticated officers joined the same published run, moved and fired through all three phases, and earned a single settlement of 100 credits, 25 timber, and 15 iron each. The partner went offline in phase two while projectiles were in flight and rejoined at the same phase and boss health. The authority server also restarted while attacks were active. Both officers resumed the original run and saw the same outcome. Duplicate readiness intents and renewed authentication preserved the original reward.

[Forest expedition evidence](evidence/zge27/forest-expedition.json) · [Guardian rehearsals](evidence/zge27/campaign-browser.json)

## Mission results

**Fresh solo campaign complete.** All 12 guardians and the finale were verified on the same save.

The fresh save earned **12/12** guardian victories. Developer checkpoints covered **12/12**. Victories, reward receipts, and rank survived reloads after Mission 1 (The Sunscar Colossus), Mission 6 (The Insect King), Mission 11 (Sentinel Prime).

After Sunscar, the same 7 buildings and 5 resource collections were present. The midpoint and pre-finale reloads preserved every objective-row value for the following mission. The officer progressed from Ensign to Lieutenant and then Captain.

On the same save, the connected capitols brought the treasury from 27.2 to 32.7 credits without another tree harvest.

After the White Screecher fell, the finale was waiting on the destroyed Forest Fortune 500 Headquarters. The officer returned to the wreck and repaired it with E. The finale then showed 12 planetary projects, five prepared biomes, 66 standing structures, 12 guardians answered, and the Captain rank. Pressing Escape returned focus to the canvas and Right rotated the shoulder camera. The local save and shared world journal retained all 12 victories and distinct reward receipts.

| Mission | Guardian | Fresh-save outcome | Encounter verification | Blocker |
| --- | --- | --- | --- | --- |
| 1 | The Sunscar Colossus | Earned on the fresh solo save | Combat practice checkpoint, three phases | First-contact input capture, failed repair interaction, and premature logistics loss fixed |
| 2 | The Mire Siren | Earned on the fresh solo save | Combat practice checkpoint, three phases | Restored filtration pickups and recovered a save trapped by construction |
| 3 | The Stormback | Earned on the fresh solo save | Combat practice checkpoint, three phases | Restored relay pickups |
| 4 | The Ancient Thornwarden | Earned on the fresh solo save | Combat practice checkpoint, three phases | Restored available targets after a peace agreement |
| 5 | The Obsidian Demon Knight | Earned on the fresh solo save | Combat practice checkpoint, three phases | — |
| 6 | The Insect King | Earned on the fresh solo save | Combat practice checkpoint, three phases | Clarified recovery objective instructions |
| 7 | The Archive Shade | Earned on the fresh solo save | Combat practice checkpoint, three phases | Connected infrastructure supplies recurring credits after the treeline is exhausted |
| 8 | Serephina, The Harmony Goddess | Earned on the fresh solo save | Combat practice checkpoint, three phases | — |
| 9 | The Drowned Tremor | Earned on the fresh solo save | Combat practice checkpoint, three phases | — |
| 10 | Max, The Guardian of the Orphanage | Earned on the fresh solo save | Combat practice checkpoint, three phases | — |
| 11 | Sentinel Prime | Earned on the fresh solo save | Combat practice checkpoint, three phases | Clarified recovery instructions and repaired the Forest Headquarters before the finale |
| 12 | The White Screecher | Earned on the fresh solo save | Combat practice checkpoint, three phases | Used the Captain’s flight controls for a clear view of the final Wetlands site |

[Earned solo trace](evidence/zge27/solo.json)

## Automated checks

`npm run check`, `npm run test:gameplay-release`, and `git diff --check` passed.

77 focused tests passed across campaign lifecycle and finale, camera and combat, authored and deployed runtime lineage, multiplayer authority, Forest transport and persistence, first contact, and project integration. All 75 construction package tests passed, including the aid regression. The campaign feasibility and defense-raider regressions also passed. The lifecycle suite reported 470 assertions covering all 12 transitions, restore states, duplicate rewards, and reset behavior.
