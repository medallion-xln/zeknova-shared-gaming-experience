const repo = process.argv[2];
const { chromium } = await import(repo + '/node_modules/playwright/index.mjs');
const { authorityServer } = await import(repo + '/tests/helpers/authority-server.mjs');
const server = await authorityServer({ enabled: false });
const browser = await chromium.launch({ args: ['--use-angle=metal'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
const errors = []; page.on('pageerror', e => errors.push(e.message));
const out = { cases: [], sweep: [] };
try {
  await page.goto(server.base + '?game=zeknova&world=zeknova-verdant-reclamation&rev=5&qaRank=ensign');
  await page.waitForFunction(() => window.ZekNovaGame?.officerPresentation?.dimensions.bones >= 20 && !document.querySelector('#zeknova-startup-cover'), null, { timeout: 90000 });
  await page.waitForTimeout(1200);
  out.setup = await page.evaluate(async () => {
    const g = ZekNovaGame, t = g.terrain;
    const pool = g.enemies.filter(e => e.userData.health > 0 && !e.userData.isMissionBoss && !['burrower', 'juggernaut'].includes(e.userData.enemyType));
    if (!pool.length) return { error: 'no enemy' };
    g.__e = pool[0]; const native = g.updateEnemyUnit; g.updateEnemyUnit = function (e, d) { if (e === g.__e) return; return native.call(this, e, d); };
    g.processEnemySpawning = () => {}; g.reconciliationNonlethal = true;
    const cam = g.camera, h = cam.getWorldDirection(cam.position.clone()); h.y = 0; h.normalize(); g.__h = h;
    // a large, standing tree with open, gently sloped ground 9 m before and 9 m after it along the heading
    const tree = t.harvestableTrees.filter(tr => tr.visible && !tr.userData.falling && tr.userData.treeSize === 'large').find(tr => {
      for (let d = -9; d <= 9; d += 1.5) { const x = tr.position.x + h.x * d, z = tr.position.z + h.z * d; if (t.isWaterAt(x, z, .3) || Math.abs(t.heightAt(x, z) - tr.position.y) > 1.2 || Math.abs(x) > 80 || Math.abs(z) > 80) return false; if (Math.abs(d) > 1 && t.isObstacleAt(x, z, .5)) return false; }
      return true;
    });
    if (!tree) return { error: 'no suitable large tree' };
    g.__tree = tree;
    const p = g.player.group.position; p.set(tree.position.x - h.x * 9, t.heightAt(tree.position.x - h.x * 9, tree.position.z - h.z * 9), tree.position.z - h.z * 9); g.player.velocity.set(0, 0, 0);
    for (let i = 0; i < 30; i++) await new Promise(r => requestAnimationFrame(r));
    const { coverCylinder } = await import('./src/game/AimAssist.js');
    return { enemy: g.__e.userData.enemyType, trunk: coverCylinder(tree), heightScale: tree.userData.heightScale };
  });
  if (out.setup.error) throw new Error(out.setup.error);
  await page.mouse.move(640, 400); await page.mouse.down({ button: 'right' }); await page.waitForTimeout(300);
  for (let y = 400, i = 0; i < 40 && await page.evaluate(() => ZekNovaGame.officerAimDirection().y < -.05); i++) { y -= 6; await page.mouse.move(640, y); await page.waitForTimeout(30); }
  const place = (lateral, behind, up = 0) => page.evaluate(async ({ lateral, behind, up }) => {
    const g = ZekNovaGame, t = g.terrain, h = g.__h, tr = g.__tree.position, e = g.__e;
    g.enemies.splice(0, g.enemies.length, e); e.visible = true; e.userData.health = 400; e.userData.guardian = false; e.userData.hostile = true;
    const x = tr.x + h.x * behind - h.z * lateral, z = tr.z + h.z * behind + h.x * lateral;
    e.position.set(x, t.heightAt(x, z) + up, z);
    await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
    return { moved: +Math.hypot(e.position.x - x, e.position.z - z).toFixed(2) };
  }, { lateral, behind, up });
  const fire = () => page.evaluate(async () => {
    const g = ZekNovaGame, before = g.__e.userData.health; let hits = 0;
    const dmg = g.damageWeaponTarget; g.damageWeaponTarget = function (en, ...rest) { const r = dmg.call(this, en, ...rest); if (r && en === g.__e) hits++; return r; };
    g.lastShotAt = 0; g.pistolRechargeUntil = 0; g.weaponState.equipped = 'voidsting'; g.weaponState.ammo.voidsting.mag = 9;
    await new Promise(r => requestAnimationFrame(r));
    const reticle = document.querySelector('.officer-aim')?.classList.contains('locked'), pick = g.findHostileWeaponTarget(38) === g.__e;
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyZ', key: 'z', bubbles: true })); window.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyZ', key: 'z', bubbles: true }));
    await new Promise(r => setTimeout(r, 900)); g.damageWeaponTarget = dmg;
    return { reticle, picked: pick, hits };
  });
  async function measure(label, expect, lateral, behind, up) {
    const placed = await place(lateral, behind, up);
    if (placed.moved > .05) { out.cases.push({ label, setupFailure: 'enemy moved' }); return; }
    const r = await fire(); out.cases.push({ label, expect, ...r, pass: expect === 'hit' ? r.hits > 0 : r.hits === 0 && !r.reticle });
    await page.waitForTimeout(1300);
  }
  await measure('directly behind the trunk', 'block', 0, 7);
  await measure('stepped 2 m clear of the trunk', 'hit', 2, 7);
  // canopy: aim up as far as the camera allows, raise the target so the line clears the trunk top
  for (let y = 300, i = 0; i < 40; i++) { y -= 8; await page.mouse.move(640, y); await page.waitForTimeout(25); }
  const upInfo = await page.evaluate(() => ({ pitchDeg: +(Math.asin(ZekNovaGame.officerAimDirection().y) * 180 / Math.PI).toFixed(1), cam: ZekNovaGame.camera.position.y - ZekNovaGame.terrain.heightAt(ZekNovaGame.camera.position.x, ZekNovaGame.camera.position.z) }));
  const rise = Math.tan(upInfo.pitchDeg * Math.PI / 180) * 19 + upInfo.cam - 1.0; // put the chest on the reticle line ~19 m from the camera
  out.canopyGeometry = { ...upInfo, targetLiftM: +rise.toFixed(2), trunkTop: +(out.setup.trunk.top - (await page.evaluate(() => ZekNovaGame.__tree.position.y))).toFixed(2) };
  out.canopyDiag = await page.evaluate(async () => {
    const { segmentHitsCylinder, coverCylinder } = await import('./src/game/AimAssist.js');
    const g = ZekNovaGame, t = g.terrain, h = g.__h, tr = g.__tree.position, e = g.__e, trunk = coverCylinder(g.__tree), p = g.player.group.position;
    for (const d1 of [3, 4, 5, 6]) for (const behind of [10, 13, 16]) {
      p.set(tr.x - h.x * d1, t.heightAt(tr.x - h.x * d1, tr.z - h.z * d1), tr.z - h.z * d1); g.player.velocity.set(0, 0, 0);
      for (let i = 0; i < 20; i++) await new Promise(r => requestAnimationFrame(r));
      const cam = g.camera.position, dir = g.officerAimDirection(), ex = tr.x + h.x * behind, ez = tr.z + h.z * behind;
      const horiz = Math.hypot(ex - cam.x, ez - cam.z), flat = Math.hypot(dir.x, dir.z), chestY = cam.y + dir.y / flat * horiz;
      const m = g.officerMuzzle(), chest = { x: ex, y: chestY, z: ez };
      if (!segmentHitsCylinder(m, chest, trunk) && segmentHitsCylinder(m, chest, { ...trunk, top: 1e9 })) {
        g.__canopy = { behind, lift: chestY - 1 - t.heightAt(ex, ez) };
        return { d1, behind, liftM: +g.__canopy.lift.toFixed(2), lineOverTrunkTop: true };
      }
    }
    return { error: 'no over-the-trunk alignment within the camera pitch limit' };
  });
  if (!out.canopyDiag.error) { const c = await page.evaluate(() => ZekNovaGame.__canopy); await measure('airborne target over the trunk, through the canopy', 'hit', 0, c.behind, c.lift); }
  // restore the 9 m alignment, level again and sweep across the trunk shadow
  await page.evaluate(async () => { const g = ZekNovaGame, t = g.terrain, h = g.__h, tr = g.__tree.position, p = g.player.group.position; p.set(tr.x - h.x * 9, t.heightAt(tr.x - h.x * 9, tr.z - h.z * 9), tr.z - h.z * 9); g.player.velocity.set(0, 0, 0); for (let i = 0; i < 20; i++) await new Promise(r => requestAnimationFrame(r)); });
  for (let y = 0, i = 0; i < 80 && await page.evaluate(() => ZekNovaGame.officerAimDirection().y > -.02); i++) { y += 6; await page.mouse.move(640, Math.min(780, 0 + y)); await page.waitForTimeout(25); }
  for (const lateral of [-2, -1.5, -1, -.5, 0, .5, 1, 1.5, 2]) {
    const placed = await place(lateral, 7);
    const state = await page.evaluate(async () => { const g = ZekNovaGame; const seq = []; for (let i = 0; i < 20; i++) { await new Promise(r => requestAnimationFrame(r)); seq.push(document.querySelector('.officer-aim')?.classList.contains('locked') ? 1 : 0); } return seq; });
    out.sweep.push({ lateral, moved: placed.moved, lockedFrames: state.reduce((a, b) => a + b, 0), flicker: state.some((v, i) => i && v !== state[i - 1]) });
  }
  await page.mouse.up({ button: 'right' });
} catch (e) { out.failure = String(e).slice(0, 300); }
finally { out.errors = errors.slice(0, 5); console.log(JSON.stringify(out)); await browser.close(); await server.close?.(); }
