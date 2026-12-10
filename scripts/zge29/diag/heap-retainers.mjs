// ZGE-29: heap-snapshot retainer chains for detached enemy groups after travel rotations.
// The snapshot is streamed into memory and parsed in-process (no snapshot file is written).
// usage: node --max-old-space-size=8192 scripts/zge29/diag/heap-retainers.mjs <outFile> [rotations=2] [renderer]
import { writeFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { authorityServer } from '../../../tests/helpers/authority-server.mjs';
const [outFile, rotations = '2', renderer = 'default'] = process.argv.slice(2);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const server = await authorityServer({ enabled: false });
const browser = await chromium.launch({ args: ['--use-angle=metal', '--enable-unsafe-webgpu'] });
const out = {};
try {
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 800 }, serviceWorkers: 'block' })).newPage(); const cdp = await page.context().newCDPSession(page);
  await page.goto(server.base + `?game=zeknova&world=zeknova-verdant-reclamation&rev=5&qaRank=captain${renderer === 'webgl' ? '&webgl=1' : ''}`);
  await page.waitForFunction(() => window.ZekNovaGame?.officerPresentation?.dimensions?.bones >= 20 && !document.querySelector('#zeknova-startup-cover'), null, { timeout: 120000 });
  await sleep(1500); await page.evaluate(() => { const g = ZekNovaGame; g.diplomacyShown = true; clearTimeout(g.diplomacyTimer); });
  for (let r = 0; r < +rotations; r++) for (const w of ['forest', 'desert', 'highlands', 'arctic', 'wetlands', 'settlement']) { await page.getByRole('combobox', { name: 'World survey' }).selectOption('visit/' + w); await sleep(2200); }
  for (let i = 0; i < 3; i++) await cdp.send('HeapProfiler.collectGarbage');
  const proto = (await cdp.send('Runtime.evaluate', { expression: `(()=>{let p=Object.getPrototypeOf(ZekNovaGame.scene);while(Object.getPrototypeOf(Object.getPrototypeOf(p))!==Object.prototype)p=Object.getPrototypeOf(p);return p;})()` })).result.objectId;
  const q = await cdp.send('Runtime.queryObjects', { prototypeObjectId: proto, objectGroup: 'g' });
  out.tagged = (await cdp.send('Runtime.callFunctionOn', { objectId: q.objects.objectId, returnByValue: true, functionDeclaration: `function(){
    class ZGE29LeakTag{constructor(t){this.type=t}}
    const root=o=>{let r=o;while(r.parent)r=r.parent;return r;};let n=0;
    for(const o of this)if(o.userData?.enemyType&&!o.parent&&root(o)!==ZekNovaGame.scene){Object.defineProperty(o,'__zge29Tag',{value:new ZGE29LeakTag(o.userData.enemyType),enumerable:false});n++;}
    return n;}` })).result.value;
  await cdp.send('Runtime.releaseObjectGroup', { objectGroup: 'g' });
  let chunks = [];
  cdp.on('HeapProfiler.addHeapSnapshotChunk', e => chunks.push(e.chunk));
  await cdp.send('HeapProfiler.takeHeapSnapshot', { reportProgress: false, captureNumericValue: false });
  const snap = JSON.parse(chunks.join('')); chunks = null;
  const m = snap.snapshot.meta, NF = m.node_fields.length, EF = m.edge_fields.length, nodes = snap.nodes, edges = snap.edges, strings = snap.strings;
  const nType = m.node_fields.indexOf('type'), nName = m.node_fields.indexOf('name'), nEdges = m.node_fields.indexOf('edge_count');
  const eType = m.edge_fields.indexOf('type'), eName = m.edge_fields.indexOf('name_or_index'), eTo = m.edge_fields.indexOf('to_node');
  const nodeTypes = m.node_types[nType], edgeTypes = m.edge_types[eType];
  const N = nodes.length / NF, firstEdge = new Uint32Array(N + 1);
  for (let i = 0, e = 0; i < N; i++) { firstEdge[i] = e; e += nodes[i * NF + nEdges] * EF; } firstEdge[N] = edges.length;
  // reverse edges
  const revCount = new Uint32Array(N); for (let e = 0; e < edges.length; e += EF) revCount[edges[e + eTo] / NF]++;
  const revStart = new Uint32Array(N + 1); for (let i = 0; i < N; i++) revStart[i + 1] = revStart[i] + revCount[i];
  const revFrom = new Uint32Array(revStart[N]), revEdge = new Uint32Array(revStart[N]), fill = revStart.slice(0, N);
  for (let i = 0; i < N; i++) for (let e = firstEdge[i]; e < firstEdge[i + 1]; e += EF) { const t = edges[e + eTo] / NF; revFrom[fill[t]] = i; revEdge[fill[t]] = e; fill[t]++; }
  const name = i => strings[nodes[i * NF + nName]], type = i => nodeTypes[nodes[i * NF + nType]];
  const edgeLabel = e => { const t = edgeTypes[edges[e + eType]], v = edges[e + eName]; return (t === 'element' || t === 'hidden') ? `[${v}]` : t === 'context' ? `ctx:${strings[v]}` : t === 'internal' ? `int:${strings[v]}` : strings[v]; };
  // targets = objects that own a ZGE29LeakTag via __zge29Tag
  const targets = [];
  for (let i = 0; i < N; i++) if (name(i) === 'ZGE29LeakTag' && type(i) === 'object') for (let r = revStart[i]; r < revStart[i + 1]; r++) if (strings[edges[revEdge[r] + eName]] === '__zge29Tag') targets.push(revFrom[r]);
  out.targetsInSnapshot = targets.length;
  // BFS from each target towards roots over non-weak retainers; skip the tag and pure scene-graph parent/children loops
  const chains = {};
  for (const t of targets.slice(0, 12)) {
    const prev = new Int32Array(N).fill(-1), via = new Int32Array(N).fill(-1); prev[t] = t; const queue = [t]; let found = -1;
    while (queue.length) {
      const cur = queue.shift();
      if (type(cur) === 'synthetic' || name(cur).startsWith('(GC roots)') || name(cur) === 'Window' || /^Window \//.test(name(cur))) { found = cur; break; }
      for (let r = revStart[cur]; r < revStart[cur + 1]; r++) {
        const from = revFrom[r], e = revEdge[r], et = edgeTypes[edges[e + eType]];
        if (et === 'weak' || prev[from] !== -1) continue;
        const label = edgeLabel(e); if (label === 'parent' || label === '__zge29Tag') continue;
        prev[from] = cur; via[from] = e; queue.push(from);
      }
    }
    const chain = []; for (let c = found; c !== -1 && c !== t && chain.length < 40; c = prev[c]) chain.push(`${type(c)}:${name(c).slice(0, 60)} --${edgeLabel(via[c])}-->`);
    const key = chain.slice(-8).join(' '); chains[key] = (chains[key] ?? 0) + 1;
  }
  out.chains = Object.entries(chains).map(([k, n]) => ({ n, chain: k }));
} catch (e) { out.failure = String(e.stack || e).slice(0, 800); }
finally { writeFileSync(outFile, JSON.stringify(out, null, 1)); console.log(JSON.stringify(out, null, 1).slice(0, 8000)); await browser.close(); await server.close(); }
