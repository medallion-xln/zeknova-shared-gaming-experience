import test from 'node:test';
import assert from 'node:assert/strict';
import { blocksTerrainDisc, officerGroundHeight, officerTerrainStep } from '../src/game/OfficerTerrainMovement.js';

const dry = {
  isWaterAt: () => false,
  isObstacleAt: (x, z, radius, motion) => blocksTerrainDisc(x, z, 0, 0, 1 + radius, motion),
};
const step = (from, x, z, terrain = dry) => officerTerrainStep(terrain, from, x, z, .34, () => null);

test('a head-on step stops, a glancing step slides, and motion cannot cross a trunk', () => {
  const from = { x: -1.35, z: 0 };
  assert.equal(step(from, -1.1, 0).blockedByObstacle, true);
  assert.equal(step(from, 2, 0).blockedByObstacle, true);
  const slide = step(from, -1.2, .16);
  assert.equal(slide.blockedByObstacle, false);
  assert.deepEqual([slide.x, slide.z], [from.x, .16]);
});

test('an embedded officer can move outward, while other obstacles and water still block escape', () => {
  assert.equal(step({ x: 0, z: 0 }, .05, 0).x, .05);
  assert.equal(step({ x: .3, z: 0 }, .35, 0).x, .35);
  assert.equal(step({ x: .3, z: 0 }, .25, 0).blockedByObstacle, true);
  const twoTrees = {
    ...dry,
    isObstacleAt: (x, z, r, motion) => dry.isObstacleAt(x, z, r, motion) || blocksTerrainDisc(x, z, 1.7, 0, 1+r, motion),
  };
  assert.equal(step({ x: .34, z: 0 }, .4, 0, twoTrees).blockedByObstacle, true);
  const shore = { ...dry, isWaterAt: (x, z) => z > .1 };
  assert.equal(step({ x: -1.35, z: 0 }, -1.2, .16, shore).blockedByWater, true);
});

test('landing samples the walkable surface including a bridge deck at zero height', () => {
  const terrain = { walkHeightAt: (x, z) => x + z, currentBridgeWalkHeight: 0, water: { position: { y: -.35 } } };
  assert.equal(officerGroundHeight(terrain, 1, 2, null), 3);
  assert.equal(officerGroundHeight(terrain, 1, 2, 'bridge'), 0);
  assert.equal(officerGroundHeight(terrain, 1, 2, 'boat'), -.35 + .36);
});
