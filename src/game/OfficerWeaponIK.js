import { gloveLandmarks } from './animation/OfficerGloves.js';
import { Quaternion, Vector3 } from '../../assets/vendor/three.module.min.js';

const epsilon = 1e-5;
const unitX = new Vector3(1, 0, 0);
const up = new Vector3(0, 1, 0);
const down = new Vector3(0, -1, 0);
const unitZ = new Vector3(0, 0, 1);

const silhouettes = {
  voidsting: { size: .84, reach: .46, drop: .23 },
  singularity: { size: .80, reach: .49, drop: .34 },
  thunderclaw: { size: .66, reach: .53, drop: .42 },
};

function fitGloves(root) {
  const landmarks = gloveLandmarks[root.name];
  if (!landmarks) return;
  const [palm, otherPalm] = landmarks.map(point => new Vector3(...point));
  const dominant = new Quaternion().setFromAxisAngle(unitZ, 1.36)
    .multiply(new Quaternion().setFromAxisAngle(up, -1.45));
  palm.addScaledVector(up.clone().applyQuaternion(dominant.clone().invert()), -4);
  const brace = new Quaternion().setFromAxisAngle(up, -.54)
    .multiply(new Quaternion().setFromAxisAngle(unitZ, 1.62))
    .multiply(new Quaternion().setFromAxisAngle(up, -2.22));
  for (const [id, style] of Object.entries(silhouettes)) {
    const mount = root.getObjectByName('weapon-' + id);
    if (!mount) continue;
    const size = style.size * (root.name === 'captainHighQualityModel' ? .79 : 1);
    mount.scale.setScalar(size);
    mount.quaternion.copy(dominant).invert();
    const support = mount.getObjectByName('ZGE support grip');
    if (!support) continue;
    // Keep the authored palm contact. Derive the arm solver's wrist socket
    // in the scaled prop's coordinates, including the turn of the glove.
    support.userData.palmContact ??= support.position.toArray();
    support.position.fromArray(support.userData.palmContact)
      .multiplyScalar(id === 'thunderclaw' ? .64 : .92)
      .addScaledVector(otherPalm.clone().applyQuaternion(brace), -1 / size);
  }
  return { palm, brace };
}

/** End of an articulated chain with a pole direction in world coordinates. */
export function solveElbow(shoulder, elbow, wrist, goal, pole) {
  const upper = shoulder.distanceTo(elbow), lower = elbow.distanceTo(wrist);
  const axis = goal.clone().sub(shoulder);
  if (axis.lengthSq() < epsilon || Math.min(upper, lower) < epsilon) return null;
  const reach = Math.max(Math.abs(upper - lower) + epsilon, Math.min(upper + lower - epsilon, axis.length()));
  axis.normalize();
  const along = (upper * upper - lower * lower + reach * reach) / (2 * reach);
  const out = pole.clone().addScaledVector(axis, -pole.dot(axis));
  if (out.lengthSq() < epsilon) {
    out.copy(Math.abs(axis.y) < .95 ? down : unitX);
    out.addScaledVector(axis, -out.dot(axis));
  }
  return {
    elbow: shoulder.clone().addScaledVector(axis, along).addScaledVector(out.normalize(), Math.sqrt(Math.max(0, upper ** 2 - along ** 2))),
    wrist: shoulder.clone().addScaledVector(axis, reach),
  };
}

