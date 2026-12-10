import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { chromium } from 'playwright';
import { authorityServer } from '../../tests/helpers/authority-server.mjs';

const [output] = process.argv.slice(2);
assert(output, 'Provide an evidence file');
const server = await authorityServer({ enabled: false });
const browser = await chromium.launch({ args: ['--use-angle=metal'] });
const rows = [];
try {
  for (const variant of ['original', 'compact', 'compact', 'original', 'missing-compact']) {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    const errors = [];
    const failed = [];
    const transfers = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('requestfailed', req => failed.push(new URL(req.url()).pathname));
    page.on('response', response => {
      const path = new URL(response.url()).pathname;
      if (/(?:captain-mech|zeknovan-juggernaut)-run\.glb$/.test(path) && response.ok()) {
        transfers.push({ path, bytes: Number(response.headers()['content-length'] ?? 0) });
      }
    });
    try {
      await page.route(/\/assets\/models\/(?:motion\/)?(?:captain-mech|zeknovan-juggernaut)-run\.glb(?:\?|$)/, route =>
        variant === 'missing-compact' && new URL(route.request().url()).pathname.includes('/motion/zeknovan-juggernaut-')
          ? route.abort() : route.continue());
      await page.goto(server.base + '?game=zeknova&world=zeknova-verdant-reclamation&rev=5&qaRank=captain'
        + (variant === 'original' ? '&rigCompact=0' : ''));
      await page.waitForFunction(() => globalThis.ZekNovaGame?.officerPresentation && !document.querySelector('#zeknova-startup-cover'));
      const start = await page.evaluate(() => {
        const game = ZekNovaGame;
        const before = performance.now();
        const enemy = game.enemies.find(actor => actor.userData.enemyType === 'juggernaut' && actor.userData.health > 0)
          ?? game.spawnEnemy(true, 'juggernaut');
        return { id: enemy.uuid, before };
      });
      await page.waitForFunction(id => ZekNovaGame.enemies.find(actor => actor.uuid === id)?.userData.hqModel?.motion?.active,
        start.id, { timeout: 25000 });
      const result = await page.evaluate(({ id, before }) => {
        const actor = ZekNovaGame.enemies.find(enemy => enemy.uuid === id);
        const requests = performance.getEntriesByType('resource')
          .filter(resource => /(?:captain-mech|zeknovan-juggernaut)-run\.glb$/.test(new URL(resource.name).pathname))
          .map(resource => ({ path: new URL(resource.name).pathname, bodyBytes: resource.encodedBodySize,
            elapsedMs: resource.duration, start: resource.startTime }));
        return { modelReadyMs: performance.now() - before, requests, mode: actor.userData.hqModel.motion.active };
      }, start);
      const file = transfers.find(request => request.bytes > 0 && request.path.includes('juggernaut'));
      assert(file, 'No successful Juggernaut run clip request');
      assert.equal(file.path.includes('/motion/'), variant === 'compact');
      if (variant === 'missing-compact') assert(failed.some(path => path.endsWith('/motion/zeknovan-juggernaut-run.glb')));
      assert.deepEqual(errors, []);
      rows.push({ variant, ...result, transfers, failed });
      console.log(variant, file.bytes, Math.round(result.modelReadyMs));
    } finally { await page.close(); }
  }
} finally {
  await writeFile(output, JSON.stringify({ browser: browser.version(), scope: 'Native Juggernaut spawn, controlling the run asset only', rows }, null, 2) + '\n');
  await browser.close();
  await server.close();
}
