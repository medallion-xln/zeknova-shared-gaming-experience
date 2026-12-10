import assert from 'node:assert/strict';
import os from 'node:os';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { chromium } from 'playwright';
import { authorityServer } from '../../tests/helpers/authority-server.mjs';

const [output, expected, snapshot] = process.argv.slice(2);
assert(output && ['WebGPU', 'WebGL'].includes(expected), 'Provide output, backend, and optionally a source snapshot directory');
const duration = Number(process.env.ZGE_RIG_SOAK_MS ?? 1800000);
const releaseProfile = process.env.ZGE35_PROFILE === '1';
const gpuCapture = process.env.ZGE_RIG_CAPTURE_GPU === '1';
assert(Number.isFinite(duration) && duration >= 5000);
await mkdir(dirname(output), { recursive: true });
const server = await authorityServer({ enabled: false });
const browser = await chromium.launch({ args: ['--use-angle=metal', '--enable-precise-memory-info', '--disable-renderer-backgrounding'] });
const page = await browser.newPage({ viewport: { width: 1050, height: 680 } });
const session = await page.context().newCDPSession(page);
const report = { expected, targetMs: duration, browser: browser.version(), snapshot: Boolean(snapshot),
  host: { cpu: os.cpus()[0]?.model, arch: os.arch(), memory: os.totalmem() }, regions: [], memory: [], samples: [],
  transfers: {}, errors: [], operations: [], browserErrors: [] };
const save = async () => writeFile(output, JSON.stringify(report, null, 2) + '\n');
page.on('pageerror', error => report.browserErrors.push(error.stack ?? error.message));
page.on('response', response => {
  const path = new URL(response.url()).pathname;
  if (!path.endsWith('.glb') || !response.ok()) return;
  report.transfers[path] = (report.transfers[path] ?? 0) + 1;
});
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

