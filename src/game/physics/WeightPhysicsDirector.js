/**
 * WeightPhysicsDirector — adds physical mass, momentum, inertia, slope weight,
 * heavy landing compression, weapon recoil, and mass-scaled knockback to ZekNova.
 */

export const DEFAULT_PLAYER_MASS_KG = 85;
export const DEFAULT_ENEMY_MASS_KG = 95;
export const DEFAULT_BOSS_MASS_KG = 2200;
export const GRAVITY_MPS2 = 18;

export const WEAPON_RECOIL_PROFILES = Object.freeze({
  missile: Object.freeze({ impulse: 165, cameraKickY: 0.09, cameraKickZ: 0.14, projectileMass: 4.5 }),
  rocket: Object.freeze({ impulse: 180, cameraKickY: 0.1, cameraKickZ: 0.16, projectileMass: 5.0 }),
  heavy: Object.freeze({ impulse: 110, cameraKickY: 0.06, cameraKickZ: 0.09, projectileMass: 1.4 }),
  shotgun: Object.freeze({ impulse: 95, cameraKickY: 0.055, cameraKickZ: 0.08, projectileMass: 0.45 }),
  plasma: Object.freeze({ impulse: 38, cameraKickY: 0.025, cameraKickZ: 0.04, projectileMass: 0.25 }),
  rifle: Object.freeze({ impulse: 24, cameraKickY: 0.016, cameraKickZ: 0.025, projectileMass: 0.08 }),
  pistol: Object.freeze({ impulse: 14, cameraKickY: 0.01, cameraKickZ: 0.015, projectileMass: 0.04 }),
});

/**
 * Infers realistic mass (kg) from actor metadata and collision size.
 * @param {any} actor
 * @param {string} [id]
 * @returns {number}
 */
export function inferActorMass(actor, id = "") {
  if (id === "player" || actor?.userData?.isPlayer) {
    const custom = Number(actor?.userData?.massKg);
    return Number.isFinite(custom) && custom > 0 ? custom : DEFAULT_PLAYER_MASS_KG;
  }
  const explicit = Number(actor?.userData?.massKg ?? actor?.userData?.mass);
  if (Number.isFinite(explicit) && explicit > 0) return explicit;

  const isBoss = Boolean(actor?.userData?.isMissionBoss || actor?.userData?.worldJuggernautId);
  const radius = Number(actor?.userData?.collisionRadius);
  const scale = Number.isFinite(radius) && radius > 0 ? radius : isBoss ? 2.2 : 0.7;

  if (isBoss) {
    return Math.round(Math.max(1400, Math.min(4500, DEFAULT_BOSS_MASS_KG * Math.pow(scale / 2.2, 1.35))));
  }
  return Math.round(Math.max(45, Math.min(420, DEFAULT_ENEMY_MASS_KG * Math.pow(scale / 0.7, 1.5))));
}

/**
 * Computes kinetic landing impact metrics from downward speed and body mass.
 * @param {number} impactSpeed Downward speed in m/s (positive value).
 * @param {number} [mass] Mass in kg.
 * @param {number} [gravity] Gravity in m/s^2.
 */
export function computeLandingImpact(impactSpeed, mass = DEFAULT_PLAYER_MASS_KG, gravity = GRAVITY_MPS2) {
  const speed = Math.max(0, Number(impactSpeed) || 0);
  const m = Math.max(1, Number(mass) || DEFAULT_PLAYER_MASS_KG);
  const g = Math.max(1, Number(gravity) || GRAVITY_MPS2);
  const kineticEnergy = 0.5 * m * speed * speed;
  const normalized = Math.max(0, Math.min(1, (speed - 3.6) / 14));
  const heavy = speed >= 4.4;
  return {
    impactSpeed: speed,
    kineticEnergy,
    compression: heavy ? Math.min(0.45, normalized * (0.28 + 0.08 * (m / DEFAULT_PLAYER_MASS_KG) * (g / GRAVITY_MPS2))) : 0,
    shakeImpulse: heavy ? Math.min(0.28, normalized * 0.22) : 0,
    decalRadius: heavy ? 0.65 + normalized * 0.85 : 0,
    heavy,
  };
}

/**
 * Computes slope resistance/assist from terrain normal Y component.
 * @param {number} normalY Terrain unit normal Y in [0, 1].
 * @param {number} [friction] Surface friction coefficient.
 */
export function computeSlopeFactor(normalY, friction = 0.68) {
  const ny = Math.max(0.05, Math.min(1, Number(normalY) || 1));
  const sinTheta = Math.sqrt(Math.max(0, 1 - ny * ny));
  const tanTheta = sinTheta / ny;
  const sliding = tanTheta > friction;
  const gradeResistance = Math.min(0.55, sinTheta * 0.75);
  const downhillAssist = Math.min(0.22, sinTheta * 0.28);
  return { gradeResistance, downhillAssist, sliding, sinTheta };
}

