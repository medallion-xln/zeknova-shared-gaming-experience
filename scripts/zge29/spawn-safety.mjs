// ZGE-29 D008 reproduction: is the campaign spawn / extraction point inside a world Juggernaut's reach?
// Fresh team per rank, officer idle at spawn; records nearest world Juggernaut distance and officer damage,
// then forces an extraction respawn and repeats the observation.
// usage: node scripts/zge29/spawn-safety.mjs <outFile> [ranks=ensign,lieutenant,captain] [seconds=25]
import { writeFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { authorityServer } from '../../tests/helpers/authority-server.mjs';
const [outFile, ranks = 'ensign,lieutenant,captain', seconds = '25'] = process.argv.slice(2);
const server = await authorityServer({ enabled: false });
const browser = await chromium.launch({ args: ['--use-angle=metal', '--enable-unsafe-webgpu'] });
const out = { rows: [] };
const observe = (page, ms) => page.evaluate(ms => new Promise(resolve => {
  const g = ZekNovaGame, start = g.player.group.position.clone(), hp0 = g.player.health; let minDist = 1e9, minHp = hp0, charges = 0, hits = 0, lastHp = hp0;
  const toast = g.ui.showToast; g.ui.showToast = function (title, ...a) { if (/Seismic Charge|Ram/i.test(title + a.join(' '))) charges++; return toast.call(this, title, ...a); };
  const iv = setInterval(() => {
    const p = g.player.group.position;
    for (const e of g.enemies) if (e.userData.worldJuggernautSlot && e.userData.health > 0) minDist = Math.min(minDist, e.position.distanceTo(p));
    if (g.player.health < lastHp) hits++; lastHp = g.player.health; minHp = Math.min(minHp, g.player.health);
  }, 100);
  setTimeout(() => { clearInterval(iv); g.ui.showToast = toast; const jug = g.enemies.filter(e => e.userData.worldJuggernautSlot && e.userData.health > 0).map(e => ({ slot: e.userData.worldJuggernautSlot, d: +e.position.distanceTo(start).toFixed(1) })).sort((a, b) => a.d - b.d).slice(0, 3);
    resolve({ spawn: [start.x, start.z].map(v => +v.toFixed(1)), nearestWorldJuggernautM: +minDist.toFixed(1), nearest3: jug, damageEvents: hits, minHealth: Math.round(minHp), chargeToasts: charges }); }, ms);
}), ms);
try {
  for (const rank of ranks.split(',')) {
    const row = { rank }; out.rows.push(row);
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, serviceWorkers: 'block' });
    const code = 'ZGE29-SAFE-' + rank.toUpperCase() + '-' + Date.now() % 100000;
    await ctx.request.post(server.base + 'api/session.php', { data: { displayName: 'ZGE29 Safe', email: `${code.toLowerCase()}@example.invalid`, teamName: code, teamCode: code } });
    const page = await ctx.newPage(); const errors = []; page.on('pageerror', e => errors.push(e.message));
    await page.goto(server.base + `?game=zeknova&qaRank=${rank}`); await page.getByRole('button', { name: 'LAUNCH ZEKNOVA', exact: true }).click({ timeout: 40000 });
    await page.waitForFunction(() => window.ZekNovaGame?.officerPresentation?.dimensions?.bones >= 20 && !document.querySelector('#zeknova-startup-cover'), null, { timeout: 120000 });
    await page.evaluate(() => { const g = ZekNovaGame; g.diplomacyShown = true; clearTimeout(g.diplomacyTimer); });
    row.atSpawn = await observe(page, +seconds * 1000);
    await page.evaluate(() => { ZekNovaGame.player.health = 0; });
    await page.waitForFunction(() => ZekNovaGame.player.health >= 100, null, { timeout: 20000 }).catch(() => {});
    row.afterExtraction = await observe(page, +seconds * 1000);
    row.errors = errors.slice(0, 3);
    console.log(rank, JSON.stringify(row.atSpawn), JSON.stringify(row.afterExtraction));
    await ctx.close();
  }
} catch (e) { out.failure = String(e.stack || e).slice(0, 400); }
finally { writeFileSync(outFile, JSON.stringify(out, null, 1)); await browser.close(); await server.close(); }
