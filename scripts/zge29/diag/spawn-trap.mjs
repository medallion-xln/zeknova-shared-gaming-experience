import { chromium } from 'playwright';
import { authorityServer } from '../../../tests/helpers/authority-server.mjs';
const server = await authorityServer({ enabled: false });
const browser = await chromium.launch({ args: ['--use-angle=metal', '--enable-unsafe-webgpu'] });
const sleep = ms => new Promise(r => setTimeout(r, ms));
try {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, serviceWorkers: 'block' });
  await context.request.post(server.base + 'api/session.php', { data: { displayName: 'ZGE29 Diag', email: 'zge29-diag2@example.invalid', teamName: 'ZGE29 Diag2', teamCode: 'ZGE29-DIAG2' } });
  const page = await context.newPage();
  page.on('console', m => { if (/ZGE29TRAP/.test(m.text())) console.log(m.text().slice(0, 1500)); });
  await page.goto(server.base + '?game=zeknova&qaRank=captain');
  await page.getByRole('button', { name: 'LAUNCH ZEKNOVA', exact: true }).click({ timeout: 40000 });
  await page.waitForFunction(() => window.ZekNovaGame?.officerPresentation?.dimensions?.bones >= 20 && !document.querySelector('#zeknova-startup-cover'), null, { timeout: 120000 });
  await sleep(1500);
  await page.evaluate(() => {
    const g = ZekNovaGame; g.__saved = g.enemies.splice(0); g.__start = g.player.group.position.clone();
    const v = g.player.group.position; let x = v.x, z = v.z; window.__trapOn = false; window.__writes = 0;
    const trap = (name, get, set) => Object.defineProperty(v, name, { configurable: true, get, set(n) { const o = get(); if (window.__trapOn && Math.abs(n - o) > 0.02) { window.__writes++; const big = Math.abs(n - o) > 1; const s = (new Error().stack || '').split('\n').slice(2, 7).map(l => l.trim().replace(location.origin, '')).join(' <- '); if (big || window.__writes % 25 === 0) console.log('ZGE29TRAP', name, o.toFixed(2), '->', n.toFixed(2), s); window.__last = { name, o, n, s }; } set(n); } });
    trap('x', () => x, n => { x = n; }); trap('z', () => z, n => { z = n; });
  });
  await page.locator('#viewport canvas').click({ position: { x: 640, y: 400 } });
  for (const keys of [['w'], ['Shift', 'w']]) {
    await page.evaluate(() => { const g = ZekNovaGame, p = g.player; p.group.position.copy(g.__start); p.velocity.set(0, 0, 0); p.stamina = 100; window.__trapOn = true; });
    console.log('--- keys', keys.join('+'));
    for (const k of keys) await page.keyboard.down(k);
    await sleep(1800);
    console.log('state', JSON.stringify(await page.evaluate(() => { const g = ZekNovaGame, p = g.player, q = p.group.position; return { pos: [q.x, q.z].map(n => +n.toFixed(2)), vel: +Math.hypot(p.velocity.x, p.velocity.z).toFixed(2), last: window.__last, toasts: [...document.querySelectorAll('.toast,[class*=toast]')].map(t => t.textContent.trim().slice(0, 100)).slice(-3) }; })));
    for (const k of [...keys].reverse()) await page.keyboard.up(k);
    await page.evaluate(() => { window.__trapOn = false; }); await sleep(300);
  }
} finally { await browser.close(); await server.close(); }
