function releaseWithdrawnActor(actor) {
  const data = actor.userData;
  data.hqModel?.dispose?.();
  data.hqModel = null;
  const geometry = new Set(), materials = new Set();
  for (const part of data.fallbackParts ?? []) {
    part.traverse(node => {
      if (node.geometry) geometry.add(node.geometry);
      const owned = Array.isArray(node.material) ? node.material : [node.material];
      for (const material of owned) if (material) materials.add(material);
    });
  }
  // The procedural parts are created for this actor. Its loaded GLB
  // releases its own lease and may share geometry with other actors.
  for (const item of geometry) item.dispose();
  for (const material of materials) material.dispose();
  data.fallbackParts = [];
}

export function bindEncounterPresentation(game, onCleanup) {
  const manager = game.bossManager;
  if (!manager) return;
  const start = manager.startEncounter, cleanup = manager.cleanup;
  manager.startEncounter = function (...args) {
    const withdrawn = this.active ? [] : [...game.enemies];
    const result = start.apply(this, args);
    for (const actor of withdrawn) {
      if (!actor.parent && !game.enemies.includes(actor)) releaseWithdrawnActor(actor);
    }
    return result;
  };
  manager.cleanup = function (...args) {
    onCleanup?.();
    const actor = this.boss;
    const result = cleanup.apply(this, args);
    if (actor && !actor.parent && !game.enemies.includes(actor)) {
      actor.userData.bossHqModel = null;
      releaseWithdrawnActor(actor);
    }
    return result;
  };
}
