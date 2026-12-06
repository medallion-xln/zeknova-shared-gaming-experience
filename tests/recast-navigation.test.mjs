import test from "node:test";
import assert from "node:assert/strict";
import { captureNavigationSurface, navigationRevision } from "../src/game/navigation/NavigationSurface.js";
import { createRecastMesh } from "../src/game/navigation/RecastMesh.js";

const flat = { heightAt: () => 0, isObstacleAt: () => false, isWaterAt: () => false };
const positions = { start: { x: -8, y: 0, z: 0 }, goal: { x: 8, y: 0, z: 0 } };
const heightField = (terrain, buildings = []) =>
  captureNavigationSurface(terrain, buildings, { maxExtent: 18 });

test("Detour takes a grounded route around an obstacle and rejects a disconnected bank", async () => {
  let mesh = await createRecastMesh(await heightField({
    ...flat, isObstacleAt: (x, z) => Math.abs(x) < 1 && Math.abs(z) < 5,
  }));
  try {
    const path = mesh.path(positions.start, positions.goal);
    assert.ok(path.length > 2);
    assert.ok(path.some(point => Math.abs(point.z) > 5));
    assert.equal(path.at(-1).x, positions.goal.x);
  } finally {
    mesh.dispose();
  }

  mesh = await createRecastMesh(await heightField({
    ...flat, isWaterAt: x => Math.abs(x) < 2,
  }));
  try {
    assert.deepEqual(mesh.path(positions.start, positions.goal), []);
  } finally {
    mesh.dispose();
  }
});

test("destructible buildings and in-place landscape edits invalidate ground routing", async () => {
  const building = { id: "reactor", type: "power", x: 0, z: 0, health: 1000 };
  const terrain = { ...flat };
  const original = navigationRevision(terrain, [building]);
  const occupied = await createRecastMesh(await heightField(terrain, [building]));
  building.health = 0;
  assert.notEqual(navigationRevision(terrain, [building]), original);
  const open = await createRecastMesh(await heightField(terrain, [building]));
  try {
    assert.ok(occupied.path(positions.start, positions.goal).length > 2);
    assert.equal(open.path(positions.start, positions.goal).length, 2);
  } finally {
    occupied.dispose();
    open.dispose();
  }
  const before = navigationRevision(terrain, [building]);
  terrain.navigationRevision = 1;
  assert.notEqual(navigationRevision(terrain, [building]), before);
});
