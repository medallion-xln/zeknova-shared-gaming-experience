import { OFFICER_HEIGHT, OFFICER_RADIUS } from './OfficerScale.js';

function entryTime(from, to, box, padding) {
  let enter = 0, leave = 1;
  for (const axis of ['x', 'y', 'z']) {
    const lo = box.min[axis] - padding.min[axis];
    const hi = box.max[axis] + padding.max[axis];
    const travel = to[axis] - from[axis];
    if (Math.abs(travel) < 1e-8) {
      if (from[axis] <= lo || from[axis] >= hi) return 1;
      continue;
    }
    const a = (lo - from[axis]) / travel, b = (hi - from[axis]) / travel;
    enter = Math.max(enter, Math.min(a, b));
    leave = Math.min(leave, Math.max(a, b));
    if (enter >= leave) return 1;
  }
  return enter;
}

const cameraRadius = .20;
const cameraPadding = {
  min: { x: cameraRadius, y: cameraRadius, z: cameraRadius },
  max: { x: cameraRadius, y: cameraRadius, z: cameraRadius },
};
const characterPadding = {
  min: { x: OFFICER_RADIUS, y: OFFICER_HEIGHT - .016, z: OFFICER_RADIUS },
  max: { x: OFFICER_RADIUS, y: 0, z: OFFICER_RADIUS },
};

/** Static collision proxies expressed in the same metered world space. */
export function createInteriorCollision(boxes) {
  function collisionTime(from, to, padding) {
    let time = 1;
    for (const box of boxes) time = Math.min(time, entryTime(from, to, box, padding));
    return time;
  }
  return {
    clipCamera(from, to) {
      const time = collisionTime(from, to, cameraPadding);
      return time < 1 ? Math.max(0, time - .008) : time;
    },
    clipOfficer(from, to) {
      const time = collisionTime(from, to, characterPadding);
      return time < 1 ? Math.max(0, time - .008) : time;
    },
  };
}
