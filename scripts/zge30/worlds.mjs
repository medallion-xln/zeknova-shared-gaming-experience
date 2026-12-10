// ZGE-30 worlds: published world route, all six survey worlds via the in-game World survey selector.
// Per world: settle, measure companion occupancy/aim overlap at the default camera, screenshot,
// fire the super (cannon ranks) at the nearest visible hostile or forward, and check cleanup.
// Then death + respawn (published route), and a Guardian (boss) cannon hit.
// usage: node scripts/zge30/worlds.mjs <outDir> <rank> [renderer]
import { bootGame, dismissModals, measureFn, save, sleep } from './lib.mjs';

const [outDir, rank = 'ensign', renderer = 'default'] = process.argv.slice(2);
const run = await bootGame({ rank, renderer, outDir, published: true });
const { page, log } = run;
const out = { rank, renderer, worlds: {}, startedAt: new Date().toISOString() };
const persist = () => save(`${outDir}/worlds-${rank}-${renderer}.json`, { ...out, log });
try {
  out.renderer = await page.evaluate(() => ZekNovaGame.renderer.backend?.isWebGPUBackend ? 'webgpu' : 'webgl2');
  await page.evaluate(m => { window.__measure = new Function('return (' + m + ')()'); const g = ZekNovaGame; g.diplomacyShown = true; clearTimeout(g.diplomacyTimer); g.reconciliationNonlethal = false; }, measureFn.toString());
  const options = await page.getByRole('combobox', { name: 'World survey' }).evaluate(s => [...s.options].map(o => o.value)).catch(() => []);
  out.options = options;
  const worlds = options.filter(v => v.startsWith('visit/'));
  const canvas = page.locator('#viewport canvas');
  for (const value of worlds) {
    const w = out.worlds[value] = {};
    try {
      await page.getByRole('combobox', { name: 'World survey' }).selectOption(value);
      await sleep(3000); await dismissModals(page);
      await canvas.click({ position: { x: 640, y: 400 } }).catch(() => {});
      await page.evaluate(() => { const g = ZekNovaGame; if (g.mode === 'command') g.toggleMode(); g.player.health = 100; });
      await sleep(1500);
      const samples = [];
      for (let i = 0; i < 8; i++) { samples.push(await page.evaluate(() => { const m = window.__measure(), s = ZekNovaGame.companionDrone?.state; const g = ZekNovaGame, p = g.player.group.position, c = g.camera.position; return { h: m.calibrated?.heightFrac ?? null, officerH: m.officer?.heightFrac ?? null, camHead: Math.hypot(c.x - p.x, c.y - p.y - 1.44, c.z - p.z), aim: m.aimOverlapCalibrated, vtx: m.drone?.heightFrac ?? null, camDist: m.camDist, alpha: s?.alpha, mode: s?.mode, stowed: s?.stowed, rate: s?.rate }; })); await sleep(200); }
      w.occupancy = { minCamHead: +Math.min(...samples.map(s => s.camHead)).toFixed(2), defaultCamera: samples.every(s => s.camHead >= 4), maxOfficerH: Math.max(...samples.map(s => s.officerH ?? 0)), maxHeightFrac: Math.max(...samples.map(s => s.h ?? 0)), maxAim: Math.max(...samples.map(s => s.aim)), minAlpha: Math.min(...samples.map(s => s.alpha ?? 1)), modes: [...new Set(samples.map(s => s.mode))], maxRate: Math.max(...samples.map(s => Math.abs(s.rate ?? 0))) };
      await page.screenshot({ path: `${outDir}/world-${value.split('/')[1]}-${rank}-${renderer}.png` });
      if (rank === 'ensign') {
        const pre = await page.evaluate(() => { const g = ZekNovaGame; g.specialAttackGauge = 100; return { fires: g.companionDrone.cannon.fires, geo: g.renderer.info?.memory?.geometries }; });
        await page.keyboard.press('q');
        await page.waitForFunction(() => ZekNovaGame.companionDrone.cannon.phase === 'fire', null, { timeout: 4000 }).catch(() => {});
        await sleep(150); await page.screenshot({ path: `${outDir}/world-${value.split('/')[1]}-${rank}-${renderer}-fire.png` });
        await page.waitForFunction(() => !ZekNovaGame.companionDrone.cannon.active, null, { timeout: 6000 }).catch(() => {});
        await sleep(300);
        w.super = await page.evaluate(pre => { const g = ZekNovaGame, c = g.companionDrone.cannon, L = c.log.at(-1); return { fired: c.fires > pre.fires, lastEnd: c.lastEnd, target: L?.target ?? null, cover: L?.cover ?? null, length: L?.length, hits: L?.hits?.length ?? 0, barrelErrorDeg: L?.barrelErrorDeg, yawErrorDeg: L?.yawErrorDeg, muzzleFromCenter: L?.muzzleFromCenter, vfx: g.companionDrone.vfx, slots: [...(g.sound?.engine?.slots?.keys?.() ?? [])], geo: [pre.geo, g.renderer.info?.memory?.geometries] }; }, pre);
      }
    } catch (e) { w.failure = String(e).slice(0, 300); }
    persist(); console.log(value, JSON.stringify(w).slice(0, 300));
  }
  // Death and respawn on the published route.
  out.death = await page.evaluate(async () => {
    const g = ZekNovaGame, s0 = g.companionDrone.state.stats.snaps; g.player.health = 0; const rows = [];
    for (let i = 0; i < 14; i++) { await new Promise(r => setTimeout(r, 400)); rows.push(g.player.health); }
    const s = g.companionDrone.state, p = g.player.group.position;
    return { healthTrace: rows, respawned: g.player.health >= 100, snapsDuring: s.stats.snaps - s0, dist: +Math.hypot(s.world[0] - p.x, s.world[2] - p.z).toFixed(2), visible: g.player.machine.visible, alpha: +s.alpha.toFixed(2) };
  });
  persist(); console.log('death', JSON.stringify(out.death));
  // Guardian: rehearse Guardian 1 and fire the cannon at it (cannon ranks).
  out.bosses = {};
  for (const bossValue of rank === 'ensign' ? ['boss/1', 'boss/2', 'boss/5'] : []) {
    if (!options.includes(bossValue)) continue;
    try {
      await page.evaluate(() => { const g = ZekNovaGame; g.player.health = 100; if (g.mode === 'command') g.toggleMode(); });
      await page.getByRole('combobox', { name: 'World survey' }).selectOption(bossValue);
      await page.waitForFunction(() => ZekNovaGame.bossManager?.active && ZekNovaGame.bossManager.boss, null, { timeout: 20000 });
      await sleep(2500);
      // Face the Guardian so the reticle-near rule picks it.
      const before = await page.evaluate(() => { const g = ZekNovaGame, b = g.bossManager.boss, p = g.player.group.position; g.player.health = 100; g.specialAttackGauge = 100; return { hp: Number(b.userData.health), dist: +b.position.distanceTo(p).toFixed(1), name: g.bossManager.config?.name }; });
      await page.keyboard.press('q');
      await page.waitForFunction(() => !ZekNovaGame.companionDrone.cannon.active && ZekNovaGame.companionDrone.cannon.fires > 0, null, { timeout: 8000 }).catch(() => {});
      await sleep(400);
      out.bosses[bossValue] = { before, after: await page.evaluate(() => { const g = ZekNovaGame, b = g.bossManager.boss, L = g.companionDrone.cannon.log.at(-1); return { hp: b ? Number(b.userData.health) : null, active: g.bossManager.active, target: L?.target, hits: L?.hits, cover: L?.cover, length: L?.length, moved: L?.targetMovedSinceLockM, visibleAtFire: L?.targetVisibleAtFire, barrel: L?.barrelErrorDeg }; }) };
      await page.screenshot({ path: `${outDir}/${bossValue.replace('/', '-')}-${rank}-${renderer}.png` });
      await page.evaluate(() => ZekNovaGame.bossManager.finish?.()); await sleep(1500);
    } catch (e) { out.bosses[bossValue] = { failure: String(e).slice(0, 300) }; }
    persist(); console.log(bossValue, JSON.stringify(out.bosses[bossValue]).slice(0, 400));
  }
} catch (e) { out.failure = String(e.stack || e).slice(0, 600); }
finally { out.finishedAt = new Date().toISOString(); persist(); await run.close(); console.log(JSON.stringify({ rank, pageErrors: log.pageErrors.length, consoleErrors: log.errors.length, http4xx: log.http4xx.length, failure: out.failure ?? null })); }
