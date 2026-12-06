// Presentation-only rotation curves, in seconds and radians. Each curve
// resolves back to the native pose so re-entry can start from a neutral offset.
const settle = [
  [0, 0], [.066, 1], [.16, .48], [.27, 0],
];
const landing = [
  [0, 0], [.042, 1], [.106, .68], [.22, 0],
];
const recovery = [
  [0, .42], [.095, 1], [.22, .53], [.36, 0],
];

export const WEAPON_RECOIL = Object.freeze({
  pulse: { seconds: .15, spine: .047, travel: .56 },
  rifle: { seconds: .19, spine: .069, travel: .82 },
  minigun: { seconds: .12, spine: .045, travel: .42 },
  rocket: { seconds: .31, spine: .13, travel: 1.42 },
});

function envelope(keys, elapsed) {
  if (elapsed < 0 || elapsed >= keys.at(-1)[0]) return 0;
  const next = keys.findIndex(key => key[0] > elapsed);
  const [start, low] = keys[next - 1], [end, high] = keys[next];
  const t = (elapsed - start) / (end - start);
  return low + (high - low) * t * t * (3 - 2 * t);
}

export function applyOfficerAccents(pose, { stoppedAgo, landingAgo, recoveryAgo, air, turn = 0 }) {
  const halt = envelope(settle, stoppedAgo);
  const touch = envelope(landing, landingAgo);
  const rise = envelope(recovery, recoveryAgo);
  if (halt + touch + rise + air + Math.abs(turn) < .001) return;
  pose.rotate('Spine', .09 * halt + .13 * touch + .18 * rise + .12 * air, -.058 * turn, .026 * turn);
  for (const [side, sign] of [['Left', 1], ['Right', -1]]) {
    pose.rotate(side + 'UpLeg', -.11 * halt - .23 * touch - (.46 + sign * .08) * air, -.055 * turn, sign * .036 * touch);
    pose.rotate(side + 'Leg', .22 * halt + .43 * touch + .17 * rise + (.80 + sign * .12) * air);
  }
}
