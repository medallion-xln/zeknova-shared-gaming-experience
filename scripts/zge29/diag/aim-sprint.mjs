import { chromium } from 'playwright';
import { authorityServer } from '../../../tests/helpers/authority-server.mjs';
const server = await authorityServer({ enabled: false }); const browser = await chromium.launch({ args: ['--use-angle=metal', '--enable-unsafe-webgpu'] });
const sleep = ms => new Promise(r => setTimeout(r, ms)); const out = {};
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  await page.goto(server.base + '?game=zeknova&world=zeknova-verdant-reclamation&rev=5&qaRank=ensign');
  await page.waitForFunction(() => window.ZekNovaGame?.officerPresentation?.dimensions?.bones >= 20 && !document.querySelector('#zeknova-startup-cover'), null, { timeout: 120000 });
  await sleep(1500); await page.evaluate(() => { const g = ZekNovaGame; g.__e = g.enemies.splice(0); for (const e of g.__e) e.visible = false; g.processEnemySpawning = () => {}; g.__start = g.player.group.position.clone(); });
  const s = () => page.evaluate(() => { const p = ZekNovaGame.player; return { sprint: !!p.isSprinting, speed: +Math.hypot(p.velocity.x, p.velocity.z).toFixed(2), aim: !!ZekNovaGame.officerAimDirection(), stamina: +p.stamina.toFixed(0) }; });
  const reset = () => page.evaluate(() => { const g = ZekNovaGame, p = g.player; p.group.position.copy(g.__start); p.velocity.set(0, 0, 0); p.stamina = 100; });
  for (const [label, aim, keys] of [['sprint', false, ['Shift', 'w']], ['aim+walk', true, ['w']], ['aim+sprint', true, ['Shift', 'w']], ['aim+sprintStrafe', true, ['Shift', 'd']]]) {
    await reset(); await page.mouse.move(640, 400); if (aim) { await page.mouse.down({ button: 'right' }); await sleep(200); }
    for (const k of keys) await page.keyboard.down(k); const rows = []; for (let i = 0; i < 6; i++) { await sleep(150); rows.push(await s()); }
    for (const k of [...keys].reverse()) await page.keyboard.up(k); if (aim) await page.mouse.up({ button: 'right' }); await sleep(300);
    out[label] = rows.map(r => `${r.speed}${r.sprint ? 'S' : ''}${r.aim ? 'A' : ''}`).join(' ');
  }
} finally { console.log(JSON.stringify(out, null, 1)); await browser.close(); await server.close(); }
