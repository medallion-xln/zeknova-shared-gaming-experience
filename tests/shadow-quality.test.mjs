import assert from 'node:assert/strict';
import test from 'node:test';
import { syncQualityShadows, setAdaptiveShadowBudget } from '../src/game/ShadowQuality.js';

test('native and adaptive budgets agree before changing shadow pipelines', () => {
  const writes = [];
  let enabled = true;
  const shadowMap = {
    get enabled() { return enabled; },
    set enabled(value) { enabled = value; writes.push(value); },
  };
  const game = { renderer: { shadowMap }, graphicsQuality: 'low' };
  syncQualityShadows(game);
  setAdaptiveShadowBudget(game, true);
  setAdaptiveShadowBudget(game, false);
  game.graphicsQuality = 'balanced';
  syncQualityShadows(game);
  assert.deepEqual(writes, [false]);
  setAdaptiveShadowBudget(game, true);
  assert.deepEqual(writes, [false, true]);
  setAdaptiveShadowBudget(game, false);
  setAdaptiveShadowBudget(game, undefined);
  assert.deepEqual(writes, [false, true, false, true]);
  game.graphicsQuality = 'low';
  syncQualityShadows(game);
  setAdaptiveShadowBudget(game, undefined);
  assert.equal(enabled, false);
});
