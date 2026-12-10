import { Box3, Vector3 } from "../../assets/vendor/three.module.min.js";
import { getThreeAssetService } from "../../packages/assets/src/threeAssetService.js";
import { createCharacterMotion } from "./animation/CharacterMotion.js";

const STANCES = { phase_1: "Observation", phase_2: "Adaptation", phase_3: "PrimeAscension" };

export async function attachSentinelPrime(game, actor) {
  const lease = await getThreeAssetService().service.acquire("assets/models/boss-sentinel-prime.glb", {
    type: "gltf", owner: "highlands-sentinel-prime", retries: 1,
  });
  const manager = game.bossManager;
  const materials = new Map();
  let root, motion;
  function dispose() {
    root?.removeFromParent();
    motion?.dispose();
    for (const material of materials.values()) material.dispose();
    lease.release();
  }
  try {
    if (game.disposed || manager?.boss !== actor || !actor.parent || actor.userData.health <= 0 || actor.userData.bossHqModel) {
      dispose();
      return;
    }
    root = lease.value.scene.clone(true);
    root.name = "SentinelPrimeCombatMech";
    // The encounter actor applies its own giant scale to this model and its weak point.
    const scale = 0.43;
    root.scale.setScalar(scale);
    root.traverse(part => {
      if (!part.isMesh) return;
      const source = part.material;
      if (!materials.has(source)) materials.set(source, source.clone());
      part.material = materials.get(source);
      part.castShadow = part.receiveShadow = true;
    });
    motion = createCharacterMotion(root, lease.value.animations, { fadeSeconds: 0.13 });
    motion.setBase("Observation");
    motion.update(0);
    const size = new Box3().setFromObject(root, true).getSize(new Vector3());
    actor.add(root);
    for (const part of actor.userData.fallbackParts ?? []) part.visible = false;
    actor.userData.enemyLabel = manager.config.name;
    actor.userData.enemyNickname = manager.config.title;
    actor.userData.bossHqBounds = { width: size.x, height: size.y, depth: size.z };
    actor.userData.bossHqModelName = root.name;
    manager.weakPoint?.position.set(0, 3.60 * scale, 0.46 * scale);
    actor.userData.bossHqModel = {
      root, dispose,
      get motion() { return motion.state; },
      update(delta) {
        motion.setBase(STANCES[manager.phase?.id] ?? "Observation");
        motion.update(delta);
      },
      playAttack(pattern) {
        const critical = actor.userData.health <= manager.maxHealth * 0.15 || pattern === "score22_pocket";
        const defensive = /shield|wall|grid|defense|score22_cross/.test(pattern);
        motion.playCue(critical ? "SimulationZero" : defensive ? "AegisPulse" : "NullDischarge", { restart: false });
      },
    };
  } catch (error) {
    dispose();
    throw error;
  }
}
