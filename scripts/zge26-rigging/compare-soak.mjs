import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const [work, output] = process.argv.slice(2);
assert(work && output, 'Provide fixture and evidence directories');
const reports = ['WebGPU', 'WebGL'];
const load = name => readFile(join(work, name + '.json')).then(JSON.parse);
const summary = input => {
  const ordered = input.filter(Number.isFinite).toSorted((a, b) => a - b);
  const at = p => ordered[Math.ceil(ordered.length * p) - 1] ?? null;
  return { count: ordered.length, p50: at(.5), p95: at(.95), p99: at(.99), max: ordered.at(-1) ?? null };
};
const mib = value => value / 1024 ** 2;
const format = value => Number.isFinite(value) ? value.toFixed(2) : '—';
const pair = (a, b, unit = '') => format(a) + ' → ' + format(b) + unit;

function summarize(run) {
  assert.equal(run.status, 'PASS');
  assert.equal(run.expected, run.backend);
  assert(run.wallMs >= 1800000, 'A run ended before 30 minutes');
  assert(run.regions.length >= 30 && run.samples.length >= 120);
  assert(!run.errors.length && !run.browserErrors.length);
  const route = run.regions;
  const guardians = new Set(route.map(region => region.guardian).filter(Boolean));
  assert.equal(guardians.size, 12, 'All guardian slots must enter the soak');
  const samples = run.samples.filter(sample => sample.elapsedMs >= 60000);
  const first = run.samples[0], last = samples.at(-1);
  const early = samples.filter(sample => sample.elapsedMs < 360000);
  const late = samples.filter(sample => sample.elapsedMs >= 1440000);
  const gc = run.memory.filter(sample => sample.afterGC), [start] = gc, end = gc.at(-1);
  const queued = last.counters.frames - first.counters.frames;
  const windows = (rows, field) => summary(rows.map(sample => sample[field].p95));
  assert(queued > 0 && last.shots !== null, 'No officer animation or firing sampled');
  assert(last.actions.includes('walk') && last.actions.includes('fire'), 'Movement and firing were not observed');
  return {
    profile: run.backend, wallMs: run.wallMs, sourceFrozen: run.snapshot,
    host: run.host, browser: run.browser, windows: run.samples.length,
    route: { visits: route.length, waypointCount: new Set(route.map(region => region.region)).size,
      requestedRoles: new Set(route.map(region => region.role)).size,
      spawnedReceipts: route.filter(region => region.fixtureSpawned).length,
      guardianEntries: route.filter(region => region.guardian).length,
      uniqueGuardians: guardians.size, officerActions: last.actions, pausedWindows: samples.filter(sample => sample.paused).length },
    cpu: { main: windows(samples, 'mainCpu'), render: windows(samples, 'renderCpu'),
      display: windows(samples, 'browserFrame'), earlyMain: windows(early, 'mainCpu'), lateMain: windows(late, 'mainCpu'),
      mainFrameMax: Math.max(...samples.map(sample => sample.mainCpu.max)), displayGapMax: Math.max(...samples.map(sample => sample.browserFrame.max)),
      animatedFrames: queued,
      animationMsPerFrame: Object.fromEntries(['officer','camera','enemy'].map(name => [
        name, (last.counters[name] - first.counters[name]) / queued,
      ])) },
    memory: { postGCStartBytes: start.usedSize, postGCEndBytes: end.usedSize,
      postGCStartBackingBytes: start.backingStorageSize, postGCEndBackingBytes: end.backingStorageSize,
      heapLateWindow: summary(late.map(sample => sample.heapBytes)),
      skeletons: { initial: first.liveSkeletons, last: last.liveSkeletons, max: Math.max(...run.samples.map(sample => sample.liveSkeletons)) },
      textures: { initial: first.textures, last: last.textures, max: Math.max(...run.samples.map(sample => sample.textures)) },
      geometries: { initial: first.geometries, last: last.geometries, max: Math.max(...run.samples.map(sample => sample.geometries)) },
      rendererBytes: { initial: first.rendererBytes, last: last.rendererBytes, max: Math.max(...run.samples.map(sample => sample.rendererBytes)) },
      domNodesAfterGC: end.nodes, jsListenersAfterGC: end.jsEventListeners },
    assets: { uniqueTransferredGLBUrls: Object.keys(run.transfers).length,
      repeatedTransferUrls: Object.entries(run.transfers).filter(([, count]) => count > 1) },
  };
}

