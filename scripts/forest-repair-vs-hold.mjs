import assert from "node:assert/strict";
import { utilityStatus } from "../packages/gameplay-construction/src/UtilityGraph.js";
import { UTILITY_RULES } from "../src/game/construction/policy.js";
import { captureForestDecisionMenu } from "../src/game/ForestDecisionMenu.js";
import { ForestDefensiveActionIntegration } from "../src/game/ForestDefensiveActionIntegration.js";
import { ForestDefensiveCommandIntegrationV2 } from "../src/game/ForestDefensiveCommandIntegrationV2.js";
import { decideForestDefensiveBaseline } from "../src/game/ForestDefensiveBaseline.js";

function withDetachedForestRuntime(evidence, inspect) {
  const { observation, planningState, detachedFixture } = structuredClone(evidence);
  const { factionId, quantum, worldId } = observation;
  const { buildings, minerals, factions, patrols, crews, structures } = detachedFixture;
  const game = { perceptionQuantum: quantum, simulation: { resources: { minerals } } };
  const identityIntegration = {
    humanFactionId: factionId, worldId,
    registry: { snapshot: () => ({ factions }) },
    captureSnapshot: () => ({ entities: [] }),
  };
  const forestActionIntegration = new ForestDefensiveActionIntegration({
    game, identityIntegration,
    observationIntegration: { captureForFaction(id, options) {
      assert.equal(id, factionId);
      assert.equal(options.quantum, quantum);
      return structuredClone(observation);
    } },
  }).install();
  const runtime = new ForestDefensiveCommandIntegrationV2({
    game, identityIntegration, forestActionIntegration, initialReadiness: planningState.capacities.readiness,
  }).install();
  try {
    for (const { patrolId, homePosition, position } of patrols) {
      runtime.registerPatrol({ patrolId, homePosition, object: { position } });
    }
    for (const { repairCrewId, homePosition, position } of crews) {
      runtime.registerRepairCrew({ repairCrewId, homePosition, object: { position } });
    }
    for (const { subjectId, recordId, status } of structures) {
      const object = buildings.find(({ id }) => id === recordId);
      runtime.registerStructure({ subjectId, object, position: object, status });
    }
    return inspect(runtime, detachedFixture, game);
  } finally {
    runtime.dispose();
    forestActionIntegration.dispose();
  }
}

export function captureDetachedForestReserves(evidence, readiness, minerals) {
  const source = {
    ...evidence,
    planningState: { capacities: { readiness } },
    detachedFixture: { ...evidence.detachedFixture, minerals },
  };
  return withDetachedForestRuntime(source, (runtime) => {
    const decision = captureForestDecisionMenu(runtime);
    const { menu, candidateSet } = decision;
    const legalRepairs = new Set(menu.actions.filter(({ legal, actionType }) => legal && actionType === "repair_known_structure")
      .map(({ targetId }) => targetId));
    const subjects = new Set(candidateSet.entries.find(({ actionKey }) => actionKey === "repair_known_structure")
      .targets.filter(({ targetId }) => legalRepairs.has(targetId)).map(({ subjectId }) => subjectId));
    return {
      ...source,
      ...decision,
      baseline: decideForestDefensiveBaseline(decision),
      repairFixture: {
        observationId: decision.observation.observationId,
        legalityId: menu.legalityId,
        structures: evidence.repairFixture.structures.filter(({ subjectId }) => subjects.has(subjectId)),
      },
    };
  });
}

function runCommand(evidence, action, targetId, hit) {
  const { observation: { factionId, quantum }, planningState, menu } = evidence;
  return withDetachedForestRuntime(evidence, (runtime, { buildings, hubId, defenseId }, game) => {
    const hub = buildings.find(({ id }) => id === hubId);
    const defense = buildings.find(({ id }) => id === defenseId);
    const target = buildings.find(({ id }) => id === targetId);
    assert.ok(hub && defense && target);
    const detached = captureForestDecisionMenu(runtime);
    assert.deepEqual(detached.planningState, planningState);
    assert.deepEqual(detached.menu, menu, "detached commands start from the same legal menu as the R0 fixture");

    const utilitiesFor = ({ id, type, x, z }) => utilityStatus(buildings, type, x, z, UTILITY_RULES, id);
    const snapshot = () => {
      const defenseUtilities = utilitiesFor(defense);
      const operationalStructures = buildings.filter((record) => record.health > 0 && utilitiesFor(record).ok);
      return {
        hubHealth: hub.health,
        targetHealth: target.health,
        targetMaxHealth: target.maxHealth,
        defenseMissing: defenseUtilities.missing,
        defensePowerSourceId: defenseUtilities.connections.find(({ utility }) => utility === "power").sourceId,
        operationalStructureIds: operationalStructures.map(({ id }) => id).sort(),
        readiness: runtime.readinessFor(factionId),
        minerals: game.simulation.resources.minerals,
      };
    };
    const before = snapshot();
    const entry = detached.candidateSet.entries.find(({ actionKey }) => actionKey === action.actionType);
    const { command } = runtime.controller.issue({ factionId, actionIndex: entry.actionIndex, targetId: action.targetId, quantum });
    let impact;
    if (hit) {
      runtime.advanceToQuantum(quantum + hit.at);
      const healthBeforeHit = target.health;
      const commandStatus = runtime.getCommand(command.commandId).status;
      // Match the native damage floor and sample utility service at the instant of impact.
      target.health = Math.max(0, target.health - hit.damage);
      impact = {
        at: hit.at, damage: hit.damage, commandStatus,
        before: healthBeforeHit, after: target.health, onlineAfter: target.health > 0 && utilitiesFor(target).ok,
      };
    }
    const end = runtime.advanceToQuantum(quantum + Math.max(3, hit?.at ?? 0));
    const completed = runtime.getCommand(command.commandId);
    assert.equal(completed.status, "completed");
    assert.equal(end.commands.length, 1);
    return { before, after: snapshot(), duration: completed.terminalAtQuantum - quantum, ...(impact ? { impact } : {}) };
  });
}

