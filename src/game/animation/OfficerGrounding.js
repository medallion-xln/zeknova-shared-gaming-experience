import { Quaternion, Vector3 } from '../../../assets/vendor/three.module.min.js';
import { solveElbow } from '../OfficerWeaponIK.js';

const clamp = (value, low, high) => Math.max(low, Math.min(high, value));
const up = new Vector3(0, 1, 0);

function findSoleVertices(root, ankle, toe) {
  const candidates = [];
  const position = new Vector3();
  root.traverse(mesh => {
    if (!mesh.isSkinnedMesh) return;
    const indices = mesh.geometry.getAttribute('skinIndex');
    const weights = mesh.geometry.getAttribute('skinWeight');
    if (!indices || !weights) return;
    const joints = [ankle, toe].map(bone => mesh.skeleton.bones.indexOf(bone)).filter(index => index >= 0);
    if (!joints.length) return;
    for (let vertex = 0; vertex < indices.count; vertex++) {
      let influence = 0;
      for (let slot = 0; slot < 4; slot++) {
        if (joints.includes(indices.getComponent(vertex, slot))) influence += weights.getComponent(vertex, slot);
      }
      if (influence < .55) continue;
      mesh.localToWorld(mesh.getVertexPosition(vertex, position));
      candidates.push({ mesh, vertex, x: position.x, y: position.y, z: position.z });
    }
  });
  candidates.sort((a, b) => a.y - b.y);
  const sole = [];
  const bottom = candidates[0]?.y;
  for (const candidate of candidates) {
    if (sole.length === 12 || candidate.y - bottom > .12) break;
    if (sole.every(point => (point.x - candidate.x) ** 2 + (point.z - candidate.z) ** 2 > .022 ** 2)) {
      sole.push(candidate);
    }
  }
  return sole;
}

function steerBone(pose, bone, from, to, strength) {
  if (from.lengthSq() < 1e-8 || to.lengthSq() < 1e-8) return;
  const parent = bone.parent.getWorldQuaternion(new Quaternion()).invert();
  const correction = new Quaternion().setFromUnitVectors(
    from.normalize().applyQuaternion(parent), to.normalize().applyQuaternion(parent),
  );
  pose.setRotation(bone, correction.multiply(bone.quaternion), strength);
}

/**
 * Ground correction runs after the native mixer and before weapon IK.
 * Only render joints are written. The gameplay root is never moved.
 */
