// ZGE-30 certification in the running game (campaign route, real keys and mouse).
// usage: node scripts/zge30/certify.mjs <outDir> <rank> [renderer=default|webgl]
// Sections: movement (idle/walk/sprint/strafe/jump/camera turn), target tracking,
// super (cannon ranks) with straightness/muzzle/damage/cleanup/audio, cover,
// peaceful lane, kill, death mid-charge + respawn, interior fixture.
import { bootGame, dismissModals, measureFn, save, sleep } from './lib.mjs';

const [outDir, rank = 'ensign', renderer = 'default'] = process.argv.slice(2);
const run = await bootGame({ rank, renderer, outDir });
const { page, log } = run;
const out = { rank, renderer, startedAt: new Date().toISOString(), sections: {} };
const persist = () => save(`${outDir}/certify-${rank}-${renderer}.json`, { ...out, log });
const S = out.sections;
const canvas = page.locator('#viewport canvas');

async function section(name, fn) {
  try { S[name] = await fn(); } catch (e) { S[name] = { failure: String(e.stack || e).slice(0, 700) }; }
  persist(); console.log(name, JSON.stringify(S[name]).slice(0, 400));
}

try {
  await dismissModals(page);
  out.renderer = await page.evaluate(() => { const r = ZekNovaGame.renderer; return r.backend?.isWebGPUBackend ? 'webgpu' : 'webgl2'; });
  out.installed = await page.evaluate(() => ZekNovaGame.companionDrone?.version ?? null);
  // Page helpers: quiet arena (no spawns), sampler, enemy staging.
  await page.evaluate(m => {
    const g = ZekNovaGame; window.__measure = new Function('return (' + m + ')()');
    g.diplomacyShown = true; clearTimeout(g.diplomacyTimer); g.reconciliationNonlethal = false;
    if (g.mode === 'command') g.toggleMode();
    g.__pool = g.enemies.splice(0); for (const e of g.__pool) e.visible = false;
    g.__spawn = [g.spawnEnemy, g.processEnemySpawning]; g.spawnEnemy = () => null; g.processEnemySpawning = () => {};
    window.__quiet = setInterval(() => { for (const e of g.enemies) if (!e.userData.__zge30) { e.visible = false; } g.enemies = g.enemies.filter(e => e.userData.__zge30); }, 50);
    window.__sample = () => {
      const c = g.companionDrone?.state, cam = g.camera.position, m = window.__measure(), p = g.player.group.position, v = g.player.velocity;
      return { t: Math.round(performance.now()), m: { cal: m.calibrated, aim: m.aimOverlapCalibrated, vtx: m.drone?.heightFrac, camDist: m.camDist }, c: c && { mode: c.mode, yaw: c.yaw, pitch: c.pitch, rate: c.rate, world: c.world, slot: c.slot, alpha: c.alpha, aim: c.aimTarget, stowed: c.stowed, slotIndex: c.slotIndex, offErr: c.offsetError, mirror: c.mirror, guard: c.guard }, cam: [cam.x, cam.y, cam.z], camHead: Math.hypot(cam.x - p.x, cam.y - p.y - 1.44, cam.z - p.z), p: [p.x, p.y, p.z], py: g.player.group.rotation.y, v: [v?.x ?? 0, v?.z ?? 0], hp: g.player.health };
    };
    window.__stage = (bearing, dist, opts = {}) => {
      // Stalker/saboteur/spitter honour the position hold; world Juggernauts snap back to their slots.
      const order = opts.type ? [opts.type] : ['stalker', 'saboteur', 'spitter', 'skyray'];
      let pick = order.map(t => g.__pool.find(e => !e.userData.isMissionBoss && e.userData.enemyType === t && !e.userData.worldJuggernautSlot)).find(Boolean);
      if (!pick) {
        // Spawn one through the game's own spawner (the pool only had slot-bound world Juggernauts).
        const before = new Set(g.enemies);
        g.__spawn[0].call(g, true, opts.type ?? 'stalker');
        pick = g.enemies.find(e => !before.has(e)) ?? null;
        if (pick) g.enemies.splice(g.enemies.indexOf(pick), 1);
      }
      pick ??= g.__pool.find(e => !e.userData.isMissionBoss && !e.userData.worldJuggernautSlot) ?? g.__pool[0];
      g.__pool = g.__pool.filter(e => e !== pick);
      const cam = g.camera.getWorldDirection(g.player.group.position.clone()); const yaw = Math.atan2(cam.x, cam.z) + bearing;
      const p = g.player.group.position, x = p.x + Math.sin(yaw) * dist, z = p.z + Math.cos(yaw) * dist;
      pick.position.set(x, g.terrain.heightAt(x, z), z); pick.visible = true;
      // Hostility is owned by the game's diplomacy sync each frame; defenseObjectiveMission is the
      // bundle's own always-hostile flag. Peaceful staging relies on real peace (see superPeaceful).
      Object.assign(pick.userData, { __zge30: true, defenseObjectiveMission: !opts.peaceful, hostile: opts.peaceful ? false : true, guardian: !!opts.peaceful, health: opts.hp ?? 1000, maxHealth: Math.max(opts.hp ?? 1000, Number(pick.userData.maxHealth ?? 0)), speed: 0, roleState: 'emerged' });
      pick.userData.__zge30Speed = pick.userData.speed; pick.userData.frozen = true;
      if (!g.enemies.includes(pick)) g.enemies.push(pick);
      return { type: pick.userData.enemyType, at: [x, pick.position.y, z], uuid: pick.uuid };
    };
    // Find a bearing (relative to the camera) whose lane from the muzzle to a chest-height point is clear.
    window.__clearBearing = (dist, prefer = 0) => {
      const cd = g.companionDrone, m = cd?.muzzleWorld?.(); if (!m) return prefer;
      const camF = g.camera.getWorldDirection(g.player.group.position.clone()), base = Math.atan2(camF.x, camF.z), p = g.player.group.position;
      for (const b of [prefer, .15, -.15, .3, -.3, .45, -.45, .6, -.6, .8, -.8, 1.0, -1.0, 1.3, -1.3]) {
        const yaw = base + b, x = p.x + Math.sin(yaw) * dist, z = p.z + Math.cos(yaw) * dist, y = g.terrain.heightAt(x, z) + 1.6;
        const d = [x - m[0], y - m[1], z - m[2]], L = Math.hypot(...d);
        const tr = cd.traceCover(m, d, L + 1);
        if (!tr.kind && !g.terrain.isWaterAt?.(x, z, .5) && !g.terrain.isObstacleAt?.(x, z, 1.2)) return b;
      }
      return null;
    };
    window.__byUuid = id => g.enemies.find(e => e.uuid === id) ?? g.__pool.find(e => e.uuid === id);
    window.__clearStaged = () => { for (const e of g.enemies.splice(0)) { e.visible = false; delete e.userData.__zge30; delete e.userData.defenseObjectiveMission; g.__pool.push(e); } };
    // Hold staged enemies in place (AI would otherwise walk them off the mark).
    window.__hold = new Map();
    const native = g.updateEnemyUnit;
    if (native && !g.__zge30Hold) { g.__zge30Hold = true; g.updateEnemyUnit = function (e, ...a) { if (e.userData.__zge30) { const p = e.position.clone(); const r = native.call(this, e, ...a); if (Number(e.userData.health) > 0) e.position.copy(p); return r; } return native.call(this, e, ...a); }; }
  }, (await import('./lib.mjs')).measureFn.toString());
  await canvas.click({ position: { x: 640, y: 400 } }).catch(() => {}); await canvas.focus().catch(() => {});
  await page.evaluate(() => window.__clearStaged());
  // Same flat, open test site for every rank (spawns differ: the lieutenant spawns on a ledge).
  out.site = await page.evaluate(() => {
    const g = ZekNovaGame, t = g.terrain; g.diplomacyTension = 100;
    const ok = (x, z) => { const h = t.heightAt(x, z); if (t.isWaterAt?.(x, z, 1) || t.isObstacleAt?.(x, z, 1.5)) return null;
      let worst = 0; for (let a = 0; a < 12; a++) for (const r of [4, 9, 15]) { const X = x + Math.cos(a / 12 * Math.PI * 2) * r, Z = z + Math.sin(a / 12 * Math.PI * 2) * r; if (t.isWaterAt?.(X, Z, .3)) return null; if (r <= 4 && t.isObstacleAt?.(X, Z, .8)) return null; worst = Math.max(worst, Math.abs(t.heightAt(X, Z) - h)); }
      return worst; };
    let best = null;
    for (let r = 0; r <= 60; r += 4) for (let a = 0; a < Math.max(1, r * 1.5); a++) { const x = Math.cos(a / Math.max(1, r * 1.5) * Math.PI * 2) * r, z = 6 + Math.sin(a / Math.max(1, r * 1.5) * Math.PI * 2) * r; const w = ok(x, z); if (w !== null && (!best || w < best.w)) best = { x, z, w }; if (best && best.w < .6) break; }
    if (best) { g.player.group.position.set(best.x, t.heightAt(best.x, best.z), best.z); g.player.velocity?.set?.(0, 0, 0); }
    return best;
  });
  await sleep(1200);
  await sleep(2500);
  await page.screenshot({ path: `${outDir}/default-camera-${rank}-${renderer}.png` });

  // ---------------- movement ----------------
  await section('movement', async () => {
    const segs = {};
    const sampleFor = async (label, ms, action) => {
      const rows = [];
      const t0 = Date.now(); if (action) await action('down');
      while (Date.now() - t0 < ms) { rows.push(await page.evaluate(() => window.__sample())); await sleep(90); }
      if (action) await action('up');
      segs[label] = summarize(rows); segs[label].raw = rows.filter((_, i) => i % 3 === 0).map(r => ({ t: r.t, h: r.m.cal?.heightFrac, aim: r.m.aim, camD: r.m.camDist, camHead: +r.camHead.toFixed(2), mirror: r.c?.mirror, guard: r.c?.guard, slotIdx: r.c?.slotIndex, offErr: r.c?.offErr && +r.c.offErr.toFixed(2), a: r.c && +r.c.alpha.toFixed(2) }));
    };
    const keys = list => async phase => { for (const k of (phase === 'down' ? list : [...list].reverse())) await page.keyboard[phase](k); };
    await sampleFor('idle', 2000);
    await sampleFor('walk', 2200, keys(['w']));
    await sleep(500);
    await sampleFor('sprint', 2200, keys(['Shift', 'w']));
    await sleep(500);
    await sampleFor('strafeLeft', 1500, keys(['a']));
    await sampleFor('strafeRight', 1500, keys(['d']));
    await sampleFor('backpedal', 1500, keys(['s']));
    await sampleFor('jump', 1300, async ph => { if (ph === 'down') await page.keyboard.press('Space'); });
    await sampleFor('cameraTurn', 1800, async ph => {
      if (ph !== 'down') return;
      await page.mouse.move(640, 400); await page.mouse.down({ button: 'right' });
      for (let i = 0; i < 20; i++) { await page.mouse.move(640 + i * 18, 400); await sleep(40); }
      await page.mouse.up({ button: 'right' });
    });
    await sampleFor('settle', 1500);
    return segs;
  });

  // ---------------- target tracking ----------------
  await section('tracking', async () => {
    const r = {};
    await page.evaluate(() => window.__clearStaged());
    const a = await page.evaluate(() => window.__stage(.9, 11));
    const rowsA = []; for (let i = 0; i < 18; i++) { rowsA.push(await page.evaluate(() => window.__sample())); await sleep(90); }
    r.first = { staged: a, ...trackError(rowsA, a.at) };
    // Switch to a target behind-right: must take the shortest path, no overshoot.
    await page.evaluate(() => window.__clearStaged());
    const b = await page.evaluate(() => window.__stage(-2.3, 12));
    const rowsB = []; for (let i = 0; i < 22; i++) { rowsB.push(await page.evaluate(() => window.__sample())); await sleep(70); }
    r.switch = { staged: b, ...trackError(rowsB, b.at), path: turnPath(rowsB) };
    await page.evaluate(() => window.__clearStaged());
    const rowsC = []; for (let i = 0; i < 26; i++) { rowsC.push(await page.evaluate(() => window.__sample())); await sleep(90); }
    const last = rowsC.at(-1);
    r.release = { finalYawErrorToFacingDeg: +(Math.abs(wrap(last.c.yaw - last.py)) * 180 / Math.PI).toFixed(2), path: turnPath(rowsC), modes: [...new Set(rowsC.map(x => x.c.mode))] };
    return r;
  });

  // ---------------- super ----------------
  const cannonRank = rank === 'ensign'; // owner decision 2026-11-23: drone only
  async function fireAndWatch(label, { stage = null, beforeFire = null, interrupt = null } = {}) {
    await page.evaluate(() => window.__clearStaged());
    let staged = null;
    if (stage) {
      const laneDist = stage[1] + (stage[2]?.behind ? 6 : 0);
      const bearing = stage[3] === 'raw' ? stage[0] : await page.evaluate(([d, b]) => window.__clearBearing(d, b), [laneDist, stage[0]]);
      if (bearing === null) return { skipped: 'no clear lane found near the officer' };
      staged = await page.evaluate(([b, d, o]) => window.__stage(b, d, o), [bearing, stage[1], stage[2]]);
      staged.bearing = bearing;
      if (stage[2]?.behind) staged.behind = await page.evaluate(([b, d, o]) => window.__stage(b, d, o), [bearing, stage[1] + 6, stage[2].behind]);
    }
    if (beforeFire) await page.evaluate(beforeFire);
    await sleep(900);
    const pre = await page.evaluate(() => {
      const g = ZekNovaGame, e = g.sound?.engine; g.specialAttackGauge = 100; g.updateHud?.(true);
      return { voices: e?.voices?.size ?? null, slots: e ? [...e.slots.keys()] : null, geometries: g.renderer.info?.memory?.geometries, textures: g.renderer.info?.memory?.textures, fires: g.companionDrone?.cannon.fires ?? 0, xp: g.player.xp };
    });
    const healthOf = uuid => page.evaluate(id => { const e = window.__byUuid(id); return e ? +Number(e.userData.health).toFixed(2) : null; }, uuid);
    const h0 = staged ? await healthOf(staged.uuid) : null;
    await page.keyboard.press('q');
    // Per-frame recorder inside the page.
    const frames = await page.evaluate(async interrupt => {
      const g = ZekNovaGame, cd = g.companionDrone, rows = [], t0 = performance.now();
      const vfx = g.scene.getObjectByName('ZGE30CompanionCannonVFX');
      let interrupted = false;
      while (performance.now() - t0 < 3600) {
        await new Promise(requestAnimationFrame);
        const c = cd?.cannon; const st = cd?.state;
        const core = vfx?.children?.[0]?.children?.[2];
        const shown = o => { for (let x = o; x; x = x.parent) { if (!x.visible) return false; if (x === g.scene) return true; } return false; };
        rows.push({ t: Math.round(performance.now() - t0), phase: c?.phase, locked: c?.locked, yaw: st?.yaw, pitch: st?.pitch, muzzle: cd?.muzzleWorld?.(), coreVisible: !!core && shown(core), corePos: core && shown(core) ? core.position.toArray() : null, coreQuat: core && shown(core) ? core.quaternion.toArray() : null, coreScale: core && shown(core) ? core.scale.toArray() : null, inScene: !!vfx?.parent });
        if (interrupt && !interrupted && c?.phase === interrupt.phase && performance.now() - t0 > interrupt.after) { interrupted = true; new Function(interrupt.code)(); }
        if (!c?.active && rows.length > 5 && rows.at(-2)?.phase !== 'idle' && c?.phase === 'idle') { if (rows.length > 8) break; }
      }
      return rows;
    }, interrupt);
    await sleep(500);
    const h1 = staged ? await healthOf(staged.uuid) : null;
    await sleep(700);
    const h2 = staged ? await healthOf(staged.uuid) : null;
    const behindHealth = staged?.behind ? await healthOf(staged.behind.uuid) : null;
    if (staged && h2 !== null && h2 <= 0) await sleep(2500);
    const alive = staged ? await page.evaluate(id => { const e = window.__byUuid(id); return e ? { visible: e.visible, inEnemies: ZekNovaGame.enemies.includes(e), dead: Number(e.userData.health) <= 0 } : null; }, staged.uuid) : null;
    const post = await page.evaluate(() => {
      const g = ZekNovaGame, e = g.sound?.engine, c = g.companionDrone.cannon;
      return { voices: e?.voices?.size ?? null, slots: e ? [...e.slots.keys()] : null, geometries: g.renderer.info?.memory?.geometries, textures: g.renderer.info?.memory?.textures, cannon: { fires: c.fires, aborted: c.aborted, lastEnd: c.lastEnd, last: c.log.at(-1) ?? null }, vfx: g.companionDrone.vfx, events: (e?.events ?? []).slice(-14).map(x => x.key), xp: g.player.xp, gauge: g.specialAttackGauge };
    });
    const res = { staged, h0, h1, h2, behindHealth, alive, pre, post, ...beamAnalysis(frames) };
    return res;
  }

  if (cannonRank) {
    await section('superHit', async () => {
      const r = await fireAndWatch('hit', { stage: [0, 12, { hp: 1000 }] });
      await page.screenshot({ path: `${outDir}/super-after-${rank}-${renderer}.png` });
      return r;
    });
    // Mid-beam screenshot (straight beam visual evidence).
    await section('superScreenshot', async () => {
      await page.evaluate(() => window.__clearStaged());
      const st = await page.evaluate(() => window.__stage(.12, 15, { hp: 1000 }));
      await sleep(900);
      await page.evaluate(() => { ZekNovaGame.specialAttackGauge = 100; });
      await page.keyboard.press('q');
      await page.waitForFunction(() => ZekNovaGame.companionDrone.cannon.phase === 'charge', null, { timeout: 3000 });
      await sleep(500); await page.screenshot({ path: `${outDir}/super-charge-${rank}-${renderer}.png` });
      await page.waitForFunction(() => ZekNovaGame.companionDrone.cannon.phase === 'fire', null, { timeout: 3000 });
      await sleep(120); await page.screenshot({ path: `${outDir}/super-fire-${rank}-${renderer}.png` });
      await sleep(330); await page.screenshot({ path: `${outDir}/super-fire2-${rank}-${renderer}.png` });
      await page.waitForFunction(() => !ZekNovaGame.companionDrone.cannon.active, null, { timeout: 5000 });
      return { staged: st.type };
    });
    await section('superKill', async () => fireAndWatch('kill', { stage: [0, 10, { hp: 40 }] }));
    await section('superNoTarget', async () => fireAndWatch('none', {}));
    await section('superPeaceful', async () => {
      // Real peace: every ZekNovan becomes a guardian; the hostile behind is a defense-objective raider.
      await page.evaluate(() => { const g = ZekNovaGame; g.__dip = [g.diplomacyOutcome, g.diplomacyTension]; g.diplomacyOutcome = 'negotiate'; g.diplomacyTension = 30; });
      const r = await fireAndWatch('peaceful', { stage: [0, 8, { hp: 100, peaceful: true, behind: { hp: 1000 } }] });
      r.flags = await page.evaluate(() => ZekNovaGame.enemies.map(e => ({ type: e.userData.enemyType, guardian: !!e.userData.guardian, hostile: !!e.userData.hostile, hp: Math.round(e.userData.health) })));
      await page.evaluate(() => { const g = ZekNovaGame; [g.diplomacyOutcome, g.diplomacyTension] = g.__dip; g.diplomacyTension = 100; });
      return r;
    });
    await section('superCover', async () => {
      // A wall between the officer and the hostile; the beam must stop at it.
      await page.evaluate(async () => {
        const T = await import('/assets/vendor/three.module.min.js'), { createInteriorCollision } = await import('/src/game/InteriorCollision.js');
        const g = ZekNovaGame, cam = g.camera.getWorldDirection(new T.Vector3()); const bearing = window.__clearBearing(13, 0) ?? 0; window.__coverBearing = bearing; const yaw = Math.atan2(cam.x, cam.z) + bearing, p = g.player.group.position;
        const c = new T.Vector3(p.x + Math.sin(yaw) * 6, 0, p.z + Math.cos(yaw) * 6); c.y = g.terrain.heightAt(c.x, c.z);
        const wall = new T.Mesh(new T.BoxGeometry(6, 5, .5), new T.MeshStandardMaterial({ color: '#5d6378' }));
        wall.position.set(c.x, c.y + 2.5, c.z); wall.rotation.y = yaw; g.scene.add(wall); wall.updateMatrixWorld();
        g.__wall = wall; g.__wallPrev = g.interiorCollision; const box = new T.Box3().setFromObject(wall);
        const prev = g.interiorCollision, mine = createInteriorCollision([box]);
        g.interiorCollision = { clipCamera: (a, b) => Math.min(prev?.clipCamera?.(a, b) ?? 1, mine.clipCamera(a, b)), clipOfficer: (a, b) => Math.min(prev?.clipOfficer?.(a, b) ?? 1, mine.clipOfficer(a, b)) };
      });
      const bearing = await page.evaluate(() => window.__coverBearing);
      const r = await fireAndWatch('cover', { stage: [bearing, 13, { hp: 1000 }, 'raw'] });
      await page.screenshot({ path: `${outDir}/super-cover-${rank}-${renderer}.png` });
      await page.evaluate(() => { const g = ZekNovaGame; g.__wall.removeFromParent(); g.__wall.geometry.dispose(); g.__wall.material.dispose(); g.interiorCollision = g.__wallPrev; });
      return r;
    });
    await section('superDeathInterrupt', async () => {
      const r = await fireAndWatch('death', { stage: [0, 12, { hp: 1000 }], interrupt: { phase: 'charge', after: 450, code: 'ZekNovaGame.player.health = 0' } });
      // Respawn: wait for extraction and confirm the companion is back beside the officer.
      const deathLog = [];
      for (let i = 0; i < 16; i++) { deathLog.push(await page.evaluate(() => { const g = ZekNovaGame; return { hp: g.player.health, until: g.deathStateUntil ?? null, paused: !!g.paused, mode: g.mode, modal: document.documentElement.hasAttribute('data-game-input-modal') }; })); await sleep(500); }
      r.deathLog = deathLog.filter((x, i) => i % 3 === 0);
      r.respawn = await page.evaluate(() => { const g = ZekNovaGame, s = g.companionDrone.state, p = g.player.group.position; return { hp: g.player.health, snaps: s.stats.snaps, dist: +Math.hypot(s.world[0] - p.x, s.world[2] - p.z).toFixed(2), visible: g.player.machine.visible, mode: s.mode }; });
      return r;
    });
  } else {
    await section('superNativeUnchanged', async () => {
      await page.evaluate(() => window.__clearStaged());
      const st = await page.evaluate(() => window.__stage(0, 10, { hp: 1000 }));
      await sleep(600);
      await page.evaluate(() => { ZekNovaGame.specialAttackGauge = 100; });
      await page.keyboard.press('q'); await sleep(1800);
      return page.evaluate(id => { const g = ZekNovaGame, e = window.__byUuid(id); const m = g.player.machine; return { gauge: g.specialAttackGauge, health: e ? Number(e.userData.health) : null, cannonFires: g.companionDrone?.cannon.fires ?? null, hudTitle: document.querySelector('#special-attack-status strong')?.textContent ?? null, machineScale: m.scale.x, machineLocal: m.position.toArray().map(v => +v.toFixed(2)), mode: g.companionDrone?.state.mode, lens: !!m.getObjectByName('ZGE30 chest emitter') }; }, st.uuid);
    });
  }

  // ---------------- interior fixture (ZGE-25 doorway, corridor, 2.2 m ceiling) ----------------
  await section('interior', async () => {
    await page.evaluate(() => window.__clearStaged());
    // Re-seat at the open test site so the corridor is walkable.
    if (out.site) { await page.evaluate(s => { const g = ZekNovaGame; g.player.group.position.set(s.x, g.terrain.heightAt(s.x, s.z), s.z); }, out.site); await sleep(1500); }
    const layout = await page.evaluate(async () => {
      const T = await import('/assets/vendor/three.module.min.js'), { createInteriorCollision } = await import('/src/game/InteriorCollision.js');
      const g = ZekNovaGame, cam = g.camera.getWorldDirection(new T.Vector3()), yaw = Math.atan2(cam.x, cam.z);
      g.player.group.rotation.y = yaw;
      const o = g.player.group.position.clone(), rot = new T.Quaternion().setFromAxisAngle(new T.Vector3(0, 1, 0), yaw);
      const defs = [[-2.9, 0, 1.30, -.57, 2.20, 1.55], [.57, 0, 1.30, 2.9, 2.20, 1.55], [-1.38, 0, 1.55, -1.14, 2.26, 4.7], [1.14, 0, 1.55, 1.38, 2.26, 4.7], [-1.37, 2.20, 1.30, 1.37, 2.43, 4.7]];
      const boxes = [], meshes = [], material = new T.MeshStandardMaterial({ color: '#60698c', roughness: .76 });
      for (const [x, y, z, X, Y, Z] of defs) {
        const mesh = new T.Mesh(new T.BoxGeometry(X - x, Y - y, Z - z), material);
        mesh.position.copy(o).add(new T.Vector3((x + X) / 2, (y + Y) / 2, (z + Z) / 2).applyQuaternion(rot)); mesh.quaternion.copy(rot);
        g.scene.add(mesh); mesh.updateMatrixWorld(); boxes.push(new T.Box3().setFromObject(mesh)); meshes.push(mesh);
      }
      g.__interior = { meshes, prev: g.interiorCollision, boxes };
      g.interiorCollision = createInteriorCollision(boxes);
      window.__insideBox = () => {
        const m = g.player.machine, lb = g.companionDrone.localBox(); if (!lb) return null;
        const box = new T.Box3(new T.Vector3(...lb.min), new T.Vector3(...lb.max)).applyMatrix4(m.matrixWorld);
        let worst = 0; for (const b of boxes) { if (!box.intersectsBox(b)) continue; const i = box.clone().intersect(b), s = i.getSize(new T.Vector3()); worst = Math.max(worst, Math.min(s.x, s.y, s.z)); }
        return { penetration: +worst.toFixed(3), top: +box.max.y.toFixed(2), ceiling: +(o.y + 2.2).toFixed(2) };
      };
      return { origin: o.toArray(), yaw };
    });
    const rows = [];
    await page.keyboard.down('w');
    const t0 = Date.now();
    while (Date.now() - t0 < 1900) { rows.push({ ...(await page.evaluate(() => window.__sample())), inside: await page.evaluate(() => window.__insideBox()) }); await sleep(80); }
    await page.keyboard.up('w');
    for (let i = 0; i < 8; i++) { rows.push({ ...(await page.evaluate(() => window.__sample())), inside: await page.evaluate(() => window.__insideBox()) }); await sleep(80); }
    await page.screenshot({ path: `${outDir}/interior-${rank}-${renderer}.png` });
    await page.evaluate(() => { const g = ZekNovaGame; for (const m of g.__interior.meshes) { m.removeFromParent(); m.geometry.dispose(); } g.__interior.meshes[0]?.material.dispose(); g.interiorCollision = g.__interior.prev; });
    const pen = rows.map(r => (r.c.alpha > .05 ? r.inside?.penetration ?? 0 : 0));
    const stowedShare = rows.filter(r => r.c.stowed).length / rows.length;
    const opaque = rows.filter(r => r.c.alpha >= .5);
    return { layout, maxHeightFracOpaque: Math.max(0, ...opaque.map(r => r.m.cal?.heightFrac ?? 0)), maxAimOpaque: Math.max(0, ...opaque.map(r => r.m.aim)), minCamHead: Math.min(...rows.map(r => r.camHead)), samples: rows.length, stowedShare: +stowedShare.toFixed(2), slotIndices: [...new Set(rows.map(r => r.c.slotIndex))], rawPenetrationAny: Math.max(...rows.map(r => r.inside?.penetration ?? 0)), maxPenetration: Math.max(...pen), penetratingSamples: pen.filter(v => v > .02).length, minAlpha: Math.min(...rows.map(r => r.c.alpha)), maxHeightFrac: Math.max(...rows.map(r => r.m.cal?.heightFrac ?? 0)), maxAim: Math.max(...rows.map(r => r.m.aim)), progressed: +Math.hypot(rows.at(-1).p[0] - layout.origin[0], rows.at(-1).p[2] - layout.origin[2]).toFixed(2) };
  });
} catch (e) { out.failure = String(e.stack || e).slice(0, 800); }
finally {
  out.finishedAt = new Date().toISOString(); persist(); await run.close();
  console.log(JSON.stringify({ rank, renderer, pageErrors: log.pageErrors.length, consoleErrors: log.errors.length, failure: out.failure ?? null }));
}

