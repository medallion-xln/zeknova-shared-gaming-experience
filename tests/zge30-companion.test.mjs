// ZGE-30 companion drone and energy cannon: rules that must hold without a browser.
// The browser evidence lives in artifacts/zge30 (scripts/zge30/*.mjs); these tests pin the math
// and keep the shipped bundle and the companion module in agreement.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import {
  angleDelta, beamDamage, cannonPhase, cannonRange, CANNON_TIMELINE, companionProfile, followSlot,
  juggernautArmorDamage, rayEntersBody, resolveBeam, SUPER_PROFILES, turnToward,
} from '../src/game/companion/CompanionMath.js';

const root = new URL('../', import.meta.url);
const bundle = readFileSync(new URL('assets/index-02987539.js', root), 'utf8');
const drone = readFileSync(new URL('src/game/companion/CompanionDrone.js', root), 'utf8');
const main = readFileSync(new URL('src/main.js', root), 'utf8');

test('angleDelta takes the shortest signed path', () => {
  assert.ok(Math.abs(angleDelta(0, Math.PI / 2) - Math.PI / 2) < 1e-12);
  assert.ok(Math.abs(angleDelta(3, -3) - (2 * Math.PI - 6)) < 1e-12); // across the seam, not the long way
  assert.ok(Math.abs(angleDelta(-3, 3) + (2 * Math.PI - 6)) < 1e-12);
  assert.equal(angleDelta(1, 1), 0);
});

test('turnToward is bounded, monotonic and never overshoots at any frame rate', () => {
  for (const dt of [1 / 240, 1 / 60, 1 / 20, .1]) {
    let a = 0, rate = 0, prev = 0, steps = 0;
    const target = 2.5, maxRate = 3.2;
    while (Math.abs(angleDelta(a, target)) > 1e-3 && steps < 4000) {
      const r = turnToward(a, target, dt, { maxRate, stiffness: 6, previousRate: rate });
      assert.ok(Math.abs(r.angle - a) <= maxRate * dt + 1e-9, 'angular velocity cap');
      assert.ok(r.angle >= prev - 1e-12, 'monotonic toward the target');
      assert.ok(r.angle <= target + 1e-9, 'no overshoot');
      prev = a = r.angle; rate = r.rate; steps++;
    }
    assert.ok(steps < 4000, 'converges');
  }
});

test('a 180 degree request keeps its turning direction (no flip-flop)', () => {
  let a = 0, rate = .5; // already turning positive
  const r = turnToward(a, Math.PI + .01, 1 / 60, { previousRate: rate }); // shortest would be negative
  assert.ok(r.angle > a, 'continues the current turn instead of reversing');
});

test('idle never accumulates yaw: a satisfied target produces zero motion', () => {
  const r = turnToward(.7, .7, 1 / 60, {});
  assert.equal(r.angle, .7); assert.equal(r.rate, 0);
});

test('follow slot sits to the camera frame left and slightly behind', () => {
  const p = { x: 0, y: 0, z: 0 }, prof = companionProfile('ensign');
  const s = followSlot(p, 0, prof); // camera looking +Z, camera right is -X
  assert.ok(s.x > 0, 'left of the officer (away from the right-shoulder camera)');
  assert.ok(s.z < 0, 'slightly behind');
  assert.equal(s.y, prof.hover);
  const r = followSlot(p, Math.PI / 2, prof); // looking +X: left is +Z... rotated frame
  assert.ok(Math.abs(Math.hypot(r.x, r.z) - Math.hypot(s.x, s.z)) < 1e-9, 'same distance in any frame');
});

