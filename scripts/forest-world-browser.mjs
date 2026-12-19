import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { civilizations } from '../src/world/Civilizations.js';
import { mkdtemp, readFile, writeFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { createHash } from 'node:crypto';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createServer } from 'node:net';
import { setTimeout as delay } from 'node:timers/promises';

// A real dev process and disposable save directory. The only time adjustment
// moves the fixture epoch back a day with all clients disconnected.
const directory=await mkdtemp(join(tmpdir(),'zeknova-forest-'));
const teamCode='MOSS-TRIAL';
const checkpoint=join(directory,'forest-'+createHash('sha256').update(teamCode).digest('hex')+'.json');
const read=async()=>JSON.parse(await readFile(checkpoint));
const errors=[];
let server,base,browser;

async function start(){
  const socket=createServer();
  socket.listen(0,'127.0.0.1');await once(socket,'listening');
  const port=String(socket.address().port);
  socket.close();await once(socket,'close');
  base='http://127.0.0.1:'+port+'/';
  server=spawn(process.execPath,['scripts/dev.mjs'],{
    env:{...process.env,HOST:'127.0.0.1',PORT:port,ZEKNOVA_DATA_DIR:directory},stdio:['ignore','ignore','pipe'],
  });
  let output='';
  server.stderr.on('data',chunk=>{output=(output+chunk).slice(-1800);});
  for(let i=0;i<80;i++){
    try{if((await fetch(base+'api/session.php')).ok)return;}catch{}
    await delay(50);
  }
  throw Error('Development server unavailable '+output);
}
async function stop(){
  if(server?.exitCode===null){
    const done=once(server,'exit');server.kill();await done;
  }
  server=null;
}
async function launch(){
  const context=await browser.newContext({viewport:{width:1280,height:800}});
  const page=await context.newPage();
  page.on('pageerror',e=>errors.push(e.message));
  const login=await context.request.post(base+'api/session.php',{data:{
    displayName:'Azure',email:'azure@example.invalid',teamName:'Rangers',teamCode,
  }});
  assert.ok(login.ok());
  await page.goto(base+'?game=zeknova&webgl=1');
  await page.getByRole('button',{name:'LAUNCH ZEKNOVA'}).click();
  await page.waitForFunction(()=>globalThis.ZekNovaGame?.planetArt?.ready&&
    ZekNovaGame.forestWorld&&!document.querySelector('#zeknova-startup-cover'),null,{timeout:120000});
  return {page,context};
}
async function exerciseFord(route){
  const prep=await browser.newContext();
  const login=await prep.request.post(base+'api/session.php',{data:{displayName:'Azure',email:'azure@example.invalid',teamName:'Rangers',teamCode}});
  const {user}=await login.json();
  const visit=async()=>{
    const res=await prep.request.post(base+'api/forest.php',{data:{campaignId:'initial',campaignTeam:teamCode,officerId:String(user.id)}});
    assert.ok(res.ok());return res.json();
  };
  let data=await visit();
  for(let hour=1;hour<=7&&!data.ford.active;hour++){
    const record=await read();record.state.epoch=Math.floor(Date.now()/1000)-hour*3600;
    await writeFile(checkpoint,JSON.stringify(record));data=await visit();
  }
  assert.ok(data.ford.active);
  console.log('Amber Ford opened',data.ford.active);
  await prep.close();
  const capture=async(page,name)=>{
    if(process.env.ZK_FOREST_PREVIEW)await page.screenshot({path:process.env.ZK_FOREST_PREVIEW.replace(/\.png$/,'-'+name+'.png')});
  };
  async function panel(){
    const {page,context}=await launch();
    page.on('pageerror',e=>console.error(e.message));
    await page.evaluate(()=>{
      const g=ZekNovaGame;
      g.diplomacyShown=true;g.trainingDiplomacyPending=false;g.openingExperience?.finish({skipped:true});
      if(!g.paused)g.togglePause();
    });
    await page.locator('[data-tab=forest]').click();
    await page.locator('[data-ford]').click();
    await page.locator('.zk-ford-report').waitFor();
    return {page,context};
  }
  const {page,context}=await panel();
  await capture(page,'brief');
  assert.equal(await page.locator('.zk-ford-routes button').count(),3);
  await page.locator('[data-route="'+route+'"]').click();
  for(const [index,[x,z,label]] of data.ford.routes[route].entries()){
    const result=await page.evaluate(({x,z})=>{
      const g=ZekNovaGame,t=g.terrain;
      const pos=t.findSafeSpawn(x,z);
      g.player.group.position.copy(pos);
      return {distance:Math.hypot(x-pos.x,z-pos.z),mode:g.mode};
    },{x,z});
    console.log(label,result);
    assert.ok(result.distance<5);
    await page.locator('.zk-ford-guide:enabled').filter({hasText:label}).waitFor({timeout:12000});
    await capture(page,'step-'+index);
    await page.keyboard.press('h');
    await page.waitForFunction(i=>ZekNovaGame.amberFord.active.mine?.step===i+1,index,{timeout:9000});
  }
  await context.close();
  assert.equal(browser.contexts().length,0);
  await stop();
  const record=await read();
  assert.equal(record.ford.active.totals[route],1);
  record.state.epoch=Math.floor(Date.now()/1000)-record.ford.active.deadline*300;
  await writeFile(checkpoint,JSON.stringify(record));
  await start();
  for(let i=0;i<100&&(await read()).ford.active;i++)await delay(100);
  assert.equal((await read()).ford.active,null);
  const back=await panel();
  await back.page.locator('.zk-ford-body').getByText(/Your vote/).waitFor();
  await capture(back.page,'result');
  assert.equal(await back.page.evaluate(()=>!!ZekNovaGame.scene.getObjectByName('Amber Ford')),true);
  assert.deepEqual(errors,[]);
  console.log('Ford field route, unattended resolution, restart and return passed',route);
}