/**
 * Computes momentum-conserving knockback velocity delta (p = m * v).
 * @param {{ x?: number, y?: number, z?: number }} direction Normalized or unnormalized impulse direction.
 * @param {number} impulseMagnitude Impulse in N*s (kg*m/s).
 * @param {number} [targetMass] Target mass in kg.
 * @param {boolean} [targetGrounded] Whether target has ground friction.
 */
export function computeMomentumKnockback(direction, impulseMagnitude, targetMass = DEFAULT_ENEMY_MASS_KG, targetGrounded = true) {
  const dx = Number(direction?.x) || 0;
  const dy = Number(direction?.y) || 0;
  const dz = Number(direction?.z) || 0;
  const len = Math.hypot(dx, dy, dz) || 1;
  const mass = Math.max(1, Number(targetMass) || DEFAULT_ENEMY_MASS_KG);
  const groundDamping = targetGrounded ? 0.62 : 1.0;
  const deltaSpeed = Math.min(12, ((Number(impulseMagnitude) || 0) / mass) * groundDamping);
  return {
    x: (dx / len) * deltaSpeed,
    y: (dy / len) * deltaSpeed * 0.35,
    z: (dz / len) * deltaSpeed,
    speed: deltaSpeed,
  };
}

/**
 * Steps a critically damped 1D spring oscillator in place.
 * @param {{ value: number, velocity: number }} state
 * @param {number} stiffness
 * @param {number} damping
 * @param {number} dt
 */
export function stepDampedSpring(state, stiffness, damping, dt) {
  const h = Math.min(0.05, Math.max(0.001, Number(dt) || 0.016));
  const accel = -stiffness * state.value - damping * state.velocity;
  state.velocity += accel * h;
  state.value += state.velocity * h;
  if (Math.abs(state.value) < 1e-4 && Math.abs(state.velocity) < 1e-4) {
    state.value = 0;
    state.velocity = 0;
  }
  return state.value;
}

export class WeightPhysicsDirector {
  /**
   * @param {object} [options]
   * @param {any} [options.game]
   */
  constructor({ game } = {}) {
    this.game = game;
    this.installed = false;
    this.frame = 0;
    this.lastTime = 0;
    this.wrappers = [];
    this.playerMass = DEFAULT_PLAYER_MASS_KG;
    this.prevPos = null;
    this.playerVel = { x: 0, y: 0, z: 0 };
    this.airTime = 0;
    this.wasGrounded = true;
    this.lastImpact = null;
    this.knownProjectiles = new WeakSet();
    this.cameraOffset = { x: 0, y: 0, z: 0 };
    this.springY = { value: 0, velocity: 0 };
    this.springZ = { value: 0, velocity: 0 };
    this.knockbacks = new Map();
    this.metrics = {
      heavyLandings: 0,
      recoilImpulses: 0,
      knockbacksApplied: 0,
      lastLandingEnergy: 0,
    };
  }

  install() {
    if (!this.game || this.installed) return this;
    this.installed = true;
    this.lastTime = 0;
    this.game.weightPhysics = this;
    this.installCombatWrappers();
    globalThis.ZekNovaWeightPhysics = () => this.diagnostics();
    if (typeof globalThis.requestAnimationFrame === "function") {
      this.frame = globalThis.requestAnimationFrame((time) => this.tick(time));
    }
    return this;
  }

  wrapMethod(owner, method, wrapperFactory) {
    const original = owner?.[method];
    if (typeof original !== "function") return;
    const wrapped = wrapperFactory(original);
    owner[method] = wrapped;
    this.wrappers.push({ owner, method, original, wrapped });
  }

  installCombatWrappers() {
    const game = this.game;
    const director = this;

    // Mass-conserving knockback & hitstop feel when damaging targets.
    this.wrapMethod(game, "damageWeaponTarget", (original) => function (target, damage, color, kind, ...rest) {
      const result = original.call(this, target, damage, color, kind, ...rest);
      if (director.installed && target?.position) {
        const profile = WEAPON_RECOIL_PROFILES[kind] || WEAPON_RECOIL_PROFILES.rifle;
        const playerPos = game.player?.group?.position;
        const dir = playerPos
          ? {
              x: target.position.x - playerPos.x,
              y: 0.18,
              z: target.position.z - playerPos.z,
            }
          : { x: 0, y: 0.15, z: -1 };
        const impulse = profile.impulse * Math.max(0.6, Math.min(2.4, Number(damage || 20) / 25));
        director.applyActorKnockback(target, dir, impulse);
      }
      return result;
    });

    // Camera weight pulse on nearby explosions/impacts.
    this.wrapMethod(game, "spawnImpactPulse", (original) => function (position, color, ...rest) {
      const result = original.call(this, position, color, ...rest);
      if (director.installed && position) {
        director.applyProximityImpact(position, 0.16);
      }
      return result;
    });
  }