export function createOfficerGrounding(root, pose) {
  const hips = root.getObjectByName('Hips');
  const legs = ['Left', 'Right'].map(side => {
    const joints = ['UpLeg', 'Leg', 'Foot', 'ToeBase'].map(name => root.getObjectByName(side + name));
    return { side, joints, anchor: new Vector3(), facing: new Vector3(), planted: false, weight: 0, cooldown: 0, contact: 0 };
  });
  if (!hips?.isBone || legs.some(({ joints }) => joints.some(joint => !joint?.isBone))) return null;
  const world = joint => joint.getWorldPosition(new Vector3());
  const solePoint = new Vector3();
  root.updateWorldMatrix(true, false);
  root.updateMatrixWorld(true);
  for (const leg of legs) leg.sole = findSoleVertices(root, ...leg.joints.slice(2));
  const soleMeshes = new Set(legs.flatMap(leg => leg.sole.map(vertex => vertex.mesh)));
  let previousPosition = null;
  let pelvisShift = 0;

  function reset() {
    previousPosition = null;
    pelvisShift = 0;
    for (const leg of legs) {
      leg.planted = false;
      leg.weight = 0;
      leg.cooldown = 0;
    }
  }

  return {
    reset,
    update({ dt, actorPosition, forward, sampleGround, grounded, moving }) {
      if (!grounded) {
        reset();
        return [];
      }
      if (previousPosition?.distanceToSquared(actorPosition) > .8 ** 2) reset();
      previousPosition ??= new Vector3();
      previousPosition.copy(actorPosition);
      const step = clamp(dt, 0, .05);
      const smoothing = 1 - Math.exp(-step * 25);
      hips.updateWorldMatrix(true, true);
      for (const mesh of soleMeshes) {
        mesh.updateWorldMatrix(true, false);
        mesh.updateMatrixWorld(true);
      }
      const feet = legs.map(leg => {
        const [,, ankle, toe] = leg.joints;
        const point = world(ankle);
        for (const sample of leg.sole) {
          const { mesh, vertex } = sample;
          mesh.localToWorld(mesh.getVertexPosition(vertex, solePoint));
          sample.x = solePoint.x - point.x;
          sample.y = solePoint.y - point.y;
          sample.z = solePoint.z - point.z;
        }
        const estimate = clamp(point.distanceTo(world(toe)) * .85, .075, .19);
        return { point, estimate, ground: sampleGround(point.x, point.z) };
      });
      function supportHeight(leg, foot, x, z, ground) {
        let clearance = -Infinity;
        for (const sample of leg.sole) {
          const height = sampleGround(x + sample.x, z + sample.z);
          if (Number.isFinite(height) && Math.abs(height - ground) <= .24) {
            clearance = Math.max(clearance, height - ground - sample.y);
          }
        }
        return ground + (Number.isFinite(clearance) ? clamp(clearance + .008, .055, .49) : foot.estimate);
      }
      const minHeight = Math.min(...feet.map(foot => foot.point.y));
      const errors = feet.flatMap((foot, index) => {
        const leg=legs[index];
        const ground=leg.planted?sampleGround(leg.anchor.x,leg.anchor.z):foot.ground;
        if(!Number.isFinite(ground)||Math.abs(ground-actorPosition.y)>.23)return [];
        if(moving&&!leg.planted&&foot.point.y-minHeight>.065)return [];
        const at = leg.planted ? leg.anchor : foot.point;
        return [supportHeight(leg, foot, at.x, at.z, ground) - foot.point.y];
      });
      const pelvisTarget = errors.length ? clamp(Math.min(...errors) * .43, -.086, .035) : 0;
      pelvisShift += (pelvisTarget - pelvisShift) * smoothing;
      if (Math.abs(pelvisShift) > .001) {
        const position = world(hips);
        position.y += pelvisShift;
        pose.setPosition(hips, hips.parent.worldToLocal(position));
      }
      return legs.map((leg, index) => {
        const foot = feet[index];
        const { point, ground } = foot;
        const [thigh, shin, ankle] = leg.joints;
        leg.cooldown=Math.max(0,leg.cooldown-step);
        if (!Number.isFinite(ground) || Math.abs(ground - actorPosition.y) > .23) {
          leg.planted = false;
          leg.weight = 0;
          return { side: leg.side, planted: false };
        }
        const before = world(ankle), hip=world(thigh), knee=world(shin);
        // Keep a world-space contact until swing, pivot or the available leg reach releases it.
        const stance = !moving || point.y - minHeight < (leg.planted ? .088 : .033);
        if(leg.planted){
          const groundAtAnchor = sampleGround(leg.anchor.x, leg.anchor.z);
          const y = supportHeight(leg, foot, leg.anchor.x, leg.anchor.z, groundAtAnchor);
          const reach=hip.distanceTo(knee)+knee.distanceTo(before);
          const tooFar=Math.hypot(leg.anchor.x-point.x,leg.anchor.z-point.z)>(moving?.25:.16);
          const pivot=leg.facing.dot(forward)<(moving?.72:.79);
          const unreachable=moving&&Math.hypot(leg.anchor.x-hip.x,y-hip.y,leg.anchor.z-hip.z)>reach+.009;
          if(!stance||tooFar||pivot||unreachable){
            leg.planted=false;
            leg.cooldown=stance ? .075 : 0;
          }
        }
        if (stance && !leg.planted && leg.cooldown<=0) {
          leg.anchor.copy(point);
          leg.facing.copy(forward);
          leg.planted = true;
          leg.contact++;
        }
        const response=1-Math.exp(-step*(leg.planted?35:22));
        leg.weight += ((leg.planted ? 1 : 0) - leg.weight) * response;
        const goal = before.clone();
        if(leg.planted){goal.x=leg.anchor.x;goal.z=leg.anchor.z;}
        const anchorGround = sampleGround(goal.x, goal.z);
        if (!Number.isFinite(anchorGround) || Math.abs(anchorGround - actorPosition.y) > .23) {
          leg.planted = false;
          leg.weight = 0;
          return { side: leg.side, planted: false };
        }
        const desiredY = supportHeight(leg, foot, goal.x, goal.z, anchorGround);
        goal.y = before.y + clamp(desiredY - before.y, -.24, .31);
        if (leg.weight > .02) {
          const kneeLine = before.clone().sub(hip).normalize();
          const pole = forward.clone().addScaledVector(kneeLine, -forward.dot(kneeLine));
          const authoredPole=knee.clone().sub(hip);
          authoredPole.addScaledVector(kneeLine,-authoredPole.dot(kneeLine));
          if(authoredPole.lengthSq()>.0005&&authoredPole.dot(pole)>0)pole.normalize().lerp(authoredPole.normalize(),.35);
          const ankleRotation = ankle.getWorldQuaternion(new Quaternion());
          const solution = solveElbow(hip, knee, before, goal, pole);
          if (solution) {
            steerBone(pose, thigh, knee.clone().sub(hip), solution.elbow.sub(hip), leg.weight);
            const actualKnee = world(shin);
            steerBone(pose, shin, world(ankle).sub(actualKnee), solution.wrist.sub(actualKnee), leg.weight);
            const ex = sampleGround(goal.x + .09, goal.z), ez = sampleGround(goal.x, goal.z + .09);
            if (Number.isFinite(ex) && Number.isFinite(ez)) {
              const normal = new Vector3(clamp((anchorGround - ex) / .09, -.3, .3), 1,
                clamp((anchorGround - ez) / .09, -.3, .3)).normalize();
              ankleRotation.premultiply(new Quaternion().setFromUnitVectors(up, normal));
            }
            pose.setRotation(ankle, ankle.parent.getWorldQuaternion(new Quaternion()).invert().multiply(ankleRotation), leg.weight);
          }
        }
        return { side: leg.side, planted: leg.planted, contact: leg.contact, weight: leg.weight, targetY: desiredY, target: [goal.x, desiredY, goal.z],
          baseError: Math.abs(point.y - desiredY), correctedError: Math.abs(world(ankle).y - desiredY) };
      });
    },
  };
}
