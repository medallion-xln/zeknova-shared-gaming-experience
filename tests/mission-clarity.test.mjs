import assert from "node:assert/strict";
import { MissionClarityDirector, buildingRecognitionSummary, classifyObjective, projectWorldPoint, rankAllowsBuilding } from "../src/ui/MissionClarityDirector.js";
import { HUMAN_BUILDINGS } from "../src/game/Buildings.js";
import { MISSION_OBJECTIVES, objectiveComplete } from "../src/game/Missions.js";
import { missionBossConfig } from "../src/game/BossSystem.js";
import { BIOMES } from "../src/world/Biomes.js";
import { restartGame } from "../src/ui/PauseMenuDirector.js";

assert.equal(classifyObjective("Survey solar exposure · Forest AO"), "Exploration");
assert.equal(classifyObjective("Recover 2 Desert grid cores"), "Resources");
assert.equal(classifyObjective("Install a Solar Grid in the Forest AO"), "Construction");
assert.equal(classifyObjective("Open a shared ZekNovan trade project"), "Diplomacy");
assert.equal(classifyObjective("Intercept 3 attackers during commissioning"), "Commissioning");
assert.equal(classifyObjective("Break the Sunscar Colossus power siphon — Travel to Desert AO to start the boss fight"), "Guardian Encounter");
assert.equal(classifyObjective("Commission the Desert Regional Capitol"), "Construction");

assert.deepEqual(projectWorldPoint(-90, -90), { x: 0, y: 0 });
assert.deepEqual(projectWorldPoint(0, 0), { x: 50, y: 50 });
assert.deepEqual(projectWorldPoint(90, 90), { x: 100, y: 100 });
assert.deepEqual(projectWorldPoint(999, -999), { x: 100, y: 0 });

assert.equal(rankAllowsBuilding("ensign", HUMAN_BUILDINGS.capitol), false);
assert.equal(rankAllowsBuilding("lieutenant", HUMAN_BUILDINGS.capitol), true);
assert.equal(rankAllowsBuilding("lieutenant", HUMAN_BUILDINGS.planetary_capitol), true);
assert.equal(rankAllowsBuilding("lieutenant", HUMAN_BUILDINGS.war_economy), false);
assert.equal(rankAllowsBuilding("captain", HUMAN_BUILDINGS.war_economy), true);

assert.deepEqual(buildingRecognitionSummary({ buildings: { records: [
  { type: "capitol", x: 0, health: 1000 },
  { type: "capitol", x: 8, health: 1000 },
] } }, "capitol", "desert"), {
  total: 2,
  valid: 0,
  misplaced: 2,
  misplacedBiomes: ["HIGHLANDS AO"],
});
assert.equal(buildingRecognitionSummary({ buildings: { records: [{ type: "capitol", x: -36 }] } }, "capitol", "desert").valid, 1);

// Desert is secured, but the last Solar Grid on another continent is still missing.
{
  const biomes = Object.fromEntries(BIOMES.map(({ id }) => [id, { visited: true, buildings: { power: id === "wetlands" ? 0 : 1 } }]));
  const context = { biomes };
  const config = missionBossConfig("grid");
  const arena = { x: -34, z: 5 };
  const manager = { active: false, findArena: () => arena };
  const director = new MissionClarityDirector({ game: {
    gameMode: "battle", getMissionContext: () => context, bossManager: manager,
    buildings: { records: [{ type: "power", x: -36, z: 20 }] },
  } });
  director.source = { querySelectorAll: () => MISSION_OBJECTIVES.grid.map(objective => ({
    dataset: {}, querySelector: () => ({ textContent: objective.label }),
    textContent: objectiveComplete(objective, context) ? "1/1" : "0/1",
    classList: { contains: () => objectiveComplete(objective, context) },
  })) };
  director.paintNextActions = director.paintMissionArchive = () => {};
  director.refreshObjectives();
  const [build] = director.nextObjectives();
  assert.match(build.label, /Solar Grid in the Wetlands/);
  assert.equal(director.resolveTarget(build).label, "WETLANDS AO");
  assert.match(director.instructionsFor(director.objectives.at(-1)), /Solar Grid in the Wetlands/);

  biomes.wetlands.buildings.power = 1;
  director.refreshObjectives();
  const [guardian] = director.nextObjectives();
  assert.equal(guardian.guardian.bossId, config.id);
  assert.deepEqual(director.resolveTarget(guardian).position, arena);
  Object.assign(manager, { active: true, config, boss: { position: { x: -32, z: 4 } } });
  assert.equal(director.resolveTarget(guardian).object, manager.boss);
  assert.deepEqual(director.mapMarkers().find(marker => marker.kind === "boss").position, manager.boss.position);
}

// A surviving hub only clears the outage if it reaches the disconnected site.
{
  const power = { id: "grid", type: "power", x: -74, z: 0 };
  const hub = { id: "wreck", type: "communications", x: -74, z: -10, health: 0 };
  const alternate = { id: "backup", type: "communications", x: -74, z: 24 };
  const tower = { id: "tower", type: "defense", x: -74, z: -17 };
  const director = new MissionClarityDirector({ game: { buildings: { records: [power, hub, alternate, tower] } } });
  const heading = {}, impact = {}, instructions = {}, button = {};
  director.recoveryRow = {
    querySelector: (selector) => selector === "strong" ? heading : button,
    querySelectorAll: () => [impact, instructions],
  };

  director.refreshRecovery();
  assert.match(heading.textContent, /destroyed · FOREST AO/);
  assert.match(impact.textContent, /Missing data link for .*Defense/);
  assert.match(instructions.textContent, /press E to rebuild/);
  assert.equal(button.textContent, "Locate wreck");

  alternate.z = 18;
  director.refreshRecovery();
  assert.equal(director.recoveryRow.hidden, true, "the live backup now reaches the tower");

  hub.health = 1000;
  power.health = 0;
  director.refreshRecovery();
  assert.match(heading.textContent, /unpowered · FOREST AO/);
  assert.match(instructions.textContent, /Solar Grid within 30 m/);
  assert.equal(button.textContent, "Locate hub");
}

/* restartGame is a FULL reset, not a save-and-reload.
 *
 * This block previously asserted { saved: 1, flushed: 1 } — it encoded the old
 * behaviour, where "Restart Game" persisted the current world and then loaded
 * it straight back, so nothing was ever actually restarted. Saving during a
 * reset is now the defect: it would write the dirty in-memory world over the
 * fresh save. The assertion is inverted deliberately, and the reload (the part
 * that was always right) is unchanged. Full reset coverage lives in
 * tests/game-reset.test.mjs. */
let saved = 0;
let flushed = 0;
let reloaded = 0;
const restartFixture = {
  game: {
    user: { teamCode: "clarity-test" },
    async save() { saved += 1; },
    async flushAdaptiveSave() { flushed += 1; },
  },
  locationRef: { reload() { reloaded += 1; } },
  fetchFn: async () => ({ ok: true, status: 200 }),
  local: null, session: null, doc: null,
};
assert.equal(await restartGame({ ...restartFixture, confirmFn: () => false }), false);
assert.deepEqual({ saved, flushed, reloaded }, { saved: 0, flushed: 0, reloaded: 0 });
assert.equal(await restartGame({ ...restartFixture, confirmFn: () => true }), true);
assert.deepEqual({ saved, flushed, reloaded }, { saved: 0, flushed: 0, reloaded: 1 });

console.log("Mission clarity classification and map projection checks passed.");
