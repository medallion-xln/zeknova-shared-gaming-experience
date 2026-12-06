// A point query tests occupancy. A movement query also tests the path and
// allows a character already inside a trunk to step out under their own input.
export function blocksTerrainDisc(x, z, cx, cz, radius, motion) {
  if (!motion) return Math.hypot(x - cx, z - cz) < radius;
  const { from } = motion;
  const ox = from.x - cx, oz = from.z - cz;
  const dx = x - from.x, dz = z - from.z;
  const inward = ox * dx + oz * dz;
  if (inward >= -1e-12) return false;
  const closest = Math.min(1, -inward / (dx * dx + dz * dz));
  if (Math.hypot(ox + closest * dx, oz + closest * dz) >= radius) return false;
  const distance = Math.hypot(ox, oz);
  motion.normalX = ox / distance;
  motion.normalZ = oz / distance;
  return true;
}

export function officerTerrainStep(terrain, from, x, z, radius, traverse) {
  const motion = { from, normalX: 0, normalZ: 0 };
  let blockedByObstacle = terrain.isObstacleAt(x, z, radius, motion);
  if (blockedByObstacle && (motion.normalX || motion.normalZ)) {
    // Keep the component along the trunk, then check the slide against all
    // nearby solids as well. A neighboring tree or a wall can still stop it.
    const inward = (x - from.x) * motion.normalX + (z - from.z) * motion.normalZ;
    const slideX = Math.max(-84, Math.min(84, x - inward * motion.normalX));
    const slideZ = Math.max(-84, Math.min(84, z - inward * motion.normalZ));
    if (Math.hypot(slideX - from.x, slideZ - from.z) > 1e-6 && !terrain.isObstacleAt(slideX, slideZ, radius, motion)) {
      x = slideX;
      z = slideZ;
      blockedByObstacle = false;
    }
  }
  const wet = terrain.isWaterAt(x, z);
  const traversalMode = wet ? traverse(x, z) : null;
  const blockedByWater = wet && !traversalMode;
  if (blockedByWater || blockedByObstacle) {
    x = from.x;
    z = from.z;
    return { x, z, traversalMode: terrain.isWaterAt(x, z) ? traverse(x, z) : null, blockedByObstacle, blockedByWater };
  }
  return { x, z, traversalMode, blockedByObstacle, blockedByWater };
}

export function officerGroundHeight(terrain, x, z, traversalMode, waterLevel = terrain.water?.position.y) {
  if (traversalMode === 'bridge') return terrain.currentBridgeWalkHeight ?? waterLevel + .58;
  if (traversalMode === 'boat') return waterLevel + .36;
  return terrain.walkHeightAt(x, z, Boolean(traversalMode));
}
