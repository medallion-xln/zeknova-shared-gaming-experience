// ZGE-29: aggregate heap-snapshot diff across equivalent workload blocks plus retainer chains for
// objects that are new in the last snapshot. Snapshots are parsed in memory; nothing large is written.
// usage: node --max-old-space-size=12000 scripts/zge29/diag/heap-diff.mjs <outFile> [workload=travel] [rotationsPerBlock=3] [renderer]
import { writeFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { authorityServer } from '../../../tests/helpers/authority-server.mjs';
const [outFile, workload = 'travel', perBlock = '3', renderer = 'default'] = process.argv.slice(2);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const server = await authorityServer({ enabled: false });
const browser = await chromium.launch({ args: ['--use-angle=metal', '--enable-unsafe-webgpu'] });
const out = { workload };
function parse(text) {
  const snap = JSON.parse(text), m = snap.snapshot.meta, NF = m.node_fields.length, EF = m.edge_fields.length;
  const f = k => m.node_fields.indexOf(k), e = k => m.edge_fields.indexOf(k);
  return { snap, m, NF, EF, nType: f('type'), nName: f('name'), nId: f('id'), nSize: f('self_size'), nEdges: f('edge_count'), eType: e('type'), eName: e('name_or_index'), eTo: e('to_node') };
}
function aggregate(P) {
  const { snap: { nodes, strings }, m, NF, nType, nName, nSize, nId } = P, types = m.node_types[nType], agg = new Map(), ids = new Set();
  for (let i = 0; i < nodes.length; i += NF) {
    const t = types[nodes[i + nType]]; let name = strings[nodes[i + nName]];
    if (t === 'string' || t === 'concatenated string' || t === 'sliced string') name = '(string)';
    else if (t === 'code') name = '(code)'; else if (t === 'array') name = '(array) ' + name.slice(0, 30); else if (t === 'closure') name = '(closure) ' + name.slice(0, 40); else name = name.slice(0, 60);
    const key = t + '|' + name, a = agg.get(key) ?? { n: 0, size: 0 }; a.n++; a.size += nodes[i + nSize]; agg.set(key, a); ids.add(nodes[i + nId]);
  }
  return { agg, ids };
}
function retainers(P, previousIds, wantKeys, limit = 30) {
  const { snap: { nodes, edges, strings }, m, NF, EF, nType, nName, nId, nEdges, eType, eName, eTo } = P;
  const types = m.node_types[nType], etypes = m.edge_types[eType], N = nodes.length / NF;
  const first = new Uint32Array(N + 1); for (let i = 0, x = 0; i < N; i++) { first[i] = x; x += nodes[i * NF + nEdges] * EF; } first[N] = edges.length;
  const rc = new Uint32Array(N); for (let x = 0; x < edges.length; x += EF) rc[edges[x + eTo] / NF]++;
  const rs = new Uint32Array(N + 1); for (let i = 0; i < N; i++) rs[i + 1] = rs[i] + rc[i];
  const rf = new Uint32Array(rs[N]), re = new Uint32Array(rs[N]), fill = rs.slice(0, N);
  for (let i = 0; i < N; i++) for (let x = first[i]; x < first[i + 1]; x += EF) { const t = edges[x + eTo] / NF; rf[fill[t]] = i; re[fill[t]] = x; fill[t]++; }
  const name = i => strings[nodes[i * NF + nName]], type = i => types[nodes[i * NF + nType]];
  const label = x => { const t = etypes[edges[x + eType]], v = edges[x + eName]; return t === 'element' || t === 'hidden' ? `[${v}]` : t === 'context' ? 'ctx:' + strings[v] : t === 'internal' ? 'int:' + strings[v] : t === 'shortcut' ? 'sc:' + strings[v] : strings[v]; };
  const chains = new Map(); let sampled = 0;
  for (let i = 0; i < N && sampled < limit; i++) {
    if (previousIds.has(nodes[i * NF + nId])) continue;
    const t = type(i), nm = t === 'closure' ? '(closure) ' + name(i).slice(0, 40) : t === 'array' ? '(array) ' + name(i).slice(0, 30) : name(i).slice(0, 60);
    if (!wantKeys.has(t + '|' + nm)) continue;
    sampled++;
    const prev = new Int32Array(N).fill(-1), via = new Int32Array(N).fill(-1); prev[i] = i; const q = [i]; let found = -1, head = 0;
    while (head < q.length) { const c = q[head++]; if (type(c) === 'synthetic' || /^Window/.test(name(c))) { found = c; break; }
      for (let r = rs[c]; r < rs[c + 1]; r++) { const from = rf[r], x = re[r]; if (etypes[edges[x + eType]] === 'weak' || prev[from] !== -1) continue; prev[from] = c; via[from] = x; q.push(from); } }
    const chain = []; for (let c = found; c !== -1 && c !== i && chain.length < 30; c = prev[c]) chain.push(`${type(c)}:${name(c).slice(0, 50)} --${label(via[c])}-->`);
    const key = t + '|' + nm + ' <= ' + chain.slice(-9).join(' '); chains.set(key, (chains.get(key) ?? 0) + 1);
  }
  return [...chains.entries()].sort((a, b) => b[1] - a[1]).map(([k, n]) => ({ n, chain: k }));
}
try {
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 800 }, serviceWorkers: 'block' })).newPage(); const cdp = await page.context().newCDPSession(page);
  await page.goto(server.base + `?game=zeknova&world=zeknova-verdant-reclamation&rev=5&qaRank=captain${renderer === 'webgl' ? '&webgl=1' : ''}`);
  await page.waitForFunction(() => window.ZekNovaGame?.officerPresentation?.dimensions?.bones >= 20 && !document.querySelector('#zeknova-startup-cover'), null, { timeout: 120000 });
  await sleep(1500); await page.evaluate(() => { const g = ZekNovaGame; g.diplomacyShown = true; clearTimeout(g.diplomacyTimer); });
  const worlds = ['forest', 'desert', 'highlands', 'arctic', 'wetlands', 'settlement'];
  const { workloads } = await import('../workloads.mjs'); const wl = workloads(page);
  // one 'unit' = six cycles of the chosen workload (a full world rotation for travel)
  const block = async n => { for (let r = 0; r < n * 6; r++) await wl.run(workload); };
  const snapshot = async () => { for (let i = 0; i < 3; i++) await cdp.send('HeapProfiler.collectGarbage'); const chunks = []; const h = e => chunks.push(e.chunk); cdp.on('HeapProfiler.addHeapSnapshotChunk', h); await cdp.send('HeapProfiler.takeHeapSnapshot', { reportProgress: false }); cdp.off('HeapProfiler.addHeapSnapshotChunk', h); const heap = (await cdp.send('Runtime.getHeapUsage')).usedSize; return { text: chunks.join(''), heap }; };
  await block(2);
  let s = await snapshot(); const A = aggregate(parse(s.text)); out.heapA = s.heap; s = null;
  await block(+perBlock);
  s = await snapshot(); const B = aggregate(parse(s.text)); out.heapB = s.heap; s = null;
  await block(+perBlock);
  s = await snapshot(); out.heapC = s.heap; const PC = parse(s.text); s = null; const C = aggregate(PC);
  const rows = [];
  for (const [k, c] of C.agg) { const a = A.agg.get(k) ?? { n: 0, size: 0 }, b = B.agg.get(k) ?? { n: 0, size: 0 }; const d1 = b.size - a.size, d2 = c.size - b.size; if (d1 > 0 && d2 > 0) rows.push({ k, nA: a.n, nB: b.n, nC: c.n, dAB: d1, dBC: d2 }); }
  rows.sort((x, y) => (y.dAB + y.dBC) - (x.dAB + x.dBC));
  out.growingClasses = rows.slice(0, 40);
  out.totalGrowthBothBlocks = rows.reduce((s, r) => s + Math.min(r.dAB, r.dBC), 0);
  const want = new Set(rows.slice(0, 12).filter(r => !/\(code\)|\(string\)|system \/|hidden\|/.test(r.k)).map(r => r.k));
  out.retainers = retainers(PC, B.ids, want, 60);
} catch (e) { out.failure = String(e.stack || e).slice(0, 800); }
finally { writeFileSync(outFile, JSON.stringify(out, null, 1)); console.log(JSON.stringify({ heapA: out.heapA, heapB: out.heapB, heapC: out.heapC, top: out.growingClasses?.slice(0, 25), failure: out.failure }, null, 0).slice(0, 6000)); await browser.close(); await server.close(); }
