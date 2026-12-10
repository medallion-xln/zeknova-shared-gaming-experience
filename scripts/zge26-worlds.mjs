import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { authorityServer } from '../tests/helpers/authority-server.mjs';

const root='docs/engine/evidence/zge26';
const baseline=await readFile(root+'/worlds-before.sha256','utf8');
const previous=JSON.parse(await readFile('docs/engine/evidence/zge24/patrol-publication.json','utf8'));
let server=await authorityServer();
let entries;
try { entries=(await (await fetch(server.base+'api/world-library.php')).json()).worlds; }
finally { await server.close(); }
server=await authorityServer();
const browser=await chromium.launch({args:['--use-angle=metal']});
const chosen=process.argv.slice(2);
const file=root+'/world-reopen.json';
const existing=chosen.length?await readFile(file,'utf8').then(JSON.parse).catch(()=>null):null;
const report={worlds:existing?.worlds??[],verifiedFiles:[]};
try {
  const live=(await (await fetch(server.base+'api/world-library.php')).json()).worlds;
  assert.deepEqual(live,entries);
  for(const line of baseline.trim().split('\n')){
    const [expected,path]=line.split(/\s+/);
    const digest=createHash('sha256').update(await readFile(path)).digest('hex');
    assert.equal(digest,expected);report.verifiedFiles.push({path,digest});
  }
  for(const world of live.filter(row=>!chosen.length||chosen.includes(row.id))){
    const context=await browser.newContext({viewport:{width:1280,height:800}}),page=await context.newPage();
    const row={world:world.id,revision:world.published,errors:[],legacyWrites:[]};
    const offset=report.worlds.findIndex(r=>r.world===world.id);
    if(offset<0)report.worlds.push(row);else report.worlds[offset]=row;
    page.on('pageerror',e=>row.errors.push(e.message));
    const canonical=world.id==='zeknova';
    try {
      if(canonical){
        const response=await context.request.post(server.base+'api/session.php',{data:{displayName:'Registry officer',email:'zge26-registry@example.invalid',teamName:'Registry Survey',teamCode:'ZGE26-REGISTRY'}});
        assert.equal(response.status(),201);
      }else{
        const result=await(await fetch(server.base+'api/world-library.php?world='+world.id+'&rev=4')).json();
        assert.equal(result.world.published,5);
        const rev4=result.history.find(item=>item.revision===4);
        assert.equal(rev4.digest,previous.find(item=>item.id===world.id).originalDigest);
        row.retainedReleases=result.history.filter(item=>item.published).map(item=>item.revision);
        page.on('request',r=>{if(r.method()!=='GET'&&r.url().includes('/api/'))row.legacyWrites.push(new URL(r.url()).pathname);});
      }
      await page.goto(server.base+'#worlds');
      await page.locator(`[data-world="${world.id}"]`).getByText(canonical?'Play campaign':'Explore / Play',{exact:true}).click();
      const entered=async()=>{
        if(canonical)await page.getByRole('button',{name:'LAUNCH ZEKNOVA',exact:true}).click();
        await page.waitForFunction(revision=>!!globalThis.ZekNovaGame?.officerPresentation&&document.documentElement.dataset.gameProjectRevision===String(revision),world.published,{timeout:100000});
      };
      await entered();row.game=true;
      if(!canonical){await page.reload();await entered();row.refresh=true;assert.deepEqual(row.legacyWrites,[]);}
      await page.goto(server.base+'examples/studio/'+(canonical?'':'?world='+world.id));
      await page.waitForFunction(()=>document.querySelector('#status')?.textContent.includes('Editing the actual ZekNova world'),null,{timeout:100000});
      row.studio=true;assert.deepEqual(row.errors,[]);row.status='PASS';
    }catch(error){row.status='PARTIAL';row.failure=error.message;}
    finally{await context.close();await writeFile(file,JSON.stringify(report,null,2)+'\n');console.log(world.id,row.status,row.failure??'');}
  }
}finally{await browser.close();await server.close();}
