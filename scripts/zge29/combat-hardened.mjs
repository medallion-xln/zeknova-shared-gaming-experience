const repo = process.argv[2]; // ZGE-29 hardened copy of scripts/zge27-scc-probes/combat.mjs
const { chromium } = await import(repo + '/node_modules/playwright/index.mjs');
const { authorityServer } = await import(repo + '/tests/helpers/authority-server.mjs');
const server = await authorityServer({ enabled: false });
const browser = await chromium.launch({ args: ['--use-angle=metal'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
const errors = []; page.on('pageerror', e => errors.push(e.message));
const out = { measurements: [], setupFailures: [] };
try {
  await page.goto(server.base + '?game=zeknova&world=zeknova-verdant-reclamation&rev=5&qaRank=ensign');
  await page.waitForFunction(() => window.ZekNovaGame?.officerPresentation?.dimensions.bones >= 20 && !document.querySelector('#zeknova-startup-cover'), null, { timeout: 80000 });
  await page.evaluate(() => ZekNovaGame.buildings?.zkBuildingModels?.ready);
  await page.waitForTimeout(1200);
  // freeze AI for every enemy before any positioning; hide all but two hostiles
  const setup = await page.evaluate(() => {
    const g = ZekNovaGame;
    const usable = g.enemies.filter(e => e.userData.health > 0 && !e.userData.isMissionBoss && e.userData.enemyType !== 'burrower');
    const pool = [...usable.filter(e => e.userData.enemyType !== 'juggernaut'), ...usable.filter(e => e.userData.enemyType === 'juggernaut')];
    if (pool.length < 2) return { error: 'fewer than two usable enemies', count: pool.length };
    const native = g.updateEnemyUnit; g.updateEnemyUnit = function (e, d) { if (g.__qa?.has(e)) return; return native.call(this, e, d); };
    g.__qa = new Set(pool.slice(0, 2)); g.__pool = pool.slice(0, 2);
    for (const e of g.enemies) if (!g.__qa.has(e)) e.visible = false;
    g.enemies.splice(0, g.enemies.length, ...g.__pool);         // only the two QA enemies exist
    g.processEnemySpawning = () => {};                          // no new spawns during the run
    g.__log = [];
    const pick = g.findHostileWeaponTarget; g.findHostileWeaponTarget = function (range) { const t = pick.call(this, range); g.__log.push({ kind: 'pick', aim: !!g.officerAimDirection?.(), target: t ? g.__pool.indexOf(t) : null }); return t; };
    const dmg = g.damageWeaponTarget; g.damageWeaponTarget = function (e, amount, ...rest) { const r = dmg.call(this, e, amount, ...rest); g.__log.push({ kind: 'damage', target: g.__pool.indexOf(e), amount, applied: r }); return r; };
    g.player.health = 100; g.reconciliationNonlethal = true; // keep targets alive across shots
    return { types: g.__pool.map(e => e.userData.enemyType) };
  });
  if (setup.error) throw new Error(setup.error);
  out.enemies = setup.types;
  // move the officer to a verified flat, open lane along the current camera heading
  out.lane = await page.evaluate(async () => {
    const g = ZekNovaGame, t = g.terrain, p = g.player.group.position, cam = g.camera;
    const f = cam.getWorldDirection(cam.position.clone()); f.y = 0; f.normalize();
    let best = null;
    for (let x = -70; x <= 70; x += 4) for (let z = -70; z <= 70; z += 4) {
      const h0 = t.heightAt(x, z); if (t.isWaterAt(x, z, .5)) continue;
      let worst = 0, ok = true;
      for (let d = 2; d <= 34 && ok; d += 2) for (const a of [-.45, -.22, 0, .22, .45]) {
        const c = Math.cos(a), s2 = Math.sin(a), dx = f.x * c - f.z * s2, dz = f.x * s2 + f.z * c, x2 = x + dx * d, z2 = z + dz * d;
        if (Math.abs(x2) > 80 || Math.abs(z2) > 80 || t.isWaterAt(x2, z2, .3) || t.isObstacleAt(x2, z2, .8)) { ok = false; break; }
        worst = Math.max(worst, Math.abs(t.heightAt(x2, z2) - h0));
      }
      if (ok && (!best || worst < best.worst)) best = { x, z, worst };
    }
    if (!best) return { error: 'no flat lane' };
    p.set(best.x, t.heightAt(best.x, best.z), best.z); g.player.velocity.set(0, 0, 0);
    for (let i = 0; i < 30; i++) await new Promise(r => requestAnimationFrame(r));
    return { x: best.x, z: best.z, maxRelief: +best.worst.toFixed(2) };
  });
  await page.mouse.move(640, 400); await page.mouse.down({ button: 'right' }); await page.waitForTimeout(350);
  // level the aim with a real right-drag so targets 10-20 m out sit above the terrain
  for (let y = 400, i = 0; i < 40 && await page.evaluate(() => ZekNovaGame.officerAimDirection().y < -.05); i++) { y -= 6; await page.mouse.move(640, y); await page.waitForTimeout(30); }
  out.aimPitchDeg = await page.evaluate(() => +(Math.asin(-ZekNovaGame.officerAimDirection().y) * 180 / Math.PI).toFixed(2));
  // place enemy k on the reticle ray, offset by yaw degrees; verify it stays put
  const place = (spec) => page.evaluate(async ({ k, offset, depth, lift, peaceful, hidden }) => {
    const { Vector3 } = await import('./assets/vendor/three.module.min.js');
    const g = ZekNovaGame, e = g.__pool[k], other = g.__pool[1 - k];
    g.enemies.splice(0, g.enemies.length, ...g.__pool);
    if (hidden) other.visible = false;
    e.visible = true; e.userData.health = 400; e.userData.guardian = !!peaceful; e.userData.hostile = !peaceful;
    cancelAnimationFrame(g.__pin ?? 0);
    if (peaceful) { const pin = () => { e.userData.guardian = true; e.userData.hostile = false; g.__pin = requestAnimationFrame(pin); }; pin(); }
    const f = g.officerAimDirection().clone().applyAxisAngle(new Vector3(0, 1, 0), offset * Math.PI / 180);
    const p = g.camera.position.clone().addScaledVector(f, depth);
    e.position.set(p.x, Math.max(p.y - (lift ?? 1.0), g.terrain.heightAt(p.x, p.z)), p.z);
    const want = e.position.clone();
    await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
    const { aimGap } = await import('./src/game/AimAssist.js');
    const radius = Math.max(.55, Math.min(1.6, Number(e.userData.collisionRadius ?? .7)));
    const gap = aimGap(g.camera.position, g.officerAimDirection(), { x: e.position.x, z: e.position.z, bottom: e.position.y, top: e.position.y + 1.8, radius });
    return { moved: +e.position.distanceTo(want).toFixed(2), edgeGapDeg: gap ? +(gap.gap * 180 / Math.PI).toFixed(2) : null, type: e.userData.enemyType, terrainClear: +(p.y - (lift ?? 1) - g.terrain.heightAt(p.x, p.z)).toFixed(2) };
  }, spec);
  const fire = (weapon = 'voidsting') => page.evaluate(async weapon => {
    const g = ZekNovaGame, ids = g.__pool.map(e => e.userData.health); g.__log.length = 0;
    g.enemies.splice(0, g.enemies.length, ...g.__pool);
    g.lastShotAt = 0; g.pistolRechargeUntil = 0; g.weaponReloadUntil = 0; g.rifleCooldownUntil = 0; g.rifleBurstActiveUntil = 0;
    g.weaponState.equipped = weapon; g.weaponState.ammo.voidsting.mag = 9; g.weaponState.ammo.singularity.mag = 30;
    await new Promise(r => requestAnimationFrame(r));
    const reticle = document.querySelector('.officer-aim')?.classList.contains('locked');
    const flags = g.__pool.map(e => ({ guardian: !!e.userData.guardian, hostile: e.userData.hostile }));
    const crosshairError = (() => { const d = g.camera.getWorldDirection(g.camera.position.clone()), a = g.officerAimDirection(); return a ? +(Math.acos(Math.min(1, d.dot(a))) * 180 / Math.PI).toFixed(3) : null; })();
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyZ', key: 'z', bubbles: true }));
    window.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyZ', key: 'z', bubbles: true }));
    await new Promise(r => setTimeout(r, weapon === 'singularity' ? 1900 : 900));
    return { reticle, crosshairError, damage: g.__pool.map((e, i) => +(ids[i] - e.userData.health).toFixed(1)), hits: weapon === 'singularity' ? g.rifleBurstHits : undefined, log: g.__log.slice(0, 24), enemies: g.enemies.length, flags };
  }, weapon);
  // ZGE-29 D002: officerAimDirection() is null whenever right-drag aim was released (focus loss, modal,
  // pause, defeat). Record why, then re-acquire aim the way a player would instead of crashing the run.
  out.aimLosses = [];
  async function ensureAim(label) {
    const state = await page.evaluate(() => { const g = ZekNovaGame; return { aim: !!g.officerAimDirection(), paused: !!g.paused, mode: g.mode, health: g.player.health, modal: document.documentElement.hasAttribute('data-game-input-modal'), dialogs: [...document.querySelectorAll('.modal-layer:not(.hidden),[role=dialog]:not([hidden])')].filter(d => d.offsetParent).map(d => d.id || d.className).slice(0, 3), toasts: [...document.querySelectorAll('.toast')].slice(-2).map(t => t.textContent.trim().slice(0, 80)) }; });
    if (state.aim) return;
    out.aimLosses.push({ before: label, ...state });
    await page.mouse.up({ button: 'right' }).catch(() => {}); await page.mouse.move(640, 400); await page.mouse.down({ button: 'right' }); await page.waitForTimeout(250);
  }
  async function measure(label, spec, weapon, expect) {
    await ensureAim(label);
    let placed = null, attempts = 0, problem = null;
    for (; attempts < 4; attempts++) {
      placed = await place(spec);
      problem = placed.moved > .05 ? 'enemy moved after placement' : placed.terrainClear < -.4 ? 'requested position is inside terrain' : null;
      if (!problem) break;
      await page.waitForTimeout(150);
    }
    if (problem) { out.setupFailures.push({ label, reason: problem, attempts, ...placed }); await page.evaluate(k => { ZekNovaGame.__pool[k].visible = false; }, spec.k); return; }
    const r = await fire(weapon);
    const picks = r.log.filter(l => l.kind === 'pick'), hitsOn = r.log.filter(l => l.kind === 'damage' && l.applied); const hit = hitsOn.some(l => l.target === spec.k);
    out.measurements.push({ label, expect, attempts: attempts + 1, edgeGapDeg: placed.edgeGapDeg, type: placed.type, feetAboveTerrain: placed.terrainClear, reticle: r.reticle, hit, damage: r.damage, hits: r.hits, crosshairError: r.crosshairError, flagsAtFire: r.flags[spec.k], agree: r.reticle === hit, pass: expect === 'hit' ? hit : !hit, picks: [...new Set(picks.map(p => `${p.aim ? 'aim' : 'auto'}:${p.target}`))], damageEvents: hitsOn.length, onTarget: hitsOn.filter(l => l.target === spec.k).length, wrongTarget: hitsOn.filter(l => l.target !== spec.k).length, enemyCount: r.enemies });
    await page.evaluate(() => { const g = ZekNovaGame; cancelAnimationFrame(g.__pin ?? 0); });
    await page.waitForTimeout(1300); // let the 1.2 s lock lapse between cases
  }
  if (process.argv[3] !== 'peaceful') for (const offset of [0, 3, 6, 9, 13, 20]) await measure(`offset ${offset}° @14m`, { k: 0, offset, depth: 14, hidden: true }, 'voidsting', offset <= 9 ? 'hit' : 'miss');
  await measure('beyond voidsting range (48 m along the reticle)', { k: 0, offset: 0, depth: 48, hidden: true }, 'voidsting', 'miss');
  await measure('inside range (30 m along the reticle)', { k: 0, offset: 0, depth: 30, hidden: true }, 'voidsting', 'hit');
  await measure('peaceful creature on axis', { k: 0, offset: 0, depth: 16, hidden: true, peaceful: true }, 'voidsting', 'miss');
  // overlap: enemy 1 far on axis, enemy 0 near on axis -> near one takes the shot
  await place({ k: 1, offset: 0, depth: 26 });
  await measure('overlap: nearer of two on axis', { k: 0, offset: .4, depth: 12 }, 'voidsting', 'hit');
  out.overlapFarUntouched = out.measurements.at(-1)?.wrongTarget === 0;
  // occlusion: a Solar Grid between officer and enemy
  const wall = await page.evaluate(async () => {
    const g = ZekNovaGame, m = g.buildings, t = g.terrain, a = g.officerAimDirection(), p = g.player.group.position;
    const x = p.x + a.x * 7, z = p.z + a.z * 7;
    const rec = { id: 'qa-wall-' + Date.now(), type: 'power', x, y: t.heightAt(x, z), z, rotation: 0, level: 1 };
    m.addRecord(rec); m.zkBuildingModels.sync(); await new Promise(r => setTimeout(r, 300));
    return { boxes: m.zkBuildingModels.collisionBoxes.length };
  });
  await measure('occluded behind a Solar Grid', { k: 0, offset: 0, depth: 16, hidden: true, lift: .3 }, 'voidsting', 'miss');
  out.occlusionBoxes = wall.boxes;
  await page.evaluate(() => { const g = ZekNovaGame, m = g.buildings; const rec = m.records.find(r => String(r.id).startsWith('qa-wall')); m.records.splice(m.records.indexOf(rec), 1); m.group.remove(m.group.children.find(c => c.userData.buildingId === rec.id)); m.zkBuildingModels.sync(); });
  // rifle burst with real knockback (positions are pushed by damage; AI frozen)
  await measure('Singularity 10-round burst @10m, knockback on', { k: 0, offset: 2, depth: 10, hidden: true }, 'singularity', 'hit');
  // movement states
  for (const [label, keys, jump] of [['walking', ['w'], false], ['sprinting', ['Shift', 'w'], false], ['jumping', ['w'], true], ['strafing sprint', ['Shift', 'd'], false]]) {
    for (const k of keys) await page.keyboard.down(k);
    await page.waitForTimeout(500);
    if (jump) { await page.keyboard.press('Space'); await page.waitForTimeout(120); }
    await measure(`aiming while ${label}`, { k: 0, offset: 3, depth: 16, hidden: true }, 'voidsting', 'hit');
    for (const k of [...keys].reverse()) await page.keyboard.up(k);
    await page.waitForTimeout(400);
  }
  await page.keyboard.down('Shift'); await page.keyboard.down('w'); await page.waitForTimeout(450);
  out.sprintWhileAiming = await page.evaluate(() => ({ sprinting: ZekNovaGame.player.isSprinting, speed: +Math.hypot(ZekNovaGame.player.velocity.x, ZekNovaGame.player.velocity.z).toFixed(2) }));
  await measure('aiming while sprinting forward (9 m)', { k: 0, offset: 3, depth: 9, hidden: true }, 'voidsting', 'hit');
  await page.keyboard.up('w'); await page.keyboard.up('Shift'); await page.waitForTimeout(400);
  await measure('recovering after movement (stationary)', { k: 0, offset: 3, depth: 16, hidden: true }, 'voidsting', 'hit');
  await page.mouse.up({ button: 'right' });
} catch (e) { out.failure = String(e).slice(0, 400); }
finally { out.errors = errors.slice(0, 5); console.log(JSON.stringify(out)); await browser.close(); await server.close?.(); }
