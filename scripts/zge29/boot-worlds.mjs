// ZGE-29 baseline: real player boot, console/network/asset failures, six survey worlds,
// per-world movement (walk/sprint/back/strafe/jump/blur) and a screenshot per world.
// usage: node scripts/zge29/boot-worlds.mjs <outDir> [rank=captain] [renderer=default|webgl]
import { mkdirSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { authorityServer } from '../../tests/helpers/authority-server.mjs';

const [outDir, rank = 'captain', renderer = 'default'] = process.argv.slice(2);
mkdirSync(outDir, { recursive: true });
const flag = renderer === 'webgl' ? '&webgl=1' : renderer === 'webgpu' ? '&webgpu=1' : '';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const out = { rank, renderer, startedAt: new Date().toISOString(), boot: {}, worlds: {}, console: { errors: [], warnings: [] }, pageErrors: [], failedRequests: [], missingAssets: [] };
const server = await authorityServer({ enabled: false });
const browser = await chromium.launch({ args: ['--use-angle=metal', '--enable-unsafe-webgpu', '--enable-precise-memory-info'] });
const tag = process.env.ZGE29_ORIGINALS ? '-originals' : '';
const save = () => writeFileSync(`${outDir}/boot-worlds-${rank}-${renderer}${tag}.json`, JSON.stringify(out, null, 1));
try {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, serviceWorkers: 'block' });
  await context.request.post(server.base + 'api/session.php', { data: { displayName: 'ZGE29 Baseline', email: `zge29-${rank}@example.invalid`, teamName: 'ZGE29 ' + rank, teamCode: 'ZGE29-' + rank.toUpperCase() } });
  // A/B control: ZGE29_ORIGINALS=a,b serves the pre-ZGE-29 backups of those repo files (no working-tree revert).
  for (const rel of (process.env.ZGE29_ORIGINALS ?? '').split(',').filter(Boolean)) {
    const { readFileSync } = await import('node:fs');
    const body = readFileSync(new URL('../../artifacts/zge29/phase0/originals/' + rel, import.meta.url), 'utf8');
    await context.route('**/' + rel + '*', route => route.fulfill({ status: 200, contentType: 'text/javascript', body }));
    (out.originals ??= []).push(rel);
  }
  const page = await context.newPage();
  page.on('console', m => { const t = m.type(), text = m.text().slice(0, 300); if (t === 'error') out.console.errors.push(text); else if (t === 'warning') out.console.warnings.push(text); });
  page.on('pageerror', e => out.pageErrors.push(String(e.stack || e.message).slice(0, 500)));
  page.on('requestfailed', r => out.failedRequests.push({ url: r.url().replace(server.base, '/'), type: r.resourceType(), error: r.failure()?.errorText }));
  page.on('response', r => { if (r.status() >= 400) out.missingAssets.push({ url: r.url().replace(server.base, '/'), status: r.status(), type: r.request().resourceType() }); });

  // ---- campaign boot through the player route (title → LAUNCH ZEKNOVA)
  const t0 = Date.now();
  await page.goto(server.base + `?game=zeknova&qaRank=${rank}${flag}`);
  out.boot.domContentLoadedMs = Date.now() - t0;
  const launch = page.getByRole('button', { name: 'LAUNCH ZEKNOVA', exact: true });
  out.boot.launchButtonVisible = await launch.waitFor({ state: 'visible', timeout: 40000 }).then(() => true, () => false); // isVisible() does not wait
  out.boot.launchVisibleMs = Date.now() - t0;
  if (out.boot.launchButtonVisible) await launch.click();
  await page.waitForFunction(() => window.ZekNovaGame?.player && !document.querySelector('#zeknova-startup-cover'), null, { timeout: 120000 });
  out.boot.playableMs = Date.now() - t0;
  await page.waitForFunction(() => window.ZekNovaGame?.officerPresentation?.dimensions?.bones >= 20, null, { timeout: 60000 }).catch(() => {});
  out.boot.riggedMs = Date.now() - t0;
  out.boot.state = await page.evaluate(() => { const g = ZekNovaGame, r = g.renderer; return { renderer: r.backend?.isWebGPUBackend ? 'webgpu' : r.isWebGPURenderer ? 'webgpu-renderer/webgl2' : 'webgl', officerClass: g.user?.officerClass, bones: g.officerPresentation?.dimensions?.bones, enemies: g.enemies.length, mode: g.mode, paused: !!g.paused, heapMB: performance.memory ? +(performance.memory.usedJSHeapSize / 1048576).toFixed(1) : null, audio: !!g.sound }; });
  await page.screenshot({ path: `${outDir}/campaign-boot-${rank}-${renderer}.png` });
  save();

  // dismiss the first-contact dialog the way a player does, if it is open
  const answerDiplomacy = async () => { const modal = page.locator('#diplomacy-modal'); if (await modal.isVisible().catch(() => false)) { await page.locator('#diplomacy-modal button').filter({ hasText: /Negotiate/i }).first().click({ timeout: 4000 }).catch(() => {}); await sleep(400); return true; } return false; };

  async function measureMovement(w) {
    // isolate movement from AI so we measure the controller, not combat
    await page.evaluate(() => { const g = ZekNovaGame; if (g.mode === 'command') g.toggleMode(); if (g.paused) g.togglePause?.(); g.__savedEnemies = g.enemies.splice(0); for (const e of g.__savedEnemies) e.visible = false; g.player.health = 100; g.__start = g.player.group.position.clone(); });
    const canvas = page.locator('#viewport canvas'); await canvas.click({ position: { x: 640, y: 400 } }).catch(() => {}); await canvas.focus().catch(() => {});
    const sample = () => page.evaluate(() => { const g = ZekNovaGame, p = g.player; return { x: p.group.position.x, y: p.group.position.y, z: p.group.position.z, sprint: !!p.isSprinting, speed: Math.hypot(p.velocity.x, p.velocity.z), action: g.officerPresentation?.state?.action ?? null }; });
    const reset = () => page.evaluate(() => { const g = ZekNovaGame, p = g.player; p.group.position.copy(g.__start); p.velocity.set(0, 0, 0); p.stamina = 100; p.sprintExhausted = false; });
    const run = async (label, keys, ms = 1200) => {
      await reset(); await sleep(150); for (const k of keys) await page.keyboard.down(k); await sleep(350);
      const a = await sample(), ta = Date.now(), acts = new Set(); while (Date.now() - ta < ms) { await sleep(120); acts.add((await sample()).action); }
      const b = await sample(), dt = (Date.now() - ta) / 1000; for (const k of [...keys].reverse()) await page.keyboard.up(k); await sleep(350);
      const rest = await sample();
      w[label] = { speed: +(Math.hypot(b.x - a.x, b.z - a.z) / dt).toFixed(2), sprinting: b.sprint, actions: [...acts].filter(Boolean), stoppedAfterRelease: rest.speed < .3, residualSpeed: +rest.speed.toFixed(2) };
    };
    await run('walk', ['w']); await run('sprint', ['Shift', 'w']); await run('back', ['s']); await run('strafeL', ['a']); await run('strafeR', ['d']);
    w.sprintRatio = w.walk.speed ? +(w.sprint.speed / w.walk.speed).toFixed(2) : null;
    await reset(); await sleep(200); const g0 = await sample(); await page.keyboard.press('Space'); let maxY = g0.y; for (let i = 0; i < 14; i++) { await sleep(60); maxY = Math.max(maxY, (await sample()).y); } await sleep(700); const landed = await sample();
    w.jump = { rise: +(maxY - g0.y).toFixed(2), landedDelta: +(landed.y - g0.y).toFixed(2) };
    await reset(); await page.keyboard.down('Shift'); await page.keyboard.down('w'); await sleep(500);
    await page.evaluate(() => window.dispatchEvent(new Event('blur'))); await sleep(400);
    w.blur = await page.evaluate(() => ({ controls: Object.entries(ZekNovaGame.player.controls ?? {}).filter(([, v]) => v === true).map(([k]) => k), speed: +Math.hypot(ZekNovaGame.player.velocity.x, ZekNovaGame.player.velocity.z).toFixed(2) }));
    await page.keyboard.up('w'); await page.keyboard.up('Shift');
    await page.evaluate(() => { const g = ZekNovaGame; g.player.group.position.copy(g.__start); g.enemies.push(...g.__savedEnemies); for (const e of g.__savedEnemies) if (e.userData.health > 0) e.visible = true; });
  }
  out.campaign = {};
  await answerDiplomacy(); await measureMovement(out.campaign); save();

  // ---- published world route (the only route with the World survey selector)
  const tp = Date.now();
  await page.goto(server.base + `?game=zeknova&world=zeknova-verdant-reclamation&rev=5&qaRank=${rank}${flag}`);
  await page.waitForFunction(() => window.ZekNovaGame?.player && !document.querySelector('#zeknova-startup-cover'), null, { timeout: 120000 });
  out.boot.publishedPlayableMs = Date.now() - tp;
  await sleep(1500);
  // ---- six survey worlds through the in-game World survey selector
  const options = await page.getByRole('combobox', { name: 'World survey' }).evaluate(s => [...s.options].map(o => o.value)).catch(() => []);
  out.surveyOptions = options;
  const worlds = options.filter(v => v.startsWith('visit/'));
  for (const value of worlds) {
    const w = out.worlds[value] = {};
    try {
      const tw = Date.now();
      await page.getByRole('combobox', { name: 'World survey' }).selectOption(value);
      await sleep(2500); w.diplomacy = await answerDiplomacy();
      w.travelMs = Date.now() - tw;
      w.state = await page.evaluate(() => { const g = ZekNovaGame, p = g.player.group.position; return { enemies: g.enemies.filter(e => e.visible && e.userData.health > 0).length, pos: [p.x, p.y, p.z].map(v => +v.toFixed(1)), paused: !!g.paused, mode: g.mode, biome: g.currentBiome?.id ?? g.biome ?? null, health: g.player.health }; });
      await measureMovement(w);
      await sleep(600);
      await page.screenshot({ path: `${outDir}/world-${value.split('/')[1]}-${rank}-${renderer}.png` });
    } catch (e) { w.failure = String(e).slice(0, 300); }
    save();
  }
  out.final = await page.evaluate(() => ({ heapMB: performance.memory ? +(performance.memory.usedJSHeapSize / 1048576).toFixed(1) : null, geometries: ZekNovaGame.renderer.info?.memory?.geometries, textures: ZekNovaGame.renderer.info?.memory?.textures }));
} catch (e) { out.failure = String(e.stack || e).slice(0, 800); }
finally { out.finishedAt = new Date().toISOString(); save(); await browser.close(); await server.close(); console.log(JSON.stringify({ boot: out.boot, worlds: Object.keys(out.worlds).length, pageErrors: out.pageErrors.length, consoleErrors: out.console.errors.length, missing: out.missingAssets.length, failure: out.failure })); }
