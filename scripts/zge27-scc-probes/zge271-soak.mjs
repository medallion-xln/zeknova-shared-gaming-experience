// ZGE-27.1 long-session soak: node soak.mjs <repo> <minutes> <label> [flags]
const [repo, minutes, label, flags = '', skipList = ''] = process.argv.slice(2);
const skip = new Set(skipList.split(',').filter(Boolean));
const { chromium } = await import(repo + '/node_modules/playwright/index.mjs');
const { authorityServer } = await import(repo + '/tests/helpers/authority-server.mjs');
const { execSync } = await import('node:child_process');
const { writeFileSync } = await import('node:fs');
const server = await authorityServer({ enabled: false });
const browser = await chromium.launch({ args: ['--use-angle=metal', '--enable-precise-memory-info', '--enable-unsafe-webgpu'] });
const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
const page = await context.newPage();
const cdp = await context.newCDPSession(page); await cdp.send('Performance.enable');
const errors = [], out = { label, flags, skipped: [...skip], startedAt: new Date().toISOString(), samples: [], cycles: [], counters: { sprint: 0, shots: 0, hits: 0, placed: 0, removed: 0, travels: 0, deaths: 0, respawns: 0, stepFailures: 0 } };
page.on('pageerror', e => errors.push(e.message.slice(0, 200)));
const file = `/tmp/zge271/soak-${label}.json`, save = () => writeFileSync(file, JSON.stringify({ ...out, errors: errors.slice(0, 30), errorCount: errors.length }));
const sleep = ms => new Promise(r => setTimeout(r, ms));
const chromeCpu = () => { try {
  // the browser and its GPU/renderer helpers are descendants of this Node process
  const tree = [], queue = [process.pid];
  while (queue.length) { const kids = execSync(`pgrep -P ${queue.shift()} || true`).toString().trim().split('\n').filter(Boolean).map(Number); tree.push(...kids); queue.push(...kids); }
  if (!tree.length) return null;
  return +execSync(`ps -o %cpu= -p ${tree.join(',')}`).toString().trim().split('\n').reduce((sum, v) => sum + Number(v || 0), 0).toFixed(1);
} catch { return null; } };
await page.goto(server.base + `?game=zeknova&world=zeknova-verdant-reclamation&rev=5&qaRank=captain${flags}`);
await page.waitForFunction(() => window.ZekNovaGame?.officerPresentation?.dimensions.bones >= 20 && !document.querySelector('#zeknova-startup-cover'), null, { timeout: 120000 });
out.renderer = await page.evaluate(() => { const r = ZekNovaGame.renderer; return r.backend?.isWebGPUBackend ? 'webgpu' : r.isWebGPURenderer ? 'webgpu-renderer/webgl2-backend' : 'webgl'; });
await page.evaluate(() => {
  window.__frames = []; let last = performance.now(); const tick = now => { window.__frames.push(now - last); last = now; if (window.__frames.length > 4000) window.__frames.splice(0, 2000); requestAnimationFrame(tick); }; requestAnimationFrame(tick);
  window.__long = 0; try { new PerformanceObserver(l => { window.__long += l.getEntries().length; }).observe({ entryTypes: ['longtask'] }); } catch {}
});
let lastPerf = null, lastWall = Date.now();
async function sample(tag) {
  await cdp.send('HeapProfiler.collectGarbage').catch(() => {});
  const m = Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map(x => [x.name, x.value]));
  const page_ = await page.evaluate(async () => {
    const g = ZekNovaGame, f = window.__frames.splice(0).slice(5).sort((a, b) => a - b), q = p => f.length ? +f[Math.min(f.length - 1, Math.floor(f.length * p))].toFixed(2) : null;
    const { getThreeAssetService } = await import('./packages/assets/src/threeAssetService.js'); const a = getThreeAssetService().status();
    const b = g.buildings?.zkBuildingModels?.status?.() ?? {}, mem = g.renderer.info?.memory ?? {};
    return { frames: f.length, p50: q(.5), p95: q(.95), p99: q(.99), max: q(1), longTasks: window.__long, heapMB: performance.memory ? +(performance.memory.usedJSHeapSize / 1048576).toFixed(1) : null,
      geometries: mem.geometries ?? null, textures: mem.textures ?? null, assets: { entries: a.entries, references: a.references, bytesMB: +(a.bytes / 1048576).toFixed(1) },
      buildings: { placed: b.placed, loaded: b.loaded?.length, shared: b.sharedMaterials, privateGroups: b.privateMaterialGroups, managed: b.managedGroups, disposedMaterials: b.disposedMaterials, collisionBoxes: b.collisionBoxes },
      enemies: g.enemies.length, health: g.player.health };
  });
  const wall = Date.now(), dt = (wall - lastWall) / 1000;
  const cpu = lastPerf ? { mainThreadTaskPct: +(100 * (m.TaskDuration - lastPerf.TaskDuration) / dt).toFixed(1), scriptPct: +(100 * (m.ScriptDuration - lastPerf.ScriptDuration) / dt).toFixed(1) } : null;
  lastPerf = m; lastWall = wall;
  out.samples.push({ t: Math.round((wall - started) / 1000), tag, cpu, chromeProcessCpuPct: chromeCpu(), cdpHeapMB: +(m.JSHeapUsedSize / 1048576).toFixed(1), ...page_ });
  save();
}
const step = async (name, fn) => { if (skip.has(name)) return; try { await fn(); } catch (e) { out.counters.stepFailures++; out.cycles.push({ step: name, error: String(e).slice(0, 160) }); await page.keyboard.up('Shift').catch(() => {}); await page.mouse.up({ button: 'right' }).catch(() => {}); } };
const worlds = ['forest', 'desert', 'highlands', 'arctic', 'wetlands', 'settlement'];
const started = Date.now(), deadline = started + Number(minutes) * 60000;
let cycle = 0, nextSample = 0;
await sample('start');
while (Date.now() < deadline) {
  cycle++;
  await step('travel', async () => {
    await page.evaluate(() => { const g = ZekNovaGame; g.buildings.select(null); if (g.mode === 'command') g.toggleMode(); if (g.paused) g.togglePause?.(); });
    const modal = page.locator('#diplomacy-modal'); if (await modal.isVisible().catch(() => false)) await page.locator('#diplomacy-modal button').filter({ hasText: /Negotiate/i }).first().click().catch(() => {});
    await page.getByRole('combobox', { name: 'World survey' }).selectOption('visit/' + worlds[cycle % worlds.length]); await sleep(1800); out.counters.travels++;
  });
  await step('sprint', async () => {
    await page.locator('#viewport canvas').focus();
    for (const keys of [['Shift', 'w'], ['Shift', 'd'], ['w'], ['Shift', 'a']]) { for (const k of keys) await page.keyboard.down(k); await sleep(1500); for (const k of [...keys].reverse()) await page.keyboard.up(k); }
    await page.keyboard.press('Space'); out.counters.sprint++;
  });
  await step('combat', async () => {
    await page.mouse.move(640, 400); await page.mouse.down({ button: 'right' }); await sleep(250);
    const r = await page.evaluate(async () => {
      const { Vector3 } = await import('./assets/vendor/three.module.min.js');
      const g = ZekNovaGame, e = g.enemies.find(x => x.userData.health > 0 && !x.userData.isMissionBoss && x.userData.enemyType !== 'burrower'); if (!e) return { shots: 0, hits: 0 };
      let hits = 0; const dmg = g.damageWeaponTarget; g.damageWeaponTarget = function (en, ...rest) { const res = dmg.call(this, en, ...rest); if (res) hits++; return res; };
      for (let i = 0; i < 3; i++) {
        const p = g.camera.position.clone().addScaledVector(g.officerAimDirection(), 10); e.visible = true; e.userData.health = Math.max(80, e.userData.health); e.position.set(p.x, Math.max(p.y - 1, g.terrain.heightAt(p.x, p.z)), p.z);
        g.lastShotAt = 0; g.pistolRechargeUntil = 0; g.weaponState.equipped = 'voidsting'; g.weaponState.ammo.voidsting.mag = 9;
        window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyZ', key: 'z', bubbles: true })); window.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyZ', key: 'z', bubbles: true }));
        await new Promise(r => setTimeout(r, 450));
      }
      g.damageWeaponTarget = dmg; return { shots: 3, hits };
    });
    await page.mouse.up({ button: 'right' }); out.counters.shots += r.shots; out.counters.hits += r.hits;
  });
  await step('construction', async () => {
    await page.evaluate(() => { const g = ZekNovaGame, r = g.simulation.resources; for (const k of ['minerals','iron','biomass','energy','data','credits']) r[k] = 500; if (g.mode !== 'command') g.toggleMode(); });
    await sleep(400);
    for (const type of ['power', 'communications']) {
      await page.locator('[data-build-filter="colony"]').first().click({ force: true }).catch(() => {});
      await page.locator(`[data-build="${type}"]`).first().click({ timeout: 4000 }).catch(() => {});
      if (await page.evaluate(t => ZekNovaGame.buildings.selectedType !== t, type)) continue;
      const px = await page.evaluate(type => {
        const g = ZekNovaGame, m = g.buildings, t = g.terrain, p = g.player.group.position, cam = g.camera;
        const anchors = type === 'power' ? [p] : m.records.filter(r => r.type === 'power').slice(-1);
        for (const a of anchors) for (let ring = 6; ring < 26; ring += 2) for (let k = 0; k < 16; k++) { const x = a.x + Math.cos(k / 16 * 6.283) * ring, z = a.z + Math.sin(k / 16 * 6.283) * ring; if (!t.protectedTerritoryAt(x, z) && m.isValidSite(type, x, z, t)) { const y = m.siteHeight(type, x, z, t); if (g.controls?.target) { const dx = x - g.controls.target.x, dz = z - g.controls.target.z; g.controls.target.x += dx; g.controls.target.z += dz; cam.position.x += dx; cam.position.z += dz; g.controls.update?.(); } cam.updateMatrixWorld(); const v = cam.position.clone().set(x, y, z).project(cam), rr = g.renderer.domElement.getBoundingClientRect(); return { x: rr.left + (v.x + 1) / 2 * rr.width, y: rr.top + (1 - v.y) / 2 * rr.height, n: m.records.length }; } }
        return null;
      }, type);
      if (px) { await page.mouse.move(px.x, px.y); await sleep(150); await page.mouse.click(px.x, px.y); await sleep(400); if (await page.evaluate(n => ZekNovaGame.buildings.records.length > n, px.n)) out.counters.placed++; }
      await page.evaluate(() => ZekNovaGame.buildings.select(null));
    }
    // keep the colony bounded: remove the oldest buildings beyond eight (exercises disposal)
    out.counters.removed += await page.evaluate(() => { const m = ZekNovaGame.buildings; let n = 0; while (m.records.length > 8) { const r = m.records.shift(); const g = m.group.children.find(c => c.userData.buildingId === r.id); if (g) m.group.remove(g); n++; } m.rebuildUtilityLinks?.(); return n; });
    await page.evaluate(() => { const g = ZekNovaGame; g.buildings.select(null); g.toggleMode(); });
  });
  if (cycle % 3 === 0) await step('death', async () => {
    await page.evaluate(() => { ZekNovaGame.player.health = 0; }); out.counters.deaths++;
    await page.waitForFunction(() => ZekNovaGame.player.health >= 100, null, { timeout: 30000 }); out.counters.respawns++;
  });
  if (Date.now() - started >= nextSample) { await sample('cycle-' + cycle); nextSample += 30000; }
}
await sample('end');
out.finishedAt = new Date().toISOString(); out.cyclesRun = cycle; save();
await browser.close(); await server.close?.();
