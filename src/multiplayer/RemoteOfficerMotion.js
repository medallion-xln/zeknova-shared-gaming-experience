import { contactProbe } from '../game/audio/AnimatedFootContacts.js';
import { Box3, Group, Vector3 } from '../../assets/vendor/three.module.min.js';
import { clone } from '../../assets/vendor/SkeletonUtils.js';
import { getThreeAssetService } from '../../packages/assets/src/threeAssetService.js';
import { createCharacterMotion } from '../game/animation/CharacterMotion.js';
import { rotationClip } from '../game/animation/MotionClips.js';
import { OFFICER_HEIGHT, OFFICER_WALK_SPEED } from '../game/OfficerScale.js';

/** Interprets accepted replica state. The caller owns the network actor's position. */
/** walkSpeed is the authority layout's normal speed; stride and sprint state are relative to it. */
export function createRemoteOfficerMotion(anchor, capsule, { walkSpeed = OFFICER_WALK_SPEED, onFootfall } = {}) {
  const tilt = new Group();
  const skeletons = new Set();
  let contacts, lease, motion, disposed = false, shotRemaining = 0, shotYaw = 0, state = 'idle';
  // The server publishes a player's velocity only when its inputs arrive. If that player
  // drops off the network the last velocity persists, so motion is also gated on the
  // replicated position actually changing.
  let lastX = null, lastZ = null, stillFor = 0;

  function releaseRig() {
    motion?.dispose();
    motion = contacts = null;
    tilt.removeFromParent();
    for (const skeleton of skeletons) skeleton.dispose();
    skeletons.clear();
    lease?.release();
    lease = null;
  }

  async function load() {
    try {
      const acquired = await getThreeAssetService().service.acquire('assets/models/ensign-engineer.glb', {
        type: 'gltf', owner: 'authority-remote-officer', retries: 0,
      });
      if (disposed) { acquired.release(); return; }
      lease = acquired;
      const model = clone(acquired.value.scene);
      model.traverse(node => {
        if (!node.isSkinnedMesh) return;
        skeletons.add(node.skeleton);
        node.frustumCulled = false;
      });
      const walk = rotationClip(acquired.value.animations[0]);
      if (!skeletons.size || !walk?.tracks.length) throw new Error('Officer rig or locomotion is missing');
      walk.name = 'walk';
      const idle = walk.clone();
      idle.name = 'idle';
      motion = createCharacterMotion(model, [idle, walk], { fadeSeconds: .15 });
      motion.setBase('idle', { phase: .52 });
      motion.update(0);
      model.updateMatrixWorld(true);
      const bounds = new Box3().setFromObject(model, true);
      const height = bounds.max.y - bounds.min.y;
      if (!Number.isFinite(height) || height <= 0) throw new Error('Officer rig bounds are invalid');
      const center = bounds.getCenter(new Vector3());
      const normalization = new Group();
      normalization.scale.setScalar(OFFICER_HEIGHT / height);
      model.position.add(new Vector3(-center.x, -bounds.min.y, -center.z));
      normalization.add(model);
      tilt.add(normalization);
      anchor.add(tilt);
      contacts=onFootfall && contactProbe(model);
      capsule.visible = false;
    } catch { releaseRig(); }
  }
  void load();

  return {
    acceptedShot(x, z) {
      if (!(Math.hypot(x, z) > .01)) return;
      shotYaw = Math.atan2(x, z);
      shotRemaining = .18;
    },
    update(dt, player) {
      const down = player.hp === 0;
      const x = Number(player.x ?? 0), z = Number(player.z ?? 0);
      stillFor = lastX !== null && Math.hypot(x - lastX, z - lastZ) < 1e-4 ? stillFor + dt : 0;
      lastX = x; lastZ = z;
      const stale = stillFor > .35;
      const speed = stale ? 0 : Math.hypot(player.vx ?? 0, player.vz ?? 0);
      const moving = !down && speed > .12;
      shotRemaining = down ? 0 : Math.max(0, shotRemaining - dt);
      const firing = shotRemaining > 0;
      const yaw = firing ? shotYaw : moving ? Math.atan2(player.vx, player.vz) : anchor.rotation.y;
      const weight = 1 - Math.exp(-dt * 13);
      const turn = yaw - anchor.rotation.y;
      anchor.rotation.y += Math.atan2(Math.sin(turn), Math.cos(turn)) * weight;
      capsule.scale.y = down ? .35 : 1;
      tilt.rotation.z += ((down ? -1.46 : 0) - tilt.rotation.z) * weight;
      tilt.rotation.x = firing ? -.15 * Math.sin(Math.PI * shotRemaining / .18) : 0;
      motion?.setBase(moving ? 'walk' : 'idle', { phase: .52 });
      // Match stride to accepted replica speed so a sprinting teammate does not slide.
      motion?.update(dt, { advancePlayback: moving, playbackRate: Math.max(.28, Math.min(1.65, speed / walkSpeed)) });
      if(contacts?.(moving))onFootfall(anchor.position,speed>walkSpeed*1.2);
      state = down ? 'down' : firing ? 'fire' : moving ? (speed > walkSpeed * 1.2 ? 'sprint' : 'walk') : 'idle';
    },
    get status() { return { rigged: Boolean(motion), state, cycle: motion?.state.phase ?? null, staleVelocity: stillFor > .35 }; },
    dispose() { disposed = true; releaseRig(); },
  };
}
