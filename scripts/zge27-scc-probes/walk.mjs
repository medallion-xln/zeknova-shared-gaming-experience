const repo = process.argv[2];
const { chromium } = await import(repo + '/node_modules/playwright/index.mjs');
const { authorityServer } = await import(repo + '/tests/helpers/authority-server.mjs');
const server = await authorityServer({ enabled: false });
const browser = await chromium.launch({ args: ['--use-angle=metal'] });
const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, serviceWorkers: 'block' });
await context.request.post(server.base + 'api/session.php', { data: { displayName: 'ZGE27 Walk', email: 'zge27-walk@example.invalid', teamName: 'ZGE27 Walk', teamCode: 'ZGE27-WALK' } });
const page = await context.newPage();
try {
  await page.goto(server.base + '?game=zeknova&qaRank=ensign');
  await page.getByRole('button', { name: 'LAUNCH ZEKNOVA', exact: true }).click({ timeout: 40000 }).catch(() => {});
  await page.waitForFunction(() => window.ZekNovaGame?.buildings?.zkBuildingModels && !document.querySelector('#zeknova-startup-cover'), null, { timeout: 120000 });
  await page.evaluate(() => ZekNovaGame.buildings.zkBuildingModels.ready);
  const result = await page.evaluate(async () => {
    const { buildingCollisionRadius } = await import('./src/world/Collision.js');
    const g = ZekNovaGame, m = g.buildings, t = g.terrain, p = g.player.group.position, api = m.zkBuildingModels;
    for (const e of g.enemies) e.visible = false; g.enemies.length = 0;
    const r = g.simulation.resources;
    const placeNear = (type, cx, cz, min = 6, max = 26) => { r.minerals = r.iron = r.biomass = r.energy = r.data = r.credits = 500; m.select(type); for (let ring = min; ring <= max; ring += 2) for (let k = 0; k < 24; k++) { const x = cx + Math.cos(k / 24 * 6.283) * ring, z = cz + Math.sin(k / 24 * 6.283) * ring; if (m.isValidSite(type, x, z, t)) { const rec = m.place({ x, y: 0, z }, r, t); m.select(null); return rec; } } m.select(null); return null; };
    const power = placeNear('power', p.x, p.z, 8, 40);
    const water = power && placeNear('water', power.x, power.z);
    const comms = power && placeNear('communications', power.x, power.z);
    let hospital = null, pick = null, tries = 0;
    const findFace = h => { let best = null; api.sync(); for (const box of api.collisionBoxes) { const cx = (box.min.x + box.max.x) / 2, cz = (box.min.z + box.max.z) / 2; if (Math.hypot(cx - h.x, cz - h.z) > 3) continue; for (const [nx, nz, fx, fz] of [[0, -1, cx, box.min.z], [0, 1, cx, box.max.z], [-1, 0, box.min.x, cz], [1, 0, box.max.x, cz]]) { const beyond = Math.hypot(fx - h.x, fz - h.z) - (buildingCollisionRadius('hospital') + .34); if (beyond > .3 && (!best || beyond > best.beyond)) best = { box, nx, nz, fx, fz, cx, cz, beyond }; } } return best; };
    while (!pick && tries++ < 4 && power) { hospital = placeNear('hospital', power.x, power.z, 8, 28); if (!hospital) break; await new Promise(r => setTimeout(r, 250)); pick = findFace(hospital); }
    if (!hospital) return { error: 'could not build utility chain for hospital', power: !!power, water: !!water, comms: !!comms, req: m.lastConnectionRequirement };
    const boxes = api.collisionBoxes;
    if (!pick) return { error: 'no hospital wall face beyond the native footprint', tries };
    async function push() {
      const sx = pick.fx + pick.nx * 2.2, sz = pick.fz + pick.nz * 2.2;
      p.set(sx, t.heightAt(sx, sz), sz); g.player.velocity.set(0, 0, 0);
      let deepest = -99;
      for (let i = 0; i < 150; i++) { g.player.setMoveTarget(p.clone().set(pick.cx, p.y, pick.cz)); await new Promise(r => requestAnimationFrame(r)); deepest = Math.max(deepest, -((p.x - pick.fx) * pick.nx + (p.z - pick.fz) * pick.nz)); }
      g.player.setMoveTarget(null);
      return +deepest.toFixed(2);
    }
    const sx = pick.fx + pick.nx * 1.0, sz = pick.fz + pick.nz * 1.0, fy = t.heightAt(pick.fx, pick.fz);
    const from = { x: sx, y: fy, z: sz }, to = { x: pick.fx - pick.nx * .5, y: fy, z: pick.fz - pick.nz * .5 };
    const direct = { composite: g.interiorCollision.clipOfficer(from, to), isComposite: Object.getOwnPropertyDescriptor(g, 'interiorCollision')?.get ? 'accessor' : 'plain', box: { min: pick.box.min, max: pick.box.max }, feetY: +fy.toFixed(2), playerY: +p.y.toFixed(2), recordY: +hospital.y.toFixed(2), heightAtCentre: +t.heightAt(hospital.x, hospital.z).toFixed(2), walkAtFace: +t.walkHeightAt(pick.fx, pick.fz, false).toFixed(2), heightAtFace: +t.heightAt(pick.fx, pick.fz).toFixed(2), centre: [hospital.x, hospital.z].map(v => +v.toFixed(1)), face: [pick.fx, pick.fz].map(v => +v.toFixed(1)) };
    const withCollision = await push();
    const saved = boxes.splice(0, boxes.length);
    const withoutCollision = await push();
    boxes.push(...saved);
    return { tries, direct, type: 'hospital', faceBeyondNativeFootprint: +pick.beyond.toFixed(2), penetrationWithCollision: withCollision, penetrationWithoutCollision: withoutCollision, note: 'penetration = metres past the wall face; negative means the officer stopped outside the wall' };
  });
  console.log(JSON.stringify(result, null, 1));
} finally { await browser.close(); await server.close?.(); }
