import { decideForestDefensiveBaseline } from "../src/game/ForestDefensiveBaseline.js";
import { forestDefensiveActionContract } from "../src/world/ForestDefensiveActions.js";
import { forestStructureHealthAfterRepair } from "../src/world/ForestStructureRepair.js";

const MODEL_ID = "zeknova-forest-structure-support-security-v1";
const REPAIR_MODEL_ID = "zeknova-forest-repair-utility-mineral-reserve-fixture-v6";
const SCHEMA_ID = "zeknova/stage1az-faction-observation-592";
const AUTHORITY = Object.freeze({ tier: "R0", canDispatch: false, canMutateLiveWorld: false });
const SEARCH = Object.freeze({ seed: 18427, simulations: 128, cPuct: 1.4 });
const MINERALS_PER_POINT = 4;
const MINERAL_RESERVE_TARGET = 36;
const MAX_MINERAL_COST_MULTIPLIER = 3;
const POINTS_PER_EXECUTION_QUANTUM = 1;

const MANIFEST = Object.freeze({
  contractVersion: 1,
  gameId: "zeknova",
  adapterId: "zeknova-forest-local-projection",
  adapterVersion: "1.0.0",
  deterministic: true,
  observationSchemas: [{ schemaId: SCHEMA_ID, schemaVersion: 1, variableSize: false }],
  capabilities: {
    imperfectInformation: true, stochasticTransitions: false, simultaneousActions: false, variableObservationSize: false,
  },
  authority: { tier: "R0", executionInterface: false },
  metadata: { modelId: MODEL_ID, horizon: 1, outcome: "projected structure support and settlement security, equal weight" },
});

function repairFixtureOutcomes(evidence, fixture) {
  if (!fixture) return null;
  const { observation, menu, candidateSet } = evidence;
  if (fixture.observationId !== observation.observationId || fixture.legalityId !== menu.legalityId) {
    throw new Error("Repair fixture does not address the exact Forest observation and menu.");
  }
  const repairEntry = candidateSet.entries.find(({ actionKey }) => actionKey === "repair_known_structure");
  const targets = new Map(repairEntry.targets.map((target) => [target.targetId, target]));
  const expected = menu.actions.filter((entry) => entry.legal && entry.actionType === "repair_known_structure");
  const facts = new Map(fixture.structures.map((structure) => [structure.subjectId, structure]));
  if (facts.size !== fixture.structures.length || facts.size !== expected.length) {
    throw new Error("Repair fixture must supply one health record per legal repair target.");
  }
  return new Map(expected.map((choice) => {
    const target = targets.get(choice.targetId);
    const record = facts.get(target?.subjectId);
    if (!record || !Number.isFinite(record.health) || !Number.isFinite(record.maxHealth) ||
        record.maxHealth <= 0 || record.health <= 0 || record.health > record.maxHealth) {
      throw new Error("Repair fixture contains a missing or invalid living target.");
    }
    if (record.utilitiesOnline !== undefined && typeof record.utilitiesOnline !== "boolean") {
      throw new Error("Repair fixture utility status must be a boolean when supplied.");
    }
    const after = forestStructureHealthAfterRepair(record.health, record.maxHealth);
    return [choice.actionKey, {
      actionKey: choice.actionKey, subjectId: target.subjectId,
      before: record.health, after, maxHealth: record.maxHealth,
      healthGainPercent: 100 * (after - record.health) / record.maxHealth,
      utilitiesOnline: record.utilitiesOnline ?? null,
    }];
  }));
}

export function forestMineralCostPoints(materialsSpent, mineralsRemaining) {
  const base = materialsSpent / MINERALS_PER_POINT;
  const shortfall = Math.max(0, MINERAL_RESERVE_TARGET - mineralsRemaining);
  return base + base * (MAX_MINERAL_COST_MULTIPLIER - 1) * shortfall / MINERAL_RESERVE_TARGET;
}

function projectCommandEffects(projection, definition) {
  // The capacity projection is at acceptance. Apply positive readiness recovery at completion.
  const readinessAtCompletion = Math.min(100, projection.afterCapacities.readiness + Math.max(0, definition.outcome.readiness));
  return {
    readinessDelta: readinessAtCompletion - projection.beforeCapacities.readiness,
    materialsSpent: projection.cost.materials,
    mineralCostPoints: forestMineralCostPoints(projection.cost.materials, projection.afterCapacities.materials),
    executionQuanta: projection.timing.executionQuanta,
  };
}

