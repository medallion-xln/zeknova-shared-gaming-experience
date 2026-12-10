// ZGE-29: attribute main-thread long tasks (>100 ms) to code using a Chrome trace with V8 CPU samples.
// The trace is streamed and parsed in memory; only the attribution summary is written.
// usage: node --max-old-space-size=12000 scripts/zge29/diag/longtask-trace.mjs <outFile> [renderer=webgl] [workload=travel] [rotations=1]
import { writeFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { authorityServer } from '../../../tests/helpers/authority-server.mjs';
const [outFile, renderer = 'webgl', workload = 'travel', rotations = '1'] = process.argv.slice(2);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const server = await authorityServer({ enabled: false });
const browser = await chromium.launch({ args: ['--use-angle=metal', '--enable-unsafe-webgpu'] });
const out = { renderer, workload };
try {
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 800 }, serviceWorkers: 'block' })).newPage(); const cdp = await page.context().newCDPSession(page);
  await page.goto(server.base + `?game=zeknova&world=zeknova-verdant-reclamation&rev=5&qaRank=captain${renderer === 'webgl' ? '&webgl=1' : renderer === 'webgpu' ? '&webgpu=1' : ''}`);
  await page.waitForFunction(() => window.ZekNovaGame?.officerPresentation?.dimensions?.bones >= 20 && !document.querySelector('#zeknova-startup-cover'), null, { timeout: 120000 });
  await sleep(2500);
  out.backend = await page.evaluate(() => ZekNovaGame.renderer.backend?.isWebGPUBackend ? 'webgpu' : 'webgl');
  await page.evaluate(() => { const g = ZekNovaGame; g.diplomacyShown = true; clearTimeout(g.diplomacyTimer); });
  const worlds = ['forest', 'desert', 'highlands', 'arctic', 'wetlands', 'settlement'];
  const run = async () => { for (let r = 0; r < +rotations; r++) for (const w of worlds) { if (workload === 'idle') { await sleep(2500); continue; } await page.getByRole('combobox', { name: 'World survey' }).selectOption('visit/' + w); await sleep(2500); } };
  if (process.env.ZGE29_WARM === '1') await run(); // optional warm rotation: separates first-use cost from steady state
  await cdp.send('Tracing.start', { transferMode: 'ReturnAsStream', traceConfig: { recordMode: 'recordAsMuchAsPossible', includedCategories: ['devtools.timeline', 'disabled-by-default-devtools.timeline', 'v8.execute', 'disabled-by-default-v8.cpu_profiler', 'toplevel', 'gpu', 'blink'] } });
  await run();
  const done = new Promise(r => cdp.once('Tracing.tracingComplete', r));
  await cdp.send('Tracing.end'); const { stream } = await done;
  let text = ''; for (;;) { const c = await cdp.send('IO.read', { handle: stream, size: 8 << 20 }); text += c.base64Encoded ? Buffer.from(c.data, 'base64').toString() : c.data; if (c.eof) break; } await cdp.send('IO.close', { handle: stream });
  const events = JSON.parse(text).traceEvents ?? JSON.parse(text); text = '';
  // renderer main thread = thread with most RunTask/ThreadControllerImpl::RunTask durations in the page process
  const mainTid = (() => { const name = events.find(e => e.name === 'thread_name' && e.args?.name === 'CrRendererMain'); return name ? `${name.pid}:${name.tid}` : null; })();
  const onMain = e => `${e.pid}:${e.tid}` === mainTid;
  const tasks = events.filter(e => onMain(e) && e.ph === 'X' && e.name === 'ThreadControllerImpl::RunTask' && e.dur > 100000).sort((a, b) => a.ts - b.ts);
  out.longTasks = tasks.length; out.longTaskMs = tasks.map(t => Math.round(t.dur / 1000));
  // child timeline events inside each long task (largest durations)
  const children = events.filter(e => onMain(e) && e.ph === 'X' && e.dur > 5000 && !/RunTask/.test(e.name));
  // CPU profile samples
  const nodes = new Map(); const samples = []; const profiles = new Map();
  for (const e of events) if (e.name === 'Profile' && onMain(e)) profiles.set(e.id, e.args.data.startTime);
  out.profiles = profiles.size;
  for (const e of events) {
    if (e.name !== 'ProfileChunk' || !profiles.has(e.id)) continue;
    let pTime = profiles.get(e.id) + (e.__offset ?? 0);
    const d = e.args.data, cp = d.cpuProfile ?? {};
    for (const n of cp.nodes ?? []) nodes.set(n.id, n);
    const ids = cp.samples ?? [], deltas = d.timeDeltas ?? [];
    for (let i = 0; i < ids.length; i++) { pTime += deltas[i] ?? 0; samples.push([pTime, ids[i]]); }
    profiles.set(e.id, pTime); // chunks continue from the previous chunk's last timestamp
  }
  out.samples = samples.length;
  const frameName = id => { const n = nodes.get(id); if (!n) return '?'; const f = n.callFrame; return `${f.functionName || '(anon)'} ${String(f.url || '').split('/').pop().split('?')[0]}:${f.lineNumber}`; };
  const stack = id => { const s = []; for (let n = nodes.get(id); n && s.length < 14; n = nodes.get(n.parent)) s.push(frameName(n.id)); return s; };
  for (const n of nodes.values()) if (n.parent === undefined) for (const c of n.children ?? []) { const child = nodes.get(c); if (child) child.parent = n.id; }
  for (const n of nodes.values()) for (const c of n.children ?? []) { const child = nodes.get(c); if (child && child.parent === undefined) child.parent = n.id; }
  out.attribution = tasks.slice(0, 40).map(t => {
    const inTask = samples.filter(([ts]) => ts >= t.ts && ts <= t.ts + t.dur);
    const self = {}, incl = {};
    for (const [, id] of inTask) { const s = stack(id); self[s[0]] = (self[s[0]] ?? 0) + 1; for (const f of new Set(s)) incl[f] = (incl[f] ?? 0) + 1; }
    const top = o => Object.entries(o).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([k, v]) => `${v} ${k}`);
    const kids = children.filter(c => c.ts >= t.ts && c.ts + c.dur <= t.ts + t.dur + 1).sort((a, b) => b.dur - a.dur).slice(0, 6).map(c => `${Math.round(c.dur / 1000)}ms ${c.name}${c.args?.data?.url ? ' ' + String(c.args.data.url).split('/').pop() : ''}${c.args?.data?.functionName ? ' ' + c.args.data.functionName : ''}`);
    return { ms: Math.round(t.dur / 1000), samples: inTask.length, selfTop: top(self), inclusiveTop: top(incl), timeline: kids };
  });
  // aggregate self time across all long tasks
  const agg = {}; for (const a of out.attribution) for (const row of a.selfTop) { const [n, ...k] = row.split(' '); agg[k.join(' ')] = (agg[k.join(' ')] ?? 0) + +n; }
  out.selfAcrossLongTasks = Object.entries(agg).sort((a, b) => b[1] - a[1]).slice(0, 20);
} catch (e) { out.failure = String(e.stack || e).slice(0, 800); }
finally { writeFileSync(outFile, JSON.stringify(out, null, 1)); console.log(JSON.stringify({ backend: out.backend, longTasks: out.longTasks, ms: out.longTaskMs, self: out.selfAcrossLongTasks, first: out.attribution?.slice(0, 3), failure: out.failure }, null, 1).slice(0, 9000)); await browser.close(); await server.close(); }
