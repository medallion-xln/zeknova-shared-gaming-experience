import test from 'node:test';
import assert from 'node:assert/strict';
import { Bone, Group, PerspectiveCamera, PlaneGeometry, Vector3 } from '../assets/vendor/three.module.min.js';
import { createOfficerWeaponIK, solveElbow } from '../src/game/OfficerWeaponIK.js';
import { createInteriorCollision } from '../src/game/InteriorCollision.js';
import { cameraTerrainHeight, createShoulderCamera } from '../src/game/ShoulderCamera.js';

const v = (x, y, z) => new Vector3(x, y, z);
const approx = (actual, expected, tolerance = 1e-4) => assert.ok(Math.abs(actual - expected) < tolerance, `${actual} around ${expected}`);

test('two-bone solve reaches an off-axis target without changing segment lengths', () => {
  const shoulder = v(0, 0, 0);
  const target = v(.31, .21, .1);
  const { elbow, wrist } = solveElbow(shoulder, v(.3, 0, 0), v(.61, 0, 0), target, v(0, -1, 0));
  approx(wrist.distanceTo(target), 0);
  approx(elbow.distanceTo(shoulder), .3);
  approx(elbow.distanceTo(wrist), .31);
  assert.ok(elbow.y < target.y);
});

test('two-bone solver clamps unreachable points and handles a parallel pole', () => {
  const shoulder = v(0, 0, 0);
  const { elbow, wrist } = solveElbow(shoulder, v(0, .3, 0), v(0, .6, 0), v(0, 10, 0), v(0, 1, 0));
  approx(shoulder.distanceTo(wrist), .6);
  assert.ok(elbow.toArray().every(Number.isFinite));
  assert.equal(solveElbow(shoulder, shoulder, v(1,0,0), v(1,1,0), v(0,-1,0)), null);
});

test('shot alignment converges after the wrist moves an offset muzzle at close range', () => {
  const model = new Group();
  for (const [side, sign] of [['Right', 1], ['Left', -1]]) {
    let parent = model;
    for (const [part, x, y] of [['Arm', sign * .25, 1.4], ['ForeArm', sign * .32, 0], ['Hand', sign * .32, 0]]) {
      const bone = new Bone();
      bone.name = side + part;
      bone.position.set(x, y, 0);
      parent.add(bone);
      parent = bone;
    }
  }
  const mount = new Group();
  mount.name = 'weapon-voidsting';
  mount.rotation.z = Math.PI;
  model.getObjectByName('RightHand').add(mount);
  for (const [name, z] of [['ZGE barrel base', .05], ['ZGE muzzle', .8]]) {
    const marker = new Group();
    marker.name = name;
    marker.position.set(.25, .42, z);
    mount.add(marker);
  }
  const pose = { setRotation: (bone, rotation, weight) => bone.quaternion.slerp(rotation, weight) };
  const shot = createOfficerWeaponIK(model, pose).align('voidsting', v(.85, 1.6, 3.2), v(0, 0, 1), 1, 0, true);
  assert.equal(shot.gripBone, 'RightHand');
  assert.ok(shot.barrelErrorDegrees < .04, `barrel error ${shot.barrelErrorDegrees}°`);
  assert.ok(v(0, 1, 0).transformDirection(mount.matrixWorld).y > .90, 'sights stay above the grip');
});

test('interior bounds distinguish a traversable doorway from a jamb and ceiling', () => {
  const box = (a, b) => ({ min: v(...a), max: v(...b) });
  const interior = createInteriorCollision([
    box([-3,0,2],[-.57,2.20,2.3]),
    box([.57,0,2],[3,2.20,2.3]),
    box([-3,2.20,2.3],[3,2.45,4.5]),
  ]);
  assert.equal(interior.clipOfficer(v(0,0,0),v(0,0,3)),1);
  assert.ok(interior.clipOfficer(v(.5,0,0),v(.5,0,3))<.67);
  assert.ok(interior.clipOfficer(v(0,0,3),v(0,.78,3))<.53);
  assert.ok(interior.clipCamera(v(.85,1.5,3),v(.85,1.5,0))<.24);
});

test('shoulder boom contracts against an exact hit and returns smoothly after clearance', () => {
  let available = 1;
  const camera = new PerspectiveCamera(58, 1, .1, 100);
  const shoulder = createShoulderCamera(camera, {
    heightAt: () => 0, obstructed: () => false, clipSolid: () => available,
  });
  approx(shoulder.update(1/60, v(0,0,0), {yaw:0}).length,4.3);
  available = .31;
  const contracted = shoulder.update(1/60, v(0,0,0), {yaw:0});
  approx(contracted.length,4.3*.31);
  assert.ok(contracted.shoulderOffset > 0);
  available = 1;
  const next = shoulder.update(1/60,v(0,0,0),{yaw:0});
  assert.ok(next.length>contracted.length&&next.length<next.follow);
  for(let frame=0;frame<60;frame++)shoulder.update(1/60,v(0,0,0),{yaw:0});
  assert.ok(camera.position.toArray().every(Number.isFinite));
});

test('a wall behind the officer retains lateral shoulder clearance', () => {
  const camera = new PerspectiveCamera(58, 1, .1, 100);
  const solids = createInteriorCollision([{ min:v(-3,0,-1), max:v(3,3.5,-.36) }]);
  const shoulder = createShoulderCamera(camera, {
    heightAt: () => 0, obstructed: () => false, clipSolid: (from,to) => solids.clipCamera(from,to),
  });
  const blocked=shoulder.update(1/60,v(0,0,0),{yaw:0});
  assert.ok(blocked.length<.25);
  assert.ok(Math.abs(blocked.shoulderOffset)>.65);
  assert.ok(camera.position.z>-.18);
});

test('camera terrain samples use the two rendered triangles on a sloped cell', () => {
  const geometry = new PlaneGeometry(2, 2, 1, 1).rotateX(-Math.PI / 2);
  const vertices = geometry.attributes.position;
  [0, 4, 4, 0].forEach((height, index) => vertices.setY(index, height));
  const terrain = {mesh: {geometry}};
  approx(cameraTerrainHeight(terrain, -.5, -.5), 2);
  approx(cameraTerrainHeight(terrain, 0, 0), 4);
  approx(cameraTerrainHeight(terrain, .5, .5), 2);
  geometry.dispose();
});

test('upward shoulder view clears the near plane on a steep bank after climbing', () => {
  const camera = new PerspectiveCamera(58, 2, .2, 100);
  const heightAt = (x, z) => Math.max(0, -7 * x + z);
  const rig = createShoulderCamera(camera, {heightAt, obstructed: () => false});
  for (const x of [2, .8, .2, 0, -.5, -1]) {
    rig.update(1/60, v(x, heightAt(x, 0), 0), {yaw:0});
    camera.updateMatrixWorld();
    approx(camera.getWorldDirection(v()).y, Math.sin(8 * Math.PI / 180));
    for (const nx of [-1, 0, 1]) for (const ny of [-1, 0, 1]) {
      const point = v(nx, ny, -1).unproject(camera);
      assert.ok(point.y >= heightAt(point.x, point.z) + .119);
    }
  }
});
