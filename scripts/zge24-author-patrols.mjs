import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';
import {authorityServer} from '../tests/helpers/authority-server.mjs';
const server=await authorityServer(),browser=await chromium.launch({args:['--use-angle=metal']});
const records=[];
const regions=['forest','desert','highlands','arctic','wetlands'];
const roles=['stalker','spitter','saboteur','skyray','burrower'];
try {
 const page=await browser.newPage({viewport:{width:1280,height:800}});
 page.setDefaultTimeout(120000);
 const endpoint=server.base+'api/world-library.php';
 const list=await (await page.request.get(endpoint)).json();
 const load=async(id,r)=>await (await page.request.get(endpoint+'?world='+id+(r?'&rev='+r:''))).json();
 const ready=()=>page.waitForFunction(()=>document.querySelector('#status')?.textContent.includes('Editing the actual ZekNova world'),null,{timeout:120000});
 const status=(text)=>page.waitForFunction(text=>document.querySelector('#status')?.textContent.startsWith(text),text,{timeout:120000});
 for (const w of list.worlds.filter(w=>w.id!=='zeknova')) {
   const original=await load(w.id,4),before=original.history.find(row=>row.revision===4).digest;
   const head=await load(w.id);
   if (!head.project.metadata.game.landscape.encounters?.length) {
     await page.goto(server.base+'examples/studio/?world='+w.id);await ready();
     await page.locator('#world-design').click();
     const field=page.getByRole('textbox',{name:'World design'}),design=JSON.parse(await field.inputValue());
     // Use the regional approach of each existing authored landmark. The runtime
     // checks connected ground before selecting a spawn offset inside that biome.
     design.landscape.encounters=design.landscape.regions.map(([x,z],i)=>({id:regions[i]+'-patrol',biome:regions[i],role:roles[i],center:[x,z]}));
     if(w.id==='zeknova-verdant-reclamation')design.landscape.encounters[0].center=[-69,25];
     await field.fill(JSON.stringify(design));await page.getByRole('button',{name:'Apply design'}).click();await ready();
     await page.locator('#save').click();await status('Saved ');
     await page.locator('#world-publish').click();await status('Published ');
   }
   const live=await load(w.id),historical=await load(w.id,4);
   assert.equal(historical.history.find(row=>row.revision===4).digest,before);assert.deepEqual(original.project,historical.project);
   records.push({id:w.id,published:live.world.published,originalRevision:4,originalDigest:before,encounters:live.project.metadata.game.landscape.encounters});
   await writeFile('docs/engine/evidence/zge24/patrol-publication.json',JSON.stringify(records,null,2));
   console.log(w.name,live.world.published);
 }
}finally{await browser.close();await server.close();}
