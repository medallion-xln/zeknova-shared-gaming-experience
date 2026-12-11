import assert from 'node:assert/strict';
import test from 'node:test';
import { syncQualityShadows, setAdaptiveShadowBudget, tickShadowRefresh, shadowRefreshEvery } from '../src/game/ShadowQuality.js';
import { AdaptiveSimulationDirector, ADAPTIVE_QUALITY_TIERS } from '../src/game/AdaptiveSimulationDirector.js';

function shadowMapSpy(initial = true) {
  const writes = [];
  let enabled = initial, type = 2;
  const shadowMap = {
    get enabled() { return enabled; }, set enabled(value) { enabled = value; writes.push(value); },
    get type() { return type; }, set type(value) { type = value; writes.push(`type:${value}`); },
  };
  return { shadowMap, writes };
}

function withSearch(search, fn) {
  const before = Object.getOwnPropertyDescriptor(globalThis, 'location');
  Object.defineProperty(globalThis, 'location', { value: { search }, configurable: true, writable: true });
  try { return fn(); } finally { if (before) Object.defineProperty(globalThis, 'location', before); else delete globalThis.location; }
}

function sun() { return { isLight: true, castShadow: true, shadow: { autoUpdate: true, needsUpdate: false } }; }

test('the player graphics setting and the adaptive budget agree; only "low" turns shadows off', () => {
  const { shadowMap, writes } = shadowMapSpy();
  const game = { renderer: { shadowMap }, graphicsQuality: 'low' };
  syncQualityShadows(game);
  setAdaptiveShadowBudget(game, true);
  setAdaptiveShadowBudget(game, false);
  game.graphicsQuality = 'balanced';
  syncQualityShadows(game);
  assert.deepEqual(writes, [false, true], 'the player setting still switches shadows');
  setAdaptiveShadowBudget(game, false);
  setAdaptiveShadowBudget(game, true);
  setAdaptiveShadowBudget(game, undefined);
  assert.deepEqual(writes, [false, true], 'the adaptive budget never touches shadowMap.enabled');
});

test('under load the adaptive tiers throttle shadow-map refreshes instead of recompiling every receiver', () => {
  // A program's shadow part is keyed on shadowMap.enabled and shadowMap.type (three r185
  // Nodes.getCacheKey); if neither is written while the tier moves, no program is rebuilt.
  const { shadowMap, writes } = shadowMapSpy();
  const light = sun(), scene = { traverse(fn) { fn(light); } };
  const game = { renderer: { shadowMap, setPixelRatio() {} }, scene, graphicsQuality: 'high' };
  const director = { quality: 'Ultra', metrics: { qualityChanges: 0 }, game };
  const step = (d) => AdaptiveSimulationDirector.prototype.changeQuality.call(director, d);
  const seen = [];
  for (const d of [1, 1, 1, 1, -1, -1, 1, -1, -1, -1]) {
    step(d);
    seen.push([director.quality, shadowRefreshEvery(game)]);
    for (let f = 0; f < 8; f++) tickShadowRefresh(game);
  }
  assert.deepEqual(writes, [], 'shadowMap.enabled/type are never written by the adaptive tiers');
  assert.equal(shadowMap.enabled, true);
  assert.deepEqual(Object.fromEntries(Object.entries(ADAPTIVE_QUALITY_TIERS).map(([k, v]) => [k, v.shadowRefresh])),
    { Ultra: 1, High: 1, Balanced: 1, Performance: 2, Emergency: 4 });
  assert.ok(seen.some(([q, n]) => q === 'Emergency' && n === 4) && seen.some(([q, n]) => q === 'Performance' && n === 2));
  assert.equal(director.quality, 'Ultra');
  assert.equal(light.shadow.autoUpdate, true, 'back on every-frame refresh at the top tiers');
});

test('a throttled shadow map is re-rendered on every Nth frame', () => {
  const { shadowMap } = shadowMapSpy();
  const light = sun(), scene = { traverse(fn) { fn(light); } };
  const game = { renderer: { shadowMap }, scene, graphicsQuality: 'high' };
  setAdaptiveShadowBudget(game, false, 4);
  const refreshed = [];
  for (let f = 0; f < 12; f++) { light.shadow.needsUpdate = false; tickShadowRefresh(game); refreshed.push(light.shadow.needsUpdate); }
  assert.equal(light.shadow.autoUpdate, false);
  assert.equal(refreshed.filter(Boolean).length, 3, 'three refreshes in twelve frames');
  setAdaptiveShadowBudget(game, undefined);
  assert.equal(light.shadow.autoUpdate, true, 'disposing the director restores every-frame shadows');
  assert.equal(tickShadowRefresh(game), false);
});

test('?adaptiveShadows=toggle restores the old on/off behaviour', () => withSearch('?adaptiveShadows=toggle', () => {
  const { shadowMap, writes } = shadowMapSpy();
  const light = sun(), scene = { traverse(fn) { fn(light); } };
  const game = { renderer: { shadowMap }, scene, graphicsQuality: 'balanced' };
  setAdaptiveShadowBudget(game, false, 4);
  assert.equal(shadowRefreshEvery(game), 1, 'no throttling in the legacy mode');
  setAdaptiveShadowBudget(game, true);
  setAdaptiveShadowBudget(game, false);
  setAdaptiveShadowBudget(game, undefined);
  assert.deepEqual(writes, [false, true, false, true]);
}));

test('the FPS-driven graphics tier dropping to "low" keeps shadows on and throttles them instead', () => {
  const { shadowMap, writes } = shadowMapSpy();
  const light = sun(), scene = { traverse(fn) { fn(light); } };
  const game = { renderer: { shadowMap }, scene, graphicsQuality: 'balanced' };
  syncQualityShadows(game);
  game.graphicsQuality = 'low'; syncQualityShadows(game);
  assert.equal(shadowRefreshEvery(game), 4);
  game.graphicsQuality = 'balanced'; syncQualityShadows(game);
  assert.equal(shadowRefreshEvery(game), 1);
  assert.deepEqual(writes, [], 'shadowMap.enabled never changes, so no receiver program is rebuilt');
});
