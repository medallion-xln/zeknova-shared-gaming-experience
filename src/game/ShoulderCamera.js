import { Vector3 } from '../../assets/vendor/three.module.min.js';
import { OFFICER_HEIGHT } from './OfficerScale.js';

const ease = (delta, rate) => 1 - Math.exp(-delta * rate);

/** Render-only rig. The caller owns input, actor orientation and combat state. */
export function createShoulderCamera(camera, { heightAt, obstructed, clipSolid = () => 1 }) {
  const anchor = new Vector3(), eye = new Vector3(), sample = new Vector3();
  const forward = new Vector3(), right = new Vector3(), look = new Vector3(), tight = new Vector3();
  let pivotY, length, boom, shift;

  function sweep(to) {
    let clear = clipSolid(anchor, to);
    for (let i = 1; i <= 12; i++) {
      const ratio = i / 12;
      sample.copy(anchor).lerp(to, ratio);
      const floor = heightAt(sample.x, sample.z);
      if (sample.y < floor + .28 || (i > 2 && obstructed(sample.x, sample.y, sample.z, floor))) {
        clear = Math.min(clear, Math.max(.13, ratio - .095));
        break;
      }
    }
    return clear;
  }

  return {
    reset() { pivotY = length = boom = shift = undefined; },
    update(delta, position, { yaw, pitch = .16, distance = 4.3, aiming = false, reducedMotion = false }) {
      pivotY ??= position.y;
      pivotY += (position.y - pivotY) * ease(delta, reducedMotion ? 8 : 11);
      anchor.set(position.x, pivotY + OFFICER_HEIGHT * .79, position.z);
      forward.set(Math.sin(yaw) * Math.cos(pitch), -Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch));
      right.set(-Math.cos(yaw), 0, Math.sin(yaw));
      const desiredBoom = aiming ? Math.min(3.05, distance) : distance;
      const desiredShift = aiming ? .68 : .91;
      boom ??= desiredBoom;
      shift ??= desiredShift;
      boom += (desiredBoom - boom) * ease(delta, 11);
      shift += (desiredShift - shift) * ease(delta, 11);
      eye.copy(anchor).addScaledVector(forward, -boom).addScaledVector(right, shift);

      const goal = boom * sweep(eye);
      length ??= goal;
      length = Math.min(goal, length + (goal - length) * ease(delta, 7));
      const fraction = length / boom;
      eye.lerp(anchor, 1 - fraction);
      let shoulderOffset = shift * fraction, viewLength = length;
      // When the wall is immediately behind the officer, retain a usable
      // lateral shoulder position instead of moving the eye into the rig.
      const tightWeight = Math.max(0, Math.min(1, (1.25-length) / .95));
      if(tightWeight>0){
        const sideDistance = shoulderOffset + (shift-shoulderOffset)*tightWeight;
        for(const side of [1,-1]){
          tight.copy(anchor).addScaledVector(forward,-length).addScaledVector(right,side*sideDistance);
          const available=sweep(tight),lateral=side*sideDistance*available;
          if(Math.abs(lateral)<=Math.abs(shoulderOffset))continue;
          eye.copy(anchor).lerp(tight,available);
          shoulderOffset=lateral;viewLength=length*available;
          if(available>.92)break;
        }
      }
      const floor = heightAt(eye.x, eye.z);
      eye.y = Math.max(eye.y, floor + .29);
      camera.position.copy(eye);
      // Keep the reticle direction parallel to the aim ray and leave the
      // officer on one side of frame at every shoulder zoom.
      look.copy(eye).addScaledVector(forward, 16);
      camera.lookAt(look);
      return { length:viewLength, follow: boom, shoulderOffset, clearance: eye.y - floor, yaw, pitch, aim: aiming };
    },
  };
}
