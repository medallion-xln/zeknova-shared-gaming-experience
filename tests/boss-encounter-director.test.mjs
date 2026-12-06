import assert from "node:assert/strict";
import { BossEncounterDirector, bossEncounterDecision, BOSS_ENCOUNTER_STATES } from "../src/game/BossEncounterDirector.js";
import { createCampaignTiers, objectiveComplete } from "../src/game/Missions.js";
import { missionBossConfig } from "../src/game/BossSystem.js";

function blankContext() {
  return {
    buildings: {},
    stats: {},
    biomes: Object.fromEntries(["forest", "desert", "highlands", "arctic", "wetlands"].map((id) => [id, { visited: false, resources: 0, stats: {}, buildings: {} }])),
    bossDefeats: {},
  };
}

function satisfy(objective, context) {
  const target = Number(objective.target || 1);
  if (objective.kind === "building") context.buildings[objective.key] = target;
  else if (objective.kind === "either") context.buildings[objective.keys[0]] = target;
  else if (objective.kind === "biomeVisit") context.biomes[objective.biome].visited = true;
  else if (objective.kind === "biomeResource") context.biomes[objective.biome].resources = target;
  else if (objective.kind === "biomeStat") context.biomes[objective.biome].stats[objective.key] = target;
  else if (objective.kind === "biomeBuilding") context.biomes[objective.biome].buildings[objective.key] = target;
  else if (objective.kind === "biomeEither") context.biomes[objective.biome].buildings[objective.keys[0]] = target;
  else if (objective.kind === "boss") context.bossDefeats[objective.missionId] = { defeatedAt: 1 };
}

const missions = createCampaignTiers().flatMap((tier) => tier.missions);
assert.equal(missions.length, 12, "the campaign matrix must cover all 12 missions");

for (let index = 0; index < missions.length; index += 1) {
  const context = blankContext();
  for (let previous = 0; previous < index; previous += 1) {
    for (const objective of missions[previous].subObjectives) satisfy(objective, context);
  }
  for (const objective of missions[index].subObjectives.filter((item) => item.kind !== "boss")) satisfy(objective, context);

  const decision = bossEncounterDecision(context);
  const expected = missionBossConfig(missions[index].id);
  assert.equal(decision.state, BOSS_ENCOUNTER_STATES.PREREQUISITES_COMPLETE, `${missions[index].id} should become boss-ready`);
  assert.equal(decision.mission.id, missions[index].id, "the active mission must win over replay-ledger candidates");
  assert.equal(decision.config.id, expected.id);
  assert.equal(decision.config.biome, expected.biome, "the canonical arena biome must be retained");
  assert.ok(missions[index].subObjectives.filter((item) => item.kind !== "boss").every((item) => objectiveComplete(item, context)));

  satisfy(missions[index].subObjectives.find((item) => item.kind === "boss"), context);
  const next = bossEncounterDecision(context);
  if (index < missions.length - 1) assert.equal(next.mission.id, missions[index + 1].id, "defeat must advance exactly one mission");
}

console.log(`boss encounter director: ${missions.length}/12 mission routes verified`);

{
  const context = blankContext();
  const config = missionBossConfig("grid");
  const arena = { x: -36, y: 2, z: 0 };
  const position = { ...arena, z: 70 };
  const manager = {
    active: false, radius: 14, findArena: () => arena,
    startEncounter({ missionId }) {
      assert.equal(missionId, config.missionId);
      assert.ok(Math.hypot(position.x - arena.x, position.z - arena.z) <= this.radius);
      this.config = config;
      this.active = true;
      return true;
    },
  };
  const director = new BossEncounterDirector({ routeDelayMs: 0, game: {
    bossManager: manager, player: { position }, getMissionContext: () => context,
    // A blocked approach sends the terrain search outside the arena.
    terrain: { findSafeSpawn: (x, z) => z > 0 ? { x: 0, y: 1, z: 50 } : { x, y: 2, z } },
  } });
  director.installed = true;
  director.tick();
  assert.equal(position.z, 70, "being in Desert alone does not unlock Sunscar");
  for (const row of missions[0].subObjectives.filter(row => row.kind !== "boss")) satisfy(row, context);
  for (let tick = 0; tick < 8; tick++) director.tick();
  assert.ok(manager.active, "Sunscar starts within reach even from the far edge of Desert AO");
}

for (const missionId of ["habitat", "stronghold"]) {
  const mission = missions.find(({ id }) => id === missionId);
  const goal = mission.subObjectives.find(({ biome, key }) => biome === "highlands" && key === "enemiesDefeated");
  const context = blankContext();
  const enemies = [];
  let training = true;
  let safeZone = true;
  const game = {
    gameMode: "battle",
    openingExperience: { isProtected: () => training },
    isInsideSafeZone: () => safeZone,
    player: { position: { x: 0, z: 28 } },
    terrain: { isWaterAt: () => false, isObstacleAt: () => false, heightAt: () => 2 },
    enemies,
    spawnEnemy(hostile, kind) {
      assert.equal(hostile, true);
      assert.equal(kind, "spitter");
      const actor = {
        position: { set(x, y, z) { Object.assign(this, { x, y, z }); } },
        userData: { health: 100 },
      };
      enemies.push(actor);
      return actor;
    },
  };
  const director = new BossEncounterDirector({ game });
  director.deployDefenseAttacker(mission, context);
  assert.equal(enemies.length, 0, "training stays protected");
  training = false;
  director.deployDefenseAttacker(mission, context);
  assert.equal(enemies.length, 0, "a negotiated safe zone stays protected");
  safeZone = false;
  game.gameMode = "civilian";
  director.deployDefenseAttacker(mission, context);
  assert.equal(enemies.length, 0, "Civilian Mode stays protected");
  game.gameMode = "battle";
  director.deployDefenseAttacker(mission, context);
  assert.equal(enemies.length, 1);
  assert.equal(enemies[0].userData.defenseObjectiveMission, missionId);
  assert.equal(enemies[0].userData.scriptedEncounter, true);
  assert.equal(enemies[0].userData.hostile, true);
  director.nextDefenseSpawnAt = 0;
  director.deployDefenseAttacker(mission, context);
  assert.equal(enemies.length, 1, "each region has at most one living objective raider");
  enemies[0].userData.health = 0;
  satisfy(goal, context);
  director.deployDefenseAttacker(mission, context);
  assert.equal(enemies.length, 1, "a completed defense objective does not spawn more raiders");
}

console.log("Defense objective raiders respect training, safe zones, Civilian Mode, and objective completion.");
