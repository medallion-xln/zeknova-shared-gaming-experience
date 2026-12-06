import { chromium } from 'playwright';
import { mkdir, writeFile } from 'node:fs/promises';
import { gzipSync } from 'node:zlib';
import os from 'node:os';
import { authorityServer } from '../tests/helpers/authority-server.mjs';

const label = process.argv[2] ?? 'baseline';
const duration = Number(process.env.ZGE26_DURATION_MS ?? 65000);
const repetitions = Number(process.env.ZGE26_TRIALS ?? 2);
const world = process.env.ZGE26_WORLD ?? 'zeknova-verdant-reclamation';
const workload = process.env.ZGE26_WORKLOAD ?? 'open';
const profile = process.env.ZGE26_CPU_PROFILE !== '0';
const interval = Number(process.env.ZGE26_SAMPLE_US ?? 1000);
const viewport = { width: 1280, height: 800 };
const directory = 'docs/engine/evidence/zge26';
await mkdir(directory, { recursive: true });
const server = await authorityServer();
const browser = await chromium.launch({ headless: true, args: ['--use-angle=metal', '--enable-precise-memory-info'] });
const write = (file, value) => writeFile(`${directory}/${file}`, JSON.stringify(value, null, 2) + '\n');
const trials = [];

try {
  for (let index = 0; index < repetitions; index++) {
    const context = await browser.newContext({ viewport });
    const page = await context.newPage();
    const cdp = await context.newCDPSession(page);
    const row = { index, label, duration, workload, world, viewport, headed: false, chromium: browser.version(), profile, interval,
      host: { platform: os.platform(), arch: os.arch(), cpu: os.cpus()[0]?.model, memory: os.totalmem() }, errors: [], driver: [], memory: [] };
    page.on('pageerror', error => row.errors.push(error.message));
    try {
      const rank = workload === 'combat' ? '&qaRank=lieutenant' : '';
      await page.goto(`${server.base}?game=zeknova&world=${world}&rev=5${rank}`);
      await page.waitForFunction(() => globalThis.ZekNovaGame?.officerPresentation?.dimensions.bones >= 20 && !document.querySelector('#zeknova-startup-cover'), null, { timeout: 120000 });
      const survey = page.getByRole('combobox', { name: 'World survey' });
      await survey.selectOption(workload === 'combat' ? 'visit/desert-patrol' : workload === 'guardian' ? 'boss/8' : 'visit/highlands');
      if (workload === 'combat') await page.locator('[data-weapon-id="singularity"]').click();
      const canvas = page.locator('#viewport canvas');
      await page.bringToFront();
      await canvas.focus();
      await page.waitForTimeout(6000);
      if (profile) {
        await cdp.send('Profiler.enable');
        await cdp.send('Profiler.setSamplingInterval', { interval });
        await cdp.send('Profiler.start');
      }
      const measurement = page.evaluate(async duration => {
        const game = ZekNovaGame, renderer = game.renderer;
        const start = performance.now(), frames = [], longTasks = [], resources = [], snapshots = [], browserFrames = [], visibility = [];
        const observer = new PerformanceObserver(list => {
          for (const entry of list.getEntries()) {
            if (entry.entryType === 'longtask') longTasks.push({ at: entry.startTime - start, ms: entry.duration });
            if (entry.entryType === 'long-animation-frame') browserFrames.push({ at: entry.startTime - start, ms: entry.duration, renderStart: entry.renderStart, scripts: entry.scripts?.map(s => ({ source: new URL(s.sourceURL || location.href, location.href).pathname, function: s.sourceFunctionName, duration: s.duration, character: s.sourceCharPosition })) });
            if (entry.entryType === 'resource' && resources.length < 4000) resources.push({ path: new URL(entry.name, location.href).pathname, type: entry.initiatorType, at: entry.startTime - start, ms: entry.duration, bytes: entry.transferSize });
          }
        });
        for (const type of ['longtask', 'long-animation-frame', 'resource']) {
          if (PerformanceObserver.supportedEntryTypes.includes(type)) observer.observe({ type });
        }
        const recordVisibility = () => visibility.push({ at: performance.now() - start, state: document.visibilityState });
        document.addEventListener('visibilitychange', recordVisibility);
        recordVisibility();
        const calls = {}, undo = [];
        const hook = (owner, key, name) => {
          if (typeof owner?.[key] !== 'function') return;
          const original = owner[key];
          const stats = calls[name] = { count: 0, sum: 0, max: 0, spikes: [], samples: [] };
          owner[key] = function(...args) {
            const began = performance.now();
            try { return original.apply(this, args); }
            finally {
              const ms = performance.now() - began;
              stats.count++;
              stats.sum += ms;
              stats.max = Math.max(stats.max, ms);
              if (ms >= 12 && stats.spikes.length < 200) stats.spikes.push([began - start, ms]);
              if (name === 'frame' || name === 'render') stats.samples.push(ms);
            }
          };
          undo.push(() => { owner[key] = original; });
        };
        hook(game, 'animate', 'frame');
        hook(renderer, 'render', 'render');
        hook(game.player, 'update', 'officer');
        hook(game, 'updateExploreCamera', 'camera');
        hook(game, 'updateEnemies', 'enemies');
        hook(game, 'processEnemySpawning', 'spawn');
        hook(game.bossManager, 'update', 'guardian');
        hook(game.terrain, 'animate', 'terrain');
        hook(game.aiDirector, 'update', 'director');
        const sample = () => snapshots.push({ at: performance.now() - start, heap: performance.memory?.usedJSHeapSize,
          rendererBytes: renderer.info.memory?.total, calls: renderer.info.render.drawCalls, geometries: renderer.info.memory?.geometries,
          actors: game.enemies.length, rigModels: game.enemies.filter(e => e.userData.hqModel).length,
          defeats: game.missionStats.enemiesDefeated, hp: game.player.health, position: game.player.group.position.toArray(),
          phase: game.bossManager?.phase?.id, shots: game.officerPresentation?.shots.length, visibility: document.visibilityState });
        const backend = renderer.backend?.isWebGPUBackend ? 'WebGPU' : 'WebGL';
        let last;
        try {
          await new Promise(resolve => requestAnimationFrame(function frame(now) {
            if (last !== undefined) frames.push(now - last);
            last = now;
            if (!snapshots.length || performance.now() - start - snapshots.at(-1).at >= 10000) sample();
            if (performance.now() - start >= duration) resolve();
            else requestAnimationFrame(frame);
          }));
        } finally {
          for (const restore of undo.reverse()) restore();
          observer.disconnect();
          document.removeEventListener('visibilitychange', recordVisibility);
        }
        sample();
        return { wall: performance.now() - start, frames, longTasks, browserFrames, resources, snapshots, calls, visibility, backend };
      }, duration);
      const inputs = (async () => {
        const started = performance.now();
        for (let step = 0; step < Math.floor(duration / 7000); step++) {
          await new Promise(resolve => setTimeout(resolve, 6800));
          const offset = performance.now() - started;
          if (workload === 'combat' || workload === 'guardian') await page.keyboard.press('z');
          else if(workload==='patrol-stress'){
            const key=['w','d','s','a'][step%4];
            await page.keyboard.down(key);
            await page.keyboard.press('z');
            await page.waitForTimeout(200);
            await page.keyboard.up(key);
          }
          else {
            const key = step % 2 ? 's' : 'w';
            await page.keyboard.down(key);
            await page.waitForTimeout(200);
            await page.keyboard.up(key);
          }
          row.driver.push({ at: offset, ms: performance.now() - started - offset, hostLoad: os.loadavg()[0] });
        }
      })();
      const memory = (async () => {
        for (let offset = 0; offset + 1000 < duration; offset += 30000) {
          if (offset) await new Promise(resolve => setTimeout(resolve, 30000));
          const [dom, heap] = await Promise.all([cdp.send('Memory.getDOMCounters'), cdp.send('Runtime.getHeapUsage')]);
          row.memory.push({ offset, ...dom, ...heap });
          if(duration>=1800000&&offset%120000===0){
            await write(`${label}-progress.json`,{workload,world,viewport,targetMs:duration,elapsedMs:offset,memory:row.memory});
            console.log('sustained sample',offset,'ms');
          }
        }
      })();
      const [metrics] = await Promise.all([measurement, inputs, memory]);
      Object.assign(row, metrics);
      if (profile) {
        const { profile: cpu } = await cdp.send('Profiler.stop');
        await writeFile(`${directory}/${label}-${index}.cpuprofile.gz`, gzipSync(JSON.stringify(cpu)));
      }
      const distribution = samples => {
        const sorted = samples.toSorted((a, b) => a - b);
        return { p50: sorted[Math.ceil(sorted.length * .5) - 1], p95: sorted[Math.ceil(sorted.length * .95) - 1],
          p99: sorted[Math.ceil(sorted.length * .99) - 1], max: sorted.at(-1), long: samples.filter(ms => ms > 25).length };
      };
      row.display = distribution(row.frames);
      row.frameCpu = distribution(row.calls.frame.samples);
      row.renderCpu = distribution(row.calls.render.samples);
      row.fps = row.frames.length * 1000 / row.frames.reduce((a,b) => a + b, 0);
      await page.screenshot({ path: `${directory}/${label}-${index}.jpg`, quality: 82 });
    } catch (error) { row.failure = error.message; }
    finally {
      await context.close();
      await write(`${label}-${index}.json`, row);
      trials.push({ index, workload, display: row.display, frameCpu: row.frameCpu, renderCpu: row.renderCpu, fps: row.fps,
        wall: row.wall, backend: row.backend, visibility: row.visibility, errors: row.errors, failure: row.failure });
      await write(`${label}-summary.json`, trials);
      console.log(trials.at(-1));
    }
  }
} finally { await browser.close(); await server.close(); }
