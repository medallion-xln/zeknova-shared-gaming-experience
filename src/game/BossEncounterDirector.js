import { BIOMES, biomeAt } from "../world/Biomes.js";
import { missionBossConfig } from "./BossSystem.js";
import { bossReadiness, createCampaignTiers, objectiveComplete } from "./Missions.js";

const guardianModels = Object.freeze({
  highlands_sentinel_prime: async (game, actor) => (await import("./SentinelPrimeModel.js")).attachSentinelPrime(game, actor),
  forest_max_orphanage: async (game, actor) => (await import("./MaxGuardianModel.js")).attachMaxGuardian(game, actor),
  forest_serephina: async (game, actor) => (await import("./SerephinaModel.js")).attachSerephina(game, actor),
});

export const BOSS_ENCOUNTER_STATES = Object.freeze({
  PREREQUISITES_COMPLETE: "PREREQUISITES_COMPLETE",
  BOSS_PENDING: "BOSS_PENDING",
  ROUTE_CANONICAL_ARENA: "ROUTE_CANONICAL_ARENA",
  STAGING: "STAGING",
  BOSS_ACTIVE: "BOSS_ACTIVE",
  DEFEATED: "DEFEATED",
  WAITING_FOR_PREREQUISITES: "WAITING_FOR_PREREQUISITES",
});

const MISSION_SEQUENCE = Object.freeze(createCampaignTiers().flatMap((tier) => tier.missions));

function positionOf(game) {
  return game?.player?.group?.position || game?.player?.position || null;
}

function missionComplete(mission, context) {
  return mission.subObjectives.length > 0 && mission.subObjectives.every((objective) => objectiveComplete(objective, context));
}

/**
 * A Guardian is killed once, and the kill is permanent.
 *
 * ZGE-32: the campaign cursor used to be "the first mission whose objectives
 * are not all complete". Buildings are destructible, so a per-biome build
 * objective regresses the moment an enemy or a Guardian levels that structure —
 * which happens routinely, long after the mission's Guardian is dead. The
 * cursor then walked BACKWARDS onto that finished mission, and because its boss
 * objective was already complete the decision came back DEFEATED, "Guardian
 * defeated". The director treats that as nothing to do, so it silently stopped
 * starting encounters: in the playthrough, one Quantum Communications Hub lost
 * in the Forest AO locked the remaining eight Guardians out of the game for the
 * rest of the save.
 *
 * So the cursor is allowed past any mission whose Guardian has fallen. The
 * rebuild is still the player's problem — the mission's own objective list and
 * the HUD still show the hole — but it can no longer un-finish a mission or
 * strand the campaign.
 */
function guardianSettled(mission, context) {
  const boss = (mission.subObjectives ?? []).find((objective) => objective.kind === "boss");
  return Boolean(boss && objectiveComplete(boss, context));
}

export function activeCampaignMission(context = {}) {
  return MISSION_SEQUENCE.find((mission) => !missionComplete(mission, context) && !guardianSettled(mission, context)) ?? null;
}

export function bossEncounterDecision(context = {}) {
  const mission = activeCampaignMission(context);
  if (!mission) return Object.freeze({ state: BOSS_ENCOUNTER_STATES.DEFEATED, mission: null, config: null, readiness: null, reason: "Campaign complete" });
  const readiness = bossReadiness(mission.id, context);
  const config = missionBossConfig(mission.id);
  if (!config) return Object.freeze({ state: BOSS_ENCOUNTER_STATES.WAITING_FOR_PREREQUISITES, mission, config: null, readiness, reason: "Active mission has no Guardian encounter" });
  if (readiness.defeated) return Object.freeze({ state: BOSS_ENCOUNTER_STATES.DEFEATED, mission, config, readiness, reason: "Guardian defeated" });
  if (!readiness.ready) {
    const labels = readiness.missing.map((item) => `${item.label} (${item.value}/${item.target})`);
    return Object.freeze({ state: BOSS_ENCOUNTER_STATES.WAITING_FOR_PREREQUISITES, mission, config, readiness, reason: labels.join("; ") || "Mission prerequisites incomplete" });
  }
  return Object.freeze({ state: BOSS_ENCOUNTER_STATES.PREREQUISITES_COMPLETE, mission, config, readiness, reason: "All non-boss objectives complete" });
}

