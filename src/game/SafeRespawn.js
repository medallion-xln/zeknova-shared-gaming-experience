/**
 * Dry-ground respawn.
 *
 * The runtime bundle extracts a downed officer to a hard-coded point (0, 6) with no
 * water check, and its findSafeSpawn() only keeps clear of the river, not of other
 * water. This installer leaves the bundle untouched: after any extraction (health
 * restored from 0) or Position reset, if the officer landed within `clearance`
 * metres of water, it moves them to the nearest dry, walkable, obstacle-free spot
 * that has that clearance. ?safeRespawn=0 disables it.
 */

/** Smallest horizontal distance (m) from (x, z) to water, sampled out to `limit`. */
export function waterDistance(terrain, x, z, limit = 10) {
  if (terrain.isWaterAt(x, z, .3)) return 0;
  for (let r = 1; r <= limit; r += 1) {
    const n = Math.max(8, Math.ceil(r * 2 * Math.PI / 1.5));
    for (let i = 0; i < n; i++) {
      const a = i / n * Math.PI * 2;
      if (terrain.isWaterAt(x + Math.cos(a) * r, z + Math.sin(a) * r, .3)) return r;
    }
  }
  return Infinity;
}

/** Nearest spot to (x, z) that is dry, walkable and at least `clearance` m from water. */
export function findDryRespawn(terrain, x, z, { clearance = 8, maxRadius = 72, bound = 82 } = {}) {
  const ok = (px, pz) => {
    const h = terrain.heightAt(px, pz);
    if (!(h < 16) || terrain.isObstacleAt?.(px, pz, .8)) return false;
    if ((terrain.riverDistanceAt?.(px, pz) ?? Infinity) <= 7.5) return false;
    const slope = Math.abs(terrain.heightAt(px + 1.2, pz) - terrain.heightAt(px - 1.2, pz)) + Math.abs(terrain.heightAt(px, pz + 1.2) - terrain.heightAt(px, pz - 1.2));
    if (slope >= 3.8) return false;
    return waterDistance(terrain, px, pz, clearance) > clearance;
  };
  for (let r = 0; r <= maxRadius; r += 2) {
    const n = r === 0 ? 1 : Math.max(16, Math.ceil(r * 1.7));
    for (let i = 0; i < n; i++) {
      const a = i / n * Math.PI * 2;
      const px = Math.max(-bound, Math.min(bound, x + Math.cos(a) * r)), pz = Math.max(-bound, Math.min(bound, z + Math.sin(a) * r));
      if (ok(px, pz)) return { x: px, y: terrain.heightAt(px, pz), z: pz };
    }
  }
  return null;
}

export function installSafeRespawn(game, { clearance = 8 } = {}) {
  if (!game?.terrain || !game.player || game.safeRespawn) return game?.safeRespawn ?? null;
  const nativeEnemies = game.updateEnemies, hadEnemies = Object.prototype.hasOwnProperty.call(game, 'updateEnemies');
  const nativeReset = game.resetPlayerPosition, hadReset = Object.prototype.hasOwnProperty.call(game, 'resetPlayerPosition');
  const log = [];
  function remember(entry) {
    log.push(entry);
    if (log.length > 20) log.shift();
  }
  function correct(reason) {
    const t = game.terrain, p = game.player.group.position;
    const before = waterDistance(t, p.x, p.z, clearance);
    if (before > clearance) { remember({ reason, moved: false, waterDistance: before }); return false; }
    const spot = findDryRespawn(t, p.x, p.z, { clearance });
    if (!spot) { remember({ reason, moved: false, waterDistance: before, failed: true }); return false; }
    const from = [p.x, p.y, p.z];
    p.set(spot.x, spot.y, spot.z);
    game.player.velocity?.set?.(0, 0, 0);
    game.player.setMoveTarget?.(null);
    game.alignExploreCameraToPlayer?.();
    remember({ reason, moved: true, from, to: [spot.x, spot.y, spot.z], waterDistanceBefore: before, waterDistanceAfter: waterDistance(t, spot.x, spot.z, clearance + 2) });
    return true;
  }
  game.updateEnemies = function (...args) {
    const officer = this.player, downed = !!officer && officer.health <= 0;
    const result = nativeEnemies.apply(this, args);
    // Extraction: the officer was down at the start of this step and is restored now.
    if (downed && this.player === officer && officer.health > 0) correct('extraction');
    return result;
  };
  if (typeof nativeReset === 'function') game.resetPlayerPosition = function (...args) {
    const result = nativeReset.apply(this, args);
    correct('position-reset');
    return result;
  };
  const nativeDispose = game.dispose;
  function dispose() {
    if (hadEnemies) game.updateEnemies = nativeEnemies; else delete game.updateEnemies;
    if (typeof nativeReset === 'function') { if (hadReset) game.resetPlayerPosition = nativeReset; else delete game.resetPlayerPosition; }
    delete game.safeRespawn;
  }
  game.dispose = function (...args) { dispose(); game.dispose = nativeDispose; return nativeDispose.apply(this, args); };
  game.safeRespawn = { clearance, get log() { return log.slice(); }, correct, dispose };
  return game.safeRespawn;
}
