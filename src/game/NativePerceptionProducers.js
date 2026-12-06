const SCAN_INTERVAL_MS = 750;
const STRUCTURE_RANGE = 5.5; // Native wreck interaction range.
const ENEMY_RANGE = 20;

function withinRange(origin, target, range) {
  return Math.hypot(origin.x - target.x, origin.y - target.y, origin.z - target.z) <= range;
}

function structureStatus(record, buildings) {
  const maxHealth = record.maxHealth ?? 1000;
  const health = record.health ?? maxHealth;
  if (health <= 0) return "destroyed";
  if (buildings.utilityOperational?.get(record.id) === false) return "disabled";
  return health < maxHealth ? "damaged" : "operational";
}

/** Local officer sensors. Observe the game after its native interaction update. */
export class NativePerceptionProducers {
  constructor({ game, identity, perception, combatResults, now = () => performance.now(), onError = console.warn }) {
    this.game = game;
    this.identity = identity;
    this.perception = perception;
    this.combatResults = combatResults;
    this.now = now;
    this.onError = onError;
    this.lastScan = -Infinity;
    this.reports = new Map();
  }

  install() {
    if (this.wrapper) return this;
    this.original = this.game.updateResourceInteraction;
    const producers = this;
    this.wrapper = function (...args) {
      const result = producers.original.apply(this, args);
      producers.observeSafely(() => producers.scan());
      return result;
    };
    this.game.updateResourceInteraction = this.wrapper;
    this.unsubscribe = this.combatResults?.subscribe((result, target) => {
      this.observeSafely(() => this.reportCombat(result, target));
    });
    return this;
  }

  observeSafely(observe) {
    if (!this.wrapper || this.game.disposed) return;
    try { observe(); }
    catch (error) {
      if (!this.failed) this.onError("Local R0 perception producer failed", error);
      this.failed = true;
    }
  }

  reportOnce(kind, id, state, quantum, refreshAfter, emit) {
    const key = `${kind}:${id}`;
    const prior = this.reports.get(key);
    if (prior?.state === state && quantum - prior.quantum < refreshAfter) return;
    emit();
    this.reports.set(key, { state, quantum });
  }

  scan() {
    const { game, identity, perception } = this;
    const observer = game.player?.group;
    if (!observer?.userData?.entityId || game.paused || game.mode !== "explore") return;
    const now = this.now();
    if (now - this.lastScan < SCAN_INTERVAL_MS) return;
    this.lastScan = now;
    const quantum = perception.quantum();
    const buildings = game.buildings;
    for (const record of buildings?.records ?? []) {
      if (!withinRange(observer.position, record, STRUCTURE_RANGE)) continue;
      const entity = identity.registerStructure(record);
      if (!entity) continue;
      const statusBand = structureStatus(record, buildings);
      this.reportOnce("structure", entity.entityId, statusBand, quantum, Infinity, () => perception.reportStructureObserved({
        observer, structureEntityId: entity.entityId, position: record, structureKind: record.type,
        observedOwnerFactionId: entity.ownerFactionId, statusBand, observedAtQuantum: quantum, sourceType: "proximity_sensor",
      }));
    }

    for (const enemy of game.enemies ?? []) {
      if (enemy.visible === false || !(enemy.userData?.health > 0) || !enemy.userData.entityId ||
          !withinRange(observer.position, enemy.position, ENEMY_RANGE)) continue;
      const hostility = enemy.userData.hostile === true ? "hostile" : enemy.userData.guardian ? "friendly" : "unknown";
      this.reportOnce("contact", enemy.userData.entityId, hostility, quantum, 3, () => perception.reportEnemySighted({
        observer, enemy, hostility, observedAtQuantum: quantum, sourceType: "proximity_sensor",
      }));
    }

    const node = game.nearestResource;
    const resourceKind = node?.userData?.resource;
    if (!resourceKind || node.visible === false || !withinRange(observer.position, node.position, 10)) return;
    // Procedural field nodes can lack a record ID. Their horizontal site is
    // deterministic for the world, while the renderer animates their height.
    const sourceId = node.userData.resourceId ?? node.userData.nodeId ?? `${resourceKind}:${node.position.x}:${node.position.z}`;
    const entity = identity.identityForObject(node) ?? identity.registerResource(node, "field-node", sourceId);
    this.reportOnce("resource", entity.entityId, resourceKind, quantum, 16, () => perception.reportResourceDiscovered({
      observer, resource: node, resourceKind, observedAtQuantum: quantum,
    }));
  }

  reportCombat(result, target) {
    const observer = this.game.player?.group;
    if (!observer?.userData?.entityId || !result.damageApplied) return;
    // Projectile-only damage results do not reliably identify the attacker.
    const incoming = result.targetType === "player";
    const subject = incoming ? this.identity.trackedEnemies.get(result.sourceId) : target;
    const id = subject?.userData?.entityId;
    if (!id) return;
    const quantum = this.perception.quantum();
    const contactRole = incoming ? "attacker" : "defender";
    this.reportOnce(`combat-${contactRole}`, id, contactRole, quantum, 2, () => this.perception.reportCombatAlert({
      observer, subject, contactRole, observedAtQuantum: quantum,
    }));
  }

  dispose() {
    this.unsubscribe?.();
    if (this.game.updateResourceInteraction === this.wrapper) this.game.updateResourceInteraction = this.original;
    this.wrapper = null;
    this.reports.clear();
  }
}