  applyActorKnockback(target, direction, impulseMagnitude) {
    if (!target?.position) return false;
    const mass = inferActorMass(target);
    const grounded = target.userData?.grounded !== false;
    const dv = computeMomentumKnockback(direction, impulseMagnitude, mass, grounded);
    this.metrics.knockbacksApplied += 1;

    if (globalThis.ZekNovaPhysics?.applyKnockback) {
      const len = Math.hypot(direction.x || 0, direction.y || 0, direction.z || 0) || 1;
      const impulseVec = {
        x: ((direction.x || 0) / len) * impulseMagnitude,
        y: ((direction.y || 0) / len) * impulseMagnitude * 0.35,
        z: ((direction.z || 0) / len) * impulseMagnitude,
      };
      if (globalThis.ZekNovaPhysics.applyKnockback(target, impulseVec)) {
        return true;
      }
    }

    const existing = this.knockbacks.get(target) || { vx: 0, vy: 0, vz: 0 };
    existing.vx = Math.max(-10, Math.min(10, existing.vx + dv.x));
    existing.vy = Math.max(-4, Math.min(6, existing.vy + dv.y));
    existing.vz = Math.max(-10, Math.min(10, existing.vz + dv.z));
    this.knockbacks.set(target, existing);
    return true;
  }

  applyProximityImpact(position, maxImpulse = 0.18) {
    const playerPos = this.game?.player?.group?.position;
    if (!playerPos) return;
    const dist = Math.hypot(
      (position.x ?? 0) - playerPos.x,
      (position.y ?? 0) - playerPos.y,
      (position.z ?? 0) - playerPos.z
    );
    if (dist > 28) return;
    const falloff = Math.pow(Math.max(0, 1 - dist / 28), 2);
    this.springY.velocity -= maxImpulse * falloff * 14;
  }

  detectNewProjectiles() {
    const projectiles = this.game?.projectiles;
    if (!Array.isArray(projectiles)) return;
    for (const proj of projectiles) {
      if (!proj || this.knownProjectiles.has(proj)) continue;
      this.knownProjectiles.add(proj);
      const profile = WEAPON_RECOIL_PROFILES[proj.kind] || WEAPON_RECOIL_PROFILES.rifle;
      this.springY.velocity += profile.cameraKickY * 18;
      this.springZ.velocity += profile.cameraKickZ * 18;
      this.metrics.recoilImpulses += 1;
    }
  }

  sampleTerrainNormalY(x, z) {
    const walkHeightAt = this.game?.terrain?.walkHeightAt;
    if (typeof walkHeightAt !== "function") return 1;
    const eps = 0.6;
    const hL = walkHeightAt(x - eps, z, false);
    const hR = walkHeightAt(x + eps, z, false);
    const hD = walkHeightAt(x, z - eps, false);
    const hU = walkHeightAt(x, z + eps, false);
    if (![hL, hR, hD, hU].every(Number.isFinite)) return 1;
    const dx = (hR - hL) / (2 * eps);
    const dz = (hU - hD) / (2 * eps);
    return 1 / Math.sqrt(dx * dx + 1 + dz * dz);
  }

