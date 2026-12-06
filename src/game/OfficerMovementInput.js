import { canSprint } from './OfficerScale.js';

const STICK_DEAD_ZONE = .2;

// Standard gamepad axes 0/1 form the left stick. Rescaling outside the radial
// dead zone preserves slow walking without turning stick noise into movement.
export function readOfficerMovement(controls, gamepad) {
  let right = Number(controls.right) - Number(controls.left);
  let forward = Number(controls.forward) - Number(controls.backward);
  let sprint = canSprint(controls);
  if (!right && !forward && gamepad) {
    const [x, y] = gamepad.axes;
    const length = Math.hypot(x, y);
    if (Number.isFinite(length) && length > STICK_DEAD_ZONE) {
      const scale = (Math.min(1, length) - STICK_DEAD_ZONE) / ((1 - STICK_DEAD_ZONE) * length);
      right = x * scale;
      forward = -y * scale;
      sprint ||= gamepad.buttons[10]?.pressed;
    }
  }
  const divisor = Math.max(1, Math.hypot(right, forward));
  return {right: right / divisor, forward: forward / divisor, sprint: Boolean(sprint && forward >= 0)};
}

export function activeOfficerGamepad() {
  let pads;
  try { pads = globalThis.navigator?.getGamepads?.(); } catch { return null; }
  if (!pads) return null;
  for (const pad of pads) {
    if (!pad?.connected || pad.mapping !== 'standard') continue;
    if (!document.hasFocus() || document.hidden || document.documentElement.hasAttribute('data-game-input-modal')
      || document.activeElement?.matches('input,textarea,select,[contenteditable="true"]')) return null;
    if (Math.hypot(pad.axes[0], pad.axes[1]) > STICK_DEAD_ZONE) return pad;
  }
  return null;
}
