import {designProject} from './world-designs/placement.mjs';
import {chromium} from 'playwright';
import {authorityServer} from '../tests/helpers/authority-server.mjs';
import {writeFile,readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
const evidence='docs/engine/evidence/zge23',hash=s=>createHash('sha256').update(s).digest('hex');
const canonical=()=>readFile('games/zeknova/project.json').then(hash);
const before=await canonical(),checks=[];
let server,browser;
async function boot(){server=await authorityServer();browser=await chromium.launch({args:process.platform==='darwin'?['--use-angle=metal']:[]});}
async function stop(){await browser?.close();await server?.close();}
async function studio(ctx,id){
 const page=await ctx.newPage();page.setDefaultTimeout(110000);page.on('pageerror',e=>console.error(e.message));
 await page.goto(server.base+'examples/studio/?world='+id);await ready(page);return page;
}
const ready=p=>p.waitForFunction(()=>document.querySelector('#status')?.textContent.includes('Editing the actual ZekNova world'),null,{timeout:110000});
const status=(p,s)=>p.waitForFunction(s=>document.querySelector('#status')?.textContent.startsWith(s),s,{timeout:110000});
async function value(ctx,id,edit=false){const r=await ctx.request.get(server.base+'api/world-library.php?world='+id+(edit?'&edit=1':''));assert.equal(r.status(),200);return r.json();}
try{
 await boot();
 const registry=async()=>{const r=await fetch(server.base+'api/world-library.php');return (await r.json()).worlds;};
 const worlds=(await registry()).filter(w=>w.id!=='zeknova');assert.equal(worlds.length,5);
 for(const w of worlds){
  const ctx=await browser.newContext({viewport:{width:1280,height:800}}),p=await studio(ctx,w.id);
  const old=await value(ctx,w.id),v=old.world.published,other=Object.fromEntries((await registry()).filter(q=>q.id!==w.id).map(q=>[q.id,q.revision]));
  const oldDigest=old.history.find(h=>h.revision===v).digest;
  const template=(await import('./world-designs/'+w.id.slice(8)+'.mjs')).default,layout=designProject(template,old.project);
  if(!old.project.worlds.main.entities.some(e=>e.id==='settlement-escrow')){
   await p.locator('#world-design').click();const field=p.getByRole('textbox',{name:'World design'}),data=JSON.parse(await field.inputValue());
   for(const id of ['exchange','deposit-highlands','settlement-escrow']){
    const desired=layout.entities.find(e=>e.id===id),i=data.entities.findIndex(e=>e.id===id);
    if(i<0)data.entities.push(desired);else data.entities[i]=desired;
   }
   if(template.trail)data.landscape.trail=template.trail;
   await field.fill(JSON.stringify(data));await p.getByRole('button',{name:'Apply design'}).click();
   await p.waitForFunction(()=>document.querySelector('iframe')?.contentWindow?.ZekNovaGame?.scene.getObjectByName('Settlement construction reserve'));await ready(p);
   await p.locator('#save').click();await status(p,'Saved ');
   const draft=await value(ctx,w.id,true);assert.equal(draft.world.revision,v+1);
   assert.equal((await value(ctx,w.id)).history.at(-1).digest,oldDigest);
   await p.reload();await ready(p);
   assert.ok(await p.locator('iframe').evaluate(f=>!!f.contentWindow.ZekNovaGame.scene.getObjectByName('Settlement construction reserve')));
  }
  await p.locator('#world-publish').click();await status(p,'Published ');
  const release=await value(ctx,w.id);assert.equal(release.world.cover,true);
  const actual=Object.fromEntries((await registry()).filter(q=>q.id!==w.id).map(q=>[q.id,q.revision]));assert.deepEqual(actual,other);
  checks.push({world:w.id,previous:v,previousDigest:oldDigest,release:release.world.published,digest:release.history.at(-1).digest,otherWorldHeadsUnchanged:true});await ctx.close();console.log('revision',w.id);
 }
 await stop();await boot();const ctx=await browser.newContext();const page=await ctx.newPage();page.setDefaultTimeout(110000);
 await page.goto(server.base+'#worlds');assert.equal(await page.locator('[data-world]').count()|| (await page.locator('[data-world]').first().waitFor(),await page.locator('[data-world]').count()),6);
 for(const row of checks){
  const id=row.world,card=page.locator('[data-world="'+id+'"]');await card.getByText('Explore / Play').click();
  await page.waitForFunction(()=>!!globalThis.ZekNovaGame?.worldLandscape,null,{timeout:110000});
  assert.equal(await page.evaluate(()=>document.documentElement.dataset.gameProjectRevision),String(row.release));
  await page.reload();await page.waitForFunction(()=>!!globalThis.ZekNovaGame?.worldLandscape,null,{timeout:110000});
  await page.goto(server.base+'#worlds');await card.getByText('Open in Studio').click();await ready(page);
  const r=await value(ctx,id);assert.equal(r.history.at(-1).digest,row.digest);
  row.refreshed=row.studioReopened=row.runtimeReopened=true;await page.goto(server.base+'#worlds');
 }
 assert.equal(await canonical(),before);await writeFile(evidence+'/release-restart.json',JSON.stringify({canonical:before,worlds:checks,at:new Date()},null,2));
}finally{await stop();}
