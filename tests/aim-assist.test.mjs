import test from 'node:test';
import assert from 'node:assert/strict';
import { AIM_ASSIST, aimGap, coverCylinder, isHostileTarget, pickAimTarget, segmentHitsCylinder } from '../src/game/AimAssist.js';

const enemy = (x, z, extra = {}) => ({
  visible: true,
  position: { x, y: 0, z },
  userData: { health: 50, collisionRadius: .7, enemyType: 'stalker', ...extra },
});
const bodyOf = e => ({ x: e.position.x, z: e.position.z, bottom: e.position.y, top: e.position.y + 1.8, radius: .7 });
const origin = { x: 0, y: 2.4, z: -3 };
const player = { x: 0, y: 0, z: 0 };
const ahead = { x: 0, y: 0, z: 1 };
const pick = (enemies, extra = {}) => pickAimTarget({ origin, forward: ahead, player, enemies, range: 40, bodyOf, ...extra });
const deg = d => d * Math.PI / 180;

test('a reticle on the body counts as zero gap at any pitch over the capsule', () => {
  const body = bodyOf(enemy(0, 20));
  assert.equal(aimGap(origin, ahead, body).gap, 0);
  // Looking slightly down still lands on the body rather than a single chest point.
  const down = { x: 0, y: -Math.sin(deg(4)), z: Math.cos(deg(4)) };
  assert.equal(aimGap(origin, down, body).gap, 0);
});

test('near misses inside the assist cone lock; wide misses do not', () => {
  const near = enemy(3, 25); // ~5° off once the 0.7 body radius is allowed for
  const wide = enemy(12, 20);
  assert.equal(pick([near]), near);
  assert.equal(pick([wide]), null);
});

test('the enemy nearest the reticle wins, ties go to the closer one', () => {
  const offCentre = enemy(2.5, 18), centred = enemy(0, 30), closeCentred = enemy(0, 12);
  assert.equal(pick([offCentre, centred]), centred);
  assert.equal(pick([centred, closeCentred]), closeCentred);
});

test('a locked target stays locked after knockback pushes it off the cone', () => {
  const shoved = enemy(6, 18); // ~14° off: outside the cone, inside the sticky cone
  assert.equal(pick([shoved]), null);
  const previous = { target: shoved, at: 1000 };
  assert.equal(pick([shoved], { previous, now: 1100 }), shoved);
  assert.equal(pick([shoved], { previous, now: 1000 + AIM_ASSIST.stickyMs + 1 }), null);
  // Squarely aiming at a different enemy breaks the lock.
  const other = enemy(0, 20);
  assert.equal(pick([shoved, other], { previous, now: 1100 }), other);
});

test('peaceful, dead, buried and out-of-range enemies are never locked', () => {
  assert.equal(pick([enemy(0, 20, { guardian: true })]), null);
  assert.equal(pick([enemy(0, 20, { hostile: false })]), null);
  assert.equal(pick([enemy(0, 20, { health: 0 })]), null);
  assert.equal(pick([enemy(0, 20, { enemyType: 'burrower', roleState: 'buried' })]), null);
  assert.equal(pick([enemy(0, 60)]), null);
  assert.equal(pick([enemy(0, -10)]), null, 'behind the camera');
  assert.equal(isHostileTarget(enemy(0, 20, { enemyType: 'burrower', roleState: 'emerged' })), true);
});

test('airborne enemies are locked by aiming up at them', () => {
  const flyer = enemy(0, 20); flyer.position.y = 5;
  const up = { x: 0, y: Math.sin(deg(9)), z: Math.cos(deg(9)) };
  assert.equal(pick([flyer], { forward: up }), flyer);
});

// ---- ZGE-27 coverage -------------------------------------------------------
const at = (deg, depth) => enemy(Math.sin(deg * Math.PI / 180) * depth, origin.z + Math.cos(deg * Math.PI / 180) * depth);