/** Run repair and perimeter hold through the native command runtime on separate Node-only copies. */
export function compareDetachedForestCommands(evidence, modeledRepair, holdActionKey, { hit = null } = {}) {
  const legalAction = (key) => evidence.menu.actions.find(({ legal, actionKey }) => legal && actionKey === key);
  const repairAction = legalAction(modeledRepair.actionKey);
  const holdAction = legalAction(holdActionKey);
  assert.equal(repairAction?.actionType, "repair_known_structure");
  assert.equal(holdAction?.actionType, "hold_settlement_perimeter");

  const target = evidence.detachedFixture.structures.find(({ subjectId }) => subjectId === modeledRepair.subjectId);
  assert.ok(target, "the modeled repair target is detached from the native structure slot");
  if (hit) {
    assert.ok(Number.isSafeInteger(hit.at) && hit.at > 0);
    assert.ok(Number.isSafeInteger(hit.damage) && hit.damage > 0);
  }
  const repair = runCommand(evidence, repairAction, target.recordId, hit);
  const hold = runCommand(evidence, holdAction, target.recordId, hit);
  assert.deepEqual(repair.before, hold.before);
  assert.equal(repair.before.hubHealth, 0);
  assert.ok(repair.before.defenseMissing.includes("data"));
  for (const result of [repair, hold]) {
    assert.equal(result.after.hubHealth, result.before.hubHealth);
    assert.ok(result.after.defenseMissing.includes("data"));
    if (result.after.targetHealth > 0) {
      assert.deepEqual(result.after.defenseMissing, result.before.defenseMissing);
      assert.equal(result.after.defensePowerSourceId, result.before.defensePowerSourceId);
      assert.deepEqual(result.after.operationalStructureIds, result.before.operationalStructureIds);
    } else {
      assert.ok(!result.after.operationalStructureIds.includes(target.recordId));
    }
  }
  assert.equal(repair.before.targetHealth, modeledRepair.before);
  assert.equal(modeledRepair.utilitiesOnline, repair.before.operationalStructureIds.includes(target.recordId));
  assert.equal(modeledRepair.after, repair.before.targetMaxHealth);
  const damageAfterRepair = hit && hit.at >= repair.duration ? hit.damage : 0;
  assert.equal(repair.after.targetHealth, Math.max(0, modeledRepair.after - damageAfterRepair));
  assert.equal(hold.after.targetHealth, Math.max(0, hold.before.targetHealth - (hit?.damage ?? 0)));
  assert.equal(repair.before.minerals - repair.after.minerals, 12);
  assert.equal(hold.before.minerals - hold.after.minerals, 0);
  assert.equal(repair.after.readiness - repair.before.readiness, -3);
  assert.equal(hold.after.readiness - hold.before.readiness, Math.min(6, 100 - hold.before.readiness));
  assert.equal(repair.duration, 3);
  assert.equal(hold.duration, 1);
  return { targetId: target.recordId, repair, hold };
}

export function sweepDetachedForestFollowUp(evidence, modeledRepair, holdActionKey) {
  const ranges = [];
  const boundaries = [];
  const maxDamage = modeledRepair.maxHealth + 1;
  for (const at of [2, 4]) {
    let range;
    let previous;
    for (let damage = 1; damage <= maxDamage; damage++) {
      const hit = { at, damage };
      const outcome = compareDetachedForestCommands(evidence, modeledRepair, holdActionKey, { hit });
      const { targetId, repair, hold } = outcome;
      const online = {
        repairAtImpact: repair.impact.onlineAfter,
        holdAtImpact: hold.impact.onlineAfter,
        repairAtEnd: repair.after.operationalStructureIds.includes(targetId),
        holdAtEnd: hold.after.operationalStructureIds.includes(targetId),
      };
      if (!range || Object.keys(online).some((key) => online[key] !== range.online[key])) {
        if (previous) boundaries.push(previous, { hit, outcome });
        range = { at, from: damage, through: damage, online };
        ranges.push(range);
      }
      range.through = damage;
      previous = { hit, outcome };
    }
  }
  return { samples: 2 * maxDamage, ranges, boundaries };
}
