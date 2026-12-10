import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { chromium, webkit } from 'playwright';
import { localProjectServer } from '../tests/helpers/local-project-server.mjs';
import { walkOfficer } from '../tests/helpers/drive-native-officer.mjs';

const [mode = 'chromium-webgl', output] = process.argv.slice(2);
assert.ok(output && ['chromium-webgl', 'webkit-webgl', 'chromium-webgpu', 'chromium-reconstructed'].includes(mode));
const browserType = mode === 'webkit-webgl' ? webkit : chromium;
const reconstructed = mode === 'chromium-reconstructed';
const smokeOnly = process.env.ZGE34_BROWSER_SMOKE_ONLY === '1';
const memorySoak = process.env.ZGE34_BROWSER_MEMORY_SOAK === '1';
const sha = (bytes) => createHash('sha256').update(bytes).digest('hex');
const report = { mode, browser: browserType.name(), status: 'FAIL', steps: [], assets: {}, missing: [], externalOrigins: [], errors: [] };
const server = await localProjectServer();
const transfers = [];
let browser;

try {
  browser = await browserType.launch(browserType === chromium && process.platform === 'darwin' ? { args: ['--use-angle=metal'] } : {});
  report.browserVersion = browser.version();
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, serviceWorkers: 'block' });
  await context.route('**/*', async (route) => {
    const url = new URL(route.request().url());
    if (url.origin !== new URL(server.base).origin) {
      if (!report.externalOrigins.includes(url.origin)) report.externalOrigins.push(url.origin);
      return route.abort();
    }
    if (/RuntimeCollector|Stage2FExactProvider/.test(url.pathname)) {
      report.errors.push('Collector request blocked in the browser audit');
      return route.abort();
    }
    if (reconstructed && url.pathname === '/assets/index-02987539.js') {
      const candidate = await route.fetch({ url: server.base + 'artifacts/runtime-reconstruction/index-reconstructed.js' });
      return route.fulfill({ response: candidate });
    }
    return route.continue();
  });
  const page = await context.newPage();
  let cdp;
  if (browserType === chromium) {
    const system = await browser.newBrowserCDPSession();
    const { gpu } = await system.send('SystemInfo.getInfo');
    report.gpu = { devices: gpu.devices.map(({ vendorString, deviceString }) => ({ vendorString, deviceString })), webgpu: gpu.featureStatus?.webgpu };
    cdp = await context.newCDPSession(page);
    await cdp.send('Performance.enable');
  }
  page.on('pageerror', (error) => report.errors.push(error.message));
  const requestedAssets = new Set();
  page.on('response', (response) => {
    const name = new URL(response.url()).pathname.slice(1);
    if (!response.url().startsWith(server.base) || !/^(assets|src|packages|azl)\//.test(name)) return;
    if (response.status() >= 400) report.missing.push({ path: name, status: response.status() });
    if (response.status() !== 200 || requestedAssets.has(name)) return;
    requestedAssets.add(name);
    transfers.push((async () => {
      const file = reconstructed && name === 'assets/index-02987539.js' ? 'artifacts/runtime-reconstruction/index-reconstructed.js' : name;
      let source = 'browser-response';
      let timer;
      const timeout = new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('Browser response body deadline')), 3500); });
      const body = Promise.race([response.body(), timeout]).finally(() => clearTimeout(timer)).catch(async () => {
        source = 'same-origin-http-get';
        const download = await fetch(server.base + file, { signal: AbortSignal.timeout(15000) });
        assert.equal(download.status, 200);
        return Buffer.from(await download.arrayBuffer());
      });
      const [served, input] = await Promise.all([body, readFile(resolve(file))]);
      report.assets[name] = { file, source, bytes: served.length, sha256: sha(served), match: sha(served) === sha(input) };
    })().catch((error) => report.errors.push(`${name} ${error.message}`)));
  });
  const started = Date.now();
  await page.goto(server.base + '?game=zeknova' + (mode === 'chromium-webgpu' ? '' : '&webgl=1'));
  await page.getByRole('textbox', { name: 'Callsign', exact: true }).fill('Campaign QA');
  await page.getByRole('textbox', { name: 'Email', exact: true }).fill('zge34@example.invalid');
  await page.getByRole('textbox', { name: 'New team name', exact: true }).fill('Campaign QA');
  await page.getByRole('button', { name: 'COMPLETE ENLISTMENT', exact: true }).click();
  await page.getByRole('button', { name: 'LAUNCH ZEKNOVA', exact: true }).click();
  const training = page.getByRole('complementary', { name: 'Field training' });
  await training.waitFor({ timeout: 90000 });
  await page.waitForFunction(() => globalThis.ZekNovaGame?.planetArt?.ready && !document.querySelector('#zeknova-startup-cover'), null, { timeout: 120000 });
  report.steps.push({ name: 'enlist, launch, and enter field training', elapsedMs: Date.now() - started });
  report.renderer = await page.evaluate(() => ({
    backend: ZekNovaGame.renderer.backend?.isWebGPUBackend ? 'WebGPU' : 'WebGL',
    label: ZekNovaGame.rendererLabel ?? null,
  }));
  console.log(`${mode} reached field training with ${report.renderer.backend}`);

  const memory = async () => {
    if (cdp) await cdp.send('HeapProfiler.collectGarbage');
    const metrics = cdp ? Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map(({ name, value }) => [name, value])) : {};
    const render = await page.evaluate(() => {
      const { memory } = ZekNovaGame.renderer.info;
      return { geometries: memory?.geometries ?? null, textures: memory?.textures ?? null };
    });
    return { heapBytes: metrics.JSHeapUsedSize ?? null, taskSeconds: metrics.TaskDuration ?? null, collected: Boolean(cdp), ...render };
  };
  report.memory = { start: await memory() };
  await page.evaluate(() => {
    const samples = { gaps: [], longTasks: [], last: null, frameId: 0 };
    function frame(now) {
      if (samples.last !== null && document.visibilityState === 'visible') samples.gaps.push(now - samples.last);
      samples.last = now;
      samples.frameId = requestAnimationFrame(frame);
    }
    samples.frameId = requestAnimationFrame(frame);
    if (globalThis.PerformanceObserver?.supportedEntryTypes.includes('longtask')) {
      samples.observer = new PerformanceObserver((list) => samples.longTasks.push(...list.getEntries().map(({ duration }) => duration)));
      samples.observer.observe({ type: 'longtask' });
    }
    window.zge34Samples = samples;
  });
  const start = Date.now();
  if (!smokeOnly) {
    await page.locator('#viewport canvas').first().focus();
    const routes = await page.evaluate(() => {
      const { player, terrain } = ZekNovaGame;
      const p = player.group.position;
      return [[16, 0], [0, 16], [-16, 0], [0, -16], [12, 12], [-12, 12]].map(([x, z]) => [p.x + x, p.z + z])
        .filter(([x, z]) => !terrain.isObstacleAt(x, z, .65) && !terrain.isWaterAt(x, z, .8));
    });
    for (const route of routes.slice(0, 3)) {
      await walkOfficer(page, route, { attempts: 2 });
      if (await training.getByRole('heading', { name: 'Gather your first supplies' }).isVisible()) break;
    }
    await training.getByRole('heading', { name: 'Gather your first supplies' }).waitFor({ timeout: 5000 });
    report.steps.push({ name: 'walk 10 meters through ordinary movement input', elapsedMs: Date.now() - start });

    const harvestCount = () => page.evaluate(() => Number(ZekNovaGame.missionStats.resourcesCollected ?? 0) + Number(ZekNovaGame.missionStats.treesChopped ?? 0));
    let harvested = await harvestCount();
    for (let attempt = 0; attempt < 2 && harvested < 2; attempt++) {
      const goals = await page.evaluate(() => {
        const { player, terrain } = ZekNovaGame;
        const p = player.group.position;
        return [...terrain.resourceNodes, ...terrain.harvestableTrees].filter((node) => node.visible && !node.userData.falling)
          .map((node) => node.getWorldPosition(p.clone())).filter((point) => !terrain.isWaterAt(point.x, point.z, .25))
          .sort((a, b) => a.distanceTo(p) - b.distanceTo(p)).slice(0, 3).map(({ x, z }) => [x, z]);
      });
      for (const goal of goals) {
        await walkOfficer(page, goal, { tolerance: 2.5, attempts: 1, maxSteps: 12 });
        await page.keyboard.press('e');
        await page.waitForTimeout(500);
        const next = await harvestCount();
        if (next > harvested) { harvested = next; break; }
      }
    }
    report.steps.push({ name: 'harvest through the interact key', harvested, elapsedMs: Date.now() - start });
  }
  await page.getByRole('button', { name: /ENTER COMMAND MODE/ }).click();
  await page.locator('#build-dock').waitFor();
  const solarGrid = page.getByRole('button', { name: /Solar Grid/ }).first();
  assert.ok(await solarGrid.isVisible());
  report.steps.push({ name: 'open construction and locate Solar Grid', elapsedMs: Date.now() - start });
  await page.waitForTimeout(Math.max(0, (smokeOnly ? 8000 : 30000) - (Date.now() - start)));
  report.memory.end = await memory();
  report.performance = await page.evaluate(() => {
    const { gaps, longTasks, observer, frameId } = window.zge34Samples;
    cancelAnimationFrame(frameId);
    observer?.disconnect();
    delete window.zge34Samples;
    gaps.sort((a, b) => a - b);
    const pct = (n) => gaps[Math.ceil(gaps.length * n) - 1] ?? null;
    return { frames: gaps.length, p50Ms: pct(.50), p95Ms: pct(.95), p99Ms: pct(.99), maxMs: gaps.at(-1) ?? null,
      longTasks: observer ? longTasks.length : null, maxLongTaskMs: observer ? Math.max(0, ...longTasks) : null };
  });
  report.scope = smokeOnly ? 'Automated launch and construction HUD smoke' :
    'Automated partial opening. Ordinary input for movement and interaction. Route direction uses read-only scene inspection.';
  if (memorySoak) {
    assert.ok(cdp, 'The post-GC soak uses Chromium devtools.');
    await page.getByRole('button', { name: /RETURN TO EXPLORATION/ }).click();
    await page.locator('#viewport canvas').first().focus();
    const soakStart = Date.now();
    const readSoak = async () => ({ elapsedMs: Date.now() - soakStart, ...await memory() });
    report.postGcSoak = [await readSoak()];
    for (let interval = 0; interval < 4; interval++) {
      for (let step = 0; step < 6; step++) {
        const key = ['w', 'd', 's', 'a'][(interval + step) % 4];
        await page.keyboard.down(key);
        try { await page.waitForTimeout(300); } finally { await page.keyboard.up(key); }
        await page.waitForTimeout(4700);
      }
      report.postGcSoak.push(await readSoak());
    }
  }
  await Promise.all(transfers);
  assert.ok(report.assets['assets/index-02987539.js']?.match);
  assert.ok(Object.values(report.assets).every(({ match }) => match));
  assert.deepEqual(report.missing, []);
  assert.deepEqual(report.errors, []);
  report.status = 'PASS';
} catch (error) {
  report.failure = error.message;
  process.exitCode = 1;
} finally {
  await Promise.allSettled(transfers);
  await browser?.close();
  await server.close();
  await writeFile(output, JSON.stringify(report, null, 2) + '\n');
  console.log(JSON.stringify({ ...report, assets: Object.keys(report.assets).length }, null, 2));
}
