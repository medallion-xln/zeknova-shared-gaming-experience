// ZGE-27.1 per-world construction certification through the native build dock.
// usage: node worlds.mjs <repo> campaign <forest|desert|highlands|arctic|wetlands>
//        node worlds.mjs <repo> survey   (all six survey destinations, one session)
const [repo, mode, worldArg] = process.argv.slice(2);
const { chromium } = await import(repo + '/node_modules/playwright/index.mjs');
const { authorityServer } = await import(repo + '/tests/helpers/authority-server.mjs');
const server = await authorityServer({ enabled: false });
const browser = await chromium.launch({ args: ['--use-angle=metal'] });
const context = await browser.newContext({ viewport: { width: 1400, height: 900 }, serviceWorkers: 'block' });
const tag = `${mode}-${worldArg ?? 'all'}-${Date.now() % 100000}`;
if (mode === 'campaign') await context.request.post(server.base + 'api/session.php', { data: { displayName: 'ZGE271 ' + tag, email: `zge271-${tag}@example.invalid`, teamName: 'ZGE271 ' + tag, teamCode: 'Z271-' + tag.toUpperCase() } });
const page = await context.newPage();
const errors = []; page.on('pageerror', e => errors.push(e.message));
const CENTRES = { forest: -72, desert: -36, highlands: 0, arctic: 36, wetlands: 72 };
const TYPES = ['power', 'water', 'communications', 'defense', 'habitat', 'zek_clinic'];
const out = { mode, worlds: {} };
const url = mode === 'campaign' ? server.base + '?game=zeknova&qaRank=captain' : server.base + '?game=zeknova&world=zeknova-verdant-reclamation&rev=5&qaRank=captain';
async function boot() {
  if (mode === 'campaign') await page.getByRole('button', { name: 'LAUNCH ZEKNOVA', exact: true }).click({ timeout: 40000 }).catch(() => {});
  await page.waitForFunction(() => window.ZekNovaGame?.buildings?.zkBuildingModels && !document.querySelector('#zeknova-startup-cover'), null, { timeout: 120000 });
  await page.evaluate(() => ZekNovaGame.buildings.zkBuildingModels.ready);
}
async function command(on) { await page.evaluate(on => { const g = ZekNovaGame; g.buildings.select(null); if ((g.mode === 'command') !== on) g.toggleMode(); }, on); await page.waitForTimeout(500); }
async function answerDiplomacy(w) {
  const modal = page.locator('#diplomacy-modal');
  if (await modal.count() && await modal.isVisible().catch(() => false)) {
    await page.locator('#diplomacy-modal button').filter({ hasText: /Negotiate a Safe Zone/i }).first().click({ timeout: 5000 }).catch(() => {});
    await page.waitForTimeout(600);
    (w.diplomacyAnswered ??= 0); w.diplomacyAnswered++;
    await page.evaluate(() => { const g = ZekNovaGame; if (g.mode !== 'command') g.toggleMode(); });
    await page.waitForTimeout(300);
  }
}
async function placeType(type, row) {
  await page.evaluate(() => { const g = ZekNovaGame, r = g.simulation.resources; for (const k of ['minerals','iron','biomass','energy','data','credits','water','timber','trust']) r[k] = 500; g.zeknovanAidCooldownUntil = 0; g.renderZeknovanAidCooldown?.(); });
  const tab = page.locator(`[data-build-filter="${type.startsWith('zek_') ? 'zeknovan' : 'colony'}"]`).first();
  if (await tab.count()) await tab.click({ force: true }).catch(() => {});
  const button = page.locator(`[data-build="${type}"]`).first();
  if (await button.getAttribute('aria-disabled') === 'true') return row.setup = 'build button disabled (cooldown or rank)';
  await button.click({ timeout: 8000 }).catch(() => {});
  if (await page.evaluate(t => ZekNovaGame.buildings.selectedType !== t, type)) await button.click({ timeout: 8000 }).catch(() => {});
  if (await page.evaluate(t => ZekNovaGame.buildings.selectedType !== t, type)) {
    // close any modal that captured the click (e.g. first-contact dialog), then retry once
    const dialog = await page.evaluate(() => [...document.querySelectorAll('[role=dialog]:not([hidden]),dialog[open],.modal:not(.hidden)')].filter(d => d.offsetParent).map(d => d.textContent.trim().slice(0, 90)));
    row.dialogSeen = dialog;
    await page.keyboard.press('Escape').catch(() => {}); await page.waitForTimeout(250);
    await page.evaluate(() => { const g = ZekNovaGame; if (g.paused) g.togglePause?.(); if (g.mode !== 'command') g.toggleMode(); });
    await page.waitForTimeout(300);
    if (await tab.count()) await tab.click({ force: true }).catch(() => {});
    await button.click({ timeout: 8000 }).catch(() => {});
  }
  if (await page.evaluate(t => ZekNovaGame.buildings.selectedType !== t, type)) return row.setup = 'menu did not select';
  const candidates = await page.evaluate(type => {
    const g = ZekNovaGame, m = g.buildings, t = g.terrain, c = g.__centre, list = [];
    const ok = (x, z) => { if (list.length < 30 && !t.protectedTerritoryAt(x, z) && m.isValidSite(type, x, z, t)) list.push({ x, z, y: m.siteHeight(type, x, z, t) }); };
    for (let ring = 0; ring <= 16; ring += 2) for (let k = 0; k < Math.max(1, ring * 2); k++) ok(c.x + Math.cos(k / Math.max(1, ring * 2) * 6.283) * ring, c.z + Math.sin(k / Math.max(1, ring * 2) * 6.283) * ring);
    for (const grid of m.records.filter(r => r.type === 'power' && Math.hypot(r.x - c.x, r.z - c.z) < 18)) for (let ring = 6; ring <= 27; ring += 3) for (let k = 0; k < 16; k++) ok(grid.x + Math.cos(k / 16 * 6.283) * ring, grid.z + Math.sin(k / 16 * 6.283) * ring);
    return list;
  }, type);
  if (!candidates.length) return row.setup = 'no valid site in this world (native placement rules)';
  const misses = [];
  for (const site of candidates) {
    const px = await page.evaluate(site => {
      const g = ZekNovaGame, cam = g.camera;
      if (g.controls?.target) { const dx = site.x - g.controls.target.x, dz = site.z - g.controls.target.z; g.controls.target.x += dx; g.controls.target.z += dz; cam.position.x += dx; cam.position.z += dz; g.controls.update?.(); }
      cam.updateMatrixWorld(); const v = cam.position.clone(); v.set(site.x, site.y, site.z).project(cam); const r = g.renderer.domElement.getBoundingClientRect();
      return { x: r.left + (v.x + 1) / 2 * r.width, y: r.top + (1 - v.y) / 2 * r.height };
    }, site);
    await page.mouse.move(px.x, px.y); await page.waitForTimeout(110);
    const hover = await page.evaluate(site => { const g = ZekNovaGame, pv = g.buildings.preview.children[0]; return { d: Math.hypot(g.pointerWorld.x - site.x, g.pointerWorld.z - site.z), holo: pv?.userData?.zkMaterials?.[0]?.color?.getHexString?.() }; }, site);
    if (hover.d > .8 || hover.holo !== '68f4c1') { if (misses.length < 3) misses.push({ d: +hover.d.toFixed(2), holo: hover.holo ?? null, atCursor: await page.evaluate(({ x, y }) => { const el = document.elementFromPoint(x, y); let n = el, chain = []; for (let i = 0; n && i < 4; i++, n = n.parentElement) chain.push((n.id ? '#' + n.id : '') + (n.className && typeof n.className === 'string' ? '.' + n.className.split(' ').slice(0, 2).join('.') : '') || n.tagName); return { chain, text: el?.textContent?.trim().replace(/\s+/g, ' ').slice(0, 120) }; }, px), paused: await page.evaluate(() => !!ZekNovaGame.paused), mode: await page.evaluate(() => ZekNovaGame.mode), selected: await page.evaluate(() => ZekNovaGame.buildings.selectedType) }); continue; }
    const before = await page.evaluate(() => ({ n: ZekNovaGame.buildings.records.length, minerals: ZekNovaGame.simulation.resources.minerals, iron: ZekNovaGame.simulation.resources.iron, cost: ZekNovaGame.buildings.effectiveCost(ZekNovaGame.buildings.selectedType) }));
    await page.mouse.click(px.x, px.y); await page.waitForTimeout(500);
    const after = await page.evaluate(({ type, before }) => {
      const g = ZekNovaGame, m = g.buildings, t = g.terrain, rec = m.records.at(-1);
      if (m.records.length === before.n || rec.type !== type) return { placed: false };
      m.zkBuildingModels.sync();
      const grp = m.group.children.find(c => c.userData.buildingId === rec.id), proto = m.zkBuildingModels.prototype(type);
      // terrain under the foundation ring
      const r = Math.min(proto.radius, 3.9) * .92; let lo = 1e9, hi = -1e9;
      for (let k = 0; k < 16; k++) { const h = t.heightAt(rec.x + Math.cos(k / 16 * 6.283) * r, rec.z + Math.sin(k / 16 * 6.283) * r); lo = Math.min(lo, h); hi = Math.max(hi, h); }
      const padBottom = rec.y - .12, padTop = rec.y + .33;
      // UI-level re-click on the same spot must be rejected (overlap)
      return { placed: true, id: rec.id, model: grp?.userData.zkBuildingModel, lod: grp?.getObjectByName('zk-building-lod')?.levels?.length ?? 0, biome: grp?.userData.zkBiome,
        mineralsExact: before.minerals - g.simulation.resources.minerals === (before.cost.minerals ?? 0), ironExact: before.iron - g.simulation.resources.iron === (before.cost.iron ?? 0),
        terrain: { floatGapM: +Math.max(0, padBottom - lo).toFixed(2), skirtExtensionM: grp?.userData.zkSkirtExtension ?? 0, skirtCovers: padBottom - lo <= 2.4 + (grp?.userData.zkSkirtExtension ?? 0), buriedPadM: +Math.max(0, hi - padTop).toFixed(2) },
        at: [rec.x, rec.z].map(v => +v.toFixed(1)) };
    }, { type, before });
    if (!after.placed) continue;
    Object.assign(row, after);
    // rejection: click the same spot again through the UI
    await placeAgainRejected(type, px, row);
    return;
  }
  row.setup = 'cursor could not reach a valid candidate'; row.misses = misses;
}
async function placeAgainRejected(type, px, row) {
  const button = page.locator(`[data-build="${type}"]`).first();
  await page.evaluate(() => { const r = ZekNovaGame.simulation.resources; for (const k of ['minerals','iron','biomass','energy','data','credits']) r[k] = 500; ZekNovaGame.zeknovanAidCooldownUntil = 0; });
  if (await page.evaluate(t => ZekNovaGame.buildings.selectedType !== t, type)) await button.click({ timeout: 4000 }).catch(() => {});
  const n = await page.evaluate(() => ZekNovaGame.buildings.records.length);
  await page.mouse.move(px.x, px.y); await page.waitForTimeout(120);
  const holo = await page.evaluate(() => ZekNovaGame.buildings.preview.children[0]?.userData?.zkMaterials?.[0]?.color?.getHexString?.());
  await page.mouse.click(px.x, px.y); await page.waitForTimeout(350);
  row.reclickRejected = (await page.evaluate(() => ZekNovaGame.buildings.records.length)) === n;
  row.reclickHologram = holo;
  await page.evaluate(() => ZekNovaGame.buildings.select(null));
}
async function collision(row) {
  return page.evaluate(async () => {
    const { buildingCollisionRadius } = await import('./src/world/Collision.js');
    const g = ZekNovaGame, m = g.buildings, t = g.terrain, p = g.player.group.position, boxes = m.zkBuildingModels.collisionBoxes;
    const rec = m.records.filter(r => !['bridge', 'boat'].includes(r.type)).sort((a, b) => buildingCollisionRadius(b.type) - buildingCollisionRadius(a.type))[0];
    if (!rec) return { error: 'nothing placed' };
    const a = Math.random() * 6.283, sx = rec.x + Math.cos(a) * 7, sz = rec.z + Math.sin(a) * 7;
    p.set(sx, t.heightAt(sx, sz), sz); g.player.velocity.set(0, 0, 0);
    let closest = 99, insideWall = false;
    for (let i = 0; i < 160; i++) {
      g.player.setMoveTarget(p.clone().set(rec.x, p.y, rec.z)); await new Promise(r => requestAnimationFrame(r));
      closest = Math.min(closest, Math.hypot(p.x - rec.x, p.z - rec.z));
      insideWall ||= boxes.some(b => p.x > b.min.x + .02 && p.x < b.max.x - .02 && p.z > b.min.z + .02 && p.z < b.max.z - .02 && p.y + 1 > b.min.y && p.y < b.max.y);
    }
    g.player.setMoveTarget(null);
    return { type: rec.type, closestApproachM: +closest.toFixed(2), nativeFootprintM: +(buildingCollisionRadius(rec.type) + .34).toFixed(2), enteredWall: insideWall, blocked: closest >= buildingCollisionRadius(rec.type) + .3 && !insideWall };
  });
}
try {
  await page.goto(url); await boot();
  const worlds = mode === 'campaign' ? [worldArg] : (worldArg ? worldArg.split(',') : ['forest', 'desert', 'highlands', 'arctic', 'wetlands', 'settlement']);
  for (const world of worlds) {
    const w = out.worlds[world] = { types: {} };
    if (mode === 'campaign') await page.evaluate(x => { const g = ZekNovaGame, t = g.terrain; let best = null; for (let z = -60; z <= 60; z += 6) for (let dx = -12; dx <= 12; dx += 6) { const xx = x + dx; if (t.isWaterAt(xx, z, 1) || !t.isBuildable(xx, z)) continue; let n = 0; for (let k = 0; k < 12; k++) n += t.isBuildable(xx + Math.cos(k) * 9, z + Math.sin(k) * 9) ? 1 : 0; if (!best || n > best.n) best = { x: xx, z, n }; } g.__centre = best ?? { x, z: 0 }; g.player.group.position.set(g.__centre.x, t.heightAt(g.__centre.x, g.__centre.z), g.__centre.z); }, CENTRES[world]);
    else {
      await page.evaluate(() => { const g = ZekNovaGame; g.buildings.select(null); if (g.mode === 'command') g.toggleMode(); });
      await page.getByRole('combobox', { name: 'World survey' }).selectOption('visit/' + world); await page.waitForTimeout(2500);
      // a discovery or encounter dialog can pause the world on arrival; dismiss it like a player would
      w.arrival = await page.evaluate(() => ({ paused: !!ZekNovaGame.paused, dialogs: [...document.querySelectorAll('[role=dialog],dialog[open]')].filter(d => d.offsetParent).map(d => d.textContent.trim().replace(/\s+/g, ' ').slice(0, 100)) }));
      await answerDiplomacy(w);
      for (let i = 0; i < 3 && await page.evaluate(() => ZekNovaGame.paused) && !(await page.locator('#diplomacy-modal').isVisible().catch(() => false)); i++) {
        const close = page.locator('[role=dialog] button, dialog[open] button').filter({ hasText: /continue|close|resume|dismiss|ok|×/i }).first();
        if (await close.count()) await close.click({ force: true }).catch(() => {}); else await page.keyboard.press('Escape');
        await page.waitForTimeout(300);
      }

      w.arrival.resumed = !(await page.evaluate(() => ZekNovaGame.paused));
      await page.evaluate(() => { const p = ZekNovaGame.player.group.position; ZekNovaGame.__centre = { x: p.x, z: p.z }; });
    }
    await page.evaluate(() => { for (const e of ZekNovaGame.enemies) e.visible = false; ZekNovaGame.player.health = 100; });
    w.centre = await page.evaluate(() => ZekNovaGame.__centre);
    await command(true);
    for (const type of TYPES) { const row = w.types[type] = {}; try { await answerDiplomacy(w); await placeType(type, row); } catch (e) { row.setup = String(e).slice(0, 120); } }
    await command(false);
    w.collision = await collision();
  }
  if (mode === 'campaign') {
    const before = await page.evaluate(async () => { await ZekNovaGame.save(); await new Promise(r => setTimeout(r, 1200)); return ZekNovaGame.buildings.records.map(r => `${r.type}@${(+r.x).toFixed(1)},${(+r.z).toFixed(1)}`).sort(); });
    await page.reload(); await boot(); await page.waitForTimeout(600);
    const after = await page.evaluate(() => { const m = ZekNovaGame.buildings; m.zkBuildingModels.sync(); return { recs: m.records.map(r => `${r.type}@${(+r.x).toFixed(1)},${(+r.z).toFixed(1)}`).sort(), upgraded: m.group.children.filter(c => c.userData.zkBuildingModel === 'zge27-2').length }; });
    out.persistence = { saved: before.length, reloaded: after.recs.length, missing: before.filter(r => !after.recs.includes(r)), upgradedAfterReload: after.upgraded };
    await command(true); await page.screenshot({ path: `/tmp/zge271/world-${worldArg}.png` });
  } else { out.persistence = 'not applicable: published-world play does not persist saves (by design)'; await page.screenshot({ path: '/tmp/zge271/world-survey-last.png' }); }
} catch (e) { out.failure = String(e).slice(0, 300); }
finally { out.errors = errors.slice(0, 6); console.log(JSON.stringify(out)); await browser.close(); await server.close?.(); }
