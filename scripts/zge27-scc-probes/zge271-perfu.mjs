const repo = process.argv[2], flags = process.argv[3] ?? '', label = process.argv[4] ?? flags;
const { chromium } = await import(repo + '/node_modules/playwright/index.mjs');
const { authorityServer } = await import(repo + '/tests/helpers/authority-server.mjs');
const server = await authorityServer({ enabled: false });
const browser = await chromium.launch({ args: ['--use-angle=metal', '--enable-precise-memory-info', '--enable-unsafe-webgpu', '--disable-gpu-vsync', '--disable-frame-rate-limit'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
const errors = []; page.on('pageerror', e => errors.push(e.message));
const out = { label };
try {
  const t0 = Date.now();
  await page.goto(server.base + `?game=zeknova&world=zeknova-verdant-reclamation&rev=5&qaRank=captain${flags}`);
  await page.waitForFunction(() => window.ZekNovaGame?.officerPresentation?.dimensions.bones >= 20 && !document.querySelector('#zeknova-startup-cover'), null, { timeout: 90000 });
  out.bootMs = Date.now() - t0;
  out.models = await page.evaluate(async () => { const api = ZekNovaGame.buildings.zkBuildingModels; if (!api) return null; const s = await api.ready; return { loaded: s.loaded.length, failed: Object.keys(s.failed).length, totalLoadMs: s.totalLoadMs, maxTypeMs: Math.max(...Object.values(s.loadMs)) }; });
  await page.waitForTimeout(1500);
  out.heapAtBootMB = await page.evaluate(() => performance.memory ? +(performance.memory.usedJSHeapSize / 1048576).toFixed(1) : null);
  out.renderer = await page.evaluate(() => { const r = ZekNovaGame.renderer; return r.isWebGPURenderer ? (r.backend?.isWebGPUBackend ? 'webgpu' : 'webgpu-renderer/webgl2-backend') : r.isWebGLRenderer ? 'webgl' : (r.constructor?.name ?? 'unknown'); });
  await page.evaluate(() => {
    const g = ZekNovaGame, m = g.buildings, t = g.terrain, p = g.player.group.position;
    for (const e of g.enemies) e.visible = false;
    const types = ['power','water','communications','habitat','defense','capitol','hospital','university','transit','commerce','planetary_capitol','war_economy','defense_contractor','corporate_hq','stock_exchange','zek_clinic','zek_beacon','zek_grove','zek_market','zek_transit'];
    types.forEach((type, i) => { const a = i / types.length * Math.PI * 2, r = 14 + (i % 3) * 5, x = p.x + Math.cos(a) * r, z = p.z + 10 + Math.sin(a) * r; m.addRecord({ id: 'perf-' + i, type, x, y: t.heightAt(x, z), z, rotation: a, level: 1 }); });
    m.zkBuildingModels?.sync();
  });
  await page.waitForTimeout(2500);
  out.modelsAfterColony = await page.evaluate(() => { const api = ZekNovaGame.buildings.zkBuildingModels; if (!api) return null; const s = api.status(); return { loaded: s.loaded.length, upgraded: s.upgraded, placed: s.placed }; });
  const sample = () => page.evaluate(async () => {
    const g = ZekNovaGame, frames = [], c0 = { ...g.officerPresentation.costs };
    let last = performance.now();
    await new Promise(done => { const tick = now => { frames.push(now - last); last = now; if (frames.length < 360) requestAnimationFrame(tick); else done(); }; requestAnimationFrame(tick); });
    const c1 = g.officerPresentation.costs, sorted = frames.slice(5).sort((a, b) => a - b), q = f => +sorted[Math.floor(sorted.length * f)].toFixed(2);
    const info = g.renderer.info?.render ?? {};
    return { p50: q(.5), p95: q(.95), p99: q(.99), mean: +(sorted.reduce((a, b) => a + b, 0) / sorted.length).toFixed(2), drawCalls: info.calls ?? info.drawCalls ?? null, triangles: info.triangles ?? null,
      officerMsPerFrame: +((c1.officer - c0.officer) / Math.max(1, c1.frames - c0.frames)).toFixed(3), heapMB: performance.memory ? +(performance.memory.usedJSHeapSize / 1048576).toFixed(1) : null };
  });
  out.nearColony = await sample();
  // a 40 s extended session with sprinting laps around the colony
  await page.locator('#viewport canvas').focus();
  await page.keyboard.down('Shift'); await page.keyboard.down('w'); await page.keyboard.down('d');
  const heapStart = out.nearColony.heapMB;
  await page.waitForTimeout(Number(process.argv[5] ?? 40000));
  await page.keyboard.up('d'); await page.keyboard.up('w'); await page.keyboard.up('Shift');
  out.afterExtendedSession = await sample();
  out.heapGrowthMB = heapStart != null ? +(out.afterExtendedSession.heapMB - heapStart).toFixed(1) : null;
  out.disposal = await page.evaluate(async () => {
    const api = ZekNovaGame.buildings.zkBuildingModels; if (!api) return null;
    const { getThreeAssetService } = await import('./packages/assets/src/threeAssetService.js');
    const before = getThreeAssetService().status(); api.dispose(); const after = getThreeAssetService().status();
    const pick = s => ({ entries: s.entries, references: s.references, bytes: s.bytes }); const restored = ZekNovaGame.buildings.createModel === Object.getPrototypeOf(ZekNovaGame.buildings).createModel || !ZekNovaGame.buildings.zkBuildingModels; return { before: pick(before), after: pick(after), managerRestored: restored, collisionAccessorRemoved: !Object.getOwnPropertyDescriptor(ZekNovaGame, 'interiorCollision')?.get };
  });
} catch (e) { out.failure = String(e).slice(0, 300); }
finally { out.errors = errors.slice(0, 5); console.log(JSON.stringify(out)); await browser.close(); await server.close?.(); }
