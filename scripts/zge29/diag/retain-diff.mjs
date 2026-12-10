// ZGE-29 retain diff: which bundle Three objects survive one equivalent six-world travel rotation after GC?
// usage: node scripts/zge29/diag/retain-diff.mjs <outFile> [workload=travel] [renderer=default|webgl]
import { writeFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { authorityServer } from '../../../tests/helpers/authority-server.mjs';
const [outFile, workload = 'travel', renderer = 'default'] = process.argv.slice(2);
const flag = renderer === 'webgl' ? '&webgl=1' : '';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const server = await authorityServer({ enabled: false });
const browser = await chromium.launch({ args: ['--use-angle=metal', '--enable-unsafe-webgpu'] });
const out = { workload };
try {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, serviceWorkers: 'block' });
  const page = await context.newPage(); const cdp = await context.newCDPSession(page);
  await page.goto(server.base + `?game=zeknova&world=zeknova-verdant-reclamation&rev=5&qaRank=captain${flag}`);
  await page.waitForFunction(() => window.ZekNovaGame?.officerPresentation?.dimensions?.bones >= 20 && !document.querySelector('#zeknova-startup-cover'), null, { timeout: 120000 });
  await sleep(1500);
  await page.evaluate(() => { const g = ZekNovaGame; g.diplomacyShown = true; clearTimeout(g.diplomacyTimer); });
  const worlds = ['forest', 'desert', 'highlands', 'arctic', 'wetlands', 'settlement'];
  const rotation = async () => { for (const w of worlds) { await page.evaluate(() => { const g = ZekNovaGame; if (g.mode === 'command') g.toggleMode(); }); await page.getByRole('combobox', { name: 'World survey' }).selectOption('visit/' + w); await sleep(2200); } };
  const gc = async () => { await sleep(300); for (let i = 0; i < 3; i++) await cdp.send('HeapProfiler.collectGarbage'); };
  const protoOf = async expr => (await cdp.send('Runtime.evaluate', { expression: `(()=>{let o=${expr};let p=Object.getPrototypeOf(o);while(Object.getPrototypeOf(Object.getPrototypeOf(p))!==Object.prototype)p=Object.getPrototypeOf(p);return p;})()` })).result.objectId;
  const protos = { object3d: await protoOf('ZekNovaGame.scene'), geometry: await protoOf('ZekNovaGame.player.group.getObjectByProperty("isMesh",true).geometry'), material: await protoOf('[ZekNovaGame.player.group.getObjectByProperty("isMesh",true).material].flat()[0]') };
  const query = async (k, fn) => { const q = await cdp.send('Runtime.queryObjects', { prototypeObjectId: protos[k], objectGroup: 'g' }); const r = await cdp.send('Runtime.callFunctionOn', { objectId: q.objects.objectId, functionDeclaration: fn, returnByValue: true }); await cdp.send('Runtime.releaseObjectGroup', { objectGroup: 'g' }); return r.result.value; };
  const mark = `function(){window.__mark??=new WeakSet();for(const o of this)window.__mark.add(o);return this.length}`;
  await rotation(); await gc();
  for (const k of Object.keys(protos)) out['marked_' + k] = await query(k, mark);
  await rotation(); await gc();
  const describe = `function(){
    const fresh=this.filter(o=>!window.__mark.has(o));
    const root=o=>{let r=o,d=0;while(r.parent&&d<50){r=r.parent;d++;}return r;};
    const groups={};
    for(const o of fresh){
      let key;
      if(o.isObject3D){const r=root(o);const inScene=r===ZekNovaGame.scene;key=(inScene?'IN-SCENE ':'DETACHED ')+o.type+' name='+(o.name||'-')+' rootType='+r.type+' rootName='+(r.name||'-')+' rootUD='+Object.keys(r.userData||{}).slice(0,6).join(',')+' geo='+(o.geometry?.type||'-')+' mat='+([o.material].flat()[0]?.type||'-');}
      else if(o.isBufferGeometry)key=o.type+' verts='+(o.attributes?.position?.count??0)+' name='+(o.name||'-');
      else key=o.type+' color='+(o.color?.getHexString?.()||'-')+' name='+(o.name||'-')+' transparent='+o.transparent;
      groups[key]=(groups[key]||0)+1;
    }
    return {fresh:fresh.length,total:this.length,groups:Object.entries(groups).sort((a,b)=>b[1]-a[1]).slice(0,40)};
  }`;
  for (const k of Object.keys(protos)) out['fresh_' + k] = await query(k, describe);
} catch (e) { out.failure = String(e.stack || e).slice(0, 600); }
finally { writeFileSync(outFile, JSON.stringify(out, null, 1)); await browser.close(); await server.close(); console.log(JSON.stringify(out, null, 1).slice(0, 6000)); }
