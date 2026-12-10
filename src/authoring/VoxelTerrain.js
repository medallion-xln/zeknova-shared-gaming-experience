import { Box3, Vector3 } from '../../assets/vendor/three.module.min.js';
import { OFFICER_HEIGHT } from '../game/OfficerScale.js';

import { VOXEL_SIZE, isVoxel } from './GameProject.js';

export function voxelBrushPosition(terrainHit, voxelHit, terrain) {
  const round = value => Math.round(value / VOXEL_SIZE) * VOXEL_SIZE;
  if (!voxelHit) return [round(terrainHit.point.x), VOXEL_SIZE / 2, round(terrainHit.point.z)];
  // A ray hitting a block operates on its outer face. Read the world normal
  // because the general Studio transform tools can rotate the same block.
  const normal = new Vector3().copy(voxelHit.face.normal).transformDirection(voxelHit.object.matrixWorld);
  const position = voxelHit.point.clone().addScaledVector(normal, 0.01);
  const x = round(position.x), z = round(position.z), base = terrain.heightAt(x, z);
  const level = Math.max(0, Math.floor((position.y - base) / VOXEL_SIZE));
  if (Math.abs(normal.y) < .5) {
    // Clicks exactly on a shared block edge need an unambiguous adjacent cell.
    if (Math.abs(normal.x) > Math.abs(normal.z)) position.x = round(voxelHit.object.position.x) + Math.sign(normal.x) * VOXEL_SIZE;
    else position.z = round(voxelHit.object.position.z) + Math.sign(normal.z) * VOXEL_SIZE;
  }
  return [round(position.x), (level + .5) * VOXEL_SIZE, round(position.z)];
}

function clipFootprint(box, from, x, z, radius, motion) {
  const lowerX = box.min.x - radius, upperX = box.max.x + radius;
  const lowerZ = box.min.z - radius, upperZ = box.max.z + radius;
  if (!from) return x > lowerX && x < upperX && z > lowerZ && z < upperZ;
  let enter = -Infinity, leave = Infinity, nx = 0, nz = 0;
  for (const [axis, start, delta, low, high] of [
    ['x', from.x, x - from.x, lowerX, upperX],
    ['z', from.z, z - from.z, lowerZ, upperZ],
  ]) {
    if (Math.abs(delta) < 1e-9) {
      if (start <= low || start >= high) return false;
      continue;
    }
    const a = (low - start) / delta, b = (high - start) / delta;
    if (Math.min(a, b) > enter) {
      enter = Math.min(a, b);
      nx = axis === 'x' ? -Math.sign(delta) : 0;
      nz = axis === 'z' ? -Math.sign(delta) : 0;
    }
    leave = Math.min(leave, Math.max(a, b));
  }
  // Leave space for an actor to escape if a live editor moved a cell onto it.
  if (enter < -1e-8 || enter >= leave || enter > 1 || leave <= 0) return false;
  motion.normalX = nx;
  motion.normalZ = nz;
  return true;
}

export function installVoxelTerrain(terrain) {
  const original = terrain.isObstacleAt;
  const buckets = new Map(), bin = value => Math.floor(value / 8);
  let signature = '';
  const obstacleAt = function (x, z, radius = .65, motion) {
    if (original.call(this, x, z, radius, motion)) return true;
    if (!buckets.size) return false;
    const from = motion?.from, startX = from?.x ?? x, startZ = from?.z ?? z;
    const lowX = bin(Math.min(startX, x) - radius), highX = bin(Math.max(startX, x) + radius);
    const lowZ = bin(Math.min(startZ, z) - radius), highZ = bin(Math.max(startZ, z) + radius);
    const floor = motion?.from?.y ?? terrain.heightAt(x, z);
    for (let ix = lowX; ix <= highX; ix++) for (let iz = lowZ; iz <= highZ; iz++) {
      for (const box of buckets.get(`${ix}:${iz}`) ?? []) {
        if (box.max.y <= floor + .05 || box.min.y >= floor + OFFICER_HEIGHT) continue;
        if (clipFootprint(box, from, x, z, radius, motion)) return true;
      }
    }
    return false;
  };
  // Leave maps without authored voxels on the native query path.
  return {
    update(bindings) {
      const boxes = [...new Set(bindings.values())].filter(({ entity, object }) => object?.visible && isVoxel(entity)).map(({ object }) => new Box3().setFromObject(object));
      const next = boxes.map(box => [...box.min.toArray(), ...box.max.toArray()].join(',')).join('|');
      if (next === signature) return;
      signature = next;
      buckets.clear();
      for (const box of boxes) for (let ix = bin(box.min.x); ix <= bin(box.max.x); ix++) for (let iz = bin(box.min.z); iz <= bin(box.max.z); iz++) {
        const key = `${ix}:${iz}`;
        if (!buckets.has(key)) buckets.set(key, []);
        buckets.get(key).push(box);
      }
      if (boxes.length) terrain.isObstacleAt = obstacleAt;
      else if (terrain.isObstacleAt === obstacleAt) terrain.isObstacleAt = original;
      terrain.navigationRevision = (terrain.navigationRevision ?? 0) + 1;
    },
    dispose() {
      if (terrain.isObstacleAt === obstacleAt) terrain.isObstacleAt = original;
      buckets.clear();
    },
  };
}
