// The world graphics tier and the adaptive simulation tier can change in either
// order. Both must permit shadows before changing the renderer's pipeline state.
const adaptiveBudgets = new WeakMap();

export function syncQualityShadows(game) {
  const shadowMap = game?.renderer?.shadowMap;
  if (!shadowMap) return;
  const enabled = game.graphicsQuality !== 'low' && adaptiveBudgets.get(game) !== false;
  if (shadowMap.enabled !== enabled) shadowMap.enabled = enabled;
}

export function setAdaptiveShadowBudget(game, allowed) {
  if (allowed === undefined) {
    if (!adaptiveBudgets.delete(game)) return;
  } else {
    adaptiveBudgets.set(game, allowed);
  }
  syncQualityShadows(game);
}