// ---------------- analysis helpers (node side) ----------------
function wrap(a) { return Math.atan2(Math.sin(a), Math.cos(a)); }
function summarize(rows) {
  const ok = rows.filter(r => r.c);
  const offs = ok.map(r => { const dx = r.c.world[0] - r.p[0], dz = r.c.world[2] - r.p[2]; return [dx, r.c.world[1] - r.p[1], dz]; });
  const slotErr = ok.map(r => r.c.slot ? Math.hypot(r.c.world[0] - r.c.slot[0], r.c.world[1] - r.c.slot[1], r.c.world[2] - r.c.slot[2]) : 0);
  let flips = 0, prev = 0; for (const r of ok) { const s = Math.sign(Math.round(r.c.rate * 100)); if (s && prev && s !== prev) flips++; if (s) prev = s; }
  const minClear = Math.min(...offs.map(o => Math.hypot(o[0], o[2])));
  const travel = ok.filter(r => Math.hypot(r.v[0], r.v[1]) > .6).map(r => Math.abs(wrap(r.c.yaw - Math.atan2(r.v[0], r.v[1]))) * 180 / Math.PI);
  return {
    samples: ok.length,
    maxHeightFrac: +Math.max(...ok.map(r => r.m.cal?.heightFrac ?? 0)).toFixed(3),
    maxVertexHeightFrac: +Math.max(...ok.map(r => r.m.vtx ?? 0)).toFixed(3),
    maxAimOverlap: +Math.max(...ok.map(r => r.m.aim)).toFixed(3),
    // Opaque-only: samples where the companion is drawn at >= 50% opacity (ghosted/stowed excluded).
    maxHeightFracOpaque: +Math.max(0, ...ok.filter(r => r.c.alpha >= .5).map(r => r.m.cal?.heightFrac ?? 0)).toFixed(3),
    maxAimOverlapOpaque: +Math.max(0, ...ok.filter(r => r.c.alpha >= .5).map(r => r.m.aim)).toFixed(3),
    minCamHead: +Math.min(...ok.map(r => r.camHead)).toFixed(2),
    mirrored: ok.filter(r => r.c.mirror === -1).length, guarded: ok.filter(r => r.c.guard > .3).length,
    minCamDist: +Math.min(...ok.map(r => r.m.camDist)).toFixed(2),
    minAlpha: +Math.min(...ok.map(r => r.c.alpha)).toFixed(2),
    maxSlotLagM: +Math.max(...slotErr).toFixed(2),
    minClearanceFromOfficerM: +minClear.toFixed(2),
    maxYawRate: +Math.max(...ok.map(r => Math.abs(r.c.rate))).toFixed(2),
    rateSignFlips: flips,
    travelHeadingErrDegEnd: travel.length ? +travel.slice(-3).reduce((a, b) => a + b, 0) / Math.min(3, travel.length) : null,
    modes: [...new Set(ok.map(r => r.c.mode))],
    speed: +(Math.max(...ok.map(r => Math.hypot(r.v[0], r.v[1])))).toFixed(2),
  };
}
function trackError(rows, at) {
  const last = rows.at(-1), w = last.c.world, want = Math.atan2(at[0] - w[0], at[2] - w[2]);
  return { finalYawErrorDeg: +(Math.abs(wrap(last.c.yaw - want)) * 180 / Math.PI).toFixed(2), mode: last.c.mode, aim: last.c.aim, maxRate: +Math.max(...rows.map(r => Math.abs(r.c.rate))).toFixed(2) };
}
function turnPath(rows) {
  let travel = 0, flips = 0, prev = 0;
  for (let i = 1; i < rows.length; i++) { const d = wrap(rows[i].c.yaw - rows[i - 1].c.yaw); travel += Math.abs(d); const s = Math.sign(Math.round(d * 1000)); if (s && prev && s !== prev) flips++; if (s) prev = s; }
  const net = Math.abs(wrap(rows.at(-1).c.yaw - rows[0].c.yaw));
  return { travelDeg: +(travel * 180 / Math.PI).toFixed(1), netDeg: +(net * 180 / Math.PI).toFixed(1), directionFlips: flips };
}
function beamAnalysis(frames) {
  const fire = frames.filter(f => f.coreVisible && f.coreQuat && (f.phase === 'fire' || f.phase === 'shutdown'));
  const strayVisible = frames.filter(f => f.coreVisible && f.phase !== 'fire' && f.phase !== 'shutdown').length;
  const phases = [...new Set(frames.map(f => f.phase))];
  let maxAngleDeg = 0, maxOriginShift = 0;
  if (fire.length) {
    // Beam start = centre - axis * length/2; constant start and axis = a straight, fixed beam.
    const axis = q => { const [x, y, z, w] = q; return [2 * (x * y - w * z), 1 - 2 * (x * x + z * z), 2 * (y * z + w * x)]; };
    const start = f => { const a = axis(f.coreQuat), L = f.coreScale[1]; return f.corePos.map((c, i) => c - a[i] * L / 2); };
    const a0 = axis(fire[0].coreQuat), s0 = start(fire[0]);
    for (const f of fire) {
      const a = axis(f.coreQuat), dot = a0[0] * a[0] + a0[1] * a[1] + a0[2] * a[2];
      maxAngleDeg = Math.max(maxAngleDeg, Math.acos(Math.max(-1, Math.min(1, dot))) * 180 / Math.PI);
      const st = start(f); maxOriginShift = Math.max(maxOriginShift, Math.hypot(st[0] - s0[0], st[1] - s0[1], st[2] - s0[2]));
    }
  }
  const locked = frames.filter(f => f.locked && f.phase !== 'idle');
  let lockedYawDrift = 0; for (const f of locked) lockedYawDrift = Math.max(lockedYawDrift, Math.abs(wrap(f.yaw - locked[0].yaw)));
  const firstFire = frames.findIndex(f => f.phase === 'fire'), endIdx = frames.findIndex((f, i) => i > firstFire && f.phase === 'idle');
  return {
    phases, frames: frames.length, beamFrames: fire.length, strayVisibleFrames: strayVisible, beamMaxAngularChangeDeg: +maxAngleDeg.toFixed(4), beamMaxOriginShiftM: +maxOriginShift.toFixed(4),
    lockedYawDriftDeg: +(lockedYawDrift * 180 / Math.PI).toFixed(4),
    beamVisibleMs: fire.length ? fire.at(-1).t - fire[0].t : 0,
    totalMs: endIdx > 0 ? frames[endIdx].t : null,
    vfxInSceneAtEnd: frames.at(-1)?.inScene ?? null,
  };
}
