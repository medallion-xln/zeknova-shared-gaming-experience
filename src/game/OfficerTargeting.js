const ACQUIRE_MARGIN = .14;
const RELEASE_MARGIN = .22;

function isHostile(actor) {
  const data = actor?.userData;
  return actor?.visible && Number(data?.health) > 0 && data.hostile !== false && !data.guardian
    && (data.enemyType !== 'burrower' || data.roleState === 'emerged');
}

export { isHostile as isOfficerHostileTarget };

function horizontalRadius(actor) {
  const data = actor.userData;
  const bounds = data.isMissionBoss ? data.bossHqBounds : data.hqQualifiedBounds;
  const width = Math.max((bounds?.width ?? 0) * actor.scale.x, (bounds?.depth ?? 0) * actor.scale.z);
  if (data.isMissionBoss) return Math.max(.8, width * .5, Number(data.collisionRadius) || 0);
  return Math.max(.55, Math.min(2.5, width * .5, ), Number(data.collisionRadius) || 0);
}

function rangeTo(actor, officer) {
  if (!actor.userData.isMissionBoss) return actor.position.distanceTo(officer);
  return Math.max(0, Math.hypot(actor.position.x - officer.x, actor.position.z - officer.z)
    - Math.max(3.4, Number(actor.userData.collisionRadius) || 0));
}

export function findOfficerTarget({ enemies, boss, officer, range, origin, direction, previous }) {
  if (!direction && isHostile(boss) && rangeTo(boss, officer) <= range) return boss;
  const flatLength = direction ? Math.hypot(direction.x, direction.z) : 0;
  const forwardX = direction && direction.x / flatLength;
  const forwardZ = direction && direction.z / flatLength;
  let target = null, best = Infinity;

  const consider = actor => {
    if (!isHostile(actor)) return;
    const distance = rangeTo(actor, officer);
    if (distance > range) return;

    let score = distance;
    if (direction) {
      const dx = actor.position.x - origin.x, dz = actor.position.z - origin.z;
      const depth = dx * forwardX + dz * forwardZ;
      if (depth <= .25) return;
      const width = horizontalRadius(actor);
      const data = actor.userData;
      const bounds = data.isMissionBoss ? data.bossHqBounds : data.hqQualifiedBounds;
      const fallbackHeight = data.isMissionBoss || data.enemyType === 'juggernaut' ? 4.5 : 2.85;
      const height = Math.max(.5, (bounds?.height ?? fallbackHeight) * actor.scale.y);
      const across = Math.abs(dx * forwardZ - dz * forwardX);
      const aimHeight = origin.y + direction.y / flatLength * depth - actor.position.y;
      const verticalMiss = Math.max(0, -aimHeight, aimHeight - height);
      const distanceScale = Math.max(3, depth);
      const miss = Math.hypot(Math.max(0, across - width), verticalMiss) / distanceScale;
      const retained = actor === previous;
      if (miss > (retained ? RELEASE_MARGIN : ACQUIRE_MARGIN)) return;

      // Prefer the enemy nearest the reticle, with a small bias toward the current lock.
      const centering = Math.hypot(across, aimHeight - height * .58) / distanceScale;
      score = miss + centering * .26 + distance / range * .035 - (retained ? .04 : 0);
    }
    if (score >= best) return;
    best = score;
    target = actor;
  };
  if (boss) consider(boss);
  for (const actor of enemies) if (actor !== boss) consider(actor);
  return target;
}

/** The same tracked point used by the native rounds and their lock marker. */
export function officerTargetPoint(actor, point) {
  const data = actor.userData;
  const weakPoint = data.isMissionBoss && actor.getObjectByName('bossWeakPoint');
  if (weakPoint) return weakPoint.getWorldPosition(point);
  point.copy(actor.position);
  point.y += data.isMissionBoss ? Math.max(3.4, (data.bossHqBounds?.height ?? 0) * actor.scale.y * .58) : 1.35;
  return point;
}