test('acquisition is measured to the body edge: 7° cone, 15° retention', () => {
  assert.equal(pick([at(0, 20)]) !== null, true);
  assert.equal(pick([at(6.5, 20)]) !== null, true, 'centre 6.5° off is inside the cone');
  // A centre 9° off at 18 m is only ~6.8° from the body edge (0.7 m radius), so it locks.
  const nine = at(9, 18);
  const gap = aimGap(origin, ahead, bodyOf(nine)).gap * 180 / Math.PI;
  assert.ok(gap < 7 && gap > 6, `edge gap ${gap.toFixed(2)}°`);
  assert.equal(pick([nine]), nine);
  // 12° off: outside acquisition, but inside retention when already locked.
  const twelve = at(12, 18);
  assert.equal(pick([twelve]), null);
  assert.equal(pick([twelve], { previous: { target: twelve, at: 0 }, now: 600 }), twelve);
  // 20° off: outside retention too.
  const twenty = at(20, 18);
  assert.equal(pick([twenty], { previous: { target: twenty, at: 0 }, now: 100 }), null);
});

test('a rifle burst keeps landing while knockback shoves the target 3 m per hit', () => {
  // damageWeaponTarget pushes radially away from the player (Singularity: 3 m per hit).
  const push = (target, metres, strafe = 0) => {
    const dx = target.position.x - player.x, dz = target.position.z - player.z, d = Math.hypot(dx, dz);
    target.position.x += dx / d * metres + strafe; target.position.z += dz / d * metres;
  };
  const burst = (target, strafe) => {
    const shots = [];
    let previous = null;
    for (let round = 0; round < 10; round++) {
      const now = round * 120, chosen = pickAimTarget({ origin, forward: ahead, player, enemies: [target], range: 42, bodyOf, previous, now });
      shots.push(chosen === target);
      if (chosen) { previous = { target: chosen, at: now }; push(target, 3, strafe); }
    }
    return shots;
  };
  // 27 m of knockback over the burst, aim held still: every round stays locked.
  assert.deepEqual(burst(at(2, 9), 0), Array(10).fill(true));
  // A target that also strafes 0.35 m per round while the player never corrects aim
  // drifts to ~11° off by the last round: past the 7° acquisition cone, inside the
  // 15° retention cone. Retention is what keeps rounds 6-10 on target.
  assert.deepEqual(burst(at(2, 9), .35), Array(10).fill(true));
  const drifted = at(0, 0); drifted.position.x = 6.1; drifted.position.z = 30.5; // where round 10 finds it
  assert.equal(pickAimTarget({ origin, forward: ahead, player, enemies: [drifted], range: 42, bodyOf }), null, 'not acquirable without a lock');
  // Knockback that carries the target beyond weapon range ends the lock.
  const far = at(0, 38);
  push(far, 6);
  assert.equal(pickAimTarget({ origin, forward: ahead, player, enemies: [far], range: 38, bodyOf, previous: { target: far, at: 0 }, now: 120 }), null);
});

test('lock expires after 1.2 s and is dropped as soon as the target is defeated', () => {
  const target = at(11, 18), previous = { target, at: 0 };
  assert.equal(pick([target], { previous, now: AIM_ASSIST.stickyMs }), target);
  assert.equal(pick([target], { previous, now: AIM_ASSIST.stickyMs + 1 }), null);
  target.userData.health = 0;
  assert.equal(pick([target], { previous, now: 10 }), null);
});

test('occluded enemies are never locked, including a retained lock', () => {
  const behindWall = at(0, 20), visible = at(4, 24);
  const canSee = e => e !== behindWall;
  assert.equal(pick([behindWall], { canSee }), null);
  assert.equal(pick([behindWall, visible], { canSee }), visible);
  assert.equal(pick([behindWall], { canSee, previous: { target: behindWall, at: 0 }, now: 50 }), null);
});

test('overlapping enemies: the nearer of two on the same line wins, the centred one beats a near miss', () => {
  const far = at(0, 30), near = at(0.3, 14), offAxis = at(5, 10);
  assert.equal(pick([far, near]), near);
  assert.equal(pick([offAxis, far]), far);
});

test('large bosses lock when aiming at their upper body; range is measured to the body edge', () => {
  const boss = { visible: true, position: { x: 0, y: 0, z: 30 }, userData: { health: 900, isMissionBoss: true } };
  const bossBody = e => e === boss ? { x: 0, z: 30, bottom: 0, top: 9, radius: 3 } : bodyOf(e);
  const up = { x: 0, y: Math.sin(.18), z: Math.cos(.18) };
  assert.equal(pickAimTarget({ origin, forward: up, player, enemies: [boss], range: 40, bodyOf: bossBody }), boss);
  // body edge at 27 m from the player is inside a 28 m range even though the centre is 30 m away
  assert.equal(pickAimTarget({ origin, forward: ahead, player, enemies: [boss], range: 28, bodyOf: bossBody }), boss);
  assert.equal(pickAimTarget({ origin, forward: ahead, player, enemies: [boss], range: 26, bodyOf: bossBody }), null);
});

