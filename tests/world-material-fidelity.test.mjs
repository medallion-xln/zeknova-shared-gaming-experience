import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {BoxGeometry, Group, Mesh, MeshStandardMaterial, Scene, Texture} from '../assets/vendor/three.module.min.js';
import {PlanetEcology} from '../src/world/PlanetEcology.js';
import {lightScannedMaterial} from '../src/game/CharacterMaterials.js';
import {VisualThemeManager} from '../src/game/VisualThemeManager.js';

test('shipping environment LODs retain the UVs used by runtime materials', async () => {
  const bytes = await readFile(new URL('../assets/models/environment/zek-world/planet-kit.glb',import.meta.url));
  const document = JSON.parse(bytes.subarray(20,20+bytes.readUInt32LE(12)));
  for (const mesh of document.meshes) {
    for (const primitive of mesh.primitives) {
      assert.ok(Number.isInteger(primitive.attributes.TEXCOORD_0), mesh.name);
    }
  }
});

test('returning to the default theme restores authored metal and fabric finishes', () => {
  const scene = new Scene();
  const finishes = [[.28,.87],[.91,0]].map(([roughness,metalness]) => {
    const mesh = new Mesh(undefined,new MeshStandardMaterial({roughness,metalness}));
    scene.add(mesh);
    return mesh;
  });
  const manager = new VisualThemeManager({scene}).init();
  try {
    manager.setTheme('cinematic');
    manager.setTheme('zeknova');
    assert.deepEqual(finishes.map(({material:m})=>[m.roughness,m.metalness]),[[.28,.87],[.91,0]]);
  } finally {
    manager.reset();
    for(const mesh of finishes){mesh.material.dispose();mesh.geometry.dispose();}
  }
});

test('only scanned rigs with the same color and emission atlas receive scene lighting', () => {
  const atlas = new Texture();
  const inlays = new Texture();
  const suit = new MeshStandardMaterial({ name:'Material_1', map:atlas, emissiveMap:atlas, metalness:1 });
  const visor = new MeshStandardMaterial({ name:'Material_1', map:atlas, emissiveMap:inlays, metalness:1 });
  lightScannedMaterial(suit);
  lightScannedMaterial(visor);
  assert.deepEqual([suit.metalness,suit.roughness,suit.emissiveIntensity],[.16,.58,.08]);
  assert.deepEqual([visor.metalness,visor.emissiveIntensity],[1,1]);
  suit.dispose();
  visor.dispose();
  atlas.dispose();
  inlays.dispose();
});

test('late ammunition drops get their case finish once and keep the original pickup', () => {
  const ecology = Object.create(PlanetEcology.prototype);
  const terrain = {powerUpNodes:[]};
  Object.assign(ecology,{game:{terrain},sites:new Map(),finishedDrops:0,surfaceAssignments:[],
    propMaterials:new Map(),fieldCase:new Texture(),grain:new Texture(),micro:new Texture()});
  ecology.refreshSuppression();
  const pickup = new Group();
  pickup.userData.ammoLabel = 'RIFLE SLUGS';
  const original = new MeshStandardMaterial();
  const caseMesh = new Mesh(new BoxGeometry(1.15,.72,.88), original);
  pickup.add(caseMesh);
  terrain.powerUpNodes.push(pickup);
  ecology.refreshSuppression();
  ecology.refreshSuppression();
  assert.equal(terrain.powerUpNodes[0], pickup);
  assert.equal(ecology.surfaceAssignments.length, 1);
  assert.equal(caseMesh.material.map, ecology.fieldCase);
  assert.equal(original.map, null);
  for (const asset of [caseMesh.geometry, caseMesh.material, original, ecology.fieldCase, ecology.grain, ecology.micro]) asset.dispose();
});
