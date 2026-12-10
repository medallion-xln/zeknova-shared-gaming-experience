import {chromium} from 'playwright';
import {localProjectServer} from '../tests/helpers/local-project-server.mjs';
import {writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
const server=await localProjectServer({subpath:'zeknova'}),browser=await chromium.launch({args:['--use-angle=metal']});
const report={worlds:[],teamWrites:[],errors:[]};
try{
 const ctx=await browser.newContext({viewport:{width:1280,height:800}});
 const enrollment=await ctx.request.post(server.base+'api/session.php',{data:{displayName:'World Isolation Survey',email:'worlds@example.invalid',teamName:'World Isolation Survey',teamCode:'LIBRARY-23'}});assert.equal(enrollment.status(),201);
 const baseline=await(await ctx.request.get(server.base+'api/save.php')).json();
 const registry=await(await ctx.request.get(server.base+'api/world-library.php')).json();
 for(const world of registry.worlds.filter(w=>w.id!=='zeknova')){
  const studio=await ctx.newPage();await studio.goto(server.base+'examples/studio/?world='+world.id);
  await studio.waitForFunction(()=>document.querySelector('#status')?.textContent.includes('Editing the actual ZekNova world'),null,{timeout:100000});
  const [play]=await Promise.all([ctx.waitForEvent('page',{timeout:90000}),studio.getByRole('link',{name:'Play ZekNova ↗'}).click()]);
  play.on('pageerror',e=>report.errors.push(e.message));
  play.on('request',r=>{if(r.method()!=='GET'&&r.url().includes('/api/'))report.teamWrites.push(r.url());});
  await play.waitForFunction(()=>!!globalThis.ZekNovaGame?.combatPractice&&!document.querySelector('#zeknova-startup-cover'),null,{timeout:100000});await play.bringToFront();
  assert.equal(new URL(play.url()).searchParams.get('world'),world.id);
  const start=await play.evaluate(()=>ZekNovaGame.player.group.position.toArray());
  let distance=0;
  for(const key of ['w','a','d','s']){
   await play.keyboard.down(key);try{await play.waitForFunction(p=>{const v=ZekNovaGame.player.group.position;return Math.hypot(v.x-p[0],v.z-p[2])>2;},start,{timeout:1600});}catch{}finally{await play.keyboard.up(key);}
   distance=await play.evaluate(p=>{const v=ZekNovaGame.player.group.position;return Math.hypot(v.x-p[0],v.z-p[2]);},start);if(distance>2)break;
  }
  const row={id:world.id,revision:world.revision,playtest:true,movementMeters:+distance.toFixed(2)};
  const local=await play.evaluate(async()=>{const g=ZekNovaGame,e=g.terrain.resourceNodes.find(o=>o.userData.studioEntityId==='settlement-escrow');g.collectResource(e);const observation={id:g.user.teamCode,credits:g.simulation.resources.credits,realOfficer:g.user.email==='worlds@example.invalid'};await g.save();return observation;});
  assert.equal(local.id,world.id);assert.equal(local.realOfficer,false);assert.ok(local.credits>=40);row.collectibleCredits=local.credits;
  if(world.id==='zeknova-ancient-convergence'){
   await play.getByRole('combobox',{name:'World survey'}).selectOption('trail');
   // Stage visits to each authored station, then wait for the real proximity rule.
   for(let i=0;i<3;i++){
    await play.evaluate(i=>{const g=ZekNovaGame,l=g.worldLandscape,node=ZGE.engine.world.getResource('game.project').bindings.get(l.land.trail.steps[i].entity).object;g.player.group.position.copy(node.position);g.player.setMoveTarget?.(null);},i);
    await play.waitForFunction(i=>ZekNovaGame.worldLandscape.trailStep===i+1,i,{timeout:5000});
   }
   row.alignmentSteps=3;
  }
  await play.close();await studio.close();assert.deepEqual(await(await ctx.request.get(server.base+'api/save.php')).json(),baseline);row.teamSaveUnchanged=true;report.worlds.push(row);console.log(JSON.stringify(row));
 }
 assert.deepEqual(report.teamWrites,[]);assert.deepEqual(report.errors,[]);
 assert.ok(report.worlds.every(w=>w.movementMeters>2));
}finally{await writeFile('docs/engine/evidence/zge23/studio-playtests.json',JSON.stringify(report,null,2));await browser.close();await server.close();}
