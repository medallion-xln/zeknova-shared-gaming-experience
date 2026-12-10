export const OFFICER_HEIGHT = 1.82;
export const OFFICER_RADIUS = .34;
export const OFFICER_WALK_SPEED = 4.25;
export const OFFICER_SPRINT_RATIO = 1.55;

export function updateOfficerStamina(stamina, dt, moving, sprinting) {
  const rate = moving ? (sprinting ? -6 : 10) : 14;
  return Math.max(0, Math.min(100, stamina + dt * rate));
}
export const OFFICER_MUZZLE_HEIGHT = 1.27;
export const OFFICER_GRAVITY = 17;
export const OFFICER_JUMP_SPEED = 5.15;

/**
 * Sprint applies to forward and sideways input. Backpedalling never sprints:
 * the walk clip reversed at sprint speed reads as sliding, so Shift+S keeps
 * normal backward speed (and does not spend stamina).
 */
export function canSprint(controls) {
  return Boolean(controls?.sprint) && !(controls.backward && !controls.forward);
}
