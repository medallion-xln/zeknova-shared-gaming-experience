const repo = process.argv[2], rank = process.argv[3] ?? 'captain', outDir = process.argv[4] ?? '/tmp/zge27';
const { chromium } = await import(repo + '/node_modules/playwright/index.mjs');
const { authorityServer } = await import(repo + '/tests/helpers/authority-server.mjs');
const server = await authorityServer({ enabled: false });
const browser = await chromium.launch({ args: ['--use-angle=metal'] });
const context = await browser.newContext({ viewport: { width: 1400, height: 900 }, serviceWorkers: 'block' });
await context.request.post(server.base + 'api/session.php', { data: { displayName: 'ZGE27 Builder', email: 'zge27-builder-' + rank + '@example.invalid', teamName: 'ZGE27 ' + rank, teamCode: 'ZGE27-' + rank.toUpperCase() } });
const page = await context.newPage();
const errors = [], warnings = []; page.on('pageerror', e => errors.push(e.message));
page.on('console', m => { if (m.type() === 'warning' && /building model/i.test(m.text())) warnings.push(m.text()); if (m.type() === 'error') errors.push('console: ' + m.text().slice(0, 200)); });
const url = server.base + `?game=zeknova&qaRank=${rank}`;
const out = { rank, types: {} };
const boot = async () => {
  await page.getByRole('button', { name: 'LAUNCH ZEKNOVA', exact: true }).click({ timeout: 40000 }).catch(() => {});
  await page.waitForFunction(() => window.ZekNovaGame?.buildings?.zkBuildingModels && !document.querySelector('#zeknova-startup-cover'), null, { timeout: 120000 });
  return page.evaluate(async () => { const t0 = performance.now(); const s = await ZekNovaGame.buildings.zkBuildingModels.ready; return { ...s, readyWaitMs: Math.round(performance.now() - t0) }; });
};
try {
  await page.goto(url);
  out.status = await boot();
  await page.evaluate(() => { const g = ZekNovaGame; for (const e of g.enemies) e.visible = false; g.enemies.length = 0; });
  const roster = await page.evaluate(() => [...document.querySelectorAll('[data-build]')].map(b => b.dataset.build).filter(Boolean));
  out.menuRoster = roster;
  if (await page.evaluate(() => ZekNovaGame.mode) !== 'command') await page.evaluate(() => ZekNovaGame.toggleMode());
  await page.waitForTimeout(600);
  const canvas = page.locator('#viewport canvas'); const box = await canvas.boundingBox();
  const only = (process.argv[5] ?? '').split(',').filter(Boolean);
  const queue = only.length ? [...only] : [...roster];
  const extraGrids = new Set();
  while (queue.length) {
    const type = queue.shift();
    const row = out.types[type] = out.types[type] ?? {};
    try {
      await page.evaluate(() => { const g = ZekNovaGame, r = g.simulation.resources; for (const k of ['minerals','iron','biomass','energy','data','credits','water','timber','trust']) r[k] = 500; g.zeknovanAidCooldownUntil = 0; g.renderZeknovanAidCooldown?.(); g.diplomacyOutcome = g.diplomacyOutcome === 'share' ? null : g.diplomacyOutcome; g.updateHud?.(true); });
      const filter = type.startsWith('zek_') ? 'zeknovan' : 'colony';
      const tab = page.locator(`[data-build-filter="${filter}"]`).first();
      if (await tab.count()) await tab.click({ force: true }).catch(() => {});
      await page.waitForTimeout(100);
      await page.locator(`[data-build="${type}"]`).first().click();
      if (await page.evaluate(t => ZekNovaGame.buildings.selectedType !== t, type)) { await page.waitForTimeout(150); await page.locator(`[data-build="${type}"]`).first().click(); row.selectRetried = true; }
      await page.waitForTimeout(150);
      const candidates = await page.evaluate(type => {
        const g = ZekNovaGame, m = g.buildings, t = g.terrain, p = g.player.group.position;
        if (m.selectedType !== type) return { error: 'menu did not select ' + type + ' (selected ' + m.selectedType + ')' };
        const water = type === 'bridge' || type === 'boat', list = [];
        const consider = (x, z) => { if (list.length >= 30) return; if (!water && t.protectedTerritoryAt(x, z)) return; if (m.isValidSite(type, x, z, t)) list.push({ x, z, y: m.siteHeight(type, x, z, t) }); };
        if (water) { const half = t.worldSize * .44; for (let x = -half; x <= half; x += 3) for (let z = -half; z <= half; z += 3) if (!m.records.some(r => Math.hypot(r.x - x, r.z - z) < 9)) consider(x, z); }
        else {
          for (const grid of m.records.filter(r => r.type === 'power')) for (let ring = 6; ring <= 27; ring += 3) for (let k = 0; k < 16; k++) consider(grid.x + Math.cos(k / 16 * 6.283) * ring, grid.z + Math.sin(k / 16 * 6.283) * ring);
          for (let ring = 0; ring < 70; ring += 3) for (let k = 0; k < Math.max(1, ring * 2); k++) consider(p.x + Math.cos(k / Math.max(1, ring * 2) * 6.283) * ring, p.z + 8 + Math.sin(k / Math.max(1, ring * 2) * 6.283) * ring);
        }
        return list.length ? list : { error: 'no valid site found', req: m.lastConnectionRequirement, block: m.zkBuildingModels.lastPlacementBlock };
      }, type);
      if (candidates.error) {
        // Utility radius saturated: build another Solar Grid through the same UI, then retry once.
        if (type !== 'power' && !type.startsWith('zek_') && type !== 'bridge' && type !== 'boat' && !extraGrids.has(type)) { extraGrids.add(type); queue.unshift('power', type); row.retriedAfterExtraGrid = true; delete out.types.power; continue; }
        row.setupFailure = candidates; continue;
      }
      let site = null, px = null, hover = null, attempts = 0;
      for (const candidate of candidates) {
        attempts++;
        const projected = await page.evaluate(site => {
          const g = ZekNovaGame, cam = g.camera;
          if (g.controls?.target) { const dx = site.x - g.controls.target.x, dz = site.z - g.controls.target.z; g.controls.target.x += dx; g.controls.target.z += dz; cam.position.x += dx; cam.position.z += dz; g.controls.update?.(); }
          cam.updateMatrixWorld(); const v = cam.position.clone(); v.set(site.x, site.y, site.z).project(cam);
          const r = g.renderer.domElement.getBoundingClientRect();
          return { x: r.left + (v.x + 1) / 2 * r.width, y: r.top + (1 - v.y) / 2 * r.height, before: g.buildings.records.length, cost: g.buildings.effectiveCost(g.buildings.selectedType), res: { ...g.simulation.resources } };
        }, candidate);
        await page.mouse.move(projected.x, projected.y); await page.waitForTimeout(90);
        const probe = await page.evaluate(site => { const g = ZekNovaGame, m = g.buildings, pv = m.preview.children[0]; return { d: Math.hypot(g.pointerWorld.x - site.x, g.pointerWorld.z - site.z), glb: pv?.userData?.zkBuildingModel ?? null, holo: pv?.userData?.zkMaterials?.[0]?.color?.getHexString?.() ?? null }; }, candidate);
        if (probe.d < .8 && probe.holo === '68f4c1') { site = candidate; px = projected; hover = probe; break; }
      }
      row.attempts = attempts;
      if (!site) { row.setupFailure = { error: 'cursor could not reach a valid candidate (objects above the site)', candidates: candidates.length }; continue; }
      row.pointerVsSite = +hover.d.toFixed(2);
      await page.evaluate(() => { const g = ZekNovaGame, r = g.simulation.resources; for (const k of ['minerals','iron','biomass','energy','data','credits','water','timber','trust']) r[k] = 500; g.zeknovanAidCooldownUntil = 0; g.renderZeknovanAidCooldown?.(); });
      px.res = await page.evaluate(() => ({ ...ZekNovaGame.simulation.resources }));
      await page.mouse.click(px.x, px.y); await page.waitForTimeout(450);
      const after = await page.evaluate(({ type, before, cost, res }) => {
        const g = ZekNovaGame, m = g.buildings, rec = m.records[m.records.length - 1];
        if (m.records.length === before || rec.type !== type) return { placed: false, lastToast: document.querySelector('.toast:last-child, [class*=toast]')?.textContent?.slice(0, 160) };
        m.zkBuildingModels.sync();
        const group = m.group.children.find(c => c.userData.buildingId === rec.id);
        const spent = Object.fromEntries(Object.entries(cost).map(([k, v]) => [k, res[k] - g.simulation.resources[k]]));
        const lod = group?.getObjectByName('zk-building-lod');
        const proto = m.zkBuildingModels.prototype(type);
        let tris = 0; group?.traverse(o => { if (o.isMesh && o.visible) tris += (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3; });
        return { placed: true, id: rec.id, at: [rec.x, rec.z].map(v => +v.toFixed(1)), model: group?.userData.zkBuildingModel ?? null, state: group?.userData.zkState, biome: group?.userData.zkBiome,
          lodLevels: lod?.levels?.length ?? 0, colliders: proto?.colliders.length ?? 0, radius: proto?.radius, height: proto?.height,
          costMatches: Object.entries(cost).every(([k, v]) => Math.abs(spent[k] - v) < (k === 'credits' ? .5 : 1e-6)), cost, spent, overlapRejected: !m.isValidSite(type, rec.x + 1.2, rec.z + .4, g.terrain) };
      }, { type, before: px.before, cost: px.cost, res: px.res });
      Object.assign(row, { site, hover }, after);
      await page.evaluate(() => ZekNovaGame.buildings.select(null));
    } catch (e) { row.setupFailure = { error: String(e).slice(0, 160), button: await page.locator(`[data-build="${type}"]`).first().evaluate(b => ({ cls: b.className, aria: b.getAttribute('aria-disabled'), disabled: b.disabled, visible: !!b.offsetParent })).catch(() => null) }; }
  }
  out.collision = await page.evaluate(() => ZekNovaGame.buildings.zkBuildingModels.collisionBoxes.length);
  await page.screenshot({ path: outDir + `/colony-${rank}.png` });
  // walk into the first solid building
  await page.evaluate(() => { const g = ZekNovaGame; g.buildings.select(null); if (g.mode === 'command') g.toggleMode(); });
  await page.waitForTimeout(800);
  out.walkInto = await page.evaluate(async () => {
    const { buildingCollisionRadius } = await import('./src/world/Collision.js');
    const g = ZekNovaGame, m = g.buildings, api = m.zkBuildingModels, boxes = api.collisionBoxes, t = g.terrain, p = g.player.group.position;
    // a wall face whose midpoint lies outside the native circular footprint
    let pick = null;
    for (const rec of m.records) for (const box of boxes) {
      const cx = (box.min.x + box.max.x) / 2, cz = (box.min.z + box.max.z) / 2;
      if (Math.hypot(cx - rec.x, cz - rec.z) > 4) continue;
      for (const [nx, nz, fx, fz] of [[0, -1, cx, box.min.z], [0, 1, cx, box.max.z], [-1, 0, box.min.x, cz], [1, 0, box.max.x, cz]]) {
        const beyond = Math.hypot(fx - rec.x, fz - rec.z) - (buildingCollisionRadius(rec.type) + .34);
        if (beyond > .6 && (!pick || beyond > pick.beyond)) pick = { rec, box, nx, nz, fx, fz, cx, cz, beyond };
      }
    }
    if (!pick) return { error: 'no wall face beyond the native footprint' };
    async function push() {
      const sx = pick.fx + pick.nx * 2.2, sz = pick.fz + pick.nz * 2.2;
      p.set(sx, t.heightAt(sx, sz), sz); g.player.velocity.set(0, 0, 0);
      let deepest = -99;
      for (let i = 0; i < 150; i++) {
        g.player.setMoveTarget(p.clone().set(pick.cx, p.y, pick.cz));
        await new Promise(r => requestAnimationFrame(r));
        deepest = Math.max(deepest, -((p.x - pick.fx) * pick.nx + (p.z - pick.fz) * pick.nz));
      }
      g.player.setMoveTarget(null);
      return +deepest.toFixed(2); // metres past the wall face; negative = stopped outside it
    }
    const withCollision = await push();
    const saved = boxes.splice(0, boxes.length);
    const withoutCollision = await push();
    boxes.push(...saved);
    const cam = g.interiorCollision.clipCamera({ x: pick.fx + pick.nx * 3, y: pick.box.min.y + 1, z: pick.fz + pick.nz * 3 }, { x: pick.cx, y: pick.box.min.y + 1, z: pick.cz });
    return { mode: g.mode, type: pick.rec.type, faceBeyondNativeFootprint: +pick.beyond.toFixed(2), penetrationWithCollision: withCollision, penetrationWithoutCollision: withoutCollision, cameraClipFraction: +cam.toFixed(3), boxes: boxes.length };
  });
  // persistence
  const beforeSave = await page.evaluate(async () => { const g = ZekNovaGame; await g.save?.(); await new Promise(r => setTimeout(r, 1200)); return g.buildings.records.map(r => `${r.type}@${Number(r.x).toFixed(1)},${Number(r.z).toFixed(1)}`).sort(); });
  await page.reload();
  out.reloadStatus = await boot();
  const afterLoad = await page.evaluate(() => { const g = ZekNovaGame, m = g.buildings; m.zkBuildingModels.sync(); return { records: m.records.map(r => `${r.type}@${Number(r.x).toFixed(1)},${Number(r.z).toFixed(1)}`).sort(), upgraded: m.group.children.filter(c => c.userData.zkBuildingModel).length }; });
  const missing = beforeSave.filter(r => !afterLoad.records.includes(r));
  out.persistence = { saved: beforeSave.length, reloaded: afterLoad.records.length, missing, upgradedAfterReload: afterLoad.upgraded };
  await page.screenshot({ path: outDir + `/colony-${rank}-reloaded.png` });
} catch (e) { out.failure = String(e).slice(0, 500); }
finally { out.errors = errors.slice(0, 8); out.warnings = warnings.slice(0, 8); console.log(JSON.stringify(out)); await browser.close(); await server.close?.(); }