async function exercisePlanet(){
  const first=await launch();
  assert.equal(await first.page.evaluate(()=>ZekNovaGame.forestWorld.population),8);
  const works=await first.page.evaluate(()=>{
    const g=ZekNovaGame, {terrain,buildings}=g;
    g.diplomacyShown=true;g.diplomacyOutcome='share';g.trainingDiplomacyPending=false;
    g.openingExperience?.finish({skipped:true});g.paused=false;
    // Stock this disposable world, then use regular placement and save paths.
    Object.assign(g.simulation.resources,{energy:1200,minerals:1600,water:1200,iron:1200,timber:1600,biomass:1200,credits:2000});
    function build(type){
      g.selectBuild(type);
      for(let x=-80;x<-55;x+=2)for(let z=-36;z<=36;z+=2){
        if(!buildings.isValidSite(type,x,z,terrain)||terrain.protectedTerritoryAt?.(x,z))continue;
        g.player.group.position.copy(terrain.findSafeSpawn(x,z+4));
        if(buildings.place({x,z},g.simulation.resources,terrain))return buildings.records.at(-1).id;
      }
      throw Error('No working site for '+type);
    }
    const ids=[build('power'),build('water')];
    g.save();
    return ids;
  });
  await first.page.waitForFunction(()=>ZGE.persistence().state==='saved');
  await first.page.evaluate(()=>{if(!ZekNovaGame.paused)ZekNovaGame.togglePause();});
  await first.page.locator('[data-tab=forest]').click();
  await first.page.waitForFunction(()=>ZekNovaGame.forestWorld.support.irrigation && ZekNovaGame.worldStrategy.contacts.forest.standing==='ally',null,{timeout:75000});
  await first.context.close();
  assert.equal(browser.contexts().length,0);
  const record=await read();
  record.state.epoch=Math.floor(Date.now()/1000)-86400;
  await writeFile(checkpoint,JSON.stringify(record));
  console.log('All clients disconnected. Waiting for an independent background sweep.');
  for(let i=0;i<150 && (await read()).state.tick===0;i++)await delay(250);
  const persisted=await read(),day=persisted.state;
  assert.equal(day.tick,288);
  assert.equal(day.territory,6);
  assert.equal(day.support.irrigation,true);
  assert.ok(day.population>8);
  assert.equal(persisted.planetVersion,5);
  const council=persisted.diplomacy;
  const plans=persisted.strategy.plans;

  assert.equal(persisted.strategy.tick,288);
  assert.ok(Object.values(plans).every(p=>p.history.length===1));
  assert.equal(plans.forest.allies,1);
  console.log('Offline strategy review',Object.values(plans).map(p=>p.policy),plans.forest.allies,'Mossreach ally');
  assert.equal(council.tick,288);
  assert.ok(Object.values(council.agents).every(agent=>agent.last));
  assert.ok(Object.values(council.bonds).some(link=>link.allied));
  assert.ok(Object.values(council.passes).every(pass=>pass.owner));
  for(const kind of ['counter','trade','refusal','border','alliance'])assert.ok(council.events.some(e=>e.kind===kind),kind);
  console.log('Council before reconnect',Object.values(council.bonds).filter(b=>b.allied).length,'alliances',
    Object.values(council.bonds).reduce((n,b)=>n+b.deals,0),'deals',Object.values(council.passes).map(p=>p.owner));
  for(const [id,city] of Object.entries(persisted.regions)){
    assert.equal(city.tick,day.tick);
    assert.ok(city.territory>1 && city[civilizations[id].link[0]]>0,id);
    console.log('Before any reconnect',id,city.population,'residents,',city.territory,'districts');
  }
  console.log('Before any reconnect',day.tick,'steps,',day.population,'settlers,',day.territory,'districts');
  await stop();await start();
  assert.deepEqual(await read(),persisted);
  const {page}=await launch();
  assert.equal(await page.evaluate(()=>ZekNovaGame.forestWorld.tick),288);
  assert.equal(await page.evaluate(ids=>ids.every(id=>ZekNovaGame.buildings.records.some(b=>b.id===id&&b.health>0)),works),true);
  await page.waitForFunction(()=>ZekNovaGame.planetArt.ecology.forestPlots.filter(p=>p.hero&&!p.suppressed).length===6);
  await page.evaluate(()=>{
    const g=ZekNovaGame;
    g.diplomacyShown=true;g.trainingDiplomacyPending=false;g.openingExperience?.finish({skipped:true});
    if(!g.paused)g.togglePause();
  });
  await page.locator('[data-tab=forest]').click();
  const panel=page.locator('.zk-forest');
  await panel.getByText(/24h 0m since last contact/).waitFor();
  assert.equal(await panel.locator('.zk-forest-sites [data-open=true]').count(),6);
  assert.ok(await panel.locator('.zk-forest-history li').count()>=4);
  for(const [id,info] of Object.entries(civilizations)){
    await panel.locator('[data-biome="'+id+'"]').click();
    await panel.getByText(/24h 0m since last contact/).waitFor();
    assert.equal(await panel.locator('h2').innerText(),info.name);
    assert.equal(await panel.locator('.zk-forest-stats strong').count(),6);
    const city=id==='forest'?day:persisted.regions[id];
    assert.equal(await panel.locator('.zk-forest-sites [data-open=true]').count(),city.territory);
    assert.equal(await page.evaluate(key=>{
      const {ecology}=ZekNovaGame.planetArt;
      return ecology.districts.filter(p=>p.biome===key&&p.hero&&!p.suppressed&&ecology.catalog.has(p.type+'_L0')).length;
    },id),city.territory);
    assert.equal(await panel.evaluate(el=>el.scrollWidth<=el.clientWidth),true);
    if(process.env.ZK_FOREST_PREVIEW){
      const file=process.env.ZK_FOREST_PREVIEW;
      await page.screenshot({path:id==='forest'?file:file.replace(/\.png$/, '-'+id+'.png')});
    }
  }
  assert.deepEqual(await page.evaluate(()=>ZekNovaGame.diplomacy),council);
  await page.waitForFunction(()=>ZekNovaGame.planetArt.ecology.borderMarkers.filter(p=>!p.suppressed).length===4);
  await panel.getByRole('button',{name:'Diplomacy'}).click();
  for(const [id,info] of Object.entries(civilizations)){
    await panel.locator('[data-biome="'+id+'"]').click();
    assert.equal(await panel.locator('h2').innerText(),info.name);
    const deals=Object.entries(council.bonds).filter(([pair])=>pair.split('/').includes(id)).reduce((n,[,bond])=>n+bond.deals,0);
    assert.ok((await panel.locator('.zk-council-changes').innerText()).includes(deals+' deals'));
    assert.equal(await panel.locator('.zk-council-peers li').count(),4);
    assert.equal(await panel.locator('.zk-council-passes li').count(),4);
    assert.equal(await panel.locator('.zk-council-log li').count(),council.events.filter(e=>e.parties.includes(id)).length);
    assert.equal(await panel.evaluate(el=>el.scrollWidth<=el.clientWidth),true);
    assert.ok(await panel.locator('.zk-council').isVisible());
    if(process.env.ZK_FOREST_PREVIEW)await page.screenshot({path:process.env.ZK_FOREST_PREVIEW.replace(/\.png$/, '-council-'+id+'.png')});
  }
  await panel.getByRole('button',{name:'Strategy',exact:true}).click();
  for(const id of Object.keys(civilizations)){
    await panel.locator('[data-biome="'+id+'"]').click();
    assert.ok(await panel.locator('.zk-strategy').isVisible());
    assert.equal(await panel.locator('.zk-influence meter').count(),5);
    assert.equal(await panel.locator('.zk-reviews li').count(),1);
    if(id==='forest'){
      const contact=await page.evaluate(()=>ZekNovaGame.worldStrategy.contacts.forest);
      assert.ok(contact.recent.some(e=>e.kind==='priority') && contact.recent.some(e=>e.kind==='build'));
      assert.equal(contact.trust,74);
      assert.equal(await panel.locator('.zk-standing').innerText(),'Ally · 74/100 trust');
      assert.match(await panel.locator('.zk-benefit').innerText(),/Allied forecast/);
    }
    assert.equal(await panel.evaluate(el=>el.scrollWidth<=el.clientWidth),true);
    if(process.env.ZK_FOREST_PREVIEW)await page.screenshot({path:process.env.ZK_FOREST_PREVIEW.replace(/\.png$/, '-strategy-'+id+'.png')});
  }
  await panel.getByRole('button',{name:'Settlement',exact:true}).click();
  await panel.getByText('Resume game').click();
  assert.equal(await page.evaluate(()=>ZekNovaGame.paused),false);
  assert.deepEqual(errors,[]);
  console.log('Five civilizations passed · working outpost, unattended advance, process restart, fresh login, districts and SCOUT briefings');
}
try{
  await start();
  browser=await chromium.launch({args:process.platform==='darwin'?['--use-angle=metal']:[]});
  if(process.argv.includes('--ford'))await exerciseFord(process.argv[3]??'forest');
  else await exercisePlanet();
}finally{
  await browser?.close();
  await stop();
  await rm(directory,{recursive:true,force:true});
}
