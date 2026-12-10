# ZGE-32 end-to-end campaign playthrough

The campaign had never been played to the end.

Every prior pass certified pieces of it. [ZGE-29](ZGE_29_END_TO_END_BASELINE.md) took a baseline and fixed eight defects. The twelve Guardians each have an authored encounter, three phases, a grade table, and a QA state that drops you straight into the fight — `?demo=1&boss=N`, documented in [QA_GAMEPLAY_STATES](../QA_GAMEPLAY_STATES.md). What nobody had done was enlist, work the twelve missions in order, and let `BossEncounterDirector` decide on its own readiness check when each Guardian should walk in.

Doing that found a defect that no amount of QA-state testing could have found, because it only exists when the missions are played in sequence and the world is allowed to take damage.

## The campaign could be locked out of its own second half

`activeCampaignMission` picked the cursor as *the first mission whose objectives are not all complete*. That reads as obviously right, and it is wrong, because the objectives are not monotonic. A mission like `tower-one` asks you to install a Quantum Communications Hub in the Highlands AO, and buildings in ZekNova are destructible. The moment an enemy or a Guardian levels that structure — which happens routinely, hours after that mission's Guardian is dead — `objectiveComplete` goes false again and the cursor walks **backwards** onto the finished mission.

The director then asks for a decision on it, finds its boss objective already satisfied, and returns `DEFEATED`, "Guardian defeated". `DEFEATED` means nothing to do. So the director quietly stopped starting encounters — not with an error, not with a stalled HUD, just an endless calm. In the first full playthrough one Quantum Communications Hub lost in the Forest AO locked the remaining **eight of twelve** Guardians out of the game for the rest of the save.

The fix in [`BossEncounterDirector.js`](../../src/game/BossEncounterDirector.js) is that a Guardian is killed once and the kill is permanent, so the cursor may pass any mission whose Guardian has fallen:

```js
function guardianSettled(mission, context) {
  const boss = (mission.subObjectives ?? []).find((objective) => objective.kind === "boss");
  return Boolean(boss && objectiveComplete(boss, context));
}

export function activeCampaignMission(context = {}) {
  return MISSION_SEQUENCE.find((mission) =>
    !missionComplete(mission, context) && !guardianSettled(mission, context)) ?? null;
}
```

The rebuild stays the player's problem. The mission's objective list and the HUD still show the hole, and the destroyed structure still has to go back up for anything that depends on it. What a lost building can no longer do is un-finish a mission or strand the campaign. Guardian count went 3/12 → 8/12 on the fix alone; the remaining four were harness faults, below.

Three assertions in [`campaign-lifecycle-certification.test.mjs`](../../tests/campaign-lifecycle-certification.test.mjs) hold the line: a building lost after its Guardian fell cannot re-open the mission, the decision moves on rather than reporting a defeated Guardian, and a finished campaign stays finished when a structure is lost.

## The playthrough

[`scripts/zge32-campaign-playthrough.mjs`](../../scripts/zge32-campaign-playthrough.mjs) drives the shipping game in Chromium: enlistment form, LAUNCH, then twelve missions in order. It is not a QA state. Nothing about progression is stubbed — `CAMPAIGN_TIERS`, `MISSION_OBJECTIVES`, `bossReadiness`, `objectiveComplete`, `bossEncounterDecision` and the whole boss damage pipeline run untouched, and every Guardian starts because the director's own readiness check said so.

Three deviations, all of them about the clock and none about the rules:

- The officer is placed at an AO rather than walked there.
- The construction economy is topped up, so a mission is not gated on grinding timber.
- Health is restored when it falls below 30, rather than replaying a death.

Everything else is the player's path: resources collected through `collectResource` on real `terrain.resourceNodes`, hostiles killed one live corpse at a time so the biome credit books once, buildings placed through `isValidSite` with its full utility-reach requirement, and Guardians fought with thunderclaw rockets and the special gauge through `zkBossDamageTarget`, so shields, damage reduction and weak points all apply.

### Result

Run 4, `ZGE32_FIGHT_SECONDS=900`, evidence in [`evidence/zge32/playthrough.json`](evidence/zge32/playthrough.json):

| Mission | Guardian | HP | Killed in | Shots | Specials | Deaths |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| grid | The Sunscar Colossus | 818 | 110s | 451 | 7 | 2 |
| water | The Mire Siren | 669 | 157s | 646 | 10 | 0 |
| tower-one | The Stormback | 945 | 221s | 912 | 15 | 1 |
| habitat | The Ancient Thornwarden | 938 | 258s | 1061 | 18 | 0 |
| governance | The Obsidian Demon Knight | 1072 | 279s | 1151 | 19 | 6 |
| population | The Insect King | 1207 | 276s | 1124 | 21 | 2 |
| research | The Archive Shade | 1341 | 340s | 1398 | 22 | 1 |
| culture | Serephina | 1736 | 244s | 974 | 20 | 0 |
| supply-route | The Drowned Tremor | 2462 | 476s | 1950 | 31 | 2 |
| stronghold | Max | 2667 | 605s | 2489 | 40 | 0 |
| advanced-research | Sentinel Prime | 2210 | 624s | 2548 | 41 | 0 |
| tower-ring | The White Screecher | 3078 | 664s | 2733 | 44 | 1 |

**12/12 Guardians defeated. 0 issues, 0 page errors.** Every encounter passed through `phase_2` and `phase_3` at the authored health thresholds; all twelve graded C; the director's final state is `DEFEATED`, "Campaign complete". Seventy-one minutes of fighting, 15 player deaths — the damage ran both ways.

Suites green after the fix: campaign lifecycle certification 474 assertions, campaign plan 51, finale 22, feasibility, scores, mission clarity, studio missions, boss encounter director, ZGE-31 mix 150.

## Two harness faults worth recording

They are not product defects, but both masqueraded as one, and both would recur in any future driver.

**A fixed fight clock cascades.** The driver first gave each encounter 320 seconds of wall clock. That is generous for the 818 hp Sunscar Colossus and nowhere near enough for the 3078 hp White Screecher, so the Archive Shade was abandoned at 286 hp — 79% dead — and the driver walked on to the next mission with a live Guardian still standing. Each later row then fought the *previous* Guardian, and the tail collapsed on an unbuilt Transit Hub. One timeout read as four separate failures. The fight now runs until the Guardian dies or genuinely stops taking damage for 70 seconds, and a mission never starts while an earlier encounter is live.

**Credit paths are narrower than they look.** Three separate "the game isn't counting this" dead ends were all the driver reaching past the real path: resources only credit through `collectResource` on `terrain.resourceNodes`, enemy kills only book once per corpse via `enemy.userData.biomeDefeatRecorded`, and ZekNovan aid has no `requestZeknovanAid` — the projects are ordinary `zek_*` buildings behind `zeknovanAidCooldownUntil`. A fourth, "no valid site for corporate_hq", was `isValidSite` correctly refusing a site whose Forest AO had lost its data link when the Comms Hub was destroyed; the driver now reads `buildings.lastConnectionRequirement` and repairs the grid first.

## Boundaries

- One machine, Chromium with Metal ANGLE, single player. Multiplayer campaign progression is untested here.
- Grades are all C because the driver trades damage for time, standing still and firing. The grade table's higher bands are untested.
- The driver tops up the construction economy, so the campaign's resource pacing is not what this run certifies.
- The destroyed-building hole is still a hole. This pass stops it stranding the campaign; it does not rebuild anything, and nothing yet prompts the player to.
