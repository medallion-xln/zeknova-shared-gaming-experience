#!/usr/bin/env node
/* First entry into command mode: how long the game stalls.
 *
 *   node scripts/perf/command-mode-profile.mjs <WebGL|WebGPU> <out-prefix>
 *     ZGE_SWGL=1          software GL (SwiftShader) instead of the real GPU
 *     ZGE_QUERY='&x=y'    extra URL parameters (e.g. &commandWarmup=0)
 *     ZGE_WINDOW_MS=8000  how long to watch after pressing Tab (default 8 s, 60 s with ZGE_SWGL)
 *     ZGE_SETTLE_MS=8000  how long to play before pressing Tab
 *     ZGE_SCENARIO=reenable  instead of Tab: step the adaptive tier down to Performance
 *                         (old behaviour: shadows off), wait 4 s, step back up to Balanced
 *                         (shadows back on), and watch that window
 *
 * The real player path: a PHP dev server with an empty data directory, enlist, LAUNCH
 * ZEKNOVA, wait for the planet and the startup cover to clear, let the staged environment
 * meshes stream in, then press Tab. During the window it records every animation-frame
 * interval, every main-thread task ≥ 50 ms (Long Tasks API), total blocking time
 * (Σ task − 50 ms), each WebGL program link, and each new render pipeline (object, material,
 * time after Tab, and whether shadows were on: the adaptive quality tier often turns them
 * back on a few seconds into command mode, which rebuilds every receiver's program). */
import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import net from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const [backend = 'WebGL', out = 'artifacts/perf/command-mode'] = process.argv.slice(2);
const swgl = !!process.env.ZGE_SWGL;
const windowMs = Number(process.env.ZGE_WINDOW_MS ?? (swgl ? 60000 : 8000));
const settleMs = Number(process.env.ZGE_SETTLE_MS ?? 8000);
const query = (backend === 'WebGL' ? '&webgl=1' : '') + (process.env.ZGE_QUERY ?? '');

const port = await new Promise((ok, fail) => { const s = net.createServer(); s.once('error', fail); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => ok(p)); }); });
const tmp = await mkdtemp(join(tmpdir(), 'zeknova-cmdmode-'));
await mkdir(join(tmp, 'data'));
const php = spawn('php', ['-S', `127.0.0.1:${port}`, '-t', ROOT], { cwd: ROOT, env: { ...process.env, ZEKNOVA_ENV: 'local', ZEKNOVA_DATA_DIR: join(tmp, 'data') }, stdio: ['ignore', 'ignore', 'ignore'] });
const base = `http://127.0.0.1:${port}/`;
for (let i = 0; i < 100; i++) { try { if ((await fetch(base + 'api/session.php')).ok) break; } catch {} await new Promise((r) => setTimeout(r, 50)); }

