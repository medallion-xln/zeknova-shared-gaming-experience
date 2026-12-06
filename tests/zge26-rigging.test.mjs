import assert from 'node:assert/strict';
import test from 'node:test';
import { AnimationClip, Bone, Group, NumberKeyframeTrack, QuaternionKeyframeTrack, Vector3, VectorKeyframeTrack } from '../assets/vendor/three.module.min.js';
import { createCharacterMotion } from '../src/game/animation/CharacterMotion.js';
import { rotationClip } from '../src/game/animation/MotionClips.js';
import { createOfficerGrounding } from '../src/game/animation/OfficerGrounding.js';
import { serephinaClips, SEREPHINA_PHASE_CUES } from '../src/game/animation/SerephinaClips.js';
import { bindEncounterPresentation } from '../src/game/animation/EncounterPresentation.js';

function model() {
  const actor = new Group(), root = new Group(), pivot = new Group();
  pivot.name = 'Pivot';
  actor.position.set(4, 2, 10);
  actor.add(root); root.add(pivot);
  const clip = (name, value) => new AnimationClip(name, 1,
    [new NumberKeyframeTrack('Pivot.position[x]', [0, 1], [value, value])]);
  const clips = ['idle', 'phase2', 'attack', 'defeat'].map((name, i) => clip(name, i));
  return { actor, root, pivot, clips };
}

test('interruptions preserve normalized weights and restore the latest accepted stance', () => {
  const rig = model(), calls = [];
  const motion = createCharacterMotion(rig.root, rig.clips, { onMarker: marker => calls.push(marker.name) });
  motion.setBase('idle');
  motion.update(0);
  assert.equal(rig.pivot.position.x, 0);
  motion.playCue('attack', { markers: [{ name: 'cue', at: .05 }] });
  motion.update(.06);
  assert.equal(calls.length, 1);
  assert(rig.pivot.position.x > 0 && rig.pivot.position.x < 2);
  motion.setBase('phase2');
  motion.playCue('attack');
  motion.update(.3);
  assert.deepEqual(motion.state.weights, [['attack', 1]]);
  motion.update(.8);
  motion.update(.15);
  assert.deepEqual(motion.state.weights, [['phase2', 1]]);
  assert.equal(motion.state.cue, null);
  assert.deepEqual(rig.actor.position.toArray(), [4, 2, 10]);
  motion.dispose();
  motion.dispose();
  assert.deepEqual(motion.state.weights, []);
});

test('defeat rejects subsequent attack cues until explicit recovery', () => {
  const rig = model();
  const motion = createCharacterMotion(rig.root, rig.clips, { fadeSeconds: 0 });
  motion.setBase('idle');
  assert.equal(motion.playCue('defeat', { terminal: true }), true);
  motion.update(1.4);
  assert.equal(motion.playCue('attack'), false);
  assert.equal(motion.state.active, 'defeat');
  motion.reset();
  motion.update(0);
  assert.equal(motion.state.active, 'idle');
  assert.equal(motion.state.defeated, false);
});

test('repeated warnings leave an active cast at its current phase', () => {
  const { root, clips } = model();
  const motion = createCharacterMotion(root, clips);
  motion.setBase('idle');
  motion.playCue('attack');
  motion.update(.4);
  assert.equal(motion.playCue('attack', { restart: false }), false);
  assert.equal(motion.state.phase, .4);
  motion.update(.7);
  assert.equal(motion.playCue('attack', { restart: false }), true);
  motion.dispose();
});

test('Serephina phases keep the staff pose and vary the free arm', () => {
  const identity = [0, 0, 0, 1];
  const resonance = new AnimationClip('Resonance', 1, ['ArmL', 'Staff'].map(name =>
    new QuaternionKeyframeTrack(name + '.quaternion', [0, .5, 1], [...identity, ...identity, ...identity])));
  const [first, second, third] = serephinaClips([resonance]);
  assert.deepEqual([first.name, second.name, third.name], SEREPHINA_PHASE_CUES);
  assert.equal(first.duration, 1);
  assert(second.duration < first.duration && third.duration > first.duration);
  assert(second.tracks[0].values[4] < 0 && third.tracks[0].values[4] > 0);
  for (const clip of [second, third]) {
    assert.deepEqual(clip.tracks[1].values, first.tracks[1].values);
    for (const index of [0, 8]) {
      const boundary = clip.tracks[0].values.slice(index, index + 4);
      assert(boundary.every((value, component) => Math.abs(value - identity[component]) < 1e-6));
    }
  }
});

