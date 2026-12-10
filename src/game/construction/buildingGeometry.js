/**
 * Pure geometry for construction buildings: footprints, collision boxes and
 * biome lookup. Plain {x,y,z} objects so node tests run without Three.
 */

/** Building types that occupy water rather than land; they never block or overlap. */
export const WATER_BUILDING_TYPES = new Set(['bridge', 'boat']);

// Mirrors zkAOAt in the runtime: five equal x-bands across a 180 m world.
const AREA_BANDS = ['forest', 'desert', 'highlands', 'arctic', 'wetlands'];
export function biomeAt(x, worldSize = 180) {
  const band = worldSize / AREA_BANDS.length;
  const index = Math.max(0, Math.min(AREA_BANDS.length - 1, Math.floor((Number(x) + worldSize / 2) / band)));
  return AREA_BANDS[index] ?? 'highlands';
}

/**
 * Nearest existing building whose footprint a new placement would intrude on.
 * A record at the identical position is treated as the candidate itself
 * (re-validation of a placed building), not as an overlap.
 */
export function overlappingRecord(type, x, z, records, radiusOf, slack = .35) {
  if (WATER_BUILDING_TYPES.has(type)) return null;
  const own = radiusOf(type);
  for (const record of records ?? []) {
    if (!record || WATER_BUILDING_TYPES.has(record.type)) continue;
    const distance = Math.hypot(Number(record.x) - x, Number(record.z) - z);
    if (distance < .01) continue;
    if (distance < own + radiusOf(record.type) - slack) return record;
  }
  return null;
}

/**
 * Local (Y-up, metres) collider boxes to world AABBs for a building placed at
 * (x, y, z) and turned by rotationY, the same convention as Object3D.rotation.y.
 */
export function worldBoxes(localBoxes, x, y, z, rotationY = 0, scale = 1) {
  const c = Math.cos(rotationY), s = Math.sin(rotationY);
  return localBoxes.map(({ min, max }) => {
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (const lx of [min.x, max.x]) for (const lz of [min.z, max.z]) {
      const wx = (lx * c + lz * s) * scale, wz = (-lx * s + lz * c) * scale;
      minX = Math.min(minX, wx); maxX = Math.max(maxX, wx);
      minZ = Math.min(minZ, wz); maxZ = Math.max(maxZ, wz);
    }
    return {
      min: { x: x + minX, y: y + min.y * scale, z: z + minZ },
      max: { x: x + maxX, y: y + max.y * scale, z: z + maxZ },
    };
  });
}

function expanded(box, padding) {
  return {
    min: { x: box.min.x - padding.min.x, y: box.min.y - padding.min.y, z: box.min.z - padding.min.z },
    max: { x: box.max.x + padding.max.x, y: box.max.y + padding.max.y, z: box.max.z + padding.max.z },
  };
}

function inside(p, b) {
  return p.x > b.min.x && p.x < b.max.x && p.y > b.min.y && p.y < b.max.y && p.z > b.min.z && p.z < b.max.z;
}

function entryTime(from, to, b) {
  let enter = 0, leave = 1;
  for (const axis of ['x', 'y', 'z']) {
    const travel = to[axis] - from[axis];
    if (Math.abs(travel) < 1e-8) {
      if (from[axis] <= b.min[axis] || from[axis] >= b.max[axis]) return 1;
      continue;
    }
    const a = (b.min[axis] - from[axis]) / travel, c = (b.max[axis] - from[axis]) / travel;
    enter = Math.max(enter, Math.min(a, c));
    leave = Math.min(leave, Math.max(a, c));
    if (enter >= leave) return 1;
  }
  return enter;
}

/**
 * Fraction of the from->to segment that is free. Boxes that already contain
 * `from` are ignored so an actor placed inside a footprint (a building built on
 * top of the officer, or an old overlapping save) can always walk out.
 */
export function clipSegment(boxes, from, to, padding, reach = 14) {
  let time = 1;
  for (const box of boxes) {
    if (Math.abs(box.min.x + box.max.x - 2 * from.x) > (box.max.x - box.min.x) + 2 * reach) continue;
    if (Math.abs(box.min.z + box.max.z - 2 * from.z) > (box.max.z - box.min.z) + 2 * reach) continue;
    const b = expanded(box, padding);
    if (inside(from, b)) continue;
    time = Math.min(time, entryTime(from, to, b));
  }
  return time < 1 ? Math.max(0, time - .008) : 1;
}