test('weapon ranges come from the single shared definition', async () => {
  const { WEAPON_RANGES, weaponRange } = await import('../src/game/WeaponProfiles.js');
  assert.deepEqual({ ...WEAPON_RANGES }, { voidsting: 38, singularity: 42, thunderclaw: 44 });
  assert.equal(weaponRange('unknown'), 38);
  const { readFile } = await import('node:fs/promises');
  const runtime = await readFile(new URL('../assets/index-02987539.js', import.meta.url), 'utf8');
  const presentation = await readFile(new URL('../src/game/OfficerPresentation.js', import.meta.url), 'utf8');
  assert.match(runtime, /import \{ WEAPON_RANGES \} from '\.\.\/src\/game\/WeaponProfiles\.js'/);
  for (const id of ['voidsting', 'singularity', 'thunderclaw']) assert.match(runtime, new RegExp(`range:WEAPON_RANGES\\.${id}`));
  assert.doesNotMatch(runtime, /damage:[357],range:\d/);
  assert.match(presentation, /weaponRange\(game\.weaponState\?\.equipped\)/);
  assert.doesNotMatch(presentation, /voidsting:\s*38/);
});

test('ZGE-27.1: tree trunks and rocks block the line of fire; canopy and felled trees do not', () => {
  const tree = { visible: true, position: { x: 0, y: 0, z: 10 }, userData: { harvestableTree: true, treeSize: 'large', widthScale: 1, heightScale: 1 } };
  const trunk = coverCylinder(tree);
  assert.ok(Math.abs(trunk.radius - .42) < 1e-9 && Math.abs(trunk.top - 3.8) < 1e-9, 'same radius as movement collision');
  const muzzle = { x: 0, y: 1.3, z: 0 };
  assert.equal(segmentHitsCylinder(muzzle, { x: 0, y: 1.2, z: 20 }, trunk), true, 'straight through the trunk');
  assert.equal(segmentHitsCylinder(muzzle, { x: 1.5, y: 1.2, z: 20 }, trunk), false, 'passes 0.75 m beside the trunk');
  assert.equal(segmentHitsCylinder({ x: 0, y: 5, z: 0 }, { x: 0, y: 5.2, z: 20 }, trunk), false, 'over the trunk, through the canopy');
  assert.equal(segmentHitsCylinder(muzzle, { x: 0, y: 1.2, z: 8 }, trunk), false, 'target in front of the tree');
  const felled = { ...tree, userData: { ...tree.userData, falling: true } };
  assert.equal(coverCylinder(felled), null);
  assert.equal(coverCylinder({ ...tree, visible: false }), null, 'harvested (hidden) trees are not cover');
  const rock = coverCylinder({ visible: true, position: { x: 0, y: 0, z: 6 }, userData: { rockId: 'r1', collisionRadius: 1 } });
  assert.equal(segmentHitsCylinder({ x: 0, y: .6, z: 0 }, { x: 0, y: .6, z: 12 }, rock), true, 'low shot hits a rock');
  assert.equal(segmentHitsCylinder({ x: 0, y: 1.6, z: 0 }, { x: 0, y: 1.6, z: 12 }, rock), false, 'chest-height shot clears a 1.1 m rock');
  assert.equal(coverCylinder({ visible: true, position: { x: 0, y: 0, z: 0 }, userData: { resourceNode: true } }), null, 'decorative/resource props are not cover');
});

test('ZGE-27.1: an enemy behind a trunk is not acquired, and becomes acquirable when it steps clear', () => {
  const trunk = { x: 0, z: 7, radius: .42, bottom: -1, top: 3.8 };
  const canSee = (enemy, body) => !segmentHitsCylinder({ x: 0, y: 1.3, z: 0 }, { x: body.x, y: body.bottom + 1, z: body.z }, trunk);
  const hidden = at(0, 17), clear = at(6, 17);
  assert.equal(pick([hidden], { canSee }), null);
  assert.equal(pick([clear], { canSee }), clear);
  assert.equal(pick([hidden], { canSee, previous: { target: hidden, at: 0 }, now: 100 }), null, 'a retained lock does not see through the trunk');
});
