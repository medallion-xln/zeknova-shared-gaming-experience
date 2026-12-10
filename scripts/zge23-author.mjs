import assert from 'node:assert/strict';
import {writeFile,mkdir,readFile} from 'node:fs/promises';
import {chromium} from 'playwright';
import {authorityServer} from '../tests/helpers/authority-server.mjs';
import {designProject} from './world-designs/placement.mjs';
const slug=process.argv[2]||'verdant-reclamation',id='zeknova-'+slug;
const out='docs/engine/evidence/zge23/'+id;await mkdir(out,{recursive:true});
if(slug!=='verdant-reclamation')assert.ok(JSON.parse(await readFile('docs/engine/evidence/zge23/zeknova-verdant-reclamation/restart.json')).studio);
const design=(await import('./world-designs/'+slug+'.mjs')).default;
let server,browser,ctx,page;
async function boot(){
 server=await authorityServer();browser=await chromium.launch({args:process.platform==='darwin'?['--use-angle=metal']:[]});ctx=await browser.newContext({viewport:{width:1440,height:960}});page=await ctx.newPage();page.setDefaultTimeout(100000);
 page.on('pageerror',e=>console.error('page:',e.message));page.on('console',m=>{if(m.type()==='error')console.error('console:',m.text().slice(0,400));});
}
async function stop(){await browser?.close();await server?.close();}
async function ready(){
 await page.waitForFunction(()=>document.querySelector('#status')?.textContent.includes('Editing the actual ZekNova world'),null,{timeout:100000});
}
async function library(){await page.goto(server.base+'#worlds');await page.getByRole('heading',{name:'World Library'}).waitFor();}
try{
 await boot();await library();
 const card=page.locator('[data-world="'+id+'"]');
 if(!await card.count()){
   await page.getByRole('button',{name:'Create world'}).click();
   await page.getByRole('textbox',{name:'Name',exact:true}).fill(design.name);
   await page.getByRole('textbox',{name:'Description'}).fill(design.description);
   await page.getByRole('button',{name:'Create draft'}).click();
 }else await card.getByText('Open in Studio').click();
 await ready();
 const endpoint=server.base+'api/world-library.php?world='+id+'&edit=1';
 const current=await (await ctx.request.get(endpoint)).json(),wasPublished=!!current.world.published;
 if(!current.world.published){
   await page.locator('#world-design').click();const layout=designProject(design,current.project);
   await page.getByRole('textbox',{name:'World design'}).fill(JSON.stringify(layout));await page.getByRole('button',{name:'Apply design'}).click();
   await page.waitForFunction(()=>!!document.querySelector('iframe')?.contentWindow?.ZekNovaGame?.worldLandscape,null,{timeout:100000});await ready();
   await page.locator('#save').click();await page.waitForFunction(()=>document.querySelector('#status')?.textContent.startsWith('Saved '));
   const [preview]=await Promise.all([ctx.waitForEvent('page',{timeout:90000}),page.getByRole('link',{name:'Play ZekNova ↗'}).click()]);
   await preview.waitForFunction(()=>!!globalThis.ZekNovaGame?.worldLandscape,null,{timeout:110000});
   const valid=await preview.evaluate(()=>{const g=ZekNovaGame,l=g.worldLandscape.land;return l.arenas.length===12&&l.regions.length===5&&l.arenas.every(([x,z])=>!g.terrain.isWaterAt(x,z,.3))&&l.plots.some(([x,z])=>g.terrain.isBuildable(x,z));});
   assert.ok(valid,'playable draft geometry');await preview.close();await page.bringToFront();
   await page.locator('#world-publish').click();await page.waitForFunction(()=>document.querySelector('#status')?.textContent.startsWith('Published '));
 }
 const saved=await(await ctx.request.get(endpoint)).json();assert.ok(saved.world.published);const digest=saved.history.at(-1).digest;
 const before=server.base;await stop();await boot();await library();
 await cardAfter().getByText('Explore / Play').click();
 await page.waitForFunction(()=>!!globalThis.ZekNovaGame?.worldLandscape,null,{timeout:100000});
 assert.equal(await page.title()!==null,true);
 const reopened=await(await ctx.request.get(server.base+'api/world-library.php?world='+id)).json();assert.equal(reopened.history.at(-1).digest,digest);
 await library();await cardAfter().getByText('Open in Studio').click();await ready();assert.equal(await page.locator('iframe').evaluate(f=>!!f.contentWindow.ZekNovaGame.worldLandscape),true);
 await page.screenshot({path:out+'/studio.jpg',quality:85});
 await writeFile(out+(wasPublished?'/replay.json':'/restart.json'),JSON.stringify({world:id,revision:saved.world.published,digest,before,after:server.base,runtime:true,studio:true,objects:saved.project.worlds.main.entities.length,at:new Date()},null,2));console.log('Restart gate passed',id);
}finally{await stop();}
function cardAfter(){return page.locator('[data-world="'+id+'"]');}
