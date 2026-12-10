// ZGE-29 leak probe: repeat one equivalent workload in blocks and measure retained state after a forced GC.
// usage: node scripts/zge29/leak-probe.mjs <outFile> <workload> [blocks=6] [cyclesPerBlock=6] [renderer=default|webgl]
// workloads: idle, select, travel, combat, death, sprint, place, enemies, mixed
// Repairs over the ZGE-27.1 soak probe (D002): aim is taken from the camera when the officer is not aiming
// (officerAimDirection() is null by design), no building is removed behind the manager's back, steps never
// spin without awaiting, and every respawn timeout records the game state that blocked it.
import { writeFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { authorityServer } from '../../tests/helpers/authority-server.mjs';

const [outFile, workload = 'idle', blocksArg = '6', cyclesArg = '6', renderer = 'default'] = process.argv.slice(2);
const BLOCKS = +blocksArg, CYCLES = +cyclesArg;
const flag = renderer === 'webgl' ? '&webgl=1' : renderer === 'webgpu' ? '&webgpu=1' : '';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const out = { workload, renderer, blocks: [], failures: [], pageErrors: [], startedAt: new Date().toISOString() };
const save = () => writeFileSync(outFile, JSON.stringify(out, null, 1));
const server = await authorityServer({ enabled: false });
const browser = await chromium.launch({ args: ['--use-angle=metal', '--enable-unsafe-webgpu', '--enable-precise-memory-info'] });
try {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, serviceWorkers: 'block' });
  // A/B control: ZGE29_ORIGINALS=a,b serves the pre-ZGE-29 backups for those repo files (no working-tree revert).
  for (const rel of (process.env.ZGE29_ORIGINALS ?? '').split(',').filter(Boolean)) {
    const { readFileSync } = await import('node:fs');
    const body = readFileSync(new URL('../../artifacts/zge29/phase0/originals/' + rel, import.meta.url), 'utf8');
    await context.route('**/' + rel + '*', route => route.fulfill({ status: 200, contentType: 'text/javascript', body }));
    (out.originals ??= []).push(rel);
  }
  const page = await context.newPage();
  page.on('pageerror', e => out.pageErrors.push(String(e.message).slice(0, 300)));
  const cdp = await context.newCDPSession(page);
  await cdp.send('Performance.enable');
  await page.goto(server.base + `?game=zeknova&world=zeknova-verdant-reclamation&rev=5&qaRank=captain${flag}`);
  await page.waitForFunction(() => window.ZekNovaGame?.officerPresentation?.dimensions?.bones >= 20 && !document.querySelector('#zeknova-startup-cover'), null, { timeout: 120000 });
  await sleep(1500);
  out.backend = await page.evaluate(() => { const r = ZekNovaGame.renderer; return r.backend?.isWebGPUBackend ? 'webgpu' : 'webgl'; });
  await page.evaluate(async () => { const g = ZekNovaGame; g.diplomacyShown = true; clearTimeout(g.diplomacyTimer); const m = document.getElementById('diplomacy-modal'); m?.classList.add('hidden');
    window.__long = []; try { new PerformanceObserver(l => { for (const e of l.getEntries()) window.__long.push(Math.round(e.duration)); }).observe({ entryTypes: ['longtask'] }); } catch {}
    window.__frames = []; let last = performance.now(); const tick = now => { window.__frames.push(now - last); last = now; requestAnimationFrame(tick); }; requestAnimationFrame(tick);
    window.__vendor = await import('./assets/vendor/three.module.min.js'); });

  // ---------- measurement
  const protoIds = {};
  async function resolveProtos() {
    const families = { object3d: 'ZekNovaGame.scene', geometry: 'ZekNovaGame.player.group.getObjectByProperty("isMesh",true).geometry', material: '[ZekNovaGame.player.group.getObjectByProperty("isMesh",true).material].flat()[0]', texture: 'null' };
    const code = expr => `(()=>{let o=${expr};if(!o)return null;let p=Object.getPrototypeOf(o);while(p&&Object.getPrototypeOf(Object.getPrototypeOf(p))&&Object.getPrototypeOf(Object.getPrototypeOf(p))!==Object.prototype)p=Object.getPrototypeOf(p);return p;})()`;
    for (const [k, expr] of Object.entries(families)) { const r = await cdp.send('Runtime.evaluate', { expression: code(expr) }); if (r.result.objectId) protoIds['bundle.' + k] = r.result.objectId; }
    for (const k of ['Object3D', 'BufferGeometry', 'Material', 'Texture', 'AnimationMixer', 'AnimationAction']) { const r = await cdp.send('Runtime.evaluate', { expression: `window.__vendor.${k}?.prototype` }); if (r.result.objectId) protoIds['vendor.' + k] = r.result.objectId; }
    for (const k of ['EventTarget', 'HTMLElement', 'AudioNode', 'AbortController', 'Promise']) { const r = await cdp.send('Runtime.evaluate', { expression: `${k}.prototype` }); if (r.result.objectId) protoIds['dom.' + k] = r.result.objectId; }
  }
  async function countInstances() {
    const counts = {};
    for (const [k, id] of Object.entries(protoIds)) {
      try { const q = await cdp.send('Runtime.queryObjects', { prototypeObjectId: id, objectGroup: 'zge29' }); const n = await cdp.send('Runtime.callFunctionOn', { objectId: q.objects.objectId, functionDeclaration: 'function(){return this.length}', returnByValue: true }); counts[k] = n.result.value; } catch (e) { counts[k] = 'err'; }
    }
    await cdp.send('Runtime.releaseObjectGroup', { objectGroup: 'zge29' });
    return counts;
  }
  async function measure(tag) {
    // Read frame and long-task samples BEFORE the forced GCs so collector pauses never count as gameplay stalls.
    const timing = await page.evaluate(() => { const f = window.__frames.splice(0).slice(3).sort((a, b) => a - b), q = p => f.length ? +f[Math.min(f.length - 1, Math.floor(f.length * p))].toFixed(1) : null; const long = window.__long.splice(0);
      return { frames: f.length, p50: q(.5), p95: q(.95), p99: q(.99), max: q(1), longTasks: long.length, longMax: long.length ? Math.max(...long) : 0, long100: long.filter(d => d > 100).length, frames100: f.filter(v => v > 100).length, frames250: f.filter(v => v >= 250).length }; });
    await page.evaluate(() => new Promise(r => setTimeout(r, 300)));
    for (let i = 0; i < 3; i++) await cdp.send('HeapProfiler.collectGarbage');
    const heap = await cdp.send('Runtime.getHeapUsage');
    const metrics = Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map(m => [m.name, m.value]));
    const inst = await countInstances();
    const pageState = await page.evaluate(() => {
      const g = ZekNovaGame; let nodes = 0; g.scene.traverse(() => nodes++);
      window.__frames.length = 0; window.__long.length = 0; // discard samples that include the forced GCs
      // growing-container scan (depth 2) over the game object
      const sizes = {}, seen = new WeakSet();
      const sizeOf = v => Array.isArray(v) ? v.length : v instanceof Map || v instanceof Set ? v.size : null;
      const scan = (obj, path, depth) => {
        if (!obj || typeof obj !== 'object' || seen.has(obj) || obj instanceof Node || obj.isObject3D || obj.isMaterial || obj.isBufferGeometry || obj.isTexture) return; seen.add(obj);
        let keys; try { keys = Object.keys(obj); } catch { return; }
        for (const k of keys) { let v; try { v = obj[k]; } catch { continue; } const s = sizeOf(v); if (s !== null) sizes[path + '.' + k] = s; else if (v && typeof v === 'object' && !ArrayBuffer.isView(v) && v.constructor === Object && depth === 0) sizes[path + '.' + k + '{}'] = Object.keys(v).length; if (depth < 2 && v && typeof v === 'object' && s === null) scan(v, path + '.' + k, depth + 1); }
      };
      scan(g, 'g', 0);
      const mem = g.renderer.info?.memory ?? {};
      return { sceneNodes: nodes, sceneChildren: g.scene.children.length, enemies: g.enemies.length, buildings: g.buildings.records.length, geometries: mem.geometries ?? null, textures: mem.textures ?? null,
        sizes, health: g.player.health, paused: !!g.paused };
    });
    const { sizes, ...rest } = pageState;
    const block = { tag, t: Math.round((Date.now() - t0) / 1000), heapMB: +(heap.usedSize / 1048576).toFixed(2), nodes: metrics.Nodes, listeners: metrics.JSEventListeners, documents: metrics.Documents, ...timing, ...rest, inst, sizes };
    out.blocks.push(block); save();
    console.log(tag, block.heapMB, 'MB', JSON.stringify(inst), 'nodes', block.nodes, 'listeners', block.listeners, 'scene', block.sceneNodes, 'geo', block.geometries, 'long', block.longTasks, block.longMax);
  }

  // ---------- workloads
  const ensureExplore = () => page.evaluate(() => { const g = ZekNovaGame; g.buildings.select(null); if (g.mode === 'command') g.toggleMode(); if (g.paused) g.togglePause?.(); });
  const worlds = ['forest', 'desert', 'highlands', 'arctic', 'wetlands', 'settlement'];
  let cycleNo = 0;
  const W = {
    async idle() { await sleep(3000); },
    async sprint() {
      await ensureExplore(); await page.locator('#viewport canvas').focus();
      for (const keys of [['Shift', 'w'], ['Shift', 'd'], ['s'], ['Shift', 'a']]) { for (const k of keys) await page.keyboard.down(k); await sleep(900); for (const k of [...keys].reverse()) await page.keyboard.up(k); }
      await page.keyboard.press('Space'); await sleep(600);
      await page.evaluate(() => { const g = ZekNovaGame; g.player.group.position.copy(g.__home ??= g.player.group.position.clone()); });
    },
    async travel() { await ensureExplore(); await page.getByRole('combobox', { name: 'World survey' }).selectOption('visit/' + worlds[cycleNo % worlds.length]); await sleep(2200); },
    async select() {
      await page.evaluate(() => { const g = ZekNovaGame; if (g.mode !== 'command') g.toggleMode(); });
      for (const type of ['power', 'water', 'communications', 'habitat', 'defense', 'research']) { await page.locator(`[data-build="${type}"]`).first().click({ timeout: 3000, force: true }).catch(() => {}); await sleep(120); await page.mouse.move(500 + Math.random() * 200, 350 + Math.random() * 100); await sleep(80); }
      await page.evaluate(() => { const g = ZekNovaGame; g.buildings.select(null); g.toggleMode(); });
    },
    async combat() {
      await ensureExplore();
      const r = await page.evaluate(async () => {
        const g = ZekNovaGame, e = g.enemies.find(x => x.visible && x.userData.health > 0 && !x.userData.isMissionBoss && x.userData.enemyType !== 'burrower'); if (!e) return { shots: 0, hits: 0, note: 'no enemy' };
        let hits = 0; const dmg = g.damageWeaponTarget; g.damageWeaponTarget = function (...a) { const res = dmg.apply(this, a); if (res) hits++; return res; };
        try {
          for (let i = 0; i < 3; i++) {
            const dir = g.officerAimDirection?.() ?? g.camera.getWorldDirection(g.camera.position.clone()); // D002: null when not aiming
            const p = g.camera.position.clone().addScaledVector(dir, 10); e.visible = true; e.userData.health = Math.max(80, e.userData.health); e.position.set(p.x, Math.max(p.y - 1, g.terrain.heightAt(p.x, p.z)), p.z);
            g.lastShotAt = 0; g.pistolRechargeUntil = 0; g.weaponState.equipped = 'voidsting'; g.weaponState.ammo.voidsting.mag = 9;
            window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyZ', key: 'z', bubbles: true })); window.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyZ', key: 'z', bubbles: true }));
            await new Promise(r => setTimeout(r, 450));
          }
        } finally { g.damageWeaponTarget = dmg; }
        return { shots: 3, hits };
      });
      (out.combat ??= { shots: 0, hits: 0 }); out.combat.shots += r.shots; out.combat.hits += r.hits;
    },
    async enemies() { // spawn/despawn churn through the native defeat path
      await ensureExplore();
      await page.evaluate(() => { const g = ZekNovaGame; for (const e of g.enemies.slice(0, 4)) if (!e.userData.isMissionBoss) e.userData.health = 0; });
      await sleep(2500);
    },
    async death() {
      await ensureExplore();
      await page.evaluate(() => { ZekNovaGame.player.health = 0; });
      try { await page.waitForFunction(() => ZekNovaGame.player.health >= 100, null, { timeout: 15000 }); }
      catch { out.failures.push({ step: 'death', cycle: cycleNo, state: await page.evaluate(() => { const g = ZekNovaGame; return { health: g.player.health, paused: !!g.paused, mode: g.mode, deathStateUntil: g.deathStateUntil ?? null, modal: document.documentElement.hasAttribute('data-game-input-modal'), visibleDialogs: [...document.querySelectorAll('.modal-layer:not(.hidden)')].map(d => d.id) }; }) }); await page.evaluate(() => { ZekNovaGame.player.health = 100; }); }
      await sleep(400);
    },
    async place() {
      await page.evaluate(() => { const g = ZekNovaGame, r = g.simulation.resources; for (const k of ['minerals', 'iron', 'biomass', 'energy', 'data', 'credits', 'water', 'timber']) r[k] = 900; if (g.mode !== 'command') g.toggleMode(); });
      await page.locator('[data-build="power"]').first().click({ timeout: 3000, force: true }).catch(() => {});
      const n0 = await page.evaluate(() => ZekNovaGame.buildings.records.length);
      const px = await page.evaluate(() => { const g = ZekNovaGame, m = g.buildings, t = g.terrain, p = g.player.group.position, cam = g.camera;
        for (let ring = 8; ring < 40; ring += 3) for (let k = 0; k < 20; k++) { const x = p.x + Math.cos(k / 20 * 6.283) * ring, z = p.z + Math.sin(k / 20 * 6.283) * ring; if (!t.protectedTerritoryAt(x, z) && m.isValidSite('power', x, z, t)) { const y = m.siteHeight('power', x, z, t); cam.updateMatrixWorld(); const v = cam.position.clone().set(x, y, z).project(cam); if (Math.abs(v.x) < .9 && Math.abs(v.y) < .85 && v.z < 1) { const rr = g.renderer.domElement.getBoundingClientRect(); return { x: rr.left + (v.x + 1) / 2 * rr.width, y: rr.top + (1 - v.y) / 2 * rr.height }; } } }
        return null; });
      if (px) { await page.mouse.move(px.x, px.y); await sleep(120); await page.mouse.click(px.x, px.y); await sleep(300); }
      const n1 = await page.evaluate(() => ZekNovaGame.buildings.records.length); (out.placed ??= 0); out.placed += n1 - n0;
      await page.evaluate(() => { const g = ZekNovaGame; g.buildings.select(null); g.toggleMode(); });
    },
  };
  W.mixed = async () => { await W.travel(); await W.sprint(); await W.combat(); await W.select(); if (cycleNo % 3 === 0) await W.death(); };
  const t0 = Date.now();
  await resolveProtos();
  out.protos = Object.keys(protoIds);
  await measure('start');
  for (let b = 1; b <= BLOCKS; b++) {
    for (let c = 0; c < CYCLES; c++) { cycleNo++; try { await W[workload](); } catch (e) { out.failures.push({ cycle: cycleNo, error: String(e).slice(0, 200) }); await page.keyboard.up('Shift').catch(() => {}); } }
    await measure('block-' + b);
  }
  // final: heap growth slope over blocks 2..N (block 1 is warm-up)
  const bl = out.blocks.slice(2); if (bl.length > 1) { const xs = bl.map(b => b.t / 60), ys = bl.map(b => b.heapMB), mx = xs.reduce((a, b) => a + b) / xs.length, my = ys.reduce((a, b) => a + b) / ys.length; out.heapSlopeMBperMin = +(xs.reduce((s, x, i) => s + (x - mx) * (ys[i] - my), 0) / xs.reduce((s, x) => s + (x - mx) ** 2, 0)).toFixed(3); }
  // growing containers: monotone increase across measured blocks
  const first = out.blocks[1]?.sizes ?? {}, last = out.blocks.at(-1).sizes;
  out.growing = Object.entries(last).filter(([k, v]) => first[k] !== undefined && v > first[k] && out.blocks.slice(1).every((b, i, a) => i === 0 || (b.sizes[k] ?? 0) >= (a[i - 1].sizes[k] ?? 0))).map(([k, v]) => ({ k, from: first[k], to: v })).sort((a, b) => (b.to - b.from) - (a.to - a.from)).slice(0, 25);
  for (const b of out.blocks) delete b.sizes;
} catch (e) { out.failure = String(e.stack || e).slice(0, 600); }
finally { out.finishedAt = new Date().toISOString(); save(); await browser.close(); await server.close(); console.log('slope', out.heapSlopeMBperMin, 'growing', JSON.stringify(out.growing?.slice(0, 12)), 'fail', out.failure ?? '', out.failures.length); }
