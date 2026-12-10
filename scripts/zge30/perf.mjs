// ZGE-30 performance: repeated supers + movement on the published world, A/B against ?companion=native.
// Post-GC heap (3 forced collections), renderer geometries/textures, rAF frame times, long tasks.
// usage: node scripts/zge30/perf.mjs <outDir> <arm=zge30|native> [renderer=default|webgl] [fires=20] [rank=ensign]
import { bootGame, save, sleep } from './lib.mjs';

const [outDir, arm = 'zge30', renderer = 'default', firesArg = '20', rank = 'ensign'] = process.argv.slice(2);
const fires = Number(firesArg);
const run = await bootGame({ rank, renderer, outDir, published: true, extra: arm === 'native' ? '&companion=native' : '' });
const { page, log } = run;
const out = { arm, renderer, rank, fires, startedAt: new Date().toISOString() };
const gcHeap = () => page.evaluate(async () => { for (let i = 0; i < 3; i++) { window.gc?.(); await new Promise(r => setTimeout(r, 150)); } const g = ZekNovaGame, m = g.renderer.info?.memory ?? {}; return { heapMB: +(performance.memory.usedJSHeapSize / 1048576).toFixed(2), geometries: m.geometries, textures: m.textures, programs: g.renderer.info?.programs?.length ?? null, sceneChildren: g.scene.children.length, objects: (() => { let n = 0; g.scene.traverse(() => n++); return n; })() }; });
try {
  out.renderer = await page.evaluate(() => ZekNovaGame.renderer.backend?.isWebGPUBackend ? 'webgpu' : 'webgl2');
  out.gcAvailable = await page.evaluate(() => typeof window.gc === 'function');
  await page.evaluate(() => { const g = ZekNovaGame; g.diplomacyShown = true; clearTimeout(g.diplomacyTimer); if (g.mode === 'command') g.toggleMode();
    window.__frames = []; window.__long = []; let last = performance.now();
    const tick = t => { window.__frames.push(t - last); last = t; if (window.__frames.length > 20000) window.__frames.shift(); requestAnimationFrame(tick); }; requestAnimationFrame(tick);
    try { new PerformanceObserver(l => { for (const e of l.getEntries()) window.__long.push(Math.round(e.duration)); }).observe({ type: 'longtask', buffered: false }); } catch {} });
  await page.locator('#viewport canvas').click({ position: { x: 640, y: 400 } }).catch(() => {});
  // warm-up fire (first-use shader/geometry upload), then baseline
  const fireOnce = async () => {
    await page.evaluate(() => { const g = ZekNovaGame; g.player.health = 100; g.specialAttackGauge = 100; if (g.mode === 'command') g.toggleMode(); });
    await page.keyboard.press('q'); await sleep(2500);
  };
  await fireOnce();
  out.before = await gcHeap();
  await page.evaluate(() => { window.__frames.length = 0; window.__long.length = 0; });
  const t0 = Date.now();
  for (let i = 0; i < fires; i++) {
    await fireOnce();
    await page.keyboard.down('w'); await sleep(500); await page.keyboard.up('w');
    await page.keyboard.down('s'); await sleep(500); await page.keyboard.up('s');
  }
  out.loopSeconds = (Date.now() - t0) / 1000;
  const f = await page.evaluate(() => { const a = [...window.__frames].sort((x, y) => x - y), q = p => +a[Math.min(a.length - 1, Math.floor(a.length * p))].toFixed(1); return { n: a.length, p50: q(.5), p95: q(.95), p99: q(.99), max: +a.at(-1).toFixed(1), over100: a.filter(x => x > 100).length, over250: a.filter(x => x > 250).length, long: window.__long.length, longMax: Math.max(0, ...window.__long) }; });
  out.frames = f;
  out.after = await gcHeap();
  out.delta = { heapMB: +(out.after.heapMB - out.before.heapMB).toFixed(2), heapMBPerFire: +((out.after.heapMB - out.before.heapMB) / fires).toFixed(3), geometries: out.after.geometries - out.before.geometries, textures: out.after.textures - out.before.textures, objects: out.after.objects - out.before.objects, programs: out.after.programs !== null ? out.after.programs - out.before.programs : null };
  out.companion = await page.evaluate(() => { const c = ZekNovaGame.companionDrone; return c ? { fires: c.cannon.fires, aborted: c.cannon.aborted, vfx: c.vfx, slots: [...(ZekNovaGame.sound?.engine?.slots?.keys?.() ?? [])], voices: ZekNovaGame.sound?.engine?.voices?.size ?? null } : null; });
} catch (e) { out.failure = String(e.stack || e).slice(0, 600); }
finally { out.finishedAt = new Date().toISOString(); out.log = log; save(`${outDir}/perf-${arm}-${renderer}.json`, out); await run.close(); console.log(JSON.stringify({ arm, renderer: out.renderer, gc: out.gcAvailable, before: out.before, after: out.after, delta: out.delta, frames: out.frames, companion: out.companion, pageErrors: log.pageErrors.length, failure: out.failure ?? null })); }
