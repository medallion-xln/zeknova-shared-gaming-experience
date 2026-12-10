const repo = process.argv[2], rank = process.argv[3];
const { chromium } = await import(repo + '/node_modules/playwright/index.mjs');
const { authorityServer } = await import(repo + '/tests/helpers/authority-server.mjs');
const server = await authorityServer({ enabled: false });
const browser = await chromium.launch({ args: ['--use-angle=metal'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
const errors = []; page.on('pageerror', e => errors.push(e.message));
const out = { rank, worlds: {} };
try {
  await page.goto(server.base + `?game=zeknova&world=zeknova-verdant-reclamation&rev=5&qaRank=${rank}`);
  await page.waitForFunction(() => window.ZekNovaGame?.officerPresentation?.dimensions.bones >= 20 && !document.querySelector('#zeknova-startup-cover'), null, { timeout: 80000 });
  await page.waitForTimeout(1000);
  const survey = page.getByRole('combobox', { name: 'World survey' }), canvas = page.locator('#viewport canvas');
  for (const world of ['forest', 'desert', 'highlands', 'arctic', 'wetlands', 'settlement']) {
    const row = out.worlds[world] = {};
    try {
      await survey.selectOption('visit/' + world); await page.waitForTimeout(2500);
      await canvas.focus();
      await page.evaluate(() => { const g = ZekNovaGame; for (const e of g.enemies) e.visible = false; g.enemies.length = 0; g.player.health = 100; g.__start = g.player.group.position.clone(); });
      row.at = await page.evaluate(() => { const p = ZekNovaGame.player.group.position; return [p.x, p.z].map(v => +v.toFixed(1)); });
      for (const [label, keys] of [['walk', ['w']], ['sprint', ['Shift', 'w']], ['backpedalShift', ['Shift', 's']]]) {
        await page.evaluate(() => { const g = ZekNovaGame, p = g.player; p.group.position.copy(g.__start); p.stamina = 100; p.sprintExhausted = false; p.velocity.set(0, 0, 0); });
        for (const k of keys) await page.keyboard.down(k);
        await page.waitForTimeout(450);
        const a = await page.evaluate(() => { const p = ZekNovaGame.player; return { x: p.group.position.x, z: p.group.position.z, t: performance.now() }; });
        let peak = 0, sprinting = false, actions = new Set();
        for (let i = 0; i < 6; i++) { await page.waitForTimeout(100); const s = await page.evaluate(() => { const g = ZekNovaGame, p = g.player; return { v: Math.hypot(p.velocity.x, p.velocity.z), s: p.isSprinting, a: g.officerPresentation.state?.action }; }); peak = Math.max(peak, s.v); sprinting ||= s.s; actions.add(s.a); }
        const b = await page.evaluate(() => { const p = ZekNovaGame.player; return { x: p.group.position.x, z: p.group.position.z, t: performance.now() }; });
        if (label === 'sprint') { await page.keyboard.up('Shift'); await page.waitForTimeout(350); row.afterRelease = await page.evaluate(() => +Math.hypot(ZekNovaGame.player.velocity.x, ZekNovaGame.player.velocity.z).toFixed(2)); for (const k of ['w']) await page.keyboard.up(k); }
        else for (const k of [...keys].reverse()) await page.keyboard.up(k);
        row[label] = { velocity: +peak.toFixed(2), measured: +(Math.hypot(b.x - a.x, b.z - a.z) / ((b.t - a.t) / 1000)).toFixed(2), sprinting, actions: [...actions] };
        await page.waitForTimeout(300);
      }
    } catch (e) { row.failure = String(e).slice(0, 200); }
  }
} catch (e) { out.failure = String(e).slice(0, 300); }
finally { out.errors = errors.slice(0, 5); console.log(JSON.stringify(out)); await browser.close(); await server.close?.(); }
