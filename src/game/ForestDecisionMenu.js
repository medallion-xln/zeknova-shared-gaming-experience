import "../../azl/zeknova-strategic-action-catalog-v2.js";
import "../../azl/zeknova-observation-legality-contract-v2.js";

const ASSIGNMENT_REFUSALS = new Set([
  "withdraw_exposed_patrol requires an active patrol-based command.",
  "Active patrol assignment is unavailable for withdrawal.",
  "No live patrol slot is available.",
  "No live repair crew is available.",
]);

function assignmentRefusal(runtime, factionId, entry) {
  if (!entry.legal) return entry.reason;
  try {
    runtime.resolveAssignments(factionId, entry.actionIndex);
    return null;
  } catch (error) {
    if (!ASSIGNMENT_REFUSALS.has(error.message)) throw error;
    return error.message;
  }
}

/** Inspect commands the Forest controller can accept with its default assignments. */
export function captureForestDecisionMenu(runtime, { factionId = runtime.identityIntegration.humanFactionId, quantum = runtime.currentQuantum } = {}) {
  if (!Number.isSafeInteger(quantum) || quantum < runtime.currentQuantum) throw new Error("Forest menu requires a current observation quantum.");
  if (quantum > runtime.currentQuantum && runtime.activeByFaction.has(factionId)) {
    throw new Error("Forest menu cannot project an active command past the runtime quantum.");
  }
  const { observation, state, candidateSet } = runtime.captureCommandContext(factionId, { quantum, readOnly: true });
  const recipients = runtime.identityIntegration.registry.snapshot().factions
    .map((faction) => faction.factionId).filter((id) => id !== factionId);
  const targetSlots = {};
  const entries = candidateSet.entries.map((entry) => {
    const share = entry.actionKey === "share_direct_intelligence";
    const refusal = assignmentRefusal(runtime, factionId, entry) ??
      (share && !recipients.length ? "no_recipient_faction" : null);
    const legal = entry.legal && refusal === null;
    const parameters = share && recipients.length ? recipients.map((recipientFactionId) => ({ recipientFactionId })) : [null];
    targetSlots[entry.actionKey] = entry.targets.flatMap((target) => parameters.map((parameter) => ({
      targetId: target.targetId, targetKind: target.topic, parameters: parameter,
    })));
    return { ...entry, legal, reason: refusal };
  });
  const legality = globalThis.ZekNovaObservationLegalityContractV2;
  const surface = legality.buildActionSurface(entries, targetSlots, { candidateSetId: candidateSet.candidateSetId });
  legality.assertNoOmittedLiveLegalActions(entries, surface);

  const actions = entries.flatMap((entry) => {
    const slots = surface.targetSlots[entry.actionKey];
    const choices = slots.length ? slots : [{ targetId: null, targetKind: null, parameters: null }];
    return choices.map((choice) => ({
      actionKey: [entry.actionKey, choice.targetId, choice.parameters?.recipientFactionId].filter(Boolean).join("/"),
      actionType: entry.actionKey,
      ...choice,
      legal: entry.legal,
      legalityReason: entry.reason,
    }));
  });
  return {
    observation,
    planningState: state,
    candidateSet,
    sourceActionSpaceId: candidateSet.actionSpaceId,
    candidateSetId: candidateSet.candidateSetId,
    menu: {
      contract: "SENTINEL_ZEKNOVA_NATIVE_ACTION_MENU_CONTRACT_V1",
      contractVersion: 1,
      actionSpaceId: surface.catalogId,
      legalitySource: "observation-legality-v2:candidate-set",
      legalityId: globalThis.ZekNovaIdentityContract.hash64x2({ candidateSetId: candidateSet.candidateSetId, actions }),
      observationId: observation.observationId,
      actions,
    },
  };
}
