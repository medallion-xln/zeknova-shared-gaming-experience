import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, stat } from 'node:fs/promises';
import { biomeAt, clipSegment, overlappingRecord, worldBoxes, WATER_BUILDING_TYPES } from '../src/game/construction/buildingGeometry.js';
import { canSprint, OFFICER_SPRINT_RATIO, OFFICER_WALK_SPEED } from '../src/game/OfficerScale.js';
import { HUMAN_BUILDING_TYPES } from '../src/game/Buildings.js';

const radius = () => 2.6;
const officer = { min: { x: .34, y: 1.8, z: .34 }, max: { x: .34, y: 0, z: .34 } };

test('sprint: forward and sideways sprint, backpedal never does', () => {
  assert.equal(canSprint({ sprint: true, forward: true }), true);
  assert.equal(canSprint({ sprint: true, left: true }), true);
  assert.equal(canSprint({ sprint: true, forward: true, right: true }), true);
  assert.equal(canSprint({ sprint: true, backward: true }), false);
  assert.equal(canSprint({ sprint: true, backward: true, left: true }), false);
  assert.equal(canSprint({ sprint: false, forward: true }), false);
  assert.equal(canSprint(null), false);
  // matches the authority server: 6.2 / 4.0 m/s and forest 8.37 / 5.4 m/s
  assert.ok(Math.abs(OFFICER_SPRINT_RATIO - 6.2 / 4) < .001 && Math.abs(OFFICER_SPRINT_RATIO - 8.37 / 5.4) < .001);
  assert.ok(Math.abs(OFFICER_WALK_SPEED * OFFICER_SPRINT_RATIO - 6.5875) < 1e-9);
});

test('placement rejects footprint overlap but tolerates re-validating a placed record', () => {
  const records = [{ id: 'a', type: 'habitat', x: 0, z: 0 }, { id: 'b', type: 'bridge', x: 30, z: 0 }];
  assert.equal(overlappingRecord('power', 3, 0, records, radius)?.id, 'a');
  assert.equal(overlappingRecord('power', 6, 0, records, radius), null);
  assert.equal(overlappingRecord('habitat', 0, 0, records, radius), null, 'same spot = the record itself');
  assert.equal(overlappingRecord('power', 30.5, 0, records, radius), null, 'water infrastructure never blocks land builds');
  assert.equal(overlappingRecord('boat', 1, 0, records, radius), null);
  assert.ok(WATER_BUILDING_TYPES.has('bridge') && WATER_BUILDING_TYPES.has('boat'));
});

test('collider boxes follow the building rotation', () => {
  const local = [{ min: { x: -2, y: 0, z: -.5 }, max: { x: 2, y: 3, z: .5 } }];
  const [flat] = worldBoxes(local, 10, 1, 20, 0);
  assert.deepEqual([flat.min.x, flat.max.x, flat.min.z, flat.max.z, flat.min.y, flat.max.y], [8, 12, 19.5, 20.5, 1, 4]);
  const [turned] = worldBoxes(local, 10, 1, 20, Math.PI / 2);
  assert.ok(Math.abs(turned.min.x - 9.5) < 1e-9 && Math.abs(turned.max.z - 22) < 1e-9);
});

test('walls stop the officer, and an officer inside a footprint can always walk out', () => {
  const wall = [{ min: { x: -2, y: 0, z: 4 }, max: { x: 2, y: 3, z: 5 } }];
  const into = clipSegment(wall, { x: 0, y: 0, z: 3 }, { x: 0, y: 0, z: 4.5 }, officer);
  assert.ok(into < .5 && into > .3, `clip fraction ${into}`);
  assert.equal(clipSegment(wall, { x: 0, y: 0, z: 4.5 }, { x: 0, y: 0, z: 2 }, officer), 1, 'escaping from inside');
  assert.equal(clipSegment(wall, { x: 5, y: 0, z: 3 }, { x: 5, y: 0, z: 6 }, officer), 1, 'passing beside');
  assert.equal(clipSegment(wall, { x: 0, y: 3.2, z: 3 }, { x: 0, y: 3.2, z: 6 }, officer), 1, 'jumping over the roof line');
});

test('biome bands mirror the runtime areas of operation', () => {
  assert.deepEqual([-80, -40, 0, 40, 80].map(x => biomeAt(x)), ['forest', 'desert', 'highlands', 'arctic', 'wetlands']);
  assert.equal(biomeAt(-500), 'forest');
  assert.equal(biomeAt(500), 'wetlands');
});

test('every construction type has an exported Blender model with LODs and the kit version', async () => {
  const { BUILDING_MODEL_TYPES } = await import('../src/game/construction/BuildingModels.js').catch(() => ({}));
  const zek = ['zek_clinic', 'zek_watershed', 'zek_beacon', 'zek_grove', 'zek_habitat', 'zek_archive', 'zek_market', 'zek_watch', 'zek_transit'];
  const roster = [...HUMAN_BUILDING_TYPES, ...zek];
  assert.equal(roster.length, 26);
  if (BUILDING_MODEL_TYPES) assert.deepEqual([...BUILDING_MODEL_TYPES].sort(), [...roster].sort());
  for (const type of roster) {
    const file = new URL(`../assets/models/buildings/${type}.glb`, import.meta.url);
    const bytes = await readFile(file);
    assert.equal(bytes.toString('ascii', 0, 4), 'glTF', type);
    const jsonLength = bytes.readUInt32LE(12), json = JSON.parse(bytes.toString('utf8', 20, 20 + jsonLength));
    const names = json.nodes.map(n => n.name);
    assert.ok(names.includes(`${type}_LOD0`) && names.includes(`${type}_LOD1`), `${type} LODs`);
    const root = json.nodes.find(n => n.name === `ZK_${type}`);
    assert.equal(root?.extras?.zk_type, type);
    assert.match(String(root?.extras?.zk_kit), /^zge27-/);
    assert.ok((await stat(file)).size < 600_000, `${type} stays under 600 KB`);
    if (!WATER_BUILDING_TYPES.has(type) && type !== 'bridge') assert.ok(names.some(n => /_COL_\d+$/.test(n)), `${type} collider`);
  }
});
