// ZGE-29 guardian certification: all twelve Guardians through the World survey "Rehearse" entries.
// For each: start via the UI, observe attacks/movement/projectiles while the officer stands in the arena,
// drive health through the native damage path in chunks, record every phase transition, then verify
// defeat, reward ledger, scene cleanup and projectile pool drain.
// usage: node scripts/zge29/guardians.mjs <outFile> [renderer=default|webgl] [first=1] [last=12]
import { writeFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { authorityServer } from '../../tests/helpers/authority-server.mjs';
const [outFile, renderer = 'default', first = '1', last = '12'] = process.argv.slice(2);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const server = await authorityServer({ enabled: false });
const browser = await chromium.launch({ args: ['--use-angle=metal', '--enable-unsafe-webgpu'] });
const out = { renderer, guardians: [], pageErrors: [], consoleErrors: [] };
const save = () => writeFileSync(outFile, JSON.stringify(out, null, 1));
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  page.on('pageerror', e => out.pageErrors.push(String(e.message).slice(0, 300)));
  page.on('console', m => { if (m.type() === 'error') out.consoleErrors.push(m.text().slice(0, 300)); });
  await page.goto(server.base + `?game=zeknova&world=zeknova-verdant-reclamation&rev=5&qaRank=captain${renderer === 'webgl' ? '&webgl=1' : ''}`);
  await page.waitForFunction(() => window.ZekNovaGame?.officerPresentation?.dimensions?.bones >= 20 && !document.querySelector('#zeknova-startup-cover'), null, { timeout: 120000 });
  await sleep(1500);
  await page.evaluate(() => { const g = ZekNovaGame; g.diplomacyShown = true; clearTimeout(g.diplomacyTimer); g.reconciliationNonlethal = false; });
  for (let n = +first; n <= +last; n++) {
    const row = { n }; out.guardians.push(row);
    try {
      await page.evaluate(() => { const g = ZekNovaGame; g.player.health = 100; if (g.mode === 'command') g.toggleMode(); });
      const t0 = Date.now();
      await page.getByRole('combobox', { name: 'World survey' }).selectOption('boss/' + n);
      await page.waitForFunction(() => ZekNovaGame.bossManager?.active && ZekNovaGame.bossManager.boss, null, { timeout: 20000 });
      row.startMs = Date.now() - t0;
      Object.assign(row, await page.evaluate(() => { const m = ZekNovaGame.bossManager, b = m.boss; return { bossId: m.config.id, name: m.config.name, missionId: m.config.missionId, maxHealth: m.maxHealth, phases: m.config.phases.map(p => p.id), hqModel: !!b.userData.bossHqModel, inScene: (() => { let o = b; while (o.parent) o = o.parent; return o === ZekNovaGame.scene; })(), hud: !!document.querySelector('.boss-hud:not(.hidden),#boss-hud:not(.hidden)')?.offsetParent }; }));
      // observe the opening phase: patterns, telegraphs, projectiles, movement, officer damage
      const watch = async ms => page.evaluate(ms => new Promise(resolve => {
        const g = ZekNovaGame, m = g.bossManager, patterns = new Set(), start = m.boss.position.clone(); let peakProjectiles = 0, hp0 = g.player.health, minHp = hp0, moved = 0;
        const iv = setInterval(() => { if (!m.active) return; patterns.add(m.lastPattern); peakProjectiles = Math.max(peakProjectiles, m.pool?.active?.length ?? m.pool?.activeCount ?? 0); minHp = Math.min(minHp, g.player.health); moved = Math.max(moved, m.boss.position.distanceTo(start)); if (g.player.health < 35) g.player.health = 100; }, 100);
        setTimeout(() => { clearInterval(iv); const hud = document.getElementById('boss-encounter-hud'); resolve({ patterns: [...patterns].filter(Boolean), peakProjectiles, officerDamaged: minHp < hp0, movedM: +moved.toFixed(1), telegraphs: m.telegraphCount, hqModel: !!m.boss?.userData.bossHqModel, hqName: m.boss?.userData.bossHqModelName ?? null, hudVisible: (h => !!h && !h.classList.contains('hidden') && getComputedStyle(h).display !== 'none' && getComputedStyle(h).visibility !== 'hidden' && h.getBoundingClientRect().width > 0)(hud), hudText: hud?.textContent.trim().replace(/\s+/g, ' ').slice(0, 80) ?? null }); }, ms);
      }), ms);
      row.phase1 = await watch(7000);
      // drive damage through the native weapon damage path; record phase sequence
      row.transitions = await page.evaluate(async () => {
        const g = ZekNovaGame, m = g.bossManager, seen = [m.phase.id], log = [];
        for (let i = 0; i < 400 && m.active; i++) {
          const b = m.boss; if (!b) break;
          const before = Number(b.userData.health);
          g.player.health = Math.max(g.player.health, 60);
          g.damageWeaponTarget(b, Math.max(40, m.maxHealth * .06), 0x88ffcc, 'zge29-cert');
          await new Promise(r => setTimeout(r, 180));
          if (m.phase && seen.at(-1) !== m.phase.id) { seen.push(m.phase.id); log.push({ phase: m.phase.id, atHealthPct: +(100 * Number(b.userData.health) / m.maxHealth).toFixed(1), pattern: m.lastPattern }); await new Promise(r => setTimeout(r, 1800)); }
          if (Number(b.userData.health) === before && i > 20 && !m.transitionUntil) log.push({ stuckAt: before });
        }
        return { seen, log, active: m.active };
      });
      await sleep(1500);
      row.after = await page.evaluate(n => {
        const g = ZekNovaGame, m = g.bossManager; let leftover = 0; g.scene.traverse(o => { if (o.userData?.isMissionBoss || o.userData?.bossId) leftover++; });
        const defeat = g.missionStats?.bossDefeats?.[m.lastFinished?.missionId ?? ''] ?? Object.values(g.missionStats?.bossDefeats ?? {}).at(-1);
        return { active: m.active, bossRef: !!m.boss, leftoverBossObjects: leftover, poolActive: m.pool?.active?.length ?? null, telegraphs: m.telegraphs?.length ?? null, hudVisible: (h => !!h && !h.classList.contains('hidden') && getComputedStyle(h).display !== 'none' && getComputedStyle(h).visibility !== 'hidden' && h.getBoundingClientRect().width > 0)(document.getElementById('boss-encounter-hud')), bossActiveClass: document.documentElement.classList.contains('zk-boss-active'), defeats: Object.keys(g.missionStats?.bossDefeats ?? {}).length, lastDefeat: defeat ? { grade: defeat.grade, rewardId: defeat.rewardId } : null, officerHealth: g.player.health };
      }, n);
      row.pass = row.transitions.seen.length >= 3 && !row.after.active && !row.after.bossRef && row.after.leftoverBossObjects === 0 && row.phase1.hudVisible && !row.after.hudVisible && !row.after.bossActiveClass;
    } catch (e) { row.failure = String(e).slice(0, 300); await page.evaluate(() => { const m = ZekNovaGame.bossManager; if (m?.active) m.finish?.(); }).catch(() => {}); }
    save(); console.log(n, row.name, row.pass ? 'PASS' : 'FAIL', JSON.stringify(row.transitions?.seen), row.failure ?? '');
    await sleep(1200);
  }
} catch (e) { out.failure = String(e.stack || e).slice(0, 500); }
finally { save(); await browser.close(); await server.close(); }
