import {chromium} from 'playwright';
import {readFile,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import {authorityServer} from '../../tests/helpers/authority-server.mjs';
const out=process.argv[2]??'artifacts/zge29/phase7'; // ZGE-29 copy: never overwrite historical ZGE-25 evidence
const previous=JSON.parse(await readFile('docs/engine/evidence/zge24/patrol-publication.json','utf8'));
const source=await readFile(out+'/worlds-before.sha256','utf8');
const checkpoint=await authorityServer();
const first=await(await fetch(checkpoint.base+'api/world-library.php')).json();await checkpoint.close();
const server=await authorityServer(),browser=await chromium.launch({args:['--use-angle=metal']});
const report={before:checkpoint.base,after:server.base,worlds:[],verifiedFiles:[]};
try{
 const second=await(await fetch(server.base+'api/world-library.php')).json();
 assert.deepEqual(second.worlds,first.worlds);
 for(const line of source.trim().split('\n')){
  const [digest,path]=line.split(/\s+/);
  assert.equal(createHash('sha256').update(await readFile(path)).digest('hex'),digest);
  report.verifiedFiles.push({path,digest});
 }
 const context=await browser.newContext({viewport:{width:1280,height:800}});
 const page=await context.newPage();
 for(const w of second.worlds){
  const evidence={id:w.id,revision:w.revision};report.worlds.push(evidence);
  if(w.id!=='zeknova'){
   const api='api/world-library.php?world='+w.id;
   const old=await(await fetch(server.base+api+'&rev=4')).json();
   const published=await(await fetch(server.base+api)).json();
   assert.equal(published.world.published,5);
   assert.equal(old.history.find(h=>h.revision===4).digest,previous.find(v=>v.id===w.id).originalDigest);
   assert.equal(published.project.metadata.game.landscape.encounters.length,5);
   const writes=[];
   const watch=r=>{if(r.method()!=='GET'&&r.url().includes('/api/'))writes.push(r.url());};
   page.on('request',watch);
   await page.goto(server.base+'#worlds');
   await page.locator('[data-world="'+w.id+'"]').getByText('Explore / Play',{exact:true}).click();
   await page.waitForFunction(()=>!!globalThis.ZekNovaGame?.officerPresentation,null,{timeout:120000});
   await page.reload();await page.waitForFunction(()=>!!globalThis.ZekNovaGame?.officerPresentation,null,{timeout:120000});
   page.off('request',watch);
   assert.deepEqual(writes,[]);
   evidence.history=true;evidence.liveRestart=true;evidence.refresh=true;evidence.visitApiWrites=writes;
  }
  await page.goto(server.base+'examples/studio/'+(w.id==='zeknova'?'':'?world='+w.id));
  await page.waitForFunction(()=>document.querySelector('#status')?.textContent.includes('Editing the actual ZekNova world'),null,{timeout:120000});
  evidence.studio=true;console.log(evidence);
  await writeFile(out+'/persistence.json',JSON.stringify(report,null,2));
 }
}finally{await browser.close();await server.close();}
