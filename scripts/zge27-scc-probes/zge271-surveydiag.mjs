const repo = process.argv[2];
const { chromium } = await import(repo + '/node_modules/playwright/index.mjs');
const { authorityServer } = await import(repo + '/tests/helpers/authority-server.mjs');
const server = await authorityServer({ enabled: false });
const browser = await chromium.launch({ args: ['--use-angle=metal'] });
const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
try {
  await page.goto(server.base + '?game=zeknova&world=zeknova-verdant-reclamation&rev=5&qaRank=captain');
  await page.waitForFunction(() => window.ZekNovaGame?.buildings?.zkBuildingModels && !document.querySelector('#zeknova-startup-cover'), null, { timeout: 120000 });
  for (const world of ['wetlands', 'settlement']) {
    await page.getByRole('combobox', { name: 'World survey' }).selectOption('visit/' + world); await page.waitForTimeout(2500);
    const r = await page.evaluate(() => {
      const g = ZekNovaGame, m = g.buildings, t = g.terrain, p = g.player.group.position;
      if (g.mode !== 'command') g.toggleMode(); m.select('power');
      const sites = []; let buildable = 0, protectedN = 0, tried = 0;
      for (let ring = 0; ring <= 24; ring += 2) for (let k = 0; k < Math.max(1, ring * 2); k++) { tried++; const x = p.x + Math.cos(k / Math.max(1, ring * 2) * 6.283) * ring, z = p.z + Math.sin(k / Math.max(1, ring * 2) * 6.283) * ring; if (t.isBuildable(x, z)) buildable++; if (t.protectedTerritoryAt(x, z)) protectedN++; if (sites.length < 3 && !t.protectedTerritoryAt(x, z) && m.isValidSite('power', x, z, t)) sites.push({ x: +x.toFixed(1), z: +z.toFixed(1) }); }
      return { player: [p.x, p.z].map(v => +v.toFixed(1)), tried, buildable, protectedN, water: t.isWaterAt(p.x, p.z, .3), sites, controlsTarget: g.controls?.target ? [g.controls.target.x, g.controls.target.z].map(v => +v.toFixed(1)) : null, camType: g.camera.type };
    });
    // try one site: centre camera and project
    if (r.sites[0]) {
      const s = r.sites[0];
      const px = await page.evaluate(site => { const g = ZekNovaGame, cam = g.camera; site.y = g.terrain.heightAt(site.x, site.z); if (g.controls?.target) { const dx = site.x - g.controls.target.x, dz = site.z - g.controls.target.z; g.controls.target.x += dx; g.controls.target.z += dz; cam.position.x += dx; cam.position.z += dz; g.controls.update?.(); } cam.updateMatrixWorld(); const v = cam.position.clone(); v.set(site.x, site.y, site.z).project(cam); const rr = g.renderer.domElement.getBoundingClientRect(); return { x: rr.left + (v.x + 1) / 2 * rr.width, y: rr.top + (1 - v.y) / 2 * rr.height, ndc: [v.x, v.y].map(n => +n.toFixed(2)), targetAfter: [g.controls.target.x, g.controls.target.z].map(n => +n.toFixed(1)) }; }, s);
      await page.mouse.move(px.x, px.y); await page.waitForTimeout(150);
      r.probe = { ...px, pointer: await page.evaluate(() => [ZekNovaGame.pointerWorld.x, ZekNovaGame.pointerWorld.z].map(v => +v.toFixed(1))) };
      r.probe.elementAtCursor = await page.evaluate(({ x, y }) => { const el = document.elementFromPoint(x, y); return el ? (el.id || el.className || el.tagName).toString().slice(0, 60) : null; }, px);
    }
    await page.evaluate(() => { ZekNovaGame.buildings.select(null); if (ZekNovaGame.mode === 'command') ZekNovaGame.toggleMode(); });
    console.log(world, JSON.stringify(r));
  }
} finally { await browser.close(); await server.close?.(); }