export function createOfficerWeaponIK(root, pose) {
  const bones = {};
  root.traverse(node => { if (node.isBone) bones[node.name] = node; });
  const arms = ['Right', 'Left'].map(side => [bones[side + 'Arm'], bones[side + 'ForeArm'], bones[side + 'Hand']]);
  if (arms.some(arm => arm.some(bone => !bone))) return null;
  const gloves = fitGloves(root);
  const world = node => node.getWorldPosition(new Vector3());
  function rotateToward(bone, current, desired, weight) {
    const parent = bone.parent.getWorldQuaternion(new Quaternion()).invert();
    const a = current.normalize().applyQuaternion(parent), b = desired.normalize().applyQuaternion(parent);
    const q = new Quaternion().setFromUnitVectors(a, b).multiply(bone.quaternion);
    pose.setRotation(bone, q, weight);
  }
  function solve(arm, goal, pole, weight) {
    const [upper, lower, hand] = arm;
    const shoulder = world(upper), elbow = world(lower), wrist = world(hand);
    const solution = solveElbow(shoulder, elbow, wrist, goal, pole);
    if (!solution) return;
    rotateToward(upper, elbow.sub(shoulder), solution.elbow.sub(shoulder), weight);
    const actualElbow = world(lower);
    rotateToward(lower, world(hand).sub(actualElbow), solution.wrist.sub(actualElbow), weight);
  }

  function distributeTwist([, forearm, hand]) {
    // Local +Y runs from the elbow to the wrist on these rigs. Splitting its
    // twist across both joints keeps the glove cuff from pinching into a spike.
    const { y, w } = hand.quaternion;
    if (w*w + y*y < epsilon) return;
    const twist = new Quaternion(0, y, 0, w).normalize();
    twist.slerp(new Quaternion(), .30);
    pose.setRotation(forearm, forearm.quaternion.clone().multiply(twist), 1);
    pose.setRotation(hand, hand.quaternion.clone().premultiply(twist.invert()), 1);
  }

  return {
    reach(point,side,weight) {
      solve(arms[0],point,side.clone().addScaledVector(down,.86),weight);
    },
    align(id, endpoint, heading, weight = 1, recoil = 0, measure = false) {
      const mount = root.getObjectByName('weapon-' + id);
      const muzzle = mount?.getObjectByName('ZGE muzzle'), barrel = mount?.getObjectByName('ZGE barrel base');
      if (!muzzle || !barrel || !mount.visible) return null;
      const [right, left] = arms;
      const shoulder = world(right[0]);
      const side = new Vector3(-heading.z, 0, heading.x).normalize();
      const forward = new Vector3(heading.x, 0, heading.z).normalize();
      const pole = side.clone().addScaledVector(down, 1.6);
      const support = mount.getObjectByName('ZGE support grip');
      if (gloves) pose.setPosition(mount, gloves.palm);
      const { reach, drop } = silhouettes[id] ?? silhouettes.voidsting;
      const grip = shoulder.clone().addScaledVector(forward, reach - recoil * .045)
        .addScaledVector(side, support ? -.19 : -.065).addScaledVector(down, drop);
      function placeDominantHand() {
        solve(right, grip, pole, weight);
        const wrist = world(right[2]);
        const start = world(muzzle);
        const axis = start.clone().sub(world(barrel)).normalize();
        const target = endpoint.clone().sub(wrist);
        const offset = start.sub(wrist);
        const along = offset.dot(axis);
        const lateral = offset.addScaledVector(axis, -along);
        // Aim the entire barrel ray around the wrist. The muzzle itself moves
        // during that rotation, so aiming along the old muzzle line drifts.
        const distance = Math.sqrt(Math.max(0, target.lengthSq() - lateral.lengthSq()));
        const barrelPoint = lateral.addScaledVector(axis, Math.max(along, distance));
        if (target.lengthSq() <= epsilon) return;
        const sightline = target.normalize();
        const rotation = new Quaternion().setFromUnitVectors(barrelPoint.normalize(), sightline);
        // Rotating about the wrist-to-target line keeps the shot aligned.
        // Use that remaining freedom to keep the sights above the grip.
        const gunUp = up.clone().transformDirection(mount.matrixWorld).applyQuaternion(rotation).projectOnPlane(sightline);
        const upright = up.clone().projectOnPlane(sightline);
        if (gunUp.lengthSq() > epsilon && upright.lengthSq() > epsilon) {
          const roll = Math.atan2(gunUp.clone().cross(upright).dot(sightline), gunUp.dot(upright));
          rotation.premultiply(new Quaternion().setFromAxisAngle(sightline, roll));
        }
        const parent = right[2].parent.getWorldQuaternion(new Quaternion());
        const local = parent.clone().invert().multiply(rotation).multiply(parent).multiply(right[2].quaternion);
        pose.setRotation(right[2], local, weight);
      }
      placeDominantHand();
      if (support) {
        const shoulder = world(left[0]), elbow = world(left[1]);
        const reach = shoulder.distanceTo(elbow) + elbow.distanceTo(world(left[2]));
        // Both hands must reach. Each dominant wrist rotation moves the
        // off-hand socket, so re-evaluate it before locking the support arm.
        let moved = 0;
        for (let attempt = 0; weight > .88 && attempt < 3 && moved < .42; attempt++) {
          const direction = world(support).sub(shoulder);
          const excess = direction.length() - reach + .017;
          if (excess <= .004) break;
          const adjustment = Math.min(excess * 1.18, .42 - moved);
          grip.addScaledVector(direction.normalize(), -adjustment);
          moved += adjustment;
          placeDominantHand();
        }
        solve(left, world(support), side.clone().negate().addScaledVector(down, 1.15), weight);
        if (gloves) {
          const local = left[1].getWorldQuaternion(new Quaternion()).invert()
            .multiply(mount.getWorldQuaternion(new Quaternion())).multiply(gloves.brace);
          pose.setRotation(left[2], local, weight);
        }
      }
      if (gloves) {
        distributeTwist(right);
        if (support) distributeTwist(left);
      }
      if (!measure) return null;
      const origin = world(muzzle), axis = origin.clone().sub(world(barrel)).normalize();
      return {
        origin,
        barrelErrorDegrees: axis.angleTo(endpoint.clone().sub(origin)) * 180 / Math.PI,
        supportGap: support ? world(left[2]).distanceTo(world(support)) : null,
        gripBone: right[2].name,
      };
    },
  };
}
