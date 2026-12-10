import { OFFICER_HEIGHT, OFFICER_RADIUS } from "../OfficerScale.js";
import { isOfficerHostileTarget } from "../OfficerTargeting.js";
import { loadJoltProjectileQueries } from "./JoltProjectileQueries.js";
import { PhysicsBody } from "./PhysicsBody.js";
import { PhysicsDebug } from "./PhysicsDebug.js";
import { PhysicsWorld } from "./PhysicsWorld.js";

export class PhysicsRuntimeBridge {
  constructor({ game, loadQueries = loadJoltProjectileQueries } = {}) {
    this.game = game;
    this.loadQueries = loadQueries;
    this.world = new PhysicsWorld();
    this.actorBodies = new Map();
    this.wrappers = [];
    this.lastTime = 0;
    this.projectileBackend = "legacy";
  }

  install() {
    if (!this.game || this.installed) return false;
    this.installed = true;
    this.lastTime = 0;
    this.projectileBackend = "legacy";
    this.backendError = null;
    this.debug = new PhysicsDebug(this.world);
    this.debug.install();
    this.mountDiagnostics();
    this.installSweptProjectileCompatibility();
    this.frame = requestAnimationFrame((time) => this.tick(time));
    this.diagnostics = Object.freeze({
      world: this.world,
      report: () => this.report(),
      sweep: (start, end, radius, filter) => {
        this.sync();
        return this.sweepProjectile(start, end, radius, filter, this.prepareQueries());
      },
      beam: (...args) => this.world.projectiles.beam(...args),
      cone: (...args) => this.world.projectiles.cone(...args),
      disc: (...args) => this.world.projectiles.disc(...args),
      applyKnockback: (actor, impulse) => this.applyKnockback(actor, impulse),
    });
    globalThis.ZekNovaPhysics = this.diagnostics;
    if (new URLSearchParams(globalThis.location?.search).get("physics") !== "legacy") this.startQueries();
    return this;
  }

  startQueries() {
    this.projectileBackend = "loading";
    const ticket = {};
    this.queryTicket = ticket;
    this.ready = Promise.resolve().then(() => this.loadQueries()).then((queries) => {
      if (!this.installed || this.queryTicket !== ticket) {
        queries.dispose();
        return;
      }
      this.queries = queries;
      this.projectileBackend = "jolt";
    }).catch((error) => {
      if (this.queryTicket === ticket) this.disableQueries(error);
    });
  }

  disableQueries(error) {
    this.projectileBackend = "fallback";
    this.backendError = error?.message ?? String(error);
    try { this.queries?.dispose(); } catch { /* A stopped Wasm instance may reject cleanup. */ }
    this.queries = null;
  }

  syncActor(actor, id, shape, tier = "T1", centerOffset = id === "player" ? OFFICER_HEIGHT / 2 : 0) {
    const object = actor?.group || actor;
    if (!object?.position || object.userData?.zkVisualOnly) return null;
    let body = this.actorBodies.get(object);
    if (!body) {
      body = new PhysicsBody({ id, type: "kinematic", shape, position: object.position, tier, userData: { actor: object, centerOffset } });
      this.actorBodies.set(object, body);
      this.world.addBody(body);
    }
    body.tier = object.userData?.zkSimulationTier || tier;
    Object.assign(body.previous, body.position);
    Object.assign(body.position, object.position);
    body.position.y += centerOffset;
    return body;
  }

  sync() {
    const live = new Set();
    const player = this.game.player?.group;
    if (player) {
      live.add(player);
      this.syncActor(player, "player", {
        kind: "capsule", radius: OFFICER_RADIUS, halfHeight: OFFICER_HEIGHT / 2 - OFFICER_RADIUS,
      }, "T0");
    }
    for (const [index, actor] of (this.game.enemies || []).entries()) {
      live.add(actor);
      const boss = Boolean(actor.userData?.isMissionBoss);
      const collisionRadius = Number(actor.userData?.collisionRadius);
      const radius = Number.isFinite(collisionRadius) && collisionRadius > 0 ? collisionRadius : .7;
      const halfHeight = boss ? 2.4 : 1.1;
      const id = String(actor.userData?.bossId || actor.userData?.worldJuggernautId || actor.uuid || `enemy-${index}`);
      // Enemy roots sit at their feet. Move the collision capsule to the body.
      this.syncActor(actor, id, { kind: "capsule", radius, halfHeight }, boss ? "T0" : "T1", halfHeight + radius);
    }
    for (const [actor, body] of this.actorBodies) {
      if (live.has(actor)) continue;
      this.world.removeBody(body);
      if (this.queries) {
        try { this.queries.removeBody(body); } catch (error) { this.disableQueries(error); }
      }
      this.actorBodies.delete(actor);
    }
  }

  tick(time) {
    if (!this.installed) return;
    if (this.game.disposed) {
      this.dispose();
      return;
    }
    this.sync();
    if (this.lastTime) this.world.step((time - this.lastTime) / 1000);
    this.lastTime = time;
    this.frame = requestAnimationFrame((next) => this.tick(next));
  }

  prepareQueries() {
    if (!this.queries) return false;
    try {
      return this.queries.sync(this.world.collision.bodies.values());
    } catch (error) {
      this.disableQueries(error);
      return false;
    }
  }

  sweepProjectile(start, end, radius, filter = () => true, useJolt = false) {
    if (useJolt && this.queries && radius > 0) {
      try {
        const hits = this.queries.sweep(start, end, radius, filter);
        if (hits) return hits;
      } catch (error) {
        this.disableQueries(error);
      }
    }
    return this.world.collision.sweep(start, end, radius, filter);
  }

