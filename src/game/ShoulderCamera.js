import { Vector3 } from '../../assets/vendor/three.module.min.js';
import { OFFICER_HEIGHT } from './OfficerScale.js';

export const DEFAULT_FOLLOW_DISTANCE = 4.8;
export const DEFAULT_SHOULDER_PITCH = -8 * Math.PI / 180;

// The ground is an indexed PlaneGeometry rotated into XZ. Its rendered
// triangles can cross above the bilinear height field used by walking AI.
export function cameraTerrainHeight(terrain, x, z) {
  const geometry = terrain.mesh?.geometry;
  if (geometry?.type !== 'PlaneGeometry') return terrain.heightAt(x, z);
  const {width, height, widthSegments: cols, heightSegments: rows} = geometry.parameters;
  const vertices = geometry.attributes.position;
  const u = Math.min(cols, Math.max(0, (x / width + .5) * cols));
  const v = Math.min(rows, Math.max(0, (z / height + .5) * rows));
  const i = Math.min(cols - 1, Math.floor(u)), j = Math.min(rows - 1, Math.floor(v));
  const dx = u - i, dz = v - j, a = j * (cols + 1) + i;
  const rightY = vertices.getY(a + 1), bottomY = vertices.getY(a + cols + 1);
  if (dx + dz <= 1) {
    const topY = vertices.getY(a);
    return topY + dx * (rightY - topY) + dz * (bottomY - topY);
  }
  const farY = vertices.getY(a + cols + 2);
  return farY + (1 - dx) * (bottomY - farY) + (1 - dz) * (rightY - farY);
}

const ease = (delta, rate) => 1 - Math.exp(-delta * rate);

/** Render-only rig. The caller owns input, actor orientation and combat state. */
export function createShoulderCamera(camera, { heightAt, obstructed, clipSolid = () => 1 }) {
  const anchor = new Vector3(), eye = new Vector3(), sample = new Vector3();
  const forward = new Vector3(), right = new Vector3(), look = new Vector3(), tight = new Vector3();
  const up = new Vector3(), lensCenter = new Vector3();
  let pivotY, length, boom, shift;

  function sweep(to) {
    let clear = clipSolid(anchor, to);
    const steps = Math.max(1, Math.ceil(anchor.distanceTo(to) / .24));
    for (let i = 1; i <= steps; i++) {
      const ratio = i / steps;
      sample.copy(anchor).lerp(to, ratio);
      const floor = heightAt(sample.x, sample.z);
      if (sample.y < floor + .28 || (ratio > 1/6 && obstructed(sample.x, sample.y, sample.z, floor))) {
        clear = Math.min(clear, (i - 1) / steps);
        break;
      }
    }
    return clear;
  }

  return {
    reset() { pivotY = length = boom = shift = undefined; },
    update(delta, position, { yaw, pitch = DEFAULT_SHOULDER_PITCH, distance = DEFAULT_FOLLOW_DISTANCE, aiming = false, reducedMotion = false }) {
      pivotY ??= position.y;
      pivotY += (position.y - pivotY) * ease(delta, reducedMotion ? 8 : 11);
      anchor.set(position.x, Math.max(pivotY, heightAt(position.x, position.z)) + OFFICER_HEIGHT * .79, position.z);
      forward.set(Math.sin(yaw) * Math.cos(pitch), -Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch));
      right.set(-Math.cos(yaw), 0, Math.sin(yaw));
      const desiredBoom = aiming ? Math.min(3.35, distance) : distance;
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
      // On a steep bank the downhill edge of the lens can enter the ground
      // even when the eye is clear. Check the actual near-plane footprint.
      up.crossVectors(right, forward);
      const halfHeight = camera.near / camera.projectionMatrix.elements[5];
      const halfWidth = camera.near / camera.projectionMatrix.elements[0];
      lensCenter.copy(eye).addScaledVector(forward, camera.near);
      let lift = Math.max(0, floor + .29 - eye.y);
      for (let x = -1; x <= 1; x++) {
        for (let y = -1; y <= 1; y++) {
          sample.copy(lensCenter).addScaledVector(right, x * halfWidth).addScaledVector(up, y * halfHeight);
          lift = Math.max(lift, heightAt(sample.x, sample.z) + .12 - sample.y);
        }
      }
      eye.y += lift;
      camera.position.copy(eye);
      // Keep the reticle direction parallel to the aim ray and leave the
      // officer on one side of frame at every shoulder zoom.
      look.copy(eye).addScaledVector(forward, 16);
      camera.lookAt(look);
      return { length:viewLength, follow: boom, shoulderOffset, clearance: eye.y - floor, yaw, pitch, aim: aiming };
    },
  };
}
