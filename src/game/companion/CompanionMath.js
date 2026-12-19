/**
 * ZGE-30 companion math. Pure functions on {x,y,z} objects so node tests can
 * exercise the follow, rotation and beam rules without Three.js.
 */

/** Per-rank companion presentation. Heights are metres; the officer is 1.82 m. */
export const COMPANION_PROFILES = Object.freeze({
  // Flying support scout: hovers over the officer's left shoulder.
  // managed: ZGE-30 owns presentation and super. Owner decision 2026-11-23: drone only; the
  // lieutenant/captain walking mechs keep the bundle's native size, motion and supers.
  ensign: Object.freeze({ kind: 'drone', managed: true, height: .72, side: .74, back: .3, hover: 2.6, cannon: true }),
  // Walking escorts: hip-high beside the officer's left leg.
  // Walker profiles are retained (unmanaged) so the walker paths stay testable if the owner reverses this.
  lieutenant: Object.freeze({ kind: 'walker', managed: false, height: .8, side: .88, back: .28, hover: 0, cannon: false }),
  captain: Object.freeze({ kind: 'walker', managed: false, height: .7, side: .9, back: .28, hover: 0, cannon: false }),
});

export function companionProfile(rank) {
  return COMPANION_PROFILES[rank] ?? COMPANION_PROFILES.ensign;
}

/** Shortest signed angle from `from` to `to`, in (-PI, PI]. */
export function angleDelta(from, to) {
  let d = (to - from) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  else if (d <= -Math.PI) d += Math.PI * 2;
  return d;
}

/**
 * Damped, rate-limited turn toward `target`. First order, so it cannot
 * overshoot or oscillate; the cap bounds angular velocity regardless of frame
 * time. A near-exact reversal keeps turning the way it was already turning so
 * a 180 degree request never flips direction between frames.
 * Returns {angle, rate}.
 */
export function turnToward(angle, target, dt, { maxRate = 3.2, stiffness = 6, previousRate = 0 } = {}) {
  let d = angleDelta(angle, target);
  if (Math.abs(Math.abs(d) - Math.PI) < .06 && previousRate !== 0 && Math.sign(previousRate) !== Math.sign(d)) d = -d;
  if (Math.abs(d) < 1e-4 || !(dt > 0)) return { angle, rate: 0 };
  const step = Math.max(-maxRate * dt, Math.min(maxRate * dt, d * (1 - Math.exp(-stiffness * dt))));
  return { angle: angle + step, rate: step / dt };
}

/**
 * Follow slot in world space. `frameYaw` is the camera's horizontal heading in
 * explore mode (the player's facing otherwise): the slot is to the frame's left
 * (the officer already stands left of the reticle with the right-shoulder
 * camera, so left keeps the companion away from the aim zone) and slightly
 * behind the officer.
 */
export function followSlot(player, frameYaw, profile, scale = 1) {
  const fx = Math.sin(frameYaw), fz = Math.cos(frameYaw);
  // Camera right is (-cos, 0, sin); left is the negation.
  const lx = Math.cos(frameYaw), lz = -Math.sin(frameYaw);
  const side = profile.side * scale, back = profile.back * scale;
  return { x: player.x + lx * side - fx * back, y: player.y + profile.hover, z: player.z + lz * side - fz * back };
}

/** Exponential approach, frame-rate independent. */
export function approach(current, target, dt, rate) {
  return current + (target - current) * (1 - Math.exp(-Math.max(0, dt) * rate));
}

/**
 * Distance along a unit ray at which it first enters a vertical body cylinder
 * widened by `beamRadius`, or null. body: {x, z, bottom, top, radius}.
 */
export function rayEntersBody(origin, dir, maxDistance, body, beamRadius = 0) {
  const r = body.radius + beamRadius;
  const ox = origin.x - body.x, oz = origin.z - body.z;
  const a = dir.x * dir.x + dir.z * dir.z;
  let t0, t1;
  if (a < 1e-10) {
    if (ox * ox + oz * oz > r * r) return null;
    t0 = 0; t1 = maxDistance;
  } else {
    const b = 2 * (ox * dir.x + oz * dir.z), c = ox * ox + oz * oz - r * r, disc = b * b - 4 * a * c;
    if (disc < 0) return null;
    const s = Math.sqrt(disc);
    t0 = Math.max(0, (-b - s) / (2 * a)); t1 = Math.min(maxDistance, (-b + s) / (2 * a));
    if (t0 > t1) return null;
  }
  // Clip the overlap interval to the body's vertical extent (widened by the beam).
  const lo = body.bottom - beamRadius, hi = body.top + beamRadius;
  const y0 = origin.y + dir.y * t0;
  if (Math.abs(dir.y) < 1e-9) return y0 >= lo && y0 <= hi ? t0 : null;
  const ta = (lo - origin.y) / dir.y, tb = (hi - origin.y) / dir.y;
  const enter = Math.max(t0, Math.min(ta, tb)), leave = Math.min(t1, Math.max(ta, tb));
  if (enter > leave) return null;
  return enter;
}

