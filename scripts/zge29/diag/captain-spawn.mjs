import { chromium } from 'playwright';
import { authorityServer } from '../../../tests/helpers/authority-server.mjs';
const server = await authorityServer({ enabled: false }); const browser = await chromium.launch({ args: ['--use-angle=metal', '--enable-unsafe-webgpu'] });
try {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, serviceWorkers: 'block' });
  await ctx.request.post(server.base + 'api/session.php', { data: { displayName: 'ZGE29 Cap', email: 'zge29-cap@example.invalid', teamName: 'ZGE29 Cap', teamCode: 'ZGE29-CAP' } });
  const page = await ctx.newPage();
  await page.goto(server.base + '?game=zeknova&qaRank=captain'); await page.getByRole('button', { name: 'LAUNCH ZEKNOVA', exact: true }).click({ timeout: 40000 });
  await page.waitForFunction(() => window.ZekNovaGame?.officerPresentation?.dimensions?.bones >= 20 && !document.querySelector('#zeknova-startup-cover'), null, { timeout: 120000 });
  for (let i = 0; i < 8; i++) {
    await page.waitForTimeout(1000);
    console.log(JSON.stringify(await page.evaluate(() => { const g = ZekNovaGame, p = g.player.group.position; return { t: Math.round(performance.now() / 1000), hp: Math.round(g.player.health), boss: g.bossManager?.active ? g.bossManager.config.id : null, mission: (() => { try { return g.getMissionContext && zkCampaignState?.(g.getMissionContext())?.current?.id; } catch { return null; } })(), near: g.enemies.filter(e => e.visible && e.userData.health > 0).map(e => e.userData.enemyType + '@' + Math.round(e.position.distanceTo(p))).slice(0, 8), projectiles: g.enemyProjectiles?.length ?? null, toasts: [...document.querySelectorAll('.toast strong,.toast h4')].slice(-2).map(t => t.textContent.trim().slice(0, 50)) }; })));
  }
} finally { await browser.close(); await server.close(); }
