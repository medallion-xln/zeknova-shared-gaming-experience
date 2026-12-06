import { Box3, Vector3 } from "../../assets/vendor/three.module.min.js";
import { clone } from "../../assets/vendor/SkeletonUtils.js";
import { getThreeAssetService } from "../../packages/assets/src/threeAssetService.js";
import { createCharacterMotion } from "./animation/CharacterMotion.js";
import { serephinaClips, SEREPHINA_PHASE_CUES } from "./animation/SerephinaClips.js";

export async function attachSerephina(game, actor) {
  const lease = await getThreeAssetService().service.acquire("assets/models/boss-serephina.glb", {
    type: "gltf", owner: "forest-harmony-goddess", retries: 1,
  });
  const skeletons = new Set();
  const materials = new Map();
  let root, motion;
  function dispose() {
    root?.removeFromParent();
    motion?.dispose();
    for (const skeleton of skeletons) skeleton.dispose();
    for (const material of materials.values()) material.dispose();
    lease.release();
  }
  try {
    const manager = game.bossManager;
    if (game.disposed || manager?.boss !== actor || !actor.parent || actor.userData.health <= 0 || actor.userData.bossHqModel) {
      dispose();
      return;
    }
    root = clone(lease.value.scene);
    root.name = "SerephinaHarmonyGoddess";
    root.traverse(part => {
      if (!part.isMesh) return;
      if (part.skeleton) skeletons.add(part.skeleton);
      const source = part.material;
      if (!materials.has(source)) materials.set(source, source.clone());
      part.material = materials.get(source);
      part.castShadow = part.receiveShadow = true;
      part.frustumCulled = false;
    });
    motion = createCharacterMotion(root, serephinaClips(lease.value.animations), { fadeSeconds: 0.16 });
    motion.setBase("Reverie");
    motion.update(0);
    const size = new Box3().setFromObject(root, true).getSize(new Vector3());
    actor.add(root);
    for (const part of actor.userData.fallbackParts ?? []) part.visible = false;
    actor.userData.enemyLabel = manager.config.name;
    actor.userData.enemyNickname = manager.config.title;
    actor.userData.bossHqBounds = { width: size.x, height: size.y, depth: size.z };
    actor.userData.bossHqModelName = root.name;
    manager.weakPoint?.position.set(0, 1.41, 0.19);
    actor.userData.bossHqModel = {
      root, dispose,
      get motion() { return motion.state; },
      update(delta) { motion.update(delta); },
      playAttack() {
        const phase = Number(manager.phase?.id?.at(-1)) || 1;
        motion.playCue(SEREPHINA_PHASE_CUES[phase - 1], { restart: false });
      },
    };
  } catch (error) {
    dispose();
    throw error;
  }
}
