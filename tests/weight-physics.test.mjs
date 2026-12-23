import test from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_PLAYER_MASS_KG,
  WeightPhysicsDirector,
  computeLandingImpact,
  computeMomentumKnockback,
  computeSlopeFactor,
  inferActorMass,
  stepDampedSpring,
} from "../src/game/physics/WeightPhysicsDirector.js";

test("inferActorMass assigns realistic mass for player, standard enemies, and bosses", () => {
  assert.equal(inferActorMass({}, "player"), DEFAULT_PLAYER_MASS_KG);

  const gruntMass = inferActorMass({ userData: { collisionRadius: 0.7 } });
  const heavyEnemyMass = inferActorMass({ userData: { collisionRadius: 1.2 } });
  const bossMass = inferActorMass({ userData: { isMissionBoss: true, collisionRadius: 2.4 } });

  assert.ok(gruntMass >= 80 && gruntMass <= 120);
  assert.ok(heavyEnemyMass > gruntMass);
  assert.ok(bossMass >= 2000);
});

test("computeLandingImpact and computeMomentumKnockback reflect kinetic energy and mass", () => {
  const lightStep = computeLandingImpact(2.0, 85);
  assert.equal(lightStep.heavy, false);
  assert.equal(lightStep.compression, 0);

  const heavyDrop = computeLandingImpact(11.5, 85);
  assert.equal(heavyDrop.heavy, true);
  assert.ok(heavyDrop.kineticEnergy > 5000);
  assert.ok(heavyDrop.compression > 0.1);
  assert.ok(heavyDrop.decalRadius > 0.6);

  const lightKnockback = computeMomentumKnockback({ x: 1, y: 0, z: 0 }, 200, 90, true);
  const bossKnockback = computeMomentumKnockback({ x: 1, y: 0, z: 0 }, 200, 2400, true);
  assert.ok(lightKnockback.speed > bossKnockback.speed * 10);
});

test("computeSlopeFactor and stepDampedSpring settle cleanly", () => {
  const flat = computeSlopeFactor(1);
  assert.equal(flat.sliding, false);
  assert.equal(flat.gradeResistance, 0);

  const steep = computeSlopeFactor(0.55);
  assert.equal(steep.sliding, true);
  assert.ok(steep.gradeResistance > 0.3);

  const spring = { value: 0, velocity: -4.0 };
  for (let i = 0; i < 120; i += 1) {
    stepDampedSpring(spring, 180, 26, 1 / 60);
  }
  assert.equal(spring.value, 0);
  assert.equal(spring.velocity, 0);
});

test("WeightPhysicsDirector tracks heavy landings, recoil, knockbacks, and disposes cleanly", () => {
  const decals = [];
  const originalDamage = () => "damaged";
  const originalPulse = () => "pulsed";

  const enemy = { position: { x: 0, y: 0, z: -6 }, userData: { collisionRadius: 0.7 } };
  const boss = { position: { x: 3, y: 0, z: -8 }, userData: { isMissionBoss: true, collisionRadius: 2.4 } };

  const game = {
    player: { group: { position: { x: 0, y: 0, z: 0 }, userData: {} } },
    camera: { position: { x: 0, y: 12, z: 14 } },
    terrain: { walkHeightAt: () => 0 },
    projectiles: [],
    worldGraphics: {
      projectDecal: (...args) => decals.push(args),
    },
    damageWeaponTarget: originalDamage,
    spawnImpactPulse: originalPulse,
  };

  const director = new WeightPhysicsDirector({ game }).install();

  // Baseline grounded step
  director.step(1 / 60);

  // Simulate jump / fall for ~0.45s then land
  for (let i = 0; i < 20; i += 1) {
    game.player.group.position.y = 4.0 - i * 0.18;
    director.step(1 / 60);
  }
  game.player.group.position.y = 0;
  director.step(1 / 60);

  assert.ok(director.metrics.heavyLandings >= 1);
  assert.ok(decals.length >= 1);
  assert.ok(game.player.landingCompression > 0);

  // Spawn missile projectile -> recoil kick
  game.projectiles.push({ kind: "missile" });
  director.step(1 / 60);
  assert.equal(director.metrics.recoilImpulses, 1);

  // Damage enemy vs boss -> momentum-scaled knockback
  game.damageWeaponTarget(enemy, 30, 0xffaa00, "missile");
  game.damageWeaponTarget(boss, 30, 0xffaa00, "missile");
  for (let i = 0; i < 10; i += 1) director.step(1 / 60);

  assert.equal(director.metrics.knockbacksApplied, 2);
  assert.ok(Math.abs(enemy.position.z - -6) > Math.abs(boss.position.z - -8) * 5);

  director.dispose();
  assert.equal(game.damageWeaponTarget, originalDamage);
  assert.equal(game.spawnImpactPulse, originalPulse);
  assert.equal(game.camera.position.y, 12);
  assert.equal(game.camera.position.z, 14);
});

test("WeightPhysicsDirector proximity impact attenuates with distance", () => {
  const game = {
    player: { group: { position: { x: 0, y: 0, z: 0 }, userData: {} } },
    camera: { position: { x: 0, y: 12, z: 14 } },
  };
  const director = new WeightPhysicsDirector({ game }).install();

  director.applyProximityImpact({ x: 2, y: 0, z: 0 }, 0.25);
  const nearVel = Math.abs(director.springY.velocity);
  director.springY.velocity = 0;

  director.applyProximityImpact({ x: 40, y: 0, z: 0 }, 0.25);
  const farVel = Math.abs(director.springY.velocity);

  assert.ok(nearVel > 1);
  assert.equal(farVel, 0);
  director.dispose();
});