  wrapProjectileUpdate(owner, method, select, check, { forward = false } = {}) {
    const original = owner?.[method];
    if (typeof original !== "function") return;
    const bridge = this;
    const wrapped = function (...args) {
      const active = select();
      if (!bridge.installed || !active?.length) return original.apply(this, args);
      const starts = new Map(active.map((projectile) => {
        const { x, y, z } = projectile.mesh.position;
        return [projectile, { x, y, z }];
      }));
      const result = original.apply(this, args);
      const remaining = select();
      if (!remaining?.length) return result;
      bridge.sync();
      const useJolt = bridge.prepareQueries();
      if (forward) {
        for (const projectile of [...remaining]) {
          const start = starts.get(projectile);
          if (start) check(projectile, start, useJolt, args);
        }
      } else {
        for (let index = remaining.length - 1; index >= 0; index--) {
          const projectile = remaining[index], start = starts.get(projectile);
          if (start) check(projectile, start, useJolt, args, index);
        }
      }
      return result;
    };
    owner[method] = wrapped;
    this.wrappers.push({ owner, method, original, wrapped });
  }

  installSweptProjectileCompatibility() {
    const game = this.game;
    const playerOnly = (body) => body.id === "player";
    const liveEnemy = (body) => isOfficerHostileTarget(body.userData?.actor);
    this.wrapProjectileUpdate(game, "updateEnemyProjectiles", () => game.enemyProjectiles,
      (projectile, start, useJolt, _args, index) => {
        const hit = this.sweepProjectile(start, projectile.mesh.position, .35, playerOnly, useJolt)[0];
        if (!hit) return;
        game.player.health = Math.max(0, Number(game.player.health) - Number(projectile.damage || 0));
        const impact = projectile.mesh.position.clone();
        impact.set(hit.point.x, hit.point.y, hit.point.z);
        game.spawnImpactPulse?.(impact, 0xff7a40);
        game.removeEnemyProjectile?.(index);
      });
    this.wrapProjectileUpdate(game, "updateProjectiles", () => game.projectiles,
      (projectile, start, useJolt, _args, index) => {
        const radius = projectile.kind === "missile" ? .45 : .25;
        const hit = this.sweepProjectile(start, projectile.mesh.position, radius, liveEnemy, useJolt)[0];
        if (!hit) return;
        game.damageWeaponTarget?.(hit.body.userData.actor, Number(projectile.damage || 0), projectile.color, projectile.kind);
        game.removeProjectile?.(index);
      });
    const pool = game.bossManager?.pool;
    this.wrapProjectileUpdate(pool, "update", () => pool.active, (projectile, start, useJolt, [, manager]) => {
      const hit = this.sweepProjectile(start, projectile.mesh.position, Number(projectile.radius ?? .5), playerOnly, useJolt)[0];
      if (!hit) return;
      manager.damagePlayer?.(projectile.damage, projectile.patternId, projectile.id);
      pool.release(projectile);
    }, { forward: true });
  }

  applyKnockback(actor, impulse) {
    const object = actor?.group || actor;
    const body = this.actorBodies.get(object);
    if (!body) return false;
    const centerOffset = body.userData.centerOffset;
    Object.assign(body.position, object.position);
    body.position.y += centerOffset;
    Object.assign(body.previous, body.position);
    const previousType = body.type;
    body.type = "dynamic";
    body.applyImpulse(impulse);
    body.integrate(this.world.fixedDt, { x: 0, y: 0, z: 0 });
    body.type = previousType;
    object.position.set?.(body.position.x, body.position.y - centerOffset, body.position.z);
    return true;
  }

  mountDiagnostics() {
    if (typeof document === "undefined" || !/^(localhost|127\.0\.0\.1)$/.test(location.hostname)) return;
    const node = document.getElementById("zeknova-physics-runtime-qa") || document.body.appendChild(document.createElement("span"));
    node.id = "zeknova-physics-runtime-qa";
    node.setAttribute("aria-hidden", "true");
    node.style.cssText = "position:fixed;left:0;top:0;opacity:0;pointer-events:none;z-index:-1";
    this.qaNode = node;
    this.qaTimer = setInterval(() => { node.textContent = JSON.stringify(this.report()); }, 500);
  }

  report() {
    return Object.freeze({
      ...this.world.report(),
      integration: "compatibility-safe authoritative actor bridge",
      projectileBackend: this.projectileBackend,
      projectileSweeps: this.queries?.sweeps ?? 0,
      backendError: this.backendError ?? null,
      picassoCollisionExcluded: true,
      primeMayAdviseTierOnly: true,
      gameplayAuthority: "canonical game runtime",
    });
  }

  dispose() {
    if (!this.installed) return;
    this.installed = false;
    this.queryTicket = null;
    globalThis.cancelAnimationFrame?.(this.frame);
    clearInterval(this.qaTimer);
    this.qaNode?.remove();
    this.debug?.dispose();
    for (const { owner, method, original, wrapped } of this.wrappers) {
      if (owner[method] === wrapped) owner[method] = original;
    }
    this.wrappers.length = 0;
    if (globalThis.ZekNovaPhysics === this.diagnostics) delete globalThis.ZekNovaPhysics;
    this.queries?.dispose();
    this.queries = null;
    for (const body of this.actorBodies.values()) this.world.removeBody(body);
    this.actorBodies.clear();
  }
}