function projectMenu(evidence, repairFixture) {
  const { observation, menu, planningState, candidateSet } = evidence;
  const contract = forestDefensiveActionContract();
  if (candidateSet?.candidateSetId !== evidence.candidateSetId) throw new Error("Prime requires the menu's native candidate set.");
  contract.validateCandidateSet(candidateSet, planningState, observation);
  const repairs = repairFixtureOutcomes(evidence, repairFixture);
  const modelId = repairs ? REPAIR_MODEL_ID : MODEL_ID;
  const handles = new Set();
  const modeledActions = menu.actions.filter(({ legal }) => legal === true).map((choice) => {
    if (handles.has(choice.actionKey)) throw new Error("Duplicate native menu handle.");
    handles.add(choice.actionKey);
    const definition = contract.ACTIONS.find(({ key }) => key === choice.actionType);
    if (!definition) throw new Error("Prime received an unknown Forest action.");
    const projection = contract.projectOutcome(planningState, observation, candidateSet, definition.index, choice.targetId);
    const repair = repairs?.get(choice.actionKey);
    // Repairing a living target leaves its utility connections unchanged. The model
    // credits hull gain only when the target has its required utilities.
    const vector = {
      structureSupport: repair
        ? (repair.utilitiesOnline ? repair.healthGainPercent : 0)
        : projection.afterMetrics.structureSupport - projection.beforeMetrics.structureSupport,
      settlementSecurity: repair ? 0 : projection.afterMetrics.settlementSecurity - projection.beforeMetrics.settlementSecurity,
      ...(repairs ? projectCommandEffects(projection, definition) : {}),
    };
    const { readinessDelta = 0, mineralCostPoints = 0, executionQuanta = 0 } = vector;
    const score = vector.structureSupport + vector.settlementSecurity + readinessDelta
      - mineralCostPoints - executionQuanta * POINTS_PER_EXECUTION_QUANTUM;
    return {
      action: { actionId: choice.actionKey, actorId: observation.factionId, target: choice.targetId, parameters: choice.parameters ?? {} },
      outcome: {
        scalar: score / 200,
        terminal: true,
        vector,
        metadata: { modelId, projectionId: projection.outcomeId },
      },
    };
  });
  return {
    terminal: false,
    observationId: observation.observationId,
    factionId: observation.factionId,
    quantum: observation.quantum,
    features: observation.featureVector,
    legalityId: menu.legalityId,
    ...(repairs ? { modelId, repairOutcomes: [...repairs.values()] } : {}),
    modeledActions,
  };
}

function makeAdapter(initial) {
  const { canonicalStringify } = globalThis.ZekNovaIdentityContract;
  return {
    manifest: () => initial.modelId !== REPAIR_MODEL_ID ? MANIFEST : {
      ...MANIFEST,
      adapterVersion: "6.0.0",
      metadata: {
        modelId: initial.modelId, horizon: 1,
        outcome: "utility-backed repair hull or authored support and security, plus readiness, minus elapsed quanta and mineral spending weighted by remaining reserves",
      },
    },
    initialState: () => structuredClone(initial),
    cloneState: (state) => structuredClone(state),
    observe: (state, observerId) => {
      if (observerId !== state.factionId) throw new Error("Forest projection belongs to another faction.");
      return {
        contractVersion: 1, gameId: "zeknova", schemaId: SCHEMA_ID, schemaVersion: 1,
        observerId, sequence: state.quantum, features: state.features,
        metadata: { observationId: state.observationId, legalityId: state.legalityId },
      };
    },
    legalActions: (state) => state.terminal ? [] : state.modeledActions.map(({ action }) => action),
    step: (state, action) => {
      const selected = state.modeledActions?.find((entry) => entry.action.actionId === action.actionId);
      if (state.terminal || !selected || canonicalStringify(action) !== canonicalStringify(selected.action)) {
        throw new Error("Prime projected an action outside the exact Forest menu.");
      }
      return { state: { terminal: true, outcome: selected.outcome }, terminal: true, reward: selected.outcome.scalar, events: [], info: {} };
    },
    isTerminal: (state) => state.terminal,
    outcome: (state) => state.outcome,
  };
}

/** Pair two independent R0 recommendations. Supply Sentinel Grid's real recommend function. */
export function compareForestWithPrime(evidence, recommend, { repairFixture = null } = {}) {
  const baseline = decideForestDefensiveBaseline(evidence);
  const state = projectMenu(evidence, repairFixture);
  const { modelId = MODEL_ID, repairOutcomes = [] } = state;
  if (!state.modeledActions.length) return {
    baseline, prime: null, repairOutcomes,
    comparison: { computed: false, reason: "NO_LEGAL_ACTION", authority: AUTHORITY, modelId },
  };
  const packet = recommend({ adapter: makeAdapter(state), state, observerId: state.factionId, ...SEARCH });
  const prime = {
    recommendationId: packet.recommendationHash,
    observationId: state.observationId,
    observationQuantum: state.quantum,
    engineId: packet.engineId,
    selectedActionKey: packet.selected.action.actionId,
    simulations: packet.search.simulations,
    ranking: packet.ranking.map(({ action, visits, meanValue }) => ({ actionKey: action.actionId, visits, meanValue })),
  };
  const { hash64x2 } = globalThis.ZekNovaIdentityContract;
  if (baseline.disposition === "abstain") return {
    baseline, prime, repairOutcomes,
    comparison: { computed: false, reason: "BASELINE_ABSTAINED", authority: AUTHORITY, modelId },
  };
  const comparison = {
    computed: true,
    evidenceKind: "local-shadow-recommendation-agreement",
    observationId: state.observationId,
    legalityId: state.legalityId,
    baselineDecisionId: baseline.decisionId,
    primeRecommendationId: prime.recommendationId,
    sameAction: baseline.selectedActionKey === prime.selectedActionKey,
    modelId,
    authority: AUTHORITY,
  };
  return { baseline, prime, repairOutcomes, comparison: { ...comparison, comparisonId: hash64x2(comparison) } };
}
