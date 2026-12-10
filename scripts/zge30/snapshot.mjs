// ZGE-30 snapshot: boot one rank, idle at the default camera, screenshot, and
// record companion occupancy, aim-zone overlap and yaw drift over 3 s.
// usage: node scripts/zge30/snapshot.mjs <outDir> <rank> [renderer] [label]
import { bootGame, dismissModals, measureFn, save, sleep } from './lib.mjs';

const [outDir, rank = 'lieutenant', renderer = 'default', label = 'after'] = process.argv.slice(2);
const run = await bootGame({ rank, renderer, outDir });
const { page, log } = run;
const out = { rank, renderer, label };
try {
  await dismissModals(page);
  // Freeze a reproducible camera: face +Z from the spawn, default pitch, no enemies in frame.
  await page.evaluate(() => {
    const g = ZekNovaGame; if (g.mode === 'command') g.toggleMode();
    g.__saved = g.enemies.splice(0); for (const e of g.__saved) e.visible = false;
    g.__spawn = [g.spawnEnemy, g.processEnemySpawning]; g.spawnEnemy = () => null; g.processEnemySpawning = () => {};
    g.player.health = 100;
  });
  await page.mouse.move(640, 400);
  await sleep(1500);
  out.idle = [];
  for (let i = 0; i < 12; i++) {
    await page.evaluate(() => { const g = ZekNovaGame; for (const e of g.enemies.splice(0)) { e.visible = false; g.__saved.push(e); } });
    const row = await page.evaluate(measureFn);
    row.ctl = await page.evaluate(() => { const s = ZekNovaGame.companionDrone?.state; const p = ZekNovaGame.player.group.position; return s ? { mode: s.mode, yaw: +s.yaw.toFixed(3), rate: +s.rate.toFixed(2), aim: s.aimTarget, world: s.world.map(v => +v.toFixed(2)), player: [p.x, p.y, p.z].map(v => +v.toFixed(2)), ground: +ZekNovaGame.terrain.heightAt(s.world[0], s.world[2]).toFixed(2), boss: !!ZekNovaGame.bossManager?.active } : null; });
    out.idle.push(row); await sleep(250);
  }
  const yaws = out.idle.map(s => s.worldYaw);
  let drift = 0; for (let i = 1; i < yaws.length; i++) { let d = yaws[i] - yaws[i - 1]; d = Math.atan2(Math.sin(d), Math.cos(d)); drift += Math.abs(d); }
  out.idleYawTravelRad3s = +drift.toFixed(3);
  out.sample = out.idle.at(-1);
  await page.screenshot({ path: `${outDir}/${label}-${rank}-${renderer}.png` });
  await page.evaluate(() => { const g = ZekNovaGame; [g.spawnEnemy, g.processEnemySpawning] = g.__spawn; g.enemies.push(...g.__saved); for (const e of g.__saved) if (e.userData.health > 0) e.visible = true; });
} catch (e) { out.failure = String(e.stack || e).slice(0, 600); }
finally { out.log = log; save(`${outDir}/${label}-${rank}-${renderer}.json`, out); await run.close(); console.log(JSON.stringify({ rank, label, sample: out.sample, idleYawTravelRad3s: out.idleYawTravelRad3s, pageErrors: log.pageErrors.length, failure: out.failure })); }