/**
 * Beam outcome for one discharge. `stop` is where cover ends the beam.
 * Every valid body the beam enters before cover is hit exactly once, nearest
 * first; the first of them (or the cover point) carries the shockwave.
 */
export function resolveBeam({ origin, dir, range, stop, bodies, beamRadius = .55 }) {
  const limit = Math.min(range, stop);
  const hits = [];
  for (const { target, body } of bodies) {
    const t = rayEntersBody(origin, dir, limit, body, beamRadius);
    if (t !== null && t <= limit) hits.push({ target, distance: t });
  }
  hits.sort((a, b) => a.distance - b.distance);
  return { hits, length: limit, impact: hits.length ? hits[0].distance : (stop < range ? stop : null) };
}

/** Super damage with the existing super falloff (1 - .35 * d/R, clamped). */
export function beamDamage(profileDamage, distance, radius) {
  return profileDamage * (1 - .35 * Math.min(1, distance / Math.max(1e-6, radius)));
}

/** Rect overlap as a fraction of `zone` area. */
export function rectOverlap(a, zone) {
  if (!a) return 0;
  const ox = Math.max(0, Math.min(a.x1, zone.x1) - Math.max(a.x0, zone.x0));
  const oy = Math.max(0, Math.min(a.y1, zone.y1) - Math.max(a.y0, zone.y0));
  return (ox * oy) / ((zone.x1 - zone.x0) * (zone.y1 - zone.y0));
}

/** Cannon timeline in seconds. */
// lockAt: fraction of the charge after which aim is frozen (~70 ms before discharge, so a
// moving Guardian is still where the beam goes; nothing rotates after the lock).
export const CANNON_TIMELINE = Object.freeze({ stabilize: .28, charge: .9, lockAt: .92, fire: .62, shutdown: .45, watchdog: 4 });

export function cannonPhase(t) {
  const T = CANNON_TIMELINE;
  if (t < T.stabilize) return 'stabilize';
  if (t < T.stabilize + T.charge) return 'charge';
  if (t < T.stabilize + T.charge + T.fire) return 'fire';
  if (t < T.stabilize + T.charge + T.fire + T.shutdown) return 'shutdown';
  return 'done';
}

/**
 * Juggernaut facing armour, the same rule the runtime bundle applies to every
 * player weapon (zkAdjustJuggernautDamage). Returns the damage actually taken.
 * tests/zge30-companion.test.mjs runs the bundle's own function against this.
 */
export function juggernautArmorDamage(raw, { playerX, playerZ, enemyX, enemyZ, enemyYaw, state }) {
  if (!(raw > 0)) return raw;
  let rx = playerX - enemyX, rz = playerZ - enemyZ;
  const len = Math.hypot(rx, rz);
  if (len * len >= .01) { rx /= len; rz /= len; }
  const dot = Math.sin(enemyYaw) * rx + Math.cos(enemyYaw) * rz;
  return state === 'brace' && dot > .15 ? raw * .22 : dot > .15 ? raw * .58 : dot < -.35 ? raw * 1.45 : raw * .9;
}

/** Values of the runtime's zkSpecialProfiles the cannon keeps (damage, radius, colour). */
export const SUPER_PROFILES = Object.freeze({
  ensign: Object.freeze({ radius: 15, damage: 120, label: 'SCOUT ENERGY CANNON' }),
  lieutenant: Object.freeze({ radius: 19, damage: 155, label: null }),
  captain: Object.freeze({ radius: 23, damage: 195, label: null }),
});

/** Beam reach: never shorter than 24 m, otherwise 1.6x the old AOE radius. */
export function cannonRange(rank) {
  return Math.max(24, (SUPER_PROFILES[rank] ?? SUPER_PROFILES.ensign).radius * 1.6);
}
