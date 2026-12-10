import { chromium } from 'playwright';
import { authorityServer } from '../../../tests/helpers/authority-server.mjs';
const server = await authorityServer({ enabled: false });
const browser = await chromium.launch({ args: ['--use-angle=metal', '--enable-unsafe-webgpu'] });
const sleep = ms => new Promise(r => setTimeout(r, ms));
try {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, serviceWorkers: 'block' });
  await context.request.post(server.base + 'api/session.php', { data: { displayName: 'ZGE29 Diag', email: 'zge29-diag@example.invalid', teamName: 'ZGE29 Diag', teamCode: 'ZGE29-DIAG' } });
  const page = await context.newPage();
  await page.goto(server.base + '?game=zeknova&qaRank=captain');
  await page.getByRole('button', { name: 'LAUNCH ZEKNOVA', exact: true }).click({ timeout: 40000 });
  await page.waitForFunction(() => window.ZekNovaGame?.officerPresentation?.dimensions?.bones >= 20 && !document.querySelector('#zeknova-startup-cover'), null, { timeout: 120000 });
  await sleep(1500);
  await page.evaluate(() => { const g = ZekNovaGame; g.__saved = g.enemies.splice(0); g.__start = g.player.group.position.clone(); });
  await page.locator('#viewport canvas').click({ position: { x: 640, y: 400 } }); 
  const info = await page.evaluate(() => { const g = ZekNovaGame, p = g.player.group.position; return { start: [p.x, p.y, p.z].map(v => +v.toFixed(2)), buildings: g.buildings.records.map(r => ({ t: r.type, d: +Math.hypot(r.x - p.x, r.z - p.z).toFixed(1) })).filter(b => b.d < 15), mode: g.mode, paused: g.paused, modal: document.documentElement.hasAttribute('data-game-input-modal'), dip: !!document.querySelector('#diplomacy-modal:not(.hidden)')?.offsetParent }; });
  console.log(JSON.stringify(info));
  for (const keys of [['w'], ['Shift', 'w'], ['d'], ['Shift', 'd']]) {
    await page.evaluate(() => { const g = ZekNovaGame, p = g.player; p.group.position.copy(g.__start); p.velocity.set(0, 0, 0); p.stamina = 100; });
    await sleep(200); for (const k of keys) await page.keyboard.down(k);
    const trace = [];
    for (let i = 0; i < 16; i++) { await sleep(100); trace.push(await page.evaluate(() => { const g = ZekNovaGame, p = g.player, q = p.group.position; return [+q.x.toFixed(2), +q.z.toFixed(2), +Math.hypot(p.velocity.x, p.velocity.z).toFixed(2), p.isSprinting ? 'S' : '-', g.terrain.isObstacleAt?.(q.x, q.z, .8) ? 'O' : '', g.terrain.isWaterAt?.(q.x, q.z, .3) ? 'W' : '']; })); }
    for (const k of [...keys].reverse()) await page.keyboard.up(k);
    console.log(keys.join('+'), JSON.stringify(trace));
  }
} finally { await browser.close(); await server.close(); }
