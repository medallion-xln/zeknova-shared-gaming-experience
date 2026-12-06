/**
 * Over-the-shoulder aim assist.
 *
 * The camera ray is tested against each enemy's body (a vertical capsule from
 * feet to head) and scored by the angle between the reticle and the nearest
 * edge of that body. Anything inside the assist cone can be locked. A target
 * that was just shot stays locked inside a wider cone, so bursts keep landing
 * after knockback shoves the enemy off the reticle.
 *
 * Pure math on {x,y,z}-shaped objects so it runs in node tests without Three.
 */
export const AIM_ASSIST = Object.freeze({
  coneRadians: 7 * Math.PI / 180,
  stickyRadians: 15 * Math.PI / 180,
  stickyMs: 1200,
  // Gaps closer than this are treated as a tie and resolved by distance.
  tieRadians: .75 * Math.PI / 180,
});

/** True for enemies weapons may lock onto. */
export function isHostileTarget(enemy) {
  const u = enemy?.userData;
  if (!enemy?.visible || !u || !(Number(u.health) > 0)) return false;
  if (u.hostile === false || u.guardian) return false;
  if (u.enemyType === 'burrower' && u.roleState !== 'emerged') return false;
  return true;
}

/**
 * Angular miss between a ray and a body.
 * body: {x, z, bottom, top, radius} in world units (bottom/top are absolute Y).
 * Returns {gap, depth} or null when the body is behind the ray origin.
 */
export function aimGap(origin, forward, body) {
  const fx = forward.x, fy = forward.y, fz = forward.z;
  const flat = fx * fx + fz * fz;
  // Height where the ray passes closest (horizontally) to the body axis.
  const along = flat > 1e-9 ? ((body.x - origin.x) * fx + (body.z - origin.z) * fz) / flat : 0;
  const y = Math.min(body.top, Math.max(body.bottom, origin.y + fy * along));
  const vx = body.x - origin.x, vy = y - origin.y, vz = body.z - origin.z;
  const depth = vx * fx + vy * fy + vz * fz;
  if (depth <= 0) return null;
  const perpendicular = Math.sqrt(Math.max(0, vx * vx + vy * vy + vz * vz - depth * depth));
  return { gap: Math.atan2(Math.max(0, perpendicular - body.radius), depth), depth };
}

/**
 * Choose the enemy the reticle is on (or nearly on).
 *  origin/forward: camera position and unit aim direction.
 *  player: player position, used for weapon range.
 *  bodyOf(enemy): {x, z, bottom, top, radius}.
 *  previous: {target, at} from the last locked shot, or null.
 *  canSee(enemy, body): line-of-fire test. Occluded enemies are never locked,
 *    including a retained lock, so assistance cannot carry shots through walls.
 */
export function pickAimTarget({ origin, forward, player, enemies, range, bodyOf, previous = null, now = 0, settings = AIM_ASSIST, canSee = () => true }) {
  let best = null, bestGap = Infinity, bestDepth = Infinity, kept = null;
  for (const enemy of enemies) {
    if (!isHostileTarget(enemy)) continue;
    const body = bodyOf(enemy);
    if (Math.hypot(body.x - player.x, body.z - player.z) - body.radius > range) continue;
    const hit = aimGap(origin, forward, body);
    if (!hit || hit.gap > settings.stickyRadians) continue;
    if (!canSee(enemy, body)) continue;
    if (enemy === previous?.target && now - previous.at <= settings.stickyMs && hit.gap <= settings.stickyRadians) kept = hit;
    if (hit.gap > settings.coneRadians) continue;
    const tie = Math.abs(hit.gap - bestGap) <= settings.tieRadians;
    if (tie ? hit.depth < bestDepth : hit.gap < bestGap) {
      best = enemy; bestGap = hit.gap; bestDepth = hit.depth;
    }
  }
  // Stay on the locked target unless the reticle sits squarely on another one.
  if (kept && (best === null || best === previous.target || bestGap > 0)) return previous.target;
  return best;
}

/**
 * True when the segment from->to passes through a vertical cylinder
 * {x, z, radius, bottom, top}: a tree trunk, rock or mast. Used for line of
 * fire; canopy foliage is deliberately not a cylinder, so shots pass leaves.
 */
export function segmentHitsCylinder(from, to, c) {
  const dx = to.x - from.x, dz = to.z - from.z, fx = from.x - c.x, fz = from.z - c.z;
  const a = dx * dx + dz * dz, b = 2 * (fx * dx + fz * dz), k = fx * fx + fz * fz - c.radius * c.radius;
  let t0, t1;
  if (a < 1e-12) { if (k > 0) return false; t0 = 0; t1 = 1; }
  else {
    const disc = b * b - 4 * a * k;
    if (disc < 0) return false;
    const root = Math.sqrt(disc);
    t0 = Math.max(0, (-b - root) / (2 * a)); t1 = Math.min(1, (-b + root) / (2 * a));
    if (t0 > t1) return false;
  }
  const y0 = from.y + (to.y - from.y) * t0, y1 = from.y + (to.y - from.y) * t1;
  return Math.max(y0, y1) >= c.bottom && Math.min(y0, y1) <= c.top;
}

/** Trunk, rock and kit-obstacle cylinders in the same units the movement collision uses. */
export function coverCylinder(object) {
  const u = object?.userData;
  if (!object?.visible || !u || u.falling) return null;
  const p = object.position;
  if (u.harvestableTree) {
    const procedural = .18 + Number(u.widthScale ?? 1) * (u.treeSize === 'large' ? .24 : u.treeSize === 'medium' ? .18 : .12);
    return { x: p.x, z: p.z, radius: Number(u.highDetailCollisionRadius ?? procedural), bottom: p.y - .2, top: p.y + 3.8 * Number(u.heightScale ?? 1) };
  }
  if (u.rockId) {
    const r = Number(u.collisionRadius ?? 1);
    return { x: p.x, z: p.z, radius: r * .8, bottom: p.y - .2, top: p.y + r * 1.1 };
  }
  return null;
}
