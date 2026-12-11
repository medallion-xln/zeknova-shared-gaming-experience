#!/usr/bin/env node
/* Guardian frame-spike profiler (successor of .local/zge35/evidence/stall-profile.mjs).
 *
 *   node scripts/perf/boss-stall-profile.mjs <WebGL|WebGPU> <lane> <out-prefix>
 *     lane = serephina   warm one travel/Guardian round, then trace a second identical round
 *                        (desert → Serephina (boss/8) → highlands → Sentinel Prime (boss/11) → desert → Serephina)
 *          = cold-mire   first Mire Siren (boss/2) selection, then a repeat, from a cold page
 *
 * Runs Chromium headless on the real GPU (ANGLE/Metal on macOS). Records a Chrome trace
 * plus the V8 sampling CPU profile for the traced round, and attributes every main-thread
 * task ≥ 50 ms to the JS functions that were on-CPU during it (self time from samples).
 * Writes <out-prefix>.json (summary). Exit code is always 0 unless the page fails. */
import { chromium } from 'playwright';
import { writeFile } from 'node:fs/promises';
import { gzipSync } from 'node:zlib';
import { authorityServer } from '../../tests/helpers/authority-server.mjs';

const [backend = 'WebGL', lane = 'serephina', out = 'artifacts/perf/stall'] = process.argv.slice(2);
const server = await authorityServer({ enabled: false });
const browser = await chromium.launch({ args: [process.platform === 'darwin' ? '--use-angle=metal' : '--use-angle=swiftshader', '--disable-renderer-backgrounding', '--enable-unsafe-webgpu'] });
try {
  const page = await browser.newPage({ viewport: { width: 1050, height: 680 } });
  const pageErrors = []; page.on('pageerror', (e) => pageErrors.push(String(e.stack ?? e.message).split('\n').slice(0, 12).join(' | ')));
  // Record every shader-program link (with the JS stack that caused it) once tracing starts.
  await page.addInitScript(() => {
    const links = window.__zkLinks = [];
    const sources = new WeakMap();
    for (const C of [globalThis.WebGL2RenderingContext, globalThis.WebGLRenderingContext]) {
      if (!C) continue;
      const shaderSource = C.prototype.shaderSource, attach = C.prototype.attachShader, link = C.prototype.linkProgram;
      C.prototype.shaderSource = function (shader, src) { sources.set(shader, src); return shaderSource.call(this, shader, src); };
      C.prototype.attachShader = function (program, shader) { const list = sources.get(program) ?? []; list.push(sources.get(shader) ?? ''); sources.set(program, list); return attach.call(this, program, shader); };
      C.prototype.linkProgram = function (program) {
        if (window.__zkLinkLog) {
          const src = (sources.get(program) ?? []).join('\n');
          const name = (src.match(/#define SHADER_NAME (.+)/) ?? [])[1] ?? '?';
          const defines = [...src.matchAll(/#define (USE_\w+|NUM_\w+ \d+|\w*SHADOW\w*)/g)].map((m) => m[1]).filter((d, i, a) => a.indexOf(d) === i).slice(0, 40);
          links.push({ at: Math.round(performance.now()), mark: performance.getEntriesByType('mark').at(-1)?.name, name, defines, stack: (new Error().stack ?? '').split('\n').slice(2, 16).map((l) => l.trim().replace(/https?:\/\/[^/]+\//, '')) });
        }
        return link.call(this, program);
      };
    }
  });
  await page.goto(server.base + '?game=zeknova&world=zeknova-verdant-reclamation&rev=5&qaRank=lieutenant' + (backend === 'WebGL' ? '&webgl=1' : ''));
  await page.waitForFunction(() => window.ZekNovaGame?.officerPresentation?.dimensions.bones >= 20 && !document.querySelector('#zeknova-startup-cover'), null, { timeout: 180000 });
  const cdp = await page.context().newCDPSession(page);
  const survey = page.getByRole('combobox', { name: 'World survey' });
  const steps = lane === 'cold-mire'
    ? ['visit/highlands-patrol', 'boss/2', 'visit/wetlands-patrol', 'boss/2']
    : ['visit/desert-patrol', 'boss/8', 'visit/highlands-patrol', 'boss/11', 'visit/desert-patrol', 'boss/8'];
  const round = async () => {
    for (const name of steps) {
      await page.evaluate((s) => performance.mark(s), name);
      await survey.selectOption(name);
      await page.locator('#viewport canvas').first().focus();
      await page.keyboard.down('d');
      try { await page.keyboard.press('z'); await page.waitForTimeout(2400); } finally { await page.keyboard.up('d'); }
    }
    await page.evaluate(() => { const m = ZekNovaGame.bossManager; if (m.active) m.cleanup(false); });
    await survey.selectOption('visit/desert-patrol');
    await page.waitForTimeout(3000);
  };
  if (lane !== 'cold-mire') await round();
  await page.evaluate(() => { window.__zkLinkLog = true; });
  // Log shader programs created during the traced round (name, cache key head, frame time).
  await page.evaluate(() => {
    const log = window.__zkPrograms = []; let known = new Set(ZekNovaGame.renderer.info?.programs ?? []), last = performance.now();
    const tick = (now) => {
      const programs = ZekNovaGame.renderer.info?.programs ?? [];
      let lights = 0, shadows = 0; ZekNovaGame.scene?.traverseVisible?.((o) => { if (o.isLight) { lights++; if (o.castShadow) shadows++; } });
      if (lights !== window.__zkLights) { (window.__zkLightLog ??= []).push({ at: Math.round(now), mark: performance.getEntriesByType('mark').at(-1)?.name, lights, shadows, programs: programs.length }); window.__zkLights = lights; }
      const fresh = programs.filter((p) => !known.has(p));
      if (fresh.length) log.push({ at: Math.round(now), frameMs: Math.round(now - last), mark: performance.getEntriesByType('mark').at(-1)?.name, programs: fresh.map((p) => p.name + ' ' + String(p.cacheKey).slice(0, 80)) });
      known = new Set(programs); last = now; requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });

  const events = []; cdp.on('Tracing.dataCollected', (e) => events.push(...e.value));
  await cdp.send('Profiler.enable');
  await cdp.send('Profiler.setSamplingInterval', { interval: 200 });
  await cdp.send('Tracing.start', { categories: 'toplevel,devtools.timeline,v8,blink.user_timing,disabled-by-default-devtools.timeline.frame,gpu,webgl,disabled-by-default-gpu.service', transferMode: 'ReportEvents' });
  await cdp.send('Profiler.start');
  await round();
  const { profile } = await cdp.send('Profiler.stop');
  const finished = new Promise((r) => cdp.once('Tracing.tracingComplete', r));
  await cdp.send('Tracing.end'); await finished;

  // Main-thread tasks ≥ 50 ms.
  const mains = new Set(events.filter((e) => e.name === 'thread_name' && e.args?.name === 'CrRendererMain').map((e) => e.pid + ':' + e.tid));
  const tasks = events.filter((e) => mains.has(e.pid + ':' + e.tid) && e.ph === 'X' && (e.name === 'RunTask' || e.name === 'ThreadControllerImpl::RunTask') && e.dur >= 50000)
    // The task that starts the CPU profiler itself is instrumentation, not game work.
    .filter((t) => !events.some((e) => e.name === 'CpuProfiler::StartProfiling' && e.pid === t.pid && e.tid === t.tid && e.ts >= t.ts && e.ts <= t.ts + t.dur))
    .sort((a, b) => b.dur - a.dur);
  const marks = events.filter((e) => /^(visit|boss)\//.test(e.name)).sort((a, b) => a.ts - b.ts);

  // CPU profile samples → absolute µs timestamps (same clock as trace events).
  const byId = new Map(profile.nodes.map((n) => [n.id, n]));
  const parent = new Map(); for (const n of profile.nodes) for (const c of n.children ?? []) parent.set(c, n.id);
  const label = (n) => `${n.callFrame.functionName || '(anonymous)'} ${(n.callFrame.url || '').split('/').slice(-2).join('/')}:${n.callFrame.lineNumber + 1}:${n.callFrame.columnNumber + 1}`;
  const stackOf = (id) => { const s = []; for (let cur = id; cur != null; cur = parent.get(cur)) { const n = byId.get(cur); if (n.callFrame.functionName !== '(root)') s.push(label(n)); } return s; };
  let t = profile.startTime; const samples = profile.samples.map((id, i) => ({ id, ts: (t += profile.timeDeltas[i]) }));
  const interval = profile.samples.length ? (profile.endTime - profile.startTime) / profile.samples.length / 1000 : 0;

  const longest = tasks.slice(0, 10).map((task) => {
    const inside = samples.filter((s) => s.ts >= task.ts && s.ts <= task.ts + task.dur);
    const self = new Map(), total = new Map();
    for (const s of inside) {
      const stack = stackOf(s.id);
      if (stack[0]) self.set(stack[0], (self.get(stack[0]) ?? 0) + 1);
      for (const f of new Set(stack)) total.set(f, (total.get(f) ?? 0) + 1);
    }
    const top = (m) => [...m].sort((a, b) => b[1] - a[1]).slice(0, 12).map(([fn, n]) => ({ fn, ms: +(n * interval).toFixed(1) }));
    const children = events.filter((e) => e.pid === task.pid && e.tid === task.tid && e.ph === 'X' && e !== task && e.ts >= task.ts && e.ts + (e.dur ?? 0) <= task.ts + task.dur && e.dur >= 2000)
      .sort((a, b) => b.dur - a.dur).slice(0, 8).map((e) => ({ name: e.name, ms: +(e.dur / 1000).toFixed(1) }));
    const gapList = inside.slice(1).map((s, i) => ({ ms: (s.ts - inside[i].ts) / 1000, before: inside[i], after: s })).sort((a, b) => b.ms - a.ms).slice(0, 3);
    const gaps = gapList.map((g) => +g.ms.toFixed(1));
    const gapStacks = gapList.filter((g) => g.ms > 5).map((g) => ({ ms: +g.ms.toFixed(1), before: stackOf(g.before.id).slice(0, 10), after: stackOf(g.after.id).slice(0, 6) }));
    return { ms: +(task.dur / 1000).toFixed(1), samples: inside.length, largestSampleGapsMs: gaps, gapStacks, mark: marks.filter((m) => m.ts <= task.ts).at(-1)?.name ?? null, traceChildren: children, selfTop: top(self), inclusiveTop: top(total) };
  });
  const programsCreated = await page.evaluate(() => window.__zkPrograms);
  const links = await page.evaluate(() => window.__zkLinks);
  const lightChanges = await page.evaluate(() => window.__zkLightLog ?? []);
  const programCount = await page.evaluate(() => ZekNovaGame.renderer.info?.programs?.length ?? null);
  const prewarm = await page.evaluate(() => globalThis.ZekNovaRenderPrewarm?.stats ?? null);
  const nodeBuild = await page.evaluate(() => { const s = globalThis.ZekNovaNodeBuild; return s ? { mode: s.mode, reason: s.reason, deferred: s.deferred, skippedDraws: s.skippedDraws, slowBuilds: s.slowBuilds } : null; });
  const summary = { backend, lane, pageErrors, prewarm, nodeBuild, linksDuringTrace: links.length, links, tasksOver50Ms: tasks.length, longestMs: longest[0]?.ms ?? 0, sampleIntervalMs: +interval.toFixed(3), longest };
  await writeFile(out + '.json', JSON.stringify(summary, null, 2));
  if (process.env.ZGE_KEEP_TRACE) await writeFile(out + '.trace.json.gz', gzipSync(JSON.stringify({ traceEvents: events })));
  console.log(JSON.stringify({ backend, lane, tasksOver50Ms: tasks.length, longest: longest.map((l) => ({ ms: l.ms, mark: l.mark, samples: l.samples, gaps: l.largestSampleGapsMs, self: l.selfTop.slice(0, 5), incl: l.inclusiveTop.slice(0, 6) })) }, null, 1));
} finally { await browser.close(); await server.close(); }
