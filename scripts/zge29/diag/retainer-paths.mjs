// ZGE-29: find enumerable reference paths from window to detached enemy groups after two travel rotations.
import { writeFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { authorityServer } from '../../../tests/helpers/authority-server.mjs';
const [outFile, renderer = 'default'] = process.argv.slice(2);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const server = await authorityServer({ enabled: false });
const browser = await chromium.launch({ args: ['--use-angle=metal', '--enable-unsafe-webgpu'] });
let out = {};
try {
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 800 }, serviceWorkers: 'block' })).newPage(); const cdp = await page.context().newCDPSession(page);
  await page.goto(server.base + `?game=zeknova&world=zeknova-verdant-reclamation&rev=5&qaRank=captain${renderer === 'webgl' ? '&webgl=1' : ''}`);
  await page.waitForFunction(() => window.ZekNovaGame?.officerPresentation?.dimensions?.bones >= 20 && !document.querySelector('#zeknova-startup-cover'), null, { timeout: 120000 });
  await sleep(1500); await page.evaluate(() => { const g = ZekNovaGame; g.diplomacyShown = true; clearTimeout(g.diplomacyTimer); });
  for (let r = 0; r < 2; r++) for (const w of ['forest', 'desert', 'highlands', 'arctic', 'wetlands', 'settlement']) { await page.getByRole('combobox', { name: 'World survey' }).selectOption('visit/' + w); await sleep(2200); }
  for (let i = 0; i < 3; i++) await cdp.send('HeapProfiler.collectGarbage');
  const proto = (await cdp.send('Runtime.evaluate', { expression: `(()=>{let p=Object.getPrototypeOf(ZekNovaGame.scene);while(Object.getPrototypeOf(Object.getPrototypeOf(p))!==Object.prototype)p=Object.getPrototypeOf(p);return p;})()` })).result.objectId;
  const q = await cdp.send('Runtime.queryObjects', { prototypeObjectId: proto, objectGroup: 'g' });
  out = (await cdp.send('Runtime.callFunctionOn', { objectId: q.objects.objectId, returnByValue: true, functionDeclaration: `function(){
    const root=o=>{let r=o;while(r.parent)r=r.parent;return r;};
    const targets=new Set(this.filter(o=>o.userData?.enemyType&&!o.parent&&root(o)!==ZekNovaGame.scene));
    const info=[...targets].map(t=>({type:t.userData.enemyType,label:t.userData.enemyLabel,health:t.userData.health,visible:t.visible,keys:Object.keys(t.userData).join(',')}));
    const paths=[];const seen=new WeakSet();const queue=[[window,'window',0]];let visited=0;
    while(queue.length&&visited<400000&&paths.length<60){const [obj,path,d]=queue.shift();visited++;
      let keys;try{keys=obj instanceof Map?[...obj.keys()]:Object.keys(obj);}catch{continue;}
      if(obj instanceof Set){let i=0;for(const v of obj){if(targets.has(v))paths.push(path+'[set#'+i+']');else if(v&&typeof v==='object'&&!seen.has(v)&&d<7){seen.add(v);queue.push([v,path+'[set#'+i+']',d+1]);}i++;}continue;}
      for(const k of keys){let v;try{v=obj instanceof Map?obj.get(k):obj[k];}catch{continue;}
        if(!v||(typeof v!=='object'&&typeof v!=='function'))continue;
        const p=path+(obj instanceof Map?'.get('+String(k).slice(0,30)+')':'.'+k);
        if(targets.has(v)){paths.push(p);continue;}
        if(seen.has(v)||d>=7||v===document||v instanceof Node||ArrayBuffer.isView(v)||typeof v==='function')continue;
        if(v.isObject3D&&v!==ZekNovaGame.scene&&!v.parent)continue;
        seen.add(v);queue.push([v,p,d+1]);}}
    return {targets:targets.size,info,visited,paths};}` })).result.value;
} catch (e) { out.failure = String(e.stack || e).slice(0, 500); }
finally { writeFileSync(outFile, JSON.stringify(out, null, 1)); console.log(JSON.stringify(out, null, 1).slice(0, 5000)); await browser.close(); await server.close(); }
