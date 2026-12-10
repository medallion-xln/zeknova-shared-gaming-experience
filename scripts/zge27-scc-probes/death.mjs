const repo = process.argv[2];
const { chromium } = await import(repo + '/node_modules/playwright/index.mjs');
const { authorityServer } = await import(repo + '/tests/helpers/authority-server.mjs');
const server = await authorityServer({ enabled: false });
const browser = await chromium.launch({ args: ['--use-angle=metal'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
const errors = []; page.on('pageerror', e => errors.push(e.message));
const out = {};
try {
  await page.goto(server.base + '?game=zeknova&world=zeknova-verdant-reclamation&rev=5&qaRank=ensign');
  await page.waitForFunction(() => window.ZekNovaGame?.officerPresentation?.dimensions.bones >= 20 && !document.querySelector('#zeknova-startup-cover'), null, { timeout: 80000 });
  await page.waitForTimeout(1000);
  await page.evaluate(() => { for (const e of ZekNovaGame.enemies) e.visible = false; ZekNovaGame.enemies.length = 0; });
  await page.locator('#viewport canvas').focus();
  await page.keyboard.down('Shift'); await page.keyboard.down('w'); await page.waitForTimeout(600);
  out.beforeDeath = await page.evaluate(() => ({ sprinting: ZekNovaGame.player.isSprinting, speed: +Math.hypot(ZekNovaGame.player.velocity.x, ZekNovaGame.player.velocity.z).toFixed(2) }));
  await page.evaluate(() => { ZekNovaGame.player.health = 0; });
  const deadSamples = [];
  for (let i = 0; i < 8; i++) { await page.waitForTimeout(150); deadSamples.push(await page.evaluate(() => ({ h: ZekNovaGame.player.health, s: ZekNovaGame.player.isSprinting, v: +Math.hypot(ZekNovaGame.player.velocity.x, ZekNovaGame.player.velocity.z).toFixed(2), a: ZekNovaGame.officerPresentation.state?.action }))); }
  out.whileDown = { sprintedWhileDead: deadSamples.some(s => s.h <= 0 && s.s && s.v > .3), actions: [...new Set(deadSamples.map(s => s.a))] };
  await page.keyboard.up('w'); await page.keyboard.up('Shift');
  await page.waitForFunction(() => ZekNovaGame.player.health >= 100, null, { timeout: 30000 }).catch(() => {});
  await page.waitForTimeout(800);
  out.afterRespawn = await page.evaluate(() => ({ health: ZekNovaGame.player.health, controls: { ...ZekNovaGame.player.controls }, action: ZekNovaGame.officerPresentation.state?.action }));
  await page.locator('#viewport canvas').focus();
  await page.keyboard.down('Shift'); await page.keyboard.down('w'); await page.waitForTimeout(700);
  out.sprintAfterRespawn = await page.evaluate(() => ({ sprinting: ZekNovaGame.player.isSprinting, speed: +Math.hypot(ZekNovaGame.player.velocity.x, ZekNovaGame.player.velocity.z).toFixed(2) }));
  await page.keyboard.up('w'); await page.keyboard.up('Shift');
  // pause menu + focus loss mid-sprint
  await page.keyboard.down('Shift'); await page.keyboard.down('w'); await page.waitForTimeout(300);
  await page.keyboard.press('Escape'); await page.waitForTimeout(300);
  out.pausedMidSprint = await page.evaluate(() => ({ paused: ZekNovaGame.paused, speed: +Math.hypot(ZekNovaGame.player.velocity.x, ZekNovaGame.player.velocity.z).toFixed(2) }));
  await page.keyboard.up('w'); await page.keyboard.up('Shift'); await page.keyboard.press('Escape');
} catch (e) { out.failure = String(e).slice(0, 300); }
finally { out.errors = errors.slice(0, 5); console.log(JSON.stringify(out, null, 1)); await browser.close(); await server.close?.(); }
