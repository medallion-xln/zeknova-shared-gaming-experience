#!/usr/bin/env node
/* Long-session memory soak.
 *
 *   node scripts/perf/memory-soak.mjs <WebGL|WebGPU> <minutes> <out-prefix> [--snapshots]
 *
 * Boots the game against the local authority server, then cycles world visits and
 * Guardian selections (moving and firing in each) for <minutes>. Once a minute it forces
 * a garbage collection and records the post-GC JS heap plus the renderer's geometry and
 * texture counts. The slope is ordinary least squares over minute 3 to the end (the
 * first minutes are asset and shader warm-up, not growth).
 *
 * With --snapshots it also takes a heap snapshot after minute 3 and at the end and writes
 * the constructors whose retained self size grew most between them, which is how the
 * owner of a slope is found. The page itself carries no per-frame instrumentation, so
 * nothing measured here grows because it is being measured. */
import { chromium } from 'playwright';
import { writeFile } from 'node:fs/promises';
import { authorityServer } from '../../tests/helpers/authority-server.mjs';

const [backend = 'WebGL', minutesArg = '12', out = 'artifacts/perf/soak'] = process.argv.slice(2);
const minutes = Number(minutesArg);
const snapshots = process.argv.includes('--snapshots');
const server = await authorityServer({ enabled: false });
const browser = await chromium.launch({ args: [process.platform === 'darwin' ? '--use-angle=metal' : '--use-angle=swiftshader', '--disable-renderer-backgrounding', '--enable-unsafe-webgpu', '--js-flags=--expose-gc'] });

async function heapSummary(cdp) {
  const chunks = [];
  const onChunk = (e) => chunks.push(e.chunk);
  cdp.on('HeapProfiler.addHeapSnapshotChunk', onChunk);
  await cdp.send('HeapProfiler.takeHeapSnapshot', { reportProgress: false, captureNumericValue: false });
  cdp.off('HeapProfiler.addHeapSnapshotChunk', onChunk);
  const snap = JSON.parse(chunks.join(''));
  const f = snap.snapshot.meta.node_fields, types = snap.snapshot.meta.node_types[0];
  const width = f.length, iType = f.indexOf('type'), iName = f.indexOf('name'), iSize = f.indexOf('self_size');
  const totals = new Map();
  for (let i = 0; i < snap.nodes.length; i += width) {
    const type = types[snap.nodes[i + iType]];
    const raw = snap.strings[snap.nodes[i + iName]];
    const name = type === 'string' || type === 'concatenated string' || type === 'sliced string' ? '(string)' : type === 'code' ? '(code)' : type + ':' + String(raw).slice(0, 60);
    const t = totals.get(name) ?? { count: 0, bytes: 0 };
    t.count += 1; t.bytes += snap.nodes[i + iSize];
    totals.set(name, t);
  }
  return totals;
}

try {
  const page = await browser.newPage({ viewport: { width: 1050, height: 680 } });
  page.setDefaultTimeout(180000);
  const pageErrors = []; page.on('pageerror', (e) => pageErrors.push(String(e.message).slice(0, 300)));
  const glWarnings = []; page.on('console', (m) => { if (/WebGL|GL_INVALID|INVALID_OPERATION/.test(m.text()) && glWarnings.length < 50) glWarnings.push(m.text().slice(0, 300)); });
  await page.goto(server.base + '?game=zeknova&world=zeknova-verdant-reclamation&rev=5&qaRank=lieutenant' + (backend === 'WebGL' ? '&webgl=1' : '') + (process.env.ZGE_SOAK_QUERY ?? ''));
  await page.waitForFunction(() => window.ZekNovaGame?.officerPresentation?.dimensions.bones >= 20 && !document.querySelector('#zeknova-startup-cover'), null, { timeout: 240000 });
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('HeapProfiler.enable');
  const survey = page.getByRole('combobox', { name: 'World survey' });
  const regions = ['desert', 'highlands', 'wetlands', 'forest', 'arctic'];
  const steps = [];
  for (let i = 0; i < 12; i += 1) steps.push('visit/' + regions[i % regions.length] + '-patrol', 'boss/' + (((i * 5) % 12) + 1));
  const sample = async (elapsedMs) => {
    await cdp.send('HeapProfiler.collectGarbage');
    const heap = await cdp.send('Runtime.getHeapUsage');
    const scene = await page.evaluate(() => ({ geometries: ZekNovaGame.renderer.info?.memory?.geometries ?? null, textures: ZekNovaGame.renderer.info?.memory?.textures ?? null, enemies: ZekNovaGame.enemies?.length ?? null }));
    return { minute: +(elapsedMs / 60000).toFixed(2), usedMiB: +(heap.usedSize / 1048576).toFixed(3), ...scene };
  };
  const start = Date.now();
  const memory = [await sample(0)];
  let early = null, step = 0, nextSample = 60000;
  while (Date.now() - start < minutes * 60000) {
    const name = steps[step++ % steps.length];
    await survey.selectOption(name);
    await page.locator('#viewport canvas').first().focus();
    await page.keyboard.down('d');
    try { for (let k = 0; k < 6; k += 1) { await page.keyboard.press('z'); await page.waitForTimeout(2500); } } finally { await page.keyboard.up('d'); }
    if (name.startsWith('boss/')) await page.evaluate(() => { const m = ZekNovaGame.bossManager; if (m?.active) m.cleanup(false); });
    const elapsed = Date.now() - start;
    if (elapsed >= nextSample) {
      memory.push(await sample(elapsed));
      console.log(backend, memory.at(-1));
      if (snapshots && !early && elapsed >= 3 * 60000) early = await heapSummary(cdp);
      nextSample = (Math.floor(elapsed / 60000) + 1) * 60000;
    }
  }
  const late = memory.filter((m) => m.minute >= 3);
  const n = late.length, mx = late.reduce((a, m) => a + m.minute, 0) / n, my = late.reduce((a, m) => a + m.usedMiB, 0) / n;
  const slope = late.reduce((a, m) => a + (m.minute - mx) * (m.usedMiB - my), 0) / late.reduce((a, m) => a + (m.minute - mx) ** 2, 0);
  let growth = null;
  if (snapshots && early) {
    const end = await heapSummary(cdp);
    growth = [...end].map(([name, t]) => { const e = early.get(name) ?? { count: 0, bytes: 0 }; return { name, count: t.count - e.count, kib: +((t.bytes - e.bytes) / 1024).toFixed(1) }; })
      .sort((a, b) => b.kib - a.kib).slice(0, 40);
  }
  const vao = await page.evaluate(() => { const s = globalThis.ZekNovaVaoCache; return s ? { installed: s.installed, released: s.released, cached: s.cached?.() ?? null } : null; });
  const summary = { backend, minutes, pageErrors, glWarnings, vao, slopeMiBPerMinute: +slope.toFixed(3), firstMiB: memory[0].usedMiB, lastMiB: memory.at(-1).usedMiB, memory, growth };
  await writeFile(out + '.json', JSON.stringify(summary, null, 2));
  console.log(JSON.stringify({ backend, slopeMiBPerMinute: summary.slopeMiBPerMinute, firstMiB: summary.firstMiB, lastMiB: summary.lastMiB, pageErrors: pageErrors.length, glWarnings: glWarnings.length, vao: summary.vao, topGrowth: growth?.slice(0, 15) }, null, 1));
} finally { await browser.close(); await server.close(); }
