import { Box3, Vector3 } from "../../assets/vendor/three.module.min.js";
import { getThreeAssetService } from "../../packages/assets/src/threeAssetService.js";

export async function attachMaxGuardian(game, actor) {
  const lease = await getThreeAssetService().service.acquire("assets/models/boss-max-orphanage.glb", {
    type: "gltf", owner: "forest-stronghold", retries: 1,
  });
  try {
    if (game.disposed || game.bossManager?.boss !== actor || !actor.parent || actor.userData.health <= 0 || actor.userData.bossHqModel) {
      lease.release();
      return;
    }
    // Rigid assemblies share leased geometry and materials. Their pivots are per encounter.
    const root = lease.value.scene.clone(true);
    root.name = "MaxOrphanageGuardian";
    root.scale.setScalar(0.33);
    const body = root.getObjectByName("Thorax");
    const limbs = ["L", "R"].map((side, index) => ({
      sign: index === 0 ? 1 : -1,
      arm: root.getObjectByName("Shoulder_" + side),
      elbow: root.getObjectByName("Elbow_" + side),
      hip: root.getObjectByName("Hip_" + side),
      knee: root.getObjectByName("Shin_" + side),
    }));
    let clock = 0;
    let recoil = 0;
    let attackAge = Infinity;
    let strideWeight = 0;
    function update(delta, moving, running) {
      attackAge += delta;
      const attack = Math.max(0, 1 - Math.abs(attackAge - .14) / (attackAge < .14 ? .14 : .56));
      const target = attack * attack * (3 - 2 * attack);
      recoil += (target - recoil) * (1 - Math.exp(-delta * (target > recoil ? 25 : 7)));
      strideWeight += (Number(Boolean(moving)) * (1 - .7 * recoil) - strideWeight) * (1 - Math.exp(-delta * 8));
      clock += delta * (running ? 4.1 : 2.7) * Math.min(1, strideWeight * 2);
      const stride = Math.sin(clock) * strideWeight;
      body.rotation.y = stride * .051;
      body.rotation.x = -.12 * recoil;
      for (const { sign, arm, elbow, hip, knee } of limbs) {
        arm.rotation.z = -sign * (1.18 - recoil * 0.21);
        arm.rotation.x = sign * stride * .11 - .09 * recoil;
        elbow.rotation.y = -sign * (0.31 + recoil * 0.38);
        hip.rotation.x = sign * stride * 0.13;
        knee.rotation.x = .14 * recoil + Math.max(0, sign * stride) * .19;
      }
    }
    update(0, false, false);
    const size = new Box3().setFromObject(root, true).getSize(new Vector3());
    root.traverse(part => {
      if (part.isMesh) part.castShadow = part.receiveShadow = true;
    });
    actor.add(root);
    for (const part of actor.userData.fallbackParts ?? []) part.visible = false;
    actor.userData.enemyLabel = "Max";
    actor.userData.enemyNickname = "The Guardian of The Orphanage";
    actor.userData.bossHqBounds = { width: size.x, height: size.y, depth: size.z };
    actor.userData.bossHqModelName = root.name;
    // Put the runtime's aim target inside the luminous heart, immediately behind its faceplate.
    game.bossManager.weakPoint?.position.set(0, 4.15 * root.scale.y, 0.06);
    actor.userData.bossHqModel = {
      root, update,
      playAttack() { if (attackAge > .23) attackAge = 0; },
      dispose() { root.removeFromParent(); lease.release(); },
    };
  } catch (error) {
    lease.release();
    throw error;
  }
}