const angle = swgl || process.platform !== 'darwin' ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] : ['--use-angle=metal'];
const browser = await chromium.launch({ args: [...angle, '--disable-renderer-backgrounding', '--enable-unsafe-webgpu'] });
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  page.setDefaultTimeout(300000);
  const pageErrors = []; page.on('pageerror', (e) => pageErrors.push(String(e.message).slice(0, 300))); const consoleErrors = []; page.on('console', (m) => { if ((m.type() === 'error' || m.type() === 'warning') && consoleErrors.length < 30) consoleErrors.push(m.text().slice(0, 300)); });
  await page.addInitScript(() => {
    window.__zkLinks = [];
    for (const C of [globalThis.WebGL2RenderingContext, globalThis.WebGLRenderingContext]) {
      if (!C) continue;
      const link = C.prototype.linkProgram;
      C.prototype.linkProgram = function (program) { (window.__zkWatch ? window.__zkLinks : (window.__zkBootLinks ??= [])).push(Math.round(performance.now())); return link.call(this, program); };
    }
  });
  await page.goto(base + '?game=zeknova' + query);
  await page.getByRole('textbox', { name: 'Callsign', exact: true }).fill('Command QA');
  await page.getByRole('textbox', { name: 'Email', exact: true }).fill('qa-command@example.invalid');
  await page.getByRole('textbox', { name: 'New team name', exact: true }).fill('Command QA');
  await page.getByRole('button', { name: 'COMPLETE ENLISTMENT', exact: true }).click();
  const t0 = Date.now();
  await page.goto(base + '?game=zeknova' + query);
  await page.getByRole('button', { name: 'LAUNCH ZEKNOVA', exact: true }).click();
  await page.waitForFunction(() => globalThis.ZekNovaGame?.planetArt?.ready && !document.querySelector('#zeknova-startup-cover'), null, { timeout: 300000 });
  const bootMs = Date.now() - t0;
  // Who writes renderer.shadowMap.enabled, and when (each write rebuilds every shadow receiver's program).
  await page.evaluate(() => {
    const sm = ZekNovaGame.renderer.shadowMap; let value = sm.enabled; window.__zkShadowWrites = [];
    Object.defineProperty(sm, 'enabled', { configurable: true, get: () => value, set: (v) => { if (v !== value) window.__zkShadowWrites.push({ at: Math.round(performance.now()), to: v, by: (new Error().stack ?? '').split('\n').slice(2, 5).map((l) => l.trim().replace(/https?:\/\/[^/]+/, '')).join(' < ') }); value = v; } });
  });
  // The staged environment meshes start after a 5.5 s pause; wait for them to attach.
  await page.waitForFunction(() => globalThis.ZekNovaGame?.aoEnvironment || globalThis.ZekNovaGame?.usesAuthoredEnvironment, null, { timeout: 120000 }).catch(() => {});
  await page.waitForTimeout(settleMs);


  const before = await page.evaluate(() => ({ mode: ZekNovaGame.mode, bootLinks: (window.__zkBootLinks ?? []).length, warmup: globalThis.ZekNovaCommandWarmup?.stats ?? globalThis.ZekNovaRenderPerformance?.commandWarmup?.stats ?? (globalThis.ZekNovaRenderPerformance ? "director-without-warmup" : "no-director"), environment: !!ZekNovaGame.aoEnvironment }));
  await page.locator('#viewport canvas').first().focus().catch(() => {});
  await page.evaluate(() => {
    // Name what gets a new pipeline during the window (object, material, ancestors, camera).
    const backend = ZekNovaGame.renderer.backend, create = backend.createRenderPipeline;
    window.__zkPipelines = [];
    backend.createRenderPipeline = function (renderObject, ...rest) {
      if (window.__zkWatch && window.__zkPipelines.length < 80) {
        const o = renderObject.object, chain = []; for (let p = o.parent; p && chain.length < 3; p = p.parent) chain.push(p.name || p.type);
        window.__zkPipelines.push({ t: Math.round(performance.now() - (window.__zkTab ?? 0)), shadowsNow: ZekNovaGame.renderer.shadowMap.enabled, object: (o.name || o.type), material: `${renderObject.material.type}:${renderObject.material.name}`, parents: chain.join(' < '), camera: renderObject.camera?.type, visible: o.visible });
      }
      return create.call(this, renderObject, ...rest);
    };
    window.__zkWatch = true; window.__zkFrames = []; window.__zkTasks = [];
    new PerformanceObserver((list) => { for (const e of list.getEntries()) window.__zkTasks.push({ at: e.startTime, ms: Math.round(e.duration) }); }).observe({ type: 'longtask' });
    let last = performance.now();
    const tick = (now) => { window.__zkFrames.push(now - last); last = now; if (window.__zkWatch) requestAnimationFrame(tick); };
    requestAnimationFrame(tick);
    window.__zkT0 = performance.now();
  });
  const shadowsBefore = await page.evaluate(() => ZekNovaGame.renderer.shadowMap.enabled);
  const scenario = process.env.ZGE_SCENARIO ?? 'tab';
  let viaKey = null;
  if (scenario === 'reenable') {
    const toPerformance = () => page.evaluate(() => { const a = globalThis.ZekNovaAdaptiveRuntime; for (let i = 0; i < 6 && a.quality() !== 'Performance'; i++) a.stepQuality(a.quality() === 'Emergency' ? -1 : 1); return a.quality(); });
    await toPerformance();
    await page.waitForTimeout(4000);
    await toPerformance();
    await page.evaluate(() => { window.__zkLinks.length = 0; window.__zkPipelines.length = 0; window.__zkFrames.length = 0; window.__zkTasks.length = 0; window.__zkT0 = performance.now(); window.__zkTab = performance.now(); ZekNovaAdaptiveRuntime.stepQuality(-1); });
  } else {
    await page.evaluate(() => { window.__zkTab = performance.now(); });
    await page.keyboard.press('Tab');
    viaKey = await page.evaluate(() => ZekNovaGame.mode === 'command');
    if (!viaKey) await page.evaluate(() => ZekNovaGame.toggleMode());
  }
  await page.waitForTimeout(windowMs);
  const result = await page.evaluate(() => {
    window.__zkWatch = false;
    const t0 = window.__zkT0, tasks = window.__zkTasks.filter((t) => t.at >= t0 - 5);
    return {
      modeAfter: ZekNovaGame.mode,
      longestFrameMs: Math.round(Math.max(0, ...window.__zkFrames)),
      framesOver50: window.__zkFrames.filter((f) => f > 50).length,
      tasksOver50: tasks.length,
      longestTaskMs: Math.max(0, ...tasks.map((t) => t.ms)),
      totalBlockingMs: tasks.reduce((a, t) => a + Math.max(0, t.ms - 50), 0),
      programLinks: window.__zkLinks.length,
      pipelines: window.__zkPipelines,
      tasks: tasks.slice(0, 60).map((t) => ({ afterTabMs: Math.round(t.at - t0), ms: t.ms })),
    };
  });
  const shadowsAfter = await page.evaluate(() => ZekNovaGame.renderer.shadowMap.enabled);
  const summary = { backend, software: swgl, query, scenario, bootMs, settleMs, windowMs, viaKey, ...before, pageErrors, consoleErrors, shadowWrites: await page.evaluate(() => window.__zkShadowWrites), shadowsBefore, shadowsAfter, ...result };
  await writeFile(out + '.json', JSON.stringify(summary, null, 2));
  const { tasks, pipelines, ...brief } = summary;
  console.log(JSON.stringify(brief));
} finally { await browser.close(); php.kill('SIGTERM'); await rm(tmp, { recursive: true, force: true }); }