  step(dt) {
    const clampedDt = Math.min(0.05, Math.max(0.001, Number(dt) || 0.016));
    const camera = this.game?.camera;

    // Remove previous frame's spring camera offset before computing new step.
    if (camera?.position) {
      camera.position.x -= this.cameraOffset.x;
      camera.position.y -= this.cameraOffset.y;
      camera.position.z -= this.cameraOffset.z;
      this.cameraOffset.x = 0;
      this.cameraOffset.y = 0;
      this.cameraOffset.z = 0;
    }

    const player = this.game?.player;
    const playerGroup = player?.group;
    if (playerGroup?.position) {
      const pos = playerGroup.position;
      this.playerMass = inferActorMass(playerGroup, "player");
      if (this.prevPos) {
        const vx = (pos.x - this.prevPos.x) / clampedDt;
        const vy = (pos.y - this.prevPos.y) / clampedDt;
        const vz = (pos.z - this.prevPos.z) / clampedDt;
        // Exponentially smoothed momentum velocity.
        const blend = 1 - Math.exp(-14 * clampedDt);
        this.playerVel.x += (vx - this.playerVel.x) * blend;
        this.playerVel.y += (vy - this.playerVel.y) * blend;
        this.playerVel.z += (vz - this.playerVel.z) * blend;

        const walkHeightAt = this.game?.terrain?.walkHeightAt;
        const groundY = typeof walkHeightAt === "function" ? walkHeightAt(pos.x, pos.z, false) : pos.y;
        const grounded = Number.isFinite(groundY) ? pos.y - groundY <= 0.18 : true;

        if (!grounded) {
          this.airTime += clampedDt;
        } else {
          if (!this.wasGrounded && this.airTime > 0.16) {
            const impactSpeed = Math.max(Math.abs(this.playerVel.y), this.airTime * GRAVITY_MPS2 * 0.72);
            const impact = computeLandingImpact(impactSpeed, this.playerMass);
            this.lastImpact = impact;
            this.metrics.lastLandingEnergy = Math.round(impact.kineticEnergy);
            if (impact.heavy) {
              this.metrics.heavyLandings += 1;
              this.springY.velocity -= impact.shakeImpulse * 26;
              player.landingCompression = impact.compression;
              this.game?.worldGraphics?.projectDecal?.(pos.x, groundY, pos.z, impact.decalRadius, 0x2b241d, 0.35);
            }
          }
          this.airTime = 0;
          if (player.landingCompression) {
            player.landingCompression = Math.max(0, player.landingCompression - clampedDt * 2.2);
          }

          // Apply subtle slope grade resistance on steep terrain.
          const normalY = this.sampleTerrainNormalY(pos.x, pos.z);
          const slope = computeSlopeFactor(normalY);
          if (slope.sliding && Number.isFinite(groundY) && pos.y > groundY) {
            pos.y = Math.max(groundY, pos.y - slope.gradeResistance * clampedDt * 0.6);
          }
        }
        this.wasGrounded = grounded;
      }
      this.prevPos = { x: pos.x, y: pos.y, z: pos.z };
    }

    // Step active damped knockbacks on enemies.
    for (const [target, kb] of this.knockbacks) {
      if (!target?.position) {
        this.knockbacks.delete(target);
        continue;
      }
      target.position.x += kb.vx * clampedDt;
      target.position.z += kb.vz * clampedDt;
      const damp = Math.exp(-9.5 * clampedDt);
      kb.vx *= damp;
      kb.vy *= damp;
      kb.vz *= damp;
      if (Math.hypot(kb.vx, kb.vz) < 0.04) {
        this.knockbacks.delete(target);
      }
    }

    this.detectNewProjectiles();

    // Critically damped camera weight & recoil spring (k=180, c=26 -> zeta ~ 0.97).
    const dy = stepDampedSpring(this.springY, 180, 26, clampedDt);
    const dz = stepDampedSpring(this.springZ, 210, 28, clampedDt);

    if (camera?.position && (dy !== 0 || dz !== 0)) {
      this.cameraOffset.y = Math.max(-0.35, Math.min(0.25, dy));
      this.cameraOffset.z = Math.max(-0.22, Math.min(0.22, dz));
      camera.position.y += this.cameraOffset.y;
      camera.position.z += this.cameraOffset.z;
    }
  }

  tick(time) {
    if (!this.installed) return;
    if (this.game?.disposed) {
      this.dispose();
      return;
    }
    if (this.lastTime) {
      this.step((time - this.lastTime) / 1000);
    }
    this.lastTime = time;
    this.frame = globalThis.requestAnimationFrame((next) => this.tick(next));
  }

  diagnostics() {
    return Object.freeze({
      installed: this.installed,
      playerMassKg: this.playerMass,
      airTime: Number(this.airTime.toFixed(3)),
      heavyLandings: this.metrics.heavyLandings,
      recoilImpulses: this.metrics.recoilImpulses,
      knockbacksApplied: this.metrics.knockbacksApplied,
      lastLandingEnergyJ: this.metrics.lastLandingEnergy,
    });
  }

  dispose() {
    if (!this.installed) return;
    this.installed = false;
    globalThis.cancelAnimationFrame?.(this.frame);
    const camera = this.game?.camera;
    if (camera?.position) {
      camera.position.x -= this.cameraOffset.x;
      camera.position.y -= this.cameraOffset.y;
      camera.position.z -= this.cameraOffset.z;
    }
    this.cameraOffset = { x: 0, y: 0, z: 0 };
    for (const { owner, method, original, wrapped } of this.wrappers) {
      if (owner[method] === wrapped) owner[method] = original;
    }
    this.wrappers.length = 0;
    this.knockbacks.clear();
    if (this.game?.weightPhysics === this) delete this.game.weightPhysics;
    if (globalThis.ZekNovaWeightPhysics) delete globalThis.ZekNovaWeightPhysics;
  }
}
