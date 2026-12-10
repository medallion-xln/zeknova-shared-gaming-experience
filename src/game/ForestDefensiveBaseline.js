import { forestDefensiveActionContract } from "../world/ForestDefensiveActions.js";

export const FOREST_DEFENSIVE_BASELINE_ID = "zeknova-forest-hub-defense-baseline-v1";
const REPAIR = "repair_known_structure";
const HOLD = "hold_settlement_perimeter";

/** Choose from the exact R0 menu. This policy has no game or command controller. */
export function decideForestDefensiveBaseline({ observation, candidateSetId, sourceActionSpaceId, menu }) {
  const contract = forestDefensiveActionContract();
  const { hash64x2 } = globalThis.ZekNovaIdentityContract;
  if (menu?.contract !== "SENTINEL_ZEKNOVA_NATIVE_ACTION_MENU_CONTRACT_V1" || menu.contractVersion !== 1 ||
      menu.actionSpaceId !== "zeknova-strategic-action-catalog-v2" ||
      menu.legalitySource !== "observation-legality-v2:candidate-set" ||
      sourceActionSpaceId !== contract.ACTION_SPACE_ID || menu.observationId !== observation?.observationId ||
      !contract.isCandidateSetId(candidateSetId) || menu.legalityId !== hash64x2({ candidateSetId, actions: menu.actions })) {
    throw new Error("Forest baseline requires the bound native decision menu.");
  }
  const packet = globalThis.ZekNovaFactionObservationContract.validateObservation(observation);
  const repairIndex = contract.ACTIONS.find(({ key }) => key === REPAIR).index;
  const hubs = new Map();
  for (const slot of packet.sections.find(({ topic }) => topic === "structure_status").slots) {
    if (slot?.facts.structureKind !== "communications" || !["damaged", "disabled"].includes(slot.facts.statusBand)) continue;
    const targetId = contract.targetIdFor(packet.observationId, repairIndex, slot.recordId);
    hubs.set(targetId, slot.subjectId);
  }

  // The menu preserves the command contract's target order.
  const repair = menu.actions.find((action) => action.legal === true && action.actionType === REPAIR && hubs.has(action.targetId));
  const hold = menu.actions.find((action) => action.legal === true && action.actionType === HOLD);
  const selected = repair ?? hold;
  const body = {
    policyId: FOREST_DEFENSIVE_BASELINE_ID,
    evidenceKind: "baseline-recommendation",
    observationId: packet.observationId,
    factionId: packet.factionId,
    observationQuantum: packet.quantum,
    legalityId: menu.legalityId,
    disposition: selected ? "recommend" : "abstain",
    selectedActionKey: selected?.actionKey ?? null,
    actionType: selected?.actionType ?? null,
    targetId: selected?.targetId ?? null,
    subjectId: repair ? hubs.get(repair.targetId) : null,
    reason: repair ? "legal_communications_hub_repair" : hold ? "hold_perimeter_fallback" : "no_baseline_action_legal",
  };
  return Object.freeze({ ...body, decisionId: hash64x2(body) });
}
