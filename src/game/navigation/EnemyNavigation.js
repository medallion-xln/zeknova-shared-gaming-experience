import { captureNavigationSurface, navigationRevision } from "./NavigationSurface.js";

const workerUrl = new URL("../../../assets/vendor/recast-navigation/worker.js", import.meta.url);
const waypointRadius = 0.8;
const goalTolerance = 2.5;
const pathLifetime = 1800;
const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

export class EnemyNavigation {
  constructor(game) {
    this.game = game;
    this.routes = new WeakMap();
    this.pending = new Map();
    this.generation = 0;
    this.requestId = 0;
    this.stats = { meshes: 0, queries: 0, paths: 0, steering: 0 };
  }

  start() {
    if (typeof Worker !== "function") return null;
    this.worker = new Worker(workerUrl, { type: "module" });
    this.worker.onmessage = ({ data }) => this.receive(data);
    this.worker.onerror = () => this.fail("The Recast worker could not load.");
    this.game.enemyNavigation = this;
    this.timer = setInterval(() => this.refresh(), 1250);
    this.refresh();
    return this;
  }

  async refresh() {
    if (this.game.disposed) return this.dispose();
    if (!this.worker || this.building) return;
    const { terrain, buildings } = this.game;
    if (!terrain?.heightAt || !terrain.isWaterAt || !terrain.isObstacleAt) return;
    const revision = navigationRevision(terrain, buildings?.records);
    if (terrain === this.terrain && revision === this.revision) return;
    this.terrain = terrain;
    this.terrainRevision = terrain.navigationRevision;
    this.revision = revision;
    this.ready = false;
    this.building = true;
    this.routes = new WeakMap();
    this.pending.clear();
    const generation = ++this.generation;
    try {
      const surface = await captureNavigationSurface(terrain, buildings?.records, {
        cancelled: () => !this.worker || this.game.disposed || this.game.terrain !== terrain,
      });
      if (!surface) {
        this.building = false;
        this.terrain = null;
        return;
      }
      this.worker.postMessage({ type: "build", generation, surface }, [surface.positions.buffer, surface.indices.buffer]);
    } catch (error) {
      this.fail(error.message);
    }
  }

  receive(data) {
    if (data.generation !== this.generation) return;
    if (data.type === "built") {
      this.ready = true;
      this.building = false;
      this.error = null;
      this.stats.meshes++;
    } else if (data.type === "error") {
      // A later terrain revision may have valid walkable geometry again.
      this.building = false;
      this.error = data.message;
    } else if (data.type === "route") {
      const route = this.pending.get(data.id);
      if (!route) return;
      this.pending.delete(data.id);
      route.id = null;
      route.path = data.path;
      route.cursor = 0;
      if (route.path.length) this.stats.paths++;
    }
  }

  /** Replace the AI's movement direction while leaving the native animation, speed and attacks in charge. */
  steer(enemy, direction) {
    if (!this.worker || !this.ready || this.terrain !== this.game.terrain || this.game.disposed
      || this.terrainRevision !== this.terrain.navigationRevision || enemy.userData?.guardian || enemy.userData?.isMissionBoss || enemy.userData?.commissioningId) return;
    const position = enemy.position;
    const start = { x: position.x, y: position.y, z: position.z };
    const target = { x: start.x + direction.x, z: start.z + direction.z };
    const approach = this.game.sentinelGrid?.approach(enemy, target);
    const goal = approach ?? target;
    if (distance(start, goal) < 2.5) return;
    if (Math.abs(goal.x) > 82 || Math.abs(goal.z) > 82) return;
    let route = this.routes.get(enemy);
    if (!route) {
      route = { id: null, path: [], cursor: 0, goal, expires: 0 };
      this.routes.set(enemy, route);
    }
    const now = performance.now();
    const goalChanged = distance(goal, route.goal) > goalTolerance || (route.adaptive && !this.game.sentinelGrid);
    if (goalChanged || now >= route.expires) {
      if (route.id !== null) this.pending.delete(route.id);
      if (goalChanged) route.path = [];
      if (this.pending.size >= 24) {
        for (const [id, pending] of this.pending) if (pending.expires < now) this.pending.delete(id);
      }
      if (this.pending.size < 24) {
        route.id = ++this.requestId;
        route.expires = now + pathLifetime;
        route.goal = goal;
        route.adaptive = !!approach;
        this.pending.set(route.id, route);
        goal.y = this.terrain.heightAt(goal.x, goal.z);
        this.worker.postMessage({ type: "route", generation: this.generation, id: route.id, start, goal });
        this.stats.queries++;
      }
    }
    while (route.cursor < route.path.length && distance(position, route.path[route.cursor]) <= waypointRadius) route.cursor++;
    const next = route.path[route.cursor];
    if (next) {
      direction.set(next.x - start.x, 0, next.z - start.z);
      this.stats.steering++;
    }
  }

  report() {
    return { ready: Boolean(this.ready), error: this.error ?? null, ...this.stats };
  }

  fail(message) {
    this.error = message;
    this.dispose({ keepDiagnostics: true });
  }

  dispose({ keepDiagnostics = false } = {}) {
    this.ready = false;
    this.building = false;
    clearInterval(this.timer);
    this.worker?.terminate();
    this.worker = null;
    this.pending.clear();
    if (!keepDiagnostics && this.game.enemyNavigation === this) delete this.game.enemyNavigation;
  }
}

export function createEnemyNavigationPlugin() {
  return {
    id: "enemy-navigation",
    requires: ["game-project"],
    install() {
      const game = globalThis.ZekNovaGame;
      if (game) return new EnemyNavigation(game).start();
    },
    dispose(_ctx, navigation) { navigation?.dispose(); },
  };
}
