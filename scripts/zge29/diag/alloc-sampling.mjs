// ZGE-29: which code allocated memory that is still alive after equivalent workload blocks?
// Uses the V8 sampling heap profiler with collected objects excluded, started after warm-up.
// usage: node scripts/zge29/diag/alloc-sampling.mjs <outFile> [workload=travel] [warmRotations=3] [measuredRotations=4] [renderer]
import { writeFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { authorityServer } from '../../../tests/helpers/authority-server.mjs';
import { workloads } from '../workloads.mjs';
const [outFile, workload = 'travel', warm = '3', measured = '4', renderer = 'default'] = process.argv.slice(2);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const server = await authorityServer({ enabled: false });
const browser = await chromium.launch({ args: ['--use-angle=metal', '--enable-unsafe-webgpu'] });
const out = { workload, warm: +warm, measured: +measured };
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } }); const cdp = await page.context().newCDPSession(page);
  await page.goto(server.base + `?game=zeknova&world=zeknova-verdant-reclamation&rev=5&qaRank=captain${renderer === 'webgl' ? '&webgl=1' : ''}`);
  await page.waitForFunction(() => window.ZekNovaGame?.officerPresentation?.dimensions?.bones >= 20 && !document.querySelector('#zeknova-startup-cover'), null, { timeout: 120000 });
  await sleep(1500); await page.evaluate(() => { const g = ZekNovaGame; g.diplomacyShown = true; clearTimeout(g.diplomacyTimer); });
  const wl = workloads(page); const rot = async n => { for (let i = 0; i < n * 6; i++) await wl.run(workload); };
  const gc = async () => { await sleep(300); for (let i = 0; i < 3; i++) await cdp.send('HeapProfiler.collectGarbage'); return (await cdp.send('Runtime.getHeapUsage')).usedSize; };
  await rot(+warm); out.heapStart = await gc();
  await cdp.send('HeapProfiler.startSampling', { samplingInterval: 4096, includeObjectsCollectedByMajorGC: false, includeObjectsCollectedByMinorGC: false });
  await rot(+measured); out.heapEnd = await gc();
  const { profile } = await cdp.send('HeapProfiler.stopSampling');
  const self = new Map(), byStack = new Map(); let total = 0;
  const walk = (node, stack) => {
    const f = node.callFrame, name = `${f.functionName || '(anon)'} ${String(f.url).split('/').pop().split('?')[0]}:${f.lineNumber + 1}`;
    const s = [name, ...stack];
    if (node.selfSize) { total += node.selfSize; self.set(name, (self.get(name) ?? 0) + node.selfSize); const k = s.slice(0, 7).join(' <- '); byStack.set(k, (byStack.get(k) ?? 0) + node.selfSize); }
    for (const c of node.children) walk(c, s);
  };
  walk(profile.head, []);
  const kb = v => +(v / 1024).toFixed(1);
  out.liveSampledKB = kb(total); out.heapDeltaKB = kb(out.heapEnd - out.heapStart);
  out.self = [...self].sort((a, b) => b[1] - a[1]).slice(0, 30).map(([k, v]) => ({ kb: kb(v), at: k }));
  out.stacks = [...byStack].sort((a, b) => b[1] - a[1]).slice(0, 30).map(([k, v]) => ({ kb: kb(v), stack: k }));
} catch (e) { out.failure = String(e.stack || e).slice(0, 600); }
finally { writeFileSync(outFile, JSON.stringify(out, null, 1)); console.log(JSON.stringify({ heapDeltaKB: out.heapDeltaKB, liveSampledKB: out.liveSampledKB, self: out.self?.slice(0, 18), failure: out.failure }, null, 1)); await browser.close(); await server.close(); }
