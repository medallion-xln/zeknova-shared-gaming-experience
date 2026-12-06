import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { BoxGeometry, Mesh } from '../assets/vendor/three.module.min.js';
import { VOXEL_TYPE, createGameProject, gameEntity, validateGameProject } from '../src/authoring/GameProject.js';
import { landscapeRefinementWeight, landscapeSample, prepareLandscapeSampling } from '../src/authoring/WorldLandscape.js';
import { createTerrain3DHeightmap, decodeTerrain3DHeightmap } from '../src/authoring/Terrain3DHeightmap.js';
import { installVoxelTerrain } from '../src/authoring/VoxelTerrain.js';
import { localClient, localProjectServer } from './helpers/local-project-server.mjs';

test('R16 decoding uses bilinear little-endian samples with a continuous seam', () => {
  const width = 11, height = 11, buffer = Buffer.alloc(width * height * 2);
  for (let row = 0; row < height; row++) for (let col = 0; col < width; col++) {
    buffer.writeUInt16LE(1000 * col + 2000 * row, (row * width + col) * 2);
  }
  const map = createTerrain3DHeightmap(buffer, { width, height, origin: [-5, -5], spacing: 1, minHeight: 0, maxHeight: 32 });
  const sample = decodeTerrain3DHeightmap(map);
  assert.ok(Math.abs(sample(.5, 0, 0) - 15500 * 32 / 65535) < 1e-7);
  assert.equal(sample(-5, 0, 3), 3);
  assert.equal(sample(-6, 0, 3), 3);
  assert.throws(() => decodeTerrain3DHeightmap({ ...map, width: 999 }), /Invalid/);
});

test('Verdant Terrain3D draft contains sculpted land and preserves navigable routes and waterways', async () => {
  const content = await readFile(new URL('../games/zeknova/worlds/zeknova-verdant-reclamation.world.php', import.meta.url),'utf8');
  const world = JSON.parse(content.split('\n', 2)[1]);
  const draft = world.versions[6].project;
  assert.ok(world.versions[5]);
  const metadata = draft.metadata.game;
  const sample = decodeTerrain3DHeightmap(metadata.terrain3d);
  prepareLandscapeSampling(draft);
  let edited = 0;
  // Test the game's finer-height-grid coordinates as well as the raw export.
  for (let z = -79.6875; z <= 80; z += 1.40625) for (let x = -79.6875; x <= 80; x += 1.40625) {
    const base = landscapeSample(metadata.landscape, x, z, -.35);
    const weight = landscapeRefinementWeight(base, x, z, -.35);
    const height = base.h * (1 - weight) + sample(x, z, base.h) * weight;
    if (Math.abs(height - base.h) >= .05) edited++;
    assert.equal(height <= -.35, base.h <= -.35);
    if (base.road < 3.5) assert.equal(height, base.h);
  }
  assert.ok(edited > 1500);
});

test('placed, elevated, removed, and moving voxel collision uses the terrain query', () => {
  const terrain = { heightAt: () => 0, isObstacleAt: x => x === 100 };
  const voxelSystem = installVoxelTerrain(terrain);
  const entity = gameEntity({ id: 'voxel', name: 'Voxel', type: VOXEL_TYPE });
  const object = new Mesh(new BoxGeometry(2,2,2));
  object.position.set(0,1,0);
  const bindings = new Map([[entity.id, { entity, object }]]);
  voxelSystem.update(bindings);
  assert.ok(terrain.isObstacleAt(0,0,.2));
  assert.ok(terrain.isObstacleAt(100,0,.2));
  const motion = { from: { x: -3, y: 0, z: 0 } };
  assert.ok(terrain.isObstacleAt(3,0,.2,motion));
  assert.equal(motion.normalX, -1);
  assert.equal(terrain.navigationRevision, 1);
  voxelSystem.update(bindings);
  assert.equal(terrain.navigationRevision, 1);
  object.position.y = 4;
  voxelSystem.update(bindings);
  assert.ok(!terrain.isObstacleAt(0,0,.2));
  voxelSystem.update(new Map());
  assert.equal(terrain.navigationRevision, 3);
  assert.ok(!terrain.isObstacleAt(0,0,.2));
  voxelSystem.dispose();
  object.geometry.dispose(); object.material.dispose();
});

test('PHP round-trips validated Terrain3D exports and voxel entities with native editor tokens', async () => {
  const project = createGameProject();
  const server = await localProjectServer({ project });
  try {
    const client = localClient(server.base);
    const fetched = await client('api/editor-project.php');
    project.metadata.game.terrain3d = createTerrain3DHeightmap(Buffer.alloc(16), {
      width: 2, height: 4, origin: [-1,-2], spacing: 1, minHeight: 0, maxHeight: 2,
    });
    project.worlds.main.entities.push(gameEntity({ id: 'voxel', name: 'Voxel', type: VOXEL_TYPE }));
    validateGameProject(project);
    const saved = await client('api/editor-project.php', { body: { baseRevision: 0, project, token: fetched.body.token } });
    assert.equal(saved.status, 200);
    const restored = (await client('api/editor-project.php')).body.project;
    assert.deepEqual(restored.metadata.game.terrain3d, project.metadata.game.terrain3d);
    assert.equal(restored.worlds.main.entities.at(-1).components.zeknova.type, VOXEL_TYPE);
    project.metadata.game.terrain3d.origin[0] = 1000;
    assert.equal((await client('api/editor-project.php', { body: { baseRevision: 1, project, token: fetched.body.token } })).status, 422);
  } finally {
    await server.close();
  }
});