try {
  if (snapshot) {
    const paths = JSON.parse(await readFile(join(snapshot, 'paths.json'), 'utf8'));
    const modules = new Map(await Promise.all(paths.map(async path => ['/' + path, await readFile(join(snapshot, path))])));
    await page.route('**/*.js*', route => {
      const body = modules.get(new URL(route.request().url()).pathname);
      return body ? route.fulfill({ contentType: 'text/javascript', body }) : route.continue();
    });
  }
  await page.goto(server.base + '?game=zeknova&world=zeknova-verdant-reclamation&rev=5&qaRank=lieutenant'
    + (expected === 'WebGL' ? '&webgl=1' : ''));
  await page.waitForFunction(() => window.ZekNovaGame?.officerPresentation?.dimensions.bones >= 20
    && !document.querySelector('#zeknova-startup-cover'), null, { timeout: 100000 });
  const canvas = page.locator('#viewport canvas'), survey = page.getByRole('combobox', { name: 'World survey' });
  await survey.selectOption('visit/desert-patrol');
  await canvas.focus(); await page.waitForTimeout(3800);
  report.backend = await page.evaluate(() => ZekNovaGame.renderer.backend?.isWebGPUBackend ? 'WebGPU' : 'WebGL');
  assert.equal(report.backend, expected);
  await session.send('HeapProfiler.collectGarbage');
  report.memory.push({ elapsedMs: 0, afterGC: true, ...await session.send('Runtime.getHeapUsage') });

  report.gpuTimestampSupport = await page.evaluate(collectGpu => {
    const g = ZekNovaGame, renderer = g.renderer;
    const start = performance.now(), actions = [];
    const backend = renderer.backend;
    const enabled = Boolean(collectGpu && renderer.resolveTimestampsAsync &&
      (backend.isWebGPUBackend ? backend.device?.features.has('timestamp-query') : backend.disjoint));
    const allGaps = [];
    let gaps = [], cpu = [], renderCpu = [], gpu = [], previous, request, gpuPending, lastGpu = -Infinity;
    const render = renderer.render, frame = g.animate;
    renderer.render = function (...args) {
      const began = performance.now();
      try { return render.apply(this, args); } finally { renderCpu.push(performance.now() - began); }
    };
    g.animate = function (...args) {
      const began = performance.now();
      const query = enabled && !gpuPending && began - lastGpu >= 250;
      const previousTracking = backend.trackTimestamp;
      if (query) backend.trackTimestamp = true;
      try {
        return frame.apply(this, args);
      } finally {
        cpu.push(performance.now() - began);
        if (query) {
          lastGpu = began;
          gpuPending = renderer.resolveTimestampsAsync('render').then(value => {
            if (Number.isFinite(value) && value > 0) gpu.push(value);
          }).catch(() => {}).finally(() => { gpuPending = null; });
          backend.trackTimestamp = previousTracking;
        }
      }
    };
    function tick(now) {
      if (previous !== undefined) { gaps.push(now - previous); allGaps.push(now - previous); }
      previous = now;
      const action = g.officerPresentation.state?.action;
      if (action && !actions.includes(action)) actions.push(action);
      request = requestAnimationFrame(tick);
    }
    request = requestAnimationFrame(tick);
    const summary = values => {
      const sorted = values.toSorted((a, b) => a - b);
      const percentile = p => sorted[Math.max(0, Math.ceil(p * sorted.length) - 1)] ?? null;
      return { count: sorted.length, p50: percentile(.5), p95: percentile(.95), p99: percentile(.99), max: sorted.at(-1) ?? null };
    };
    window.rigSoak = {
      sample() {
        const skeletons = new Set();
        g.scene.traverse(node => { if (node.isSkinnedMesh && node.skeleton) skeletons.add(node.skeleton); });
        const counters = { ...g.officerPresentation.costs }, position = g.player.group.position.toArray();
        const result = { elapsedMs: performance.now() - start, browserFrame: summary(gaps), mainCpu: summary(cpu), renderCpu: summary(renderCpu),
          gpuMs: gpu.length ? summary(gpu) : null, heapBytes: performance.memory?.usedJSHeapSize ?? null, counters, position, actions: [...actions],
          geometries: renderer.info.memory?.geometries ?? null, textures: renderer.info.memory?.textures ?? null,
          rendererBytes: renderer.info.memory?.total ?? null, liveSkeletons: skeletons.size,
          hqActors: g.enemies.filter(actor => actor.userData.hqModel).length, hqResidents: g.residentNPCs.filter(actor => actor.userData.hqModel).length,
          guardian: g.bossManager?.active ? g.bossManager.config?.id : null, paused: g.paused,
          shots: g.officerPresentation.shots.at(-1)?.t ?? null, visibility: document.visibilityState };
        gaps = []; cpu = []; renderCpu = []; gpu = [];
        return result;
      },
      overall() { return summary(allGaps); },
      stop() { cancelAnimationFrame(request); g.animate = frame; renderer.render = render; },
    };
    return collectGpu ? enabled ? 'enabled' : 'unsupported' : 'disabled';
  }, gpuCapture);
  if(releaseProfile)await page.evaluate(()=>{
    window.zge35LongTasks=[];
    new PerformanceObserver(list=>{
      for(const e of list.getEntries())window.zge35LongTasks.push({t:e.startTime,ms:e.duration});
    }).observe({type:'longtask'});
  });
  const start = performance.now();
  const regions = ['desert', 'highlands', 'wetlands', 'forest', 'arctic'];
  const roles = ['spitter', 'saboteur', 'burrower', 'juggernaut', 'skyray', 'stalker'];
  const bosses = [8, 11, 10, 3, 7, 12, 2, 6, 9, 4, 5, 1];
  let nextSave = 0, nextHeap = 60000, cycle = -1, bossStarted = false, fixture;
  while (performance.now() - start < duration) {
    const elapsed = performance.now() - start;
    const index = Math.floor(elapsed / 60000), offset = elapsed % 60000;
    if (index !== cycle) {
      await page.evaluate(id => {
        const g = ZekNovaGame;
        if (g.bossManager.active) g.bossManager.cleanup(false);
        const actor = g.enemies.find(enemy => enemy.uuid === id);
        if (actor) actor.userData.health = 0;
      }, fixture);
      cycle = index; bossStarted = false;
      const region = regions[cycle % regions.length], role = roles[cycle % roles.length];
      const travelStart=performance.now();
      await survey.selectOption('visit/' + region + '-patrol');
      await canvas.focus();
      fixture = await page.evaluate(role => ZekNovaGame.spawnEnemy(true, role)?.uuid, role);
      report.regions.push({ cycle, region, role, visitAndSpawnMs:performance.now()-travelStart, fixtureSpawned: Boolean(fixture) });
      if (releaseProfile && cycle % 5 === 0) {
        const operation = await page.evaluate(async previousId => {
          const g = ZekNovaGame, manager = g.buildings, terrain = g.terrain;
          const resources = g.simulation.resources;
          for (const [key,cost] of Object.entries(manager.effectiveCost('power')))
            resources[key] = Math.max(resources[key] || 0, cost * 2);
          let grid = manager.records.find(r=>r.id===previousId);
          if (!grid) {
            manager.select('power');
            for (let x=-80; x<=80 && !grid; x+=4) for (let z=-80; z<=80 && !grid; z+=4) {
              if (!manager.isValidSite('power',x,z,terrain)) continue;
              const at = g.player.group.position.clone().set(x,manager.siteHeight('power',x,z,terrain),z);
              grid = manager.place(at, resources, terrain);
            }
          }
          if (!grid) throw Error('Could not place the workload Solar Grid');
          grid = manager.records.find(r=>r.id===grid.id);
          const origin = g.player.group.position.clone();
          grid.health = 25;
          g.player.group.position.set(grid.x+12,grid.y,grid.z);
          const attacker = g.spawnEnemy(true,'saboteur');
          attacker.position.set(grid.x,grid.y,grid.z);
          attacker.userData.attackCooldown = 0;
          g.updateEnemyUnit(attacker,.05);
          const afterAttack = grid.health;
          attacker.userData.health = 0;
          const repaired = g.repairBuilding(grid);
          await g.save();
          g.player.group.position.copy(origin);
          return {id:grid.id,afterAttack,afterRepair:grid.health,repaired,saveScope:'isolated-project-memory'};
        }, report.operations.at(-1)?.id ?? null);
        report.operations.push({cycle,...operation});
      }
    }
    if (offset >= 29000 && !bossStarted && duration >= 30000) {
      const number = bosses[cycle % bosses.length];
      await survey.selectOption('boss/' + number); await canvas.focus();
      bossStarted = true;
      const active = await page.evaluate(() => ZekNovaGame.bossManager.active);
      report.regions.at(-1).guardian = active ? number : null;
    }
    const contact = page.locator('#diplomacy-modal .cooperative, #diplomacy-modal [data-diplomacy="negotiate"]').first();
    if (await contact.isVisible()) { await contact.click({ timeout: 3000 }); await canvas.focus(); }
    const step = Math.floor(elapsed / 1250);
    const direction = ['w', 'd', 's', 'a'][step % 4];
    await page.keyboard.down(direction);
    try {
      if (step % 8 === 4) await page.keyboard.press('Space');
      if (step % 13 === 12) await page.keyboard.press('c');
      await page.keyboard.press('z');
      await sleep(330);
    } finally { await page.keyboard.up(direction); }
    await sleep(500);
    if (elapsed >= nextSave) {
      report.samples.push(await page.evaluate(() => rigSoak.sample()));
      if (elapsed >= nextHeap) {
        if(releaseProfile)await session.send('HeapProfiler.collectGarbage');
        report.memory.push({ elapsedMs: elapsed, afterGC:releaseProfile, ...await session.send('Runtime.getHeapUsage'), ...await session.send('Memory.getDOMCounters') });
        nextHeap += 60000;
      }
      if (report.samples.length % 4 === 1) { await save(); console.log(expected, Math.round(elapsed / 1000), 'seconds', report.regions.length, 'regions'); }
      nextSave += 15000;
    }
  }
  report.wallMs = performance.now() - start;
  report.frameTimeMs = await page.evaluate(() => rigSoak.overall());
  report.samples.push(await page.evaluate(() => { const frame = rigSoak.sample(); rigSoak.stop(); return frame; }));
  await session.send('HeapProfiler.collectGarbage');
  report.memory.push({ elapsedMs: report.wallMs, afterGC: true, ...await session.send('Runtime.getHeapUsage'), ...await session.send('Memory.getDOMCounters') });
  report.status = report.browserErrors.length || report.operations.some(op=>op.afterAttack!==0 || op.afterRepair!==1000 || !op.repaired) ? 'REVIEW_REQUIRED' : 'PASS';
  if(releaseProfile){
    report.longTasks=await page.evaluate(()=>window.zge35LongTasks);
    await page.evaluate(()=>{if(ZekNovaGame.bossManager.active)ZekNovaGame.bossManager.cleanup(false);});
    await survey.selectOption('visit/desert-patrol');
    await page.waitForTimeout(30000);
    await session.send('HeapProfiler.collectGarbage');
    report.cooldown={durationMs:30000,...await session.send('Runtime.getHeapUsage'),
      ...await page.evaluate(()=>({geometries:ZekNovaGame.renderer.info.memory.geometries,textures:ZekNovaGame.renderer.info.memory.textures}))};
  }
  await page.screenshot({ path: output.replace(/\.json$/, '.jpg'), quality: 78 });
} catch (error) {
  report.errors.push(error.stack ?? error.message);
  report.status = 'INCOMPLETE';
  process.exitCode = 1;
} finally {
  await save();
  console.log(expected, report.status, report.wallMs ?? null, report.errors[0]?.split('\n')[0]);
  await browser.close();
  await server.close();
}
