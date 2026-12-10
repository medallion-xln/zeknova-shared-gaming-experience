import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {chromium} from 'playwright';
import {authorityServer} from '../tests/helpers/authority-server.mjs';
const out=process.argv[2];assert.ok(out);
await mkdir(out,{recursive:true});
const server=await authorityServer(),browser=await chromium.launch({args:['--use-angle=metal']});
let offlinePage;
const contexts=[],records=[],report={checks:[],errors:[]};
try {
  for(const [i,name] of ['Alpha','Bravo'].entries()){
    const context=await browser.newContext({viewport:{width:1050,height:680},recordVideo:{dir:out,size:{width:720,height:480}}});
    contexts.push(context);
    const enrolled=await context.request.post(server.base+'api/session.php',{data:{displayName:name,email:name+'@example.invalid',teamCode:'BROWSER-GEN',teamName:'Browser generation'}});
    assert.equal(enrolled.status(),201);
    const page=await context.newPage();
    page.on('pageerror',e=>report.errors.push(e.message));
    page.on('console',m=>{if(m.type()==='error')console.error(m.text().slice(0,250));});
    await page.route('**/*',r=>r.request().url().startsWith(server.base)?r.continue():r.abort());
    await page.goto(server.base+'?game=zeknova&webgl=1');
    await page.getByRole('button',{name:'LAUNCH ZEKNOVA',exact:true}).click();
    await page.waitForFunction(()=>window.ZekNovaGame?.planetArt?.ready&&!document.querySelector('#zeknova-startup-cover'),null,{timeout:150000});
    await page.locator('#viewport canvas').first().focus();
    const initialPosition=await page.evaluate(()=>ZekNovaGame.player.group.position.toArray());
    await page.keyboard.down('d');
    try {
      await page.waitForFunction(p=>ZekNovaGame.player.group.position.distanceTo(
        ZekNovaGame.player.group.position.clone().fromArray(p))>.2,initialPosition,{timeout:8000});
    } finally {await page.keyboard.up('d');}
    const record=await page.evaluate(async i=>{
      const g=ZekNovaGame,m=g.buildings,t=g.terrain;
      m.select('power');
      for (const [key, cost] of Object.entries(m.effectiveCost('power'))) g.simulation.resources[key]=Math.max(cost, g.simulation.resources[key]??0);
      let built;
      for(let x=-82+i;x<=82&&!built;x+=2)for(let z=-82;z<=82&&!built;z+=2){
        if(!m.isValidSite('power',x,z,t))continue;
        const p=g.player.group.position.clone().set(x,m.siteHeight('power',x,z,t),z);
        built=m.place(p,g.simulation.resources,t);
      }
      if(!built)throw Error('Native construction failed: '+JSON.stringify({selected:m.selectedType, cost:m.effectiveCost('power'), resources:g.simulation.resources}));
      // Seed a recognizable, valid old-generation cache entry through the native weapon store.
      g.weaponState.cacheCollectedAt['ammo-drop-zge35-old'] = Date.now();
      g.persistWeaponState();
      await g.save();
      return {id:built.id,generation:window.ZekNovaWorldGeneration};
    },i);
    record.from=initialPosition;record.to=await page.evaluate(()=>ZekNovaGame.player.group.position.toArray());
    records.push(record);console.log(name,record);
    const get=async()=>(await context.request.get(server.base+'api/save.php')).json();
    await page.waitForFunction(async id=>(await (await fetch('./api/save.php')).json()).save?.buildings.some(b=>b.id===id),record.id);
    const state=await get();
    assert.equal(state.generation,record.generation);
    // Preserve the saved gameplay snapshot; control score only for the archive comparison.
    const snapshot={...state.save,expectedGeneration:state.generation,civilizationScore:i?400:150,persistence:{operationId:'score-'+i}};
    assert.ok((await context.request.post(server.base+'api/save.php',{data:snapshot})).ok());
    if(i===1)report.retained=snapshot;
    if(i===0)await page.close();else offlinePage=page;
  }
  const [a,b]=contexts;
  const gen=records[0].generation;assert.equal(records[1].generation,gen);
  const before=await (await b.request.get(server.base+'api/save.php')).json();
  assert.ok(records.every(r=>before.save.buildings.some(b=>b.id===r.id)));
  await b.setOffline(true);
  const offline=await offlinePage.evaluate(async()=>{try {await fetch('./api/save.php');return false;} catch {return true;}});
  assert.ok(offline);report.offlineTransportInterrupted=true;
  const operator=await a.newPage();
  await operator.goto(server.base+'?game=zeknova&webgl=1');
  await operator.getByRole('button',{name:'LAUNCH ZEKNOVA',exact:true}).click();
  await operator.waitForFunction(()=>window.ZekNovaGame?.planetArt?.ready&&!document.querySelector('#zeknova-startup-cover'),null,{timeout:120000});
  await operator.locator('#viewport canvas').first().focus();
  await operator.keyboard.press('Escape');
  operator.once('dialog',dialog=>dialog.accept());
  const [reset]=await Promise.all([operator.waitForResponse(r=>r.url().endsWith('/api/reset.php')),operator.locator('#reset-world-button').click()]);
  await operator.close();
  assert.ok(reset.ok());
  await b.setOffline(false);
  const stale=await b.request.post(server.base+'api/save.php',{data:report.retained});
  delete report.retained;
  assert.equal(stale.status(),412);
  report.rejection=await stale.json();
  await offlinePage.close();
  for(const ctx of contexts){
    const current=await (await ctx.request.get(server.base+'api/save.php')).json();
    assert.notEqual(current.generation,gen);assert.deepEqual(current.save.buildings,[]);
    const page=await ctx.newPage();
    await page.goto(server.base+'?game=zeknova&webgl=1');
    await page.reload();await page.getByRole('button',{name:'LAUNCH ZEKNOVA',exact:true}).click();
    await page.waitForFunction(gen=>window.ZekNovaGame?.planetArt?.ready&&window.ZekNovaWorldGeneration===gen,current.generation,{timeout:120000});
    const state=await page.evaluate(()=>({ids:ZekNovaGame.buildings.records.map(b=>b.id),
      oldAmmoCache:ZekNovaGame.weaponState.cacheCollectedAt['ammo-drop-zge35-old']??null,
      weaponStorageKey:ZekNovaGame.weaponStorageKey()}));
    assert.equal(state.oldAmmoCache,null);assert.ok(state.weaponStorageKey.endsWith(current.generation));
    const ids=state.ids;
    assert.ok(records.every(r=>!ids.includes(r.id)));await page.close();
  }
  report.scores=(await (await a.request.get(server.base+'api/leaderboard.php')).json()).leaderboard;
  assert.ok(report.scores.some(r=>r.archived&&r.score===400));
  assert.deepEqual(report.errors,[]);report.status='PASS';
} catch(e){report.status='FAIL';report.error=e.message;console.error(e);process.exitCode=1;}
finally{delete report.retained;report.records=records;for(const ctx of contexts)await ctx.close();await browser.close();await server.close();await writeFile(out+'/reset.json',JSON.stringify(report,null,2));}
