// ZGE-29: count WebGPU RenderObject creations vs disposals per object across travel rotations.
import { writeFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { authorityServer } from '../../../tests/helpers/authority-server.mjs';
const [outFile, rotations = '3', workload = 'travel', renderer = 'default'] = process.argv.slice(2);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const server = await authorityServer({ enabled: false });
const browser = await chromium.launch({ args: ['--use-angle=metal', '--enable-unsafe-webgpu'] });
let out = {};
try {
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 800 }, serviceWorkers: 'block' })).newPage();
  await page.goto(server.base + `?game=zeknova&world=zeknova-verdant-reclamation&rev=5&qaRank=captain${renderer === 'webgl' ? '&webgl=1' : ''}`);
  await page.waitForFunction(() => window.ZekNovaGame?.officerPresentation?.dimensions?.bones >= 20 && !document.querySelector('#zeknova-startup-cover'), null, { timeout: 120000 });
  await sleep(1500);
  const worlds = ['forest', 'desert', 'highlands', 'arctic', 'wetlands', 'settlement'];
  const { workloads } = await import('../workloads.mjs'); const wl = workloads(page);
  const rot = async () => { for (let i = 0; i < 6; i++) await wl.run(workload); };
  await page.evaluate(() => { const g = ZekNovaGame; g.diplomacyShown = true; clearTimeout(g.diplomacyTimer); });
  await rot();
  out.hook = await page.evaluate(() => {
    const r = ZekNovaGame.renderer, objs = r._objects; if (!objs?.createRenderObject) return { error: 'no _objects', keys: Object.keys(r).filter(k => k.startsWith('_')).slice(0, 40) };
    const stats = window.__ro = new Map(); const label = o => { let p = o, chain = []; for (let i = 0; p && i < 4; i++, p = p.parent) chain.push((p.type || '') + ':' + (p.name || p.userData?.enemyType || p.userData?.buildingType || '')); return chain.join('<'); };
    const orig = objs.createRenderObject;
    objs.createRenderObject = function (nodes, geometries, renderer, object, material, scene, camera, lightsNode, renderContext, ...rest) {
      const ro = orig.call(this, nodes, geometries, renderer, object, material, scene, camera, lightsNode, renderContext, ...rest);
      const key = label(object) + ' | ' + (material?.type || '') + ' | cam=' + (camera?.uuid?.slice(0, 6) || '') + ' | ctx=' + (renderContext?.id ?? '');
      const s = stats.get(key) ?? { created: 0, disposed: 0 }; s.created++; stats.set(key, s);
      const od = ro.onDispose; ro.onDispose = function () { s.disposed++; return od.apply(this, arguments); };
      return ro;
    };
    window.__memMap0 = r.info?.memoryMap?.size ?? null;
    return { ok: true };
  });
  if (out.hook.error) throw new Error(JSON.stringify(out.hook));
  for (let i = 0; i < +rotations; i++) await rot();
  out = { ...out, ...(await page.evaluate(() => {
    const rows = [...window.__ro.entries()].map(([k, s]) => ({ k, ...s, net: s.created - s.disposed })).sort((a, b) => b.net - a.net);
    const byCam = {}, byCtx = {}; for (const r of rows) { const cam = r.k.split('cam=')[1].split(' ')[0], ctx = r.k.split('ctx=')[1]; byCam[cam] = (byCam[cam] ?? 0) + r.net; byCtx[ctx] = (byCtx[ctx] ?? 0) + r.net; }
    return { totalCreated: rows.reduce((s, r) => s + r.created, 0), totalNet: rows.reduce((s, r) => s + r.net, 0), byCam, byCtx, cameraNow: ZekNovaGame.camera.uuid.slice(0, 6), top: rows.slice(0, 30), memMap0: window.__memMap0, memMap1: ZekNovaGame.renderer.info?.memoryMap?.size ?? null, memTypes: (() => { const c = {}; for (const [k, v] of ZekNovaGame.renderer.info.memoryMap) { const t = v?.type ?? (k.isTexture ? 'texture' : 'program?'); c[t] = (c[t] ?? 0) + 1; } return c; })() };
  })) };
} catch (e) { out.failure = String(e.stack || e).slice(0, 600); }
finally { writeFileSync(outFile, JSON.stringify(out, null, 1)); console.log(JSON.stringify(out, null, 1).slice(0, 7000)); await browser.close(); await server.close(); }
