// The world graphics tier and the adaptive simulation tier can change in either
// order. Both must permit shadows before changing the renderer's pipeline state.
//
// perf/7: no automatic controller switches shadows off and on any more. Toggling
// `renderer.shadowMap.enabled` changes the program of every shadow receiver, and
// turning shadows back on (typically a few seconds after frames recover, for example
// on entering command mode) rebuilt ~45 programs in one 400–580 ms frame. Two automatic
// controllers used to do it: the adaptive simulation tiers (Performance/Emergency) and
// the FPS-driven graphics tier (balanced -> low). Under load the shadow maps now stay
// on and are re-rendered every Nth frame instead (N = 1–4, `shadow.autoUpdate = false`
// plus `shadow.needsUpdate`), which changes no program. Shadows are off only when the
// graphics tier is 'low' from the start (?quality=low, or a low-power device), so the
// state never flips at runtime. `?adaptiveShadows=toggle` restores the old behaviour.
const adaptiveBudgets = new WeakMap();
const refreshState = new WeakMap();

export function legacyShadowToggle(search = globalThis.location?.search ?? '') {
  return new URLSearchParams(search).get('adaptiveShadows') === 'toggle';
}

const initialQuality = new WeakMap();

export function syncQualityShadows(game) {
  const shadowMap = game?.renderer?.shadowMap;
  if (!shadowMap) return;
  if (typeof game.graphicsQuality === 'string' && !initialQuality.has(game)) initialQuality.set(game, game.graphicsQuality);
  const budget = adaptiveBudgets.get(game), low = game.graphicsQuality === 'low';
  if (legacyShadowToggle()) {
    setShadowRefresh(game, 1);
    const enabled = !low && budget?.allowed !== false;
    if (shadowMap.enabled !== enabled) shadowMap.enabled = enabled;
    return;
  }
  // 'low' that the game started in stays shadowless; 'low' reached automatically keeps
  // shadows (no recompile) and refreshes them every 4th frame.
  const lowFromStart = low && initialQuality.get(game) === 'low';
  const enabled = !lowFromStart;
  setShadowRefresh(game, Math.max(budget?.refreshEvery ?? 1, low ? 4 : 1));
  if (shadowMap.enabled !== enabled) shadowMap.enabled = enabled;
}

/**
 * `allowed` is the tier's old on/off wish (acted on only with ?adaptiveShadows=toggle);
 * `refreshEvery` is how many frames apart shadow maps are re-rendered (1 = every frame).
 */
export function setAdaptiveShadowBudget(game, allowed, refreshEvery = allowed === false ? 2 : 1) {
  if (allowed === undefined) {
    if (!adaptiveBudgets.delete(game)) return;
  } else {
    adaptiveBudgets.set(game, { allowed, refreshEvery });
  }
  syncQualityShadows(game);
}

function shadowLights(scene) {
  const lights = [];
  scene?.traverse?.((o) => { if (o.isLight && o.castShadow && o.shadow) lights.push(o); });
  return lights;
}

export function setShadowRefresh(game, every) {
  const n = Math.max(1, Math.min(4, Math.round(Number(every) || 1)));
  const state = refreshState.get(game) ?? { every: 1, frame: 0, lights: [], scannedAt: -Infinity };
  state.every = n;
  refreshState.set(game, state);
  // At N = 1 the lights get autoUpdate back at once; at N > 1 the next tick takes them over.
  if (n === 1) { for (const light of state.lights) light.shadow.autoUpdate = true; state.lights = []; state.scannedAt = -Infinity; }
}

export function shadowRefreshEvery(game) { return refreshState.get(game)?.every ?? 1; }

/** Call once per frame. Re-renders throttled shadow maps on every Nth frame; returns whether this frame does. */
export function tickShadowRefresh(game) {
  const state = refreshState.get(game);
  if (!state || state.every === 1) return false;
  state.frame++;
  if (state.frame - state.scannedAt >= 120) {
    // Lights can be added or removed at any time; look again every ~2 s.
    const current = shadowLights(game?.scene);
    for (const light of state.lights) if (!current.includes(light)) light.shadow.autoUpdate = true;
    state.lights = current; state.scannedAt = state.frame;
  }
  const refresh = state.frame % state.every === 0;
  for (const light of state.lights) {
    light.shadow.autoUpdate = false;
    if (refresh) light.shadow.needsUpdate = true;
  }
  return refresh;
}
