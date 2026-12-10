import { readOfficerMovement } from './OfficerMovementInput.js';

// Three.js camera right is forward crossed with world up.
export function shoulderMovement(controls, yaw, gamepad) {
  const {right, forward, sprint} = readOfficerMovement(controls, gamepad);
  const sin = Math.sin(yaw), cos = Math.cos(yaw);
  return { x: forward * sin - right * cos, z: forward * cos + right * sin, sprint };
}
