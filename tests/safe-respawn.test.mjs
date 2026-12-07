// Dry-ground respawn: officers are never extracted or reset next to water.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { findDryRespawn, installSafeRespawn, waterDistance } from '../src/game/SafeRespawn.js';

// Synthetic terrain: a lake for x < 4, flat dry ground elsewhere, one obstacle at (10, 6).
const terrain = {
  heightAt: (x) => (x < 4 ? -2 : 1),
  isWaterAt(x, z, s = .18) { return this.heightAt(x, z) <= 0 + s; },
  isObstacleAt: (x, z, r) => Math.hypot(x - 10, z - 6) < r + .5,
  riverDistanceAt: () => 100,
};

test('waterDistance measures horizontal clearance', () => {
  assert.equal(waterDistance(terrain, 0, 0), 0);
  assert.equal(waterDistance(terrain, 5, 0), 2); // first ring that reaches x < 4
  assert.equal(waterDistance(terrain, 30, 0), Infinity);
});

test('findDryRespawn returns the nearest spot with full clearance, off obstacles', () => {
  const s = findDryRespawn(terrain, 0, 6, { clearance: 8 });
  assert.ok(s, 'found');
  assert.ok(waterDistance(terrain, s.x, s.z, 9) > 8);
  assert.ok(s.x >= 12 && s.x <= 14.5, `nearest edge of the dry band, got ${s.x}`);
  assert.ok(!terrain.isObstacleAt(s.x, s.z, .8));
});

test('extraction next to water is moved; extraction on dry ground is left alone', () => {
  const pos = { x: 0, y: 0, z: 6, set(x, y, z) { this.x = x; this.y = y; this.z = z; } };
  const game = { terrain, player: { health: 0, group: { position: pos } }, dispose() {},
    updateEnemies() { this.player.health = 100; pos.set(5, 1, 6); } };
  installSafeRespawn(game);
  game.updateEnemies(1 / 60);
  assert.ok(waterDistance(terrain, pos.x, pos.z, 9) > 8, `moved to ${pos.x}`);
  assert.equal(game.safeRespawn.log.at(-1).moved, true);
  // Alive the whole step: never moved, even beside water.
  pos.set(5, 1, 6); game.player.health = 80;
  game.updateEnemies = game.updateEnemies; game.updateEnemies(1 / 60);
  assert.equal(pos.x, 5);
});

test('main.js installs it outside expeditions and the editor, with an off switch', () => {
  const main = readFileSync(new URL('../src/main.js', import.meta.url), 'utf8');
  assert.match(main, /if \(!authority && projectSession\.mode !== 'edit' && params\.get\('safeRespawn'\) !== '0'\)/);
});

test('respawn history retains the last 20 checks for every outcome', () => {
  const pos = { x: 30, y: 1, z: 0, set(x, y, z) { Object.assign(this, {x, y, z}); } };
  const game = { terrain, player: {group: {position: pos}}, dispose() {} };
  const respawn = installSafeRespawn(game);
  for (let n = 1; n <= 25; n++) assert.equal(respawn.correct(n), false);
  assert.deepEqual(respawn.log.map(row => row.reason), Array.from({length: 20}, (_, i) => i + 6));

  pos.set(0, 0, 0);
  game.terrain = {...terrain, isObstacleAt: () => true};
  assert.equal(respawn.correct('blocked'), false);
  assert.equal(respawn.log.length, 20);
  assert.equal(respawn.log.at(-1).failed, true);
  game.terrain = terrain;
  assert.equal(respawn.correct('relocated'), true);
  assert.equal(respawn.log.length, 20);
  assert.equal(respawn.log[0].reason, 8);
  assert.equal(respawn.log.at(-1).moved, true);
});