test('owner scope: only the ensign drone is managed; walkers and their supers stay native', () => {
  assert.equal(companionProfile('ensign').managed, true);
  assert.equal(companionProfile('ensign').cannon, true);
  for (const rank of ['lieutenant', 'captain']) {
    assert.equal(companionProfile(rank).managed, false, rank + ' presentation native');
    assert.equal(companionProfile(rank).cannon, false, rank + ' super native');
    assert.equal(SUPER_PROFILES[rank].label, null, rank + ' HUD untouched');
  }
  assert.match(drone, /if \(!profileOf\(\)\.managed\) \{\s*if \(!S\.released\) releaseToNative\(machine\);\s*return nativeAnimate\.call\(player, dt\);/);
});

test('companion heights stay proportionate to the 1.82 m officer', () => {
  for (const rank of ['ensign', 'lieutenant', 'captain']) {
    const h = companionProfile(rank).height;
    assert.ok(h > .4 && h <= 1, `${rank} ${h} m`);
  }
});

test('beam hits every valid body before cover exactly once, nearest first', () => {
  const origin = { x: 0, y: 1, z: 0 }, dir = { x: 0, y: 0, z: 1 };
  const body = (z, id) => ({ target: id, body: { x: 0, z, bottom: 0, top: 2, radius: .6 } });
  const out = resolveBeam({ origin, dir, range: 30, stop: 30, bodies: [body(20, 'far'), body(8, 'near'), body(12, 'mid')] });
  assert.deepEqual(out.hits.map(h => h.target), ['near', 'mid', 'far']);
  assert.ok(Math.abs(out.impact - out.hits[0].distance) < 1e-9, 'shockwave at the first valid hit');
  const covered = resolveBeam({ origin, dir, range: 30, stop: 10, bodies: [body(8, 'near'), body(12, 'behind-cover')] });
  assert.deepEqual(covered.hits.map(h => h.target), ['near'], 'no damage through cover');
  assert.equal(covered.length, 10);
  const blocked = resolveBeam({ origin, dir, range: 30, stop: 5, bodies: [body(8, 'x')] });
  assert.equal(blocked.hits.length, 0); assert.equal(blocked.impact, 5);
});

test('beam respects vertical extent and lateral miss', () => {
  const o = { x: 0, y: 1, z: 0 };
  assert.equal(rayEntersBody(o, { x: 0, y: 0, z: 1 }, 30, { x: 2.5, z: 10, bottom: 0, top: 2, radius: .6 }, .55), null, 'lateral miss');
  assert.equal(rayEntersBody(o, { x: 0, y: 0, z: 1 }, 30, { x: 0, z: 10, bottom: 3, top: 5, radius: .6 }, .55), null, 'passes under a flyer');
  const up = { x: 0, y: Math.sin(.3), z: Math.cos(.3) };
  assert.ok(rayEntersBody(o, up, 30, { x: 0, z: 10, bottom: 3, top: 5, radius: .6 }, .55) !== null, 'pitched beam reaches it');
  assert.equal(rayEntersBody(o, { x: 0, y: 0, z: 1 }, 5, { x: 0, z: 10, bottom: 0, top: 2, radius: .6 }, 0), null, 'beyond reach');
});

test('cannon keeps the existing super damage falloff', () => {
  assert.equal(beamDamage(120, 0, 15), 120);
  assert.ok(Math.abs(beamDamage(120, 15, 15) - 78) < 1e-9);
  assert.ok(Math.abs(beamDamage(120, 40, 15) - 78) < 1e-9, 'clamped');
  assert.equal(cannonRange('ensign'), 24);
  assert.ok(Math.abs(cannonRange('lieutenant') - 30.4) < 1e-9);
});

test('cannon timeline is ordered and always ends before the watchdog', () => {
  const T = CANNON_TIMELINE, end = T.stabilize + T.charge + T.fire + T.shutdown;
  const seen = [];
  for (let t = 0; t <= end + .01; t += .005) { const p = cannonPhase(t); if (seen.at(-1) !== p) seen.push(p); }
  assert.deepEqual(seen, ['stabilize', 'charge', 'fire', 'shutdown', 'done']);
  assert.ok(end < T.watchdog, 'watchdog backs up a stalled sequence');
  assert.ok(T.fire + T.shutdown <= 1.2, 'beam occupies the view briefly');
  assert.ok(T.lockAt > .5 && T.lockAt < 1, 'aim locks before discharge');
});

test('super damage values match the shipped runtime zkSpecialProfiles', () => {
  const m = bundle.match(/const zkSpecialProfiles=\{([\s\S]*?)\n\};/);
  assert.ok(m, 'zkSpecialProfiles present in the bundle');
  const profiles = vm.runInNewContext('({' + m[1] + '})');
  for (const rank of ['ensign', 'lieutenant', 'captain']) {
    assert.equal(SUPER_PROFILES[rank].damage, profiles[rank].damage, rank + ' damage');
    assert.equal(SUPER_PROFILES[rank].radius, profiles[rank].radius, rank + ' radius');
  }
});

test('Juggernaut facing armour matches the bundle function (runs the shipped code)', () => {
  const start = bundle.indexOf('function zkAdjustJuggernautDamage(e,t){');
  assert.ok(start > 0);
  let depth = 0, end = start;
  for (let i = bundle.indexOf('{', start); i < bundle.length; i++) { if (bundle[i] === '{') depth++; else if (bundle[i] === '}') { depth--; if (!depth) { end = i + 1; break; } } }
  class V { constructor(x = 0, y = 0, z = 0) { this.x = x; this.y = y; this.z = z; } clone() { return new V(this.x, this.y, this.z); } sub(o) { this.x -= o.x; this.y -= o.y; this.z -= o.z; return this; } lengthSq() { return this.x ** 2 + this.y ** 2 + this.z ** 2; } normalize() { const l = Math.sqrt(this.lengthSq()) || 1; this.x /= l; this.y /= l; this.z /= l; return this; } dot(o) { return this.x * o.x + this.y * o.y + this.z * o.z; } }
  const fn = vm.runInNewContext('(' + bundle.slice(start, end) + ')', { w: V, performance: { now: () => 0 } });
  for (const [px, pz, ex, ez, yaw, state] of [[0, 0, 0, 10, Math.PI, 'stalk'], [0, 0, 0, 10, 0, 'stalk'], [0, 0, 0, 10, Math.PI, 'brace'], [3, 1, -4, 7, 1.1, 'pursuit'], [0, 0, 6, 0, -Math.PI / 2, 'stalk']]) {
    const enemy = { userData: { health: 950, juggernautState: state, lastArmorToastAt: 0 }, position: new V(ex, 0, ez), rotation: { y: yaw } };
    const game = { player: { group: { position: new V(px, 0, pz) } }, ui: { showToast() {} } };
    fn(game, new Map([[enemy, 1000]]));
    const expected = 1000 - juggernautArmorDamage(50, { playerX: px, playerZ: pz, enemyX: ex, enemyZ: ez, enemyYaw: yaw, state });
    assert.ok(Math.abs(enemy.userData.health - expected) < 1e-9, `${state} yaw ${yaw}: bundle ${enemy.userData.health} vs ${expected}`);
  }
});

test('companion module: no accumulating spin, no dynamic lights, beam always ends', () => {
  assert.doesNotMatch(drone, /rotation\.[xyz]\s*\+=/, 'no frame-accumulated rotation');
  assert.doesNotMatch(drone, /new\s+\w*Light\s*\(/, 'no dynamic lights (fake light only)');
  assert.match(drone, /CANNON_TIMELINE\.watchdog/, 'watchdog armed');
  assert.match(drone, /damageWeaponTarget\?\.\(target/, 'damage through the canonical weapon path');
  assert.match(drone, /isHostileTarget/, 'valid-hostile filter');
  assert.doesNotMatch(drone, /from ['"]\.\.\/\.\.\/\.\.\/assets\/index-02987539/, 'bundle not imported or edited');
});

test('main.js installs the companion only outside expeditions and the editor', () => {
  assert.match(main, /if \(!authority && projectSession\.mode !== 'edit' && params\.get\('companion'\) !== 'native'\)/);
  assert.ok(main.indexOf("installCompanionDrone") > main.indexOf("new GameSound("), 'after the ZGE-28 sound wraps specialAttack');
});
