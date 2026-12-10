import { buildingCollisionRadius, SpatialHash } from "../../world/Collision.js";

function livingNavigationBuildings(records = []) {
  return records.filter(record => record && Number(record.health ?? 1000) > 0
    && Number.isFinite(record.x) && Number.isFinite(record.z)
    && !["bridge", "boat"].includes(record.type));
}

export function navigationRevision(terrain, records) {
  const buildings = livingNavigationBuildings(records).map(({ id, type, x, z }) => [id, type, x, z]);
  buildings.sort((a, b) => String(a[0]).localeCompare(String(b[0])));
  const rocks = (terrain.mineableRocks ?? []).map(rock => Number(rock?.visible !== false));
  const trees = (terrain.harvestableTrees ?? []).map(tree =>
    Number(tree?.visible !== false && !tree?.userData?.falling));
  return JSON.stringify([terrain.navigationRevision ?? 0, buildings, rocks, trees]);
}

/** Yield while reading the canonical terrain. Recast receives only transferable arrays. */
export async function captureNavigationSurface(terrain, records, {
  maxExtent = Math.min(82, (terrain.worldSize ?? 180) / 2 - 1),
  resolution = 1, cancelled = () => false, sliceMs = 4,
} = {}) {
  const cells = Math.ceil(2 * maxExtent / resolution);
  const stride = cells + 1;
  const spacing = 2 * maxExtent / cells;
  const positions = new Float32Array(stride * stride * 3);
  const triangles = new Uint32Array(cells * cells * 6);
  const buildings = new SpatialHash(4);
  for (const record of livingNavigationBuildings(records)) {
    const obstacle = { x: record.x, z: record.z, radius: buildingCollisionRadius(record.type) };
    buildings.insert(obstacle, obstacle.x, obstacle.z, obstacle.radius);
  }
  let count = 0;
  let deadline = performance.now() + sliceMs;
  for (let row = 0; row < stride; row++) {
    if (cancelled()) return null;
    const z = -maxExtent + row * spacing;
    for (let col = 0; col < stride; col++) {
      const x = -maxExtent + col * spacing;
      const index = row * stride + col;
      positions[index * 3] = x;
      positions[index * 3 + 1] = terrain.heightAt(x, z);
      positions[index * 3 + 2] = z;
      if (col === cells || row === cells) continue;
      const cx = x + spacing / 2, cz = z + spacing / 2;
      if (terrain.isWaterAt(cx, cz, 0.15) || terrain.isObstacleAt(cx, cz, 0.18)) continue;
      let blocked = false;
      for (const obstacle of buildings.query(cx, cz, spacing)) {
        if (Math.hypot(cx - obstacle.x, cz - obstacle.z) < obstacle.radius) {
          blocked = true;
          break;
        }
      }
      if (blocked) continue;
      triangles.set([index, index + stride, index + 1, index + 1, index + stride, index + stride + 1], count);
      count += 6;
    }
    if (performance.now() >= deadline) {
      await new Promise(resolve => setTimeout(resolve, 0));
      deadline = performance.now() + sliceMs;
    }
  }
  return { positions, indices: triangles.subarray(0, count) };
}
