const repo = process.argv[2], outDir = repo + '/docs/engine/evidence/zge27';
const { chromium } = await import(repo + '/node_modules/playwright/index.mjs');
const { authorityServer } = await import(repo + '/tests/helpers/authority-server.mjs');
const server = await authorityServer({ enabled: false });
const browser = await chromium.launch({ args: ['--use-angle=metal'] });
const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
try {
  await page.goto(server.base + '?game=zeknova&world=zeknova-verdant-reclamation&rev=5&qaRank=captain');
  await page.waitForFunction(() => window.ZekNovaGame?.officerPresentation?.dimensions.bones >= 20 && !document.querySelector('#zeknova-startup-cover'), null, { timeout: 90000 });
  await page.waitForTimeout(1500);
  for (const [set, name] of [[['power','water','communications','habitat','defense','capitol','hospital','university','transit'], 'colony-a'], [['commerce','planetary_capitol','war_economy','defense_contractor','corporate_hq','stock_exchange','zek_clinic','zek_beacon','zek_transit'], 'colony-b'], [['zek_watershed','zek_grove','zek_habitat','zek_archive','zek_market','zek_watch','zek_clinic','zek_beacon','zek_transit'], 'zeknovan-aid']]) {
    await page.evaluate(async set => {
      const g = ZekNovaGame, m = g.buildings, t = g.terrain;
      for (const e of g.enemies) e.visible = false;
      for (const r of [...m.records]) { const grp = m.group.children.find(c => c.userData.buildingId === r.id); grp && m.group.remove(grp); }
      m.records.length = 0;
      // flattest 30 m patch on land
      let best = null;
      for (let x = -60; x <= 60; x += 6) for (let z = -60; z <= 60; z += 6) { if (t.isWaterAt(x, z, 1)) continue; let lo = 1e9, hi = -1e9; for (let dx = -12; dx <= 12; dx += 4) for (let dz = -12; dz <= 12; dz += 4) { const h = t.heightAt(x + dx, z + dz); lo = Math.min(lo, h); hi = Math.max(hi, h); } if (!best || hi - lo < best.r) best = { x, z, r: hi - lo }; }
      set.forEach((type, i) => { const col = i % 3, row = Math.floor(i / 3), x = best.x + (col - 1) * 10, z = best.z + (row - 1) * 10; m.addRecord({ id: 'shot-' + i + '-' + type, type, x, y: t.heightAt(x, z), z, rotation: 0, level: type === 'habitat' ? 2 : 1 }); });
      await m.zkBuildingModels.preloadAll(); m.zkBuildingModels.sync();
      g.player.group.position.set(best.x, t.heightAt(best.x, best.z - 24), best.z - 24);
      g.__shotCentre = best;
    }, set);
    await page.waitForTimeout(1200);
    if (await page.evaluate(() => ZekNovaGame.mode) !== 'command') await page.evaluate(() => ZekNovaGame.toggleMode());
    await page.waitForTimeout(700);
    await page.evaluate(() => { const g = ZekNovaGame, c = g.__shotCentre; if (g.controls?.target) { const dx = c.x - g.controls.target.x, dz = c.z - g.controls.target.z; g.controls.target.x += dx; g.controls.target.z += dz; g.camera.position.x += dx; g.camera.position.z += dz; g.camera.zoom = Math.max(g.camera.zoom ?? 1, 1.7); g.camera.updateProjectionMatrix?.(); g.controls.update?.(); } });
    await page.waitForTimeout(900);
    await page.screenshot({ path: `${outDir}/${name}-command.png` });
    await page.evaluate(() => ZekNovaGame.toggleMode()); await page.waitForTimeout(1200);
    await page.screenshot({ path: `${outDir}/${name}-explore.png` });
  }
  console.log('ok');
} finally { await browser.close(); await server.close?.(); }