const backends = [];
for (const backend of reports) {
  const [rawBefore, rawCandidate, gpuBefore, gpuAfter] = await Promise.all([
    load('soak-before-' + backend), load('soak-final-' + backend),
    load('gpu-before-' + backend), load('gpu-candidate-' + backend),
  ]);
  assert.deepEqual(rawBefore.host, rawCandidate.host);
  assert.equal(rawBefore.browser, rawCandidate.browser);
  const before = summarize(rawBefore), candidate = summarize(rawCandidate);
  const gpuProbe = {
    before: gpuBefore.samples.at(-1).gpuMs, candidate: gpuAfter.samples.at(-1).gpuMs,
    beforeMs: gpuBefore.wallMs, candidateMs: gpuAfter.wallMs,
  };
  backends.push({ backend, before, candidate, gpuProbe });
}
await writeFile(join(output, 'performance.json'), JSON.stringify({
  schema: 'ZGE26_1_ANIMATION_PERFORMANCE_V1', backends,
  disposition: 'Completed 30-minute workload on both renderers. Memory certification remains open.',
}, null, 2) + '\n');

const table = ['| Measure | WebGPU before → candidate | WebGL before → candidate |','| --- | ---: | ---: |'];
function row(label, read, unit) {
  table.push('| ' + label + ' | ' + backends.map(b => pair(read(b.before), read(b.candidate), unit)).join(' | ') + ' |');
}
row('Wall time', run => run.wallMs / 1000, ' s');
row('Animated frames', run => run.cpu.animatedFrames);
row('Typical window main-thread frame p95', run => run.cpu.main.p50, ' ms');
row('Tail window main-thread frame p95', run => run.cpu.main.p95, ' ms');
row('Tail window render-submission p95', run => run.cpu.render.p95, ' ms');
row('Tail window display gap p95', run => run.cpu.display.p95, ' ms');
row('Last six minutes, typical window frame p95', run => run.cpu.lateMain.p50, ' ms');
row('Worst sampled main-thread frame', run => run.cpu.mainFrameMax, ' ms');
row('Officer animation CPU average', run => run.cpu.animationMsPerFrame.officer, ' ms/frame');
row('Enemy animation CPU average', run => run.cpu.animationMsPerFrame.enemy, ' ms/frame');
row('Peak live scene skeletons', run => run.memory.skeletons.max);
row('End renderer geometry count', run => run.memory.geometries.last);
row('End renderer texture count', run => run.memory.textures.last);
row('End renderer bytes reported', run => mib(run.memory.rendererBytes.last), ' MiB');
row('Post-GC JS heap growth', run => mib(run.memory.postGCEndBytes - run.memory.postGCStartBytes), ' MiB');
row('Post-GC backing storage growth', run => mib(run.memory.postGCEndBackingBytes - run.memory.postGCStartBackingBytes), ' MiB');
row('Distinct transferred GLB URLs', run => run.assets.uniqueTransferredGLBUrls);
row('Repeated transferred GLB URLs', run => run.assets.repeatedTransferUrls.length);
table.push('| GPU render p95 from optional 12 s timestamp probe | ' + backends.map(b =>
  pair(b.gpuProbe.before?.p95, b.gpuProbe.candidate?.p95, ' ms') + ' (' +
  (b.gpuProbe.before?.count ?? 0) + ' → ' + (b.gpuProbe.candidate?.count ?? 0) + ' samples)').join(' | ') + ' |');

await writeFile(join(output, 'performance.md'), `# ZGE-26.1 long-session performance

Four independent runs reached at least 30 minutes. Each backend pair used the same native renderer, host, viewport and scripted route. The baseline pair completed before the final candidate pair started. Shorter supplemental QA jobs ran on the same host during parts of both pairs. A fixed input schedule reproduces the workload while native combat and spawn randomness vary the exact frames.

${table.join('\n')}

CPU and display percentiles summarize the distribution of the per-window p95 readings after the first minute. These values differ from pooled every-frame quantiles. Animation CPU uses cumulative native officer, camera and enemy timers divided by tick count. Render submission is CPU time. The optional 12-second probe used native GPU timestamp queries from selected frames and exercised Verdant movement and firing without a staged guardian. GPU timestamps were disabled during the full soak to keep its instrumentation comparable.

Browser GC recovered transient allocations and the live skeleton counts stayed bounded in the measured routes. The reachable heap and backing storage still increased between the warm-start and final GC. The isolated lifecycle trial reduced repeat guardian resource growth with a disposal fix. Long-session leak and device budget certification remains open.

- [WebGPU baseline](soak-before-WebGPU.json) and [candidate](soak-final-WebGPU.json)
- [WebGL baseline](soak-before-WebGL.json) and [candidate](soak-final-WebGL.json)
- [GPU timing probes and performance summary](performance.json)
- [Repeated encounter disposal before](lifecycle-before-disposal.json) and [after](lifecycle-candidate.json)
- [Reachable animation mixers before](mixers-before-disposal.json) and [after](mixers-candidate.json)
- [Source fingerprints](source-snapshot.json)
`);
console.log('Rendered 4 matched 30-minute runs with per-backend comparisons');
