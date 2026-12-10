// Dry-ground respawn check: kill the officer (extraction) and press R next to water; record
// where they land and how far that is from water. Route: campaign (lieutenant/captain) or published.
// usage: node scripts/zge30/respawn.mjs <outDir> <rank> [published=0|1] [extra=&safeRespawn=0]
import { bootGame, save, sleep } from './lib.mjs';
const [outDir, rank = 'lieutenant', published = '0', extra = ''] = process.argv.slice(2);
const run = await bootGame({ rank, outDir, published: published === '1', extra });
const { page, log } = run;
const out = { rank, published: published === '1', extra, trials: [] };
try {
  await page.evaluate(() => { const g = ZekNovaGame; g.diplomacyShown = true; clearTimeout(g.diplomacyTimer); if (g.mode === 'command') g.toggleMode(); });
  await page.locator('#viewport canvas').click({ position: { x: 640, y: 400 } }).catch(() => {});
  const { waterDistance } = await import('../../src/game/SafeRespawn.js');
  void waterDistance;
  const measure = () => page.evaluate(async () => {
    const { waterDistance } = await import('/src/game/SafeRespawn.js');
    const g = ZekNovaGame, p = g.player.group.position;
    return { pos: [p.x, p.y, p.z].map(v => +v.toFixed(2)), hp: g.player.health, waterDistance: waterDistance(g.terrain, p.x, p.z, 12), inWater: g.terrain.isWaterAt(p.x, p.z, .3) };
  });
  for (let i = 0; i < 3; i++) {
    await page.evaluate(() => { const g = ZekNovaGame; g.player.health = 0; });
    let m = null;
    for (let k = 0; k < 25; k++) { await sleep(300); m = await measure(); if (m.hp >= 100 && k > 2) break; }
    await sleep(800); m = await measure();
    out.trials.push({ kind: 'extraction', ...m });
    await page.screenshot({ path: `${outDir}/respawn-${rank}${extra ? '-off' : ''}-${i}.png` });
  }
  // Position reset (R) from a shoreline spot.
  const shore = await page.evaluate(() => { const t = ZekNovaGame.terrain; for (let r = 4; r < 90; r += 2) for (let a = 0; a < 64; a++) { const x = Math.cos(a / 64 * 6.283) * r, z = Math.sin(a / 64 * 6.283) * r; if (!t.isWaterAt(x, z, .3) && t.isWaterAt(x + 1.5, z, .3)) return [x, z]; } return null; });
  if (shore) {
    await page.evaluate(([x, z]) => { const g = ZekNovaGame; g.player.group.position.set(x, g.terrain.heightAt(x, z), z); }, shore);
    await sleep(500); await page.keyboard.press('r'); await sleep(800);
    out.trials.push({ kind: 'position-reset', from: shore, ...(await measure()) });
  }
  out.log = await page.evaluate(() => ZekNovaGame.safeRespawn?.log ?? null);
} catch (e) { out.failure = String(e.stack || e).slice(0, 500); }
finally { out.pageErrors = log.pageErrors; save(`${outDir}/respawn-${rank}-${published === '1' ? 'published' : 'campaign'}${extra ? '-off' : ''}.json`, out); await run.close(); console.log(JSON.stringify(out)); }