/**
 * Converts the old frame-by-frame, replay-ledger boss scan into an explicit
 * campaign state machine. Only the active permanent mission is considered.
 */
export class BossEncounterDirector {
  constructor({ game, routeDelayMs = 900, retryDelayMs = 1500 } = {}) {
    this.game = game;
    this.routeDelayMs = routeDelayMs;
    this.retryDelayMs = retryDelayMs;
    this.state = BOSS_ENCOUNTER_STATES.WAITING_FOR_PREREQUISITES;
    this.reason = "Initializing";
    this.transitions = [];
    this.routeDueAt = 0;
    this.nextAttemptAt = 0;
    this.lastMissionId = null;
  }

  install() {
    const manager = this.game?.bossManager;
    if (!manager || typeof manager.startEncounter !== "function" || this.installed) return false;
    this.installed = true;
    const ui=this.game.ui;
    if(typeof ui?.showDiplomacy==='function'){
      this.showDiplomacy=ui.showDiplomacy;
      this.deferDiplomacy=(...args)=>{
        if(manager.active){this.pendingDiplomacy=args;return;}
        return this.showDiplomacy.apply(ui,args);
      };
      ui.showDiplomacy=this.deferDiplomacy;
    }
    this.originalConsiderStart = typeof manager.considerStart === "function" ? manager.considerStart.bind(manager) : null;
    // The legacy scanner picked the earliest replay-ready mission. The director
    // below owns automatic starts so there is exactly one readiness authority.
    manager.considerStart = () => false;
    this.timer = globalThis.setInterval?.(() => this.tick(), 200);
    this.mountDiagnostics();
    globalThis.ZekNovaBossEncounter = this;
    this.tick();
    return this;
  }

  transition(state, reason, detail = {}) {
    const changed = state !== this.state || reason !== this.reason;
    this.state = state;
    this.reason = reason;
    this.detail = detail;
    if (!changed) return;
    const row = Object.freeze({ state, reason, missionId: detail.missionId ?? null, at: Date.now() });
    this.transitions.push(row);
    if (this.transitions.length > 24) this.transitions.shift();
    if (this.game?.missionStats) this.game.missionStats.bossEncounterFlow = { state, reason, missionId: row.missionId, updatedAt: row.at };
    globalThis.dispatchEvent?.(new CustomEvent("zeknova:boss-encounter-state", { detail: row }));
  }