test('guardian transitions release withdrawn actors without disposing the surviving patrol', () => {
  const scene = new Group();
  const create = () => {
    const root = new Group(), part = new Group(), disposal = { model: 0, geometry: 0 };
    part.geometry = { dispose: () => disposal.geometry++ };
    root.add(part);
    root.userData.fallbackParts = [part, part];
    root.userData.hqModel = { dispose: () => disposal.model++ };
    scene.add(root);
    return { root, disposal };
  };
  const patrol = create(), nearby = create(), guardian = create();
  const game = { enemies: [patrol.root, nearby.root] };
  game.bossManager = {
    startEncounter() {
      patrol.root.removeFromParent();
      game.enemies = [nearby.root, guardian.root];
      this.boss = guardian.root;
      this.active = true;
      return true;
    },
    cleanup() {
      this.boss?.removeFromParent();
      game.enemies = [nearby.root];
      this.boss = null;
      this.active = false;
    },
  };
  bindEncounterPresentation(game);
  assert.equal(game.bossManager.startEncounter(), true);
  assert.deepEqual(patrol.disposal, { model: 1, geometry: 1 });
  game.bossManager.cleanup();
  game.bossManager.cleanup();
  assert.deepEqual(guardian.disposal, { model: 1, geometry: 1 });
  assert.deepEqual(nearby.disposal, { model: 0, geometry: 0 });
});

test('clip registry and marker failures are explicit', () => {
  const { root, clips } = model();
  assert.throws(() => createCharacterMotion(root, [clips[0], clips[0]]), /Invalid or duplicate/);
  const motion = createCharacterMotion(root, clips);
  assert.throws(() => motion.setBase('missing'), /Missing character clip/);
  motion.setBase('idle');
  assert.throws(() => motion.playCue('attack', { markers: [{ at: 2 }] }), /outside/);
  motion.dispose();
});

test('locomotion changes preserve cycle phase and stationary fades still settle', () => {
  const { root, clips } = model();
  const motion = createCharacterMotion(root, clips, { fadeSeconds: .16 });
  motion.setBase('phase2');
  motion.update(.4);
  motion.setBase('attack', { preservePhase: true });
  assert.equal(motion.state.phase, .4);
  motion.update(.08);
  assert.equal(motion.state.weights.reduce((sum, [, weight]) => sum + weight, 0), 1);
  motion.setBase('idle', { phase: .52 });
  motion.update(.2, { advancePlayback: false });
  assert.equal(motion.state.phase, .52);
  assert.deepEqual(motion.state.weights, [['idle', 1]]);
  motion.dispose();
});

test('cross-file rotation clips keep the target bind translations and normalize a detached copy', () => {
  const source = new AnimationClip('run', 1, [
    new QuaternionKeyframeTrack('Hips.quaternion', [0, 1], [0, 0, 0, 1.5, 0, 2, 0, 0]),
    new VectorKeyframeTrack('Hips.position', [0, 1], [0, 0, 0, 3, 0, 0]),
    new VectorKeyframeTrack('Hips.scale', [0, 1], [1, 1, 1, 3, 3, 3]),
  ]);
  const clip = rotationClip(source);
  assert.deepEqual(clip.tracks.map(track => track.name), ['Hips.quaternion']);
  assert.deepEqual([...clip.tracks[0].values], [0, 0, 0, 1, 0, 1, 0, 0]);
  assert.equal(source.tracks[0].values[3], 1.5);
  assert.equal(source.tracks.length, 3);
});

function skeleton() {
  const root = new Group();
  function add(parent, name, x, y, z) {
    const bone = new Bone();
    bone.name = name;
    bone.position.set(x, y, z);
    parent.add(bone);
    return bone;
  }
  const pelvis = add(root, 'Hips', 0, .96, 0);
  for (const side of ['Left', 'Right']) {
    const thigh = add(pelvis, side + 'UpLeg', side === 'Left' ? -.13 : .13, 0, 0);
    const shin = add(thigh, side + 'Leg', 0, -.42, .12);
    const foot = add(shin, side + 'Foot', 0, -.34, -.11);
    add(foot, side + 'ToeBase', 0, -.05, .13);
  }
  const rest = new Map();
  root.traverse(node => { if (node.isBone) rest.set(node, [node.position.clone(), node.quaternion.clone()]); });
  return {
    root, restore() { for (const [node, [pos, rot]] of rest) { node.position.copy(pos); node.quaternion.copy(rot); } },
    pose: { setPosition(bone, position) { bone.position.copy(position); },
      setRotation(bone, rotation, weight) { bone.quaternion.slerp(rotation, weight); } },
  };
}

test('ground IK lowers contact error without moving the actor and resets in the air', () => {
  const rig = skeleton();
  const grounding = createOfficerGrounding(rig.root, rig.pose);
  const frame = { dt: 1 / 60, actorPosition: rig.root.position, forward: new Vector3(0, 0, 1),
    sampleGround: x => x * .12, moving: false, grounded: true };
  let report;
  for (let i = 0; i < 35; i++) {
    rig.restore();
    report = grounding.update(frame);
  }
  assert.equal(report.length, 2);
  assert(report.every(foot => foot.planted && foot.correctedError < foot.baseError));
  assert.deepEqual(rig.root.position.toArray(), [0, 0, 0]);
  rig.restore();
  assert.deepEqual(grounding.update({ ...frame, grounded: false }), []);
  assert(grounding.update({ ...frame, sampleGround: () => NaN }).every(foot => !foot.planted));
  assert.equal(createOfficerGrounding(new Group(), rig.pose), null);
});