  tick() {
    if (!this.installed || this.game?.disposed) return;
    const manager = this.game.bossManager;
    // A QA or shared encounter can already be active when the director installs.
    const attach = manager?.active && guardianModels[manager.config?.id];
    if (attach && manager.boss && this.visualActor !== manager.boss) {
      const actor = manager.boss;
      this.visualActor = actor;
      attach(this.game, actor).catch(error => console.warn("Guardian model could not be loaded.", error));
    } else if (!manager?.active) {
      this.visualActor = null;
    }
    const params = new URLSearchParams(globalThis.location?.search || "");
    if (params.has("qaBoss") || params.has("qaNoBoss") || this.game?.qaGameplayState?.kind === "boss") return;
    if (manager?.active) {
      this.transition(BOSS_ENCOUNTER_STATES.BOSS_ACTIVE, `${manager.config?.name || "Guardian"} encounter active`, { missionId: manager.config?.missionId, bossId: manager.config?.id, biome: manager.config?.biome });
      return;
    }
    if(this.pendingDiplomacy&&this.game.ui?.showDiplomacy===this.deferDiplomacy){
      const args=this.pendingDiplomacy;this.pendingDiplomacy=null;
      this.showDiplomacy.apply(this.game.ui,args);
    }
    const diplomacy=globalThis.document?.getElementById('diplomacy-modal');
    if(diplomacy&&!diplomacy.classList.contains('hidden'))return;

    const context = this.game.getMissionContext?.();
    if (!context) {
      this.transition(BOSS_ENCOUNTER_STATES.WAITING_FOR_PREREQUISITES, "Mission context unavailable");
      return;
    }
    const decision = bossEncounterDecision(context);
    const missionId = decision.mission?.id ?? null;
    if (decision.state !== BOSS_ENCOUNTER_STATES.PREREQUISITES_COMPLETE) {
      this.deployDefenseAttacker(decision.mission, context);
      this.routeDueAt = 0;
      this.lastMissionId = missionId;
      this.transition(decision.state, decision.reason, { missionId, missing: decision.readiness?.missing ?? [] });
      return;
    }

    const config = decision.config;
    const player = positionOf(this.game);
    if (!player || !config) return;
    if (this.lastMissionId !== missionId) {
      this.lastMissionId = missionId;
      this.routeDueAt = 0;
      this.transition(BOSS_ENCOUNTER_STATES.PREREQUISITES_COMPLETE, "All mission conditions verified", { missionId, bossId: config.id, biome: config.biome });
      this.game.ui?.showToast?.("BOSS CONDITIONS COMPLETE", `${config.name} is being staged in the ${config.biome.toUpperCase()} AO.`, "warning");
      return;
    }
    if (this.state === BOSS_ENCOUNTER_STATES.PREREQUISITES_COMPLETE) {
      this.transition(BOSS_ENCOUNTER_STATES.BOSS_PENDING, `${config.name} queued for canonical arena staging`, { missionId, bossId: config.id, biome: config.biome });
      return;
    }

    if (this.game.paused) {
      this.transition(BOSS_ENCOUNTER_STATES.BOSS_PENDING, `Ready; waiting for gameplay to resume`, { missionId, bossId: config.id, biome: config.biome });
      return;
    }

    const currentBiome = biomeAt(Number(player.x)).id;
    const approach = this.game.worldLandscape?.approach(config);
    const arena = approach ?? manager.findArena?.(config);
    const insideRadius = approach ? 4 : manager.radius;
    const outsideArena = arena && Math.hypot(player.x - arena.x, player.z - arena.z) > insideRadius;
    if (currentBiome !== config.biome || outsideArena) {
      if (!this.routeDueAt) this.routeDueAt = Date.now() + this.routeDelayMs;
      this.transition(BOSS_ENCOUNTER_STATES.ROUTE_CANONICAL_ARENA, `Routing from ${currentBiome.toUpperCase()} AO to ${config.biome.toUpperCase()} AO`, { missionId, bossId: config.id, biome: config.biome, currentBiome, routeDueAt: this.routeDueAt });
      if (Date.now() >= this.routeDueAt) this.routeToCanonicalArena(config, approach, arena);
      return;
    }

    this.routeDueAt = 0;
    if (this.state !== BOSS_ENCOUNTER_STATES.STAGING) {
      this.transition(BOSS_ENCOUNTER_STATES.STAGING, `Canonical ${config.biome.toUpperCase()} arena verified`, { missionId, bossId: config.id, biome: config.biome });
      return;
    }
    if (Date.now() < this.nextAttemptAt) return;
    this.nextAttemptAt = Date.now() + this.retryDelayMs;
    const started = manager.startEncounter({ missionId, automatic: true, canonicalArena: true });
    if (started && manager.active) {
      this.transition(BOSS_ENCOUNTER_STATES.BOSS_ACTIVE, `${config.name} encounter active`, { missionId, bossId: config.id, biome: config.biome });
    } else {
      this.transition(BOSS_ENCOUNTER_STATES.BOSS_PENDING, `Start rejected; retrying in ${this.retryDelayMs}ms`, { missionId, bossId: config.id, biome: config.biome });
    }
  }

  deployDefenseAttacker(mission, context) {
    if (!mission || !['habitat', 'stronghold'].includes(mission.id)) return;
    const game = this.game;
    if (game.paused || game.gameMode === 'civilian' || game.openingExperience?.isProtected() || !game.spawnEnemy) return;
    const player = positionOf(game);
    if (!player || game.isInsideSafeZone?.(player)) return;
    const biome = biomeAt(player.x).id;
    const goal = mission.subObjectives.find(objective => objective.biome === biome && objective.key === 'enemiesDefeated');
    if (!goal || objectiveComplete(goal, context)) return;
    const enemies = game.enemies ?? [];
    if (enemies.some(enemy => enemy.userData.defenseObjectiveMission === mission.id &&
        enemy.userData.defenseObjectiveBiome === biome && enemy.userData.health > 0)) return;
    const now = Date.now();
    if (now < (this.nextDefenseSpawnAt ?? 0)) return;
    this.nextDefenseSpawnAt = now + 1800;
    for (let i = 0; i < 12; i += 1) {
      const angle = i * Math.PI / 6;
      const radius = i % 2 ? 11 : 8;
      const x = player.x + Math.cos(angle) * radius;
      const z = player.z + Math.sin(angle) * radius;
      if (Math.abs(x) > 82 || Math.abs(z) > 82 || biomeAt(x).id !== biome ||
          game.isInsideSafeZone?.({ x, z }) || game.terrain.isWaterAt(x, z, .35) ||
          game.terrain.isObstacleAt(x, z, .85)) continue;
      const before = enemies.length;
      const spawned = game.spawnEnemy(true, 'spitter');
      const enemy = spawned ?? (enemies.length > before ? enemies.at(-1) : null);
      if (!enemy?.userData) return;
      Object.assign(enemy.userData, {
        defenseObjectiveMission: mission.id, defenseObjectiveBiome: biome, scriptedEncounter: true,
        hostile: true, guardian: false,
      });
      enemy.position.set(x, game.terrain.heightAt(x, z), z);
      game.ui?.showToast?.('Defense objective', 'An independent raider is approaching the build site.', 'warning');
      return;
    }
  }

  routeToCanonicalArena(config, approach = this.game.worldLandscape?.approach(config), arena = approach ?? this.game.bossManager?.findArena?.(config)) {
    const biome = BIOMES.find((item) => item.id === config.biome);
    const player = positionOf(this.game);
    if (!biome || !player || !this.game.terrain?.findSafeSpawn) return false;
    let safe = approach;
    if (!safe) {
      const center = arena ?? biome.center;
      const radius = this.game.bossManager?.radius ?? biome.radius;
      const offset = Math.min(8, radius * .55);
      for (const [dx, dz] of [[0, offset], [0, -offset], [offset, 0], [-offset, 0], [0, 0]]) {
        const point = this.game.terrain.findSafeSpawn(center.x + dx, center.z + dz);
        if (biomeAt(point.x).id === biome.id && Math.hypot(point.x - center.x, point.z - center.z) <= radius) {
          safe = point;
          break;
        }
      }
      // The terrain search may return its distant default spawn. The boss manager
      // has already selected the arena floor for this encounter.
      if (!safe && arena) safe = arena;
    }
    if (!safe) return false;
    player.copy?.(safe) ?? Object.assign(player, safe);
    this.game.player?.setMoveTarget?.(null);
    this.game.currentAO = biome;
    this.game.alignExploreCameraToPlayer?.();
    this.game.updateHud?.(true);
    this.game.ui?.showToast?.(`${biome.name} · GUARDIAN STAGING`, `${config.name} encounter routing complete.`, "warning");
    this.routeDueAt = 0;
    return true;
  }

  routeNow() {
    const decision = bossEncounterDecision(this.game?.getMissionContext?.() || {});
    return decision.config ? this.routeToCanonicalArena(decision.config) : false;
  }

  mountDiagnostics() {
    if (typeof document === "undefined" || !/^(localhost|127\.0\.0\.1)$/.test(location.hostname)) return;
    const node = document.getElementById("zeknova-boss-encounter-qa") || document.body.appendChild(document.createElement("span"));
    node.id = "zeknova-boss-encounter-qa";
    node.setAttribute("aria-hidden", "true");
    node.style.cssText = "position:fixed;left:0;top:0;opacity:0;pointer-events:none;z-index:-1";
    this.qaTimer = setInterval(() => { node.textContent = JSON.stringify(this.report()); }, 250);
  }

  report() {
    const manager = this.game?.bossManager;
    return Object.freeze({
      state: this.state,
      reason: this.reason,
      ...this.detail,
      active: Boolean(manager?.active),
      activeMissionId: manager?.config?.missionId ?? null,
      activeBossId: manager?.config?.id ?? null,
      transitions: Object.freeze([...this.transitions]),
      automatic: true,
      canonicalArenaOnly: true,
      hiddenConditions: false,
    });
  }

  dispose() {
    this.installed = false;
    clearInterval(this.timer);
    clearInterval(this.qaTimer);
    if(this.game?.ui?.showDiplomacy===this.deferDiplomacy&&this.showDiplomacy)this.game.ui.showDiplomacy=this.showDiplomacy;
    this.pendingDiplomacy=null;
    if (this.originalConsiderStart && this.game?.bossManager) this.game.bossManager.considerStart = this.originalConsiderStart;
    if (globalThis.ZekNovaBossEncounter === this) delete globalThis.ZekNovaBossEncounter;
  }
}

export default BossEncounterDirector;
