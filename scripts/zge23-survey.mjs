import {chromium} from 'playwright';
import {authorityServer} from '../tests/helpers/authority-server.mjs';
import {writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {createCampaignTiers} from '../src/game/Missions.js';
const output='docs/engine/evidence/zge23',server=await authorityServer(),browser=await chromium.launch({args:process.platform==='darwin'?['--use-angle=metal']:[]});
const all=['verdant-reclamation','shattered-frontier','ashfall-meridian','ancient-convergence','eclipse-basin'];
const ready=page=>page.waitForFunction(()=>!!globalThis.ZekNovaGame?.worldLandscape&&globalThis.ZekNovaGame?.combatPractice&&!document.querySelector('#zeknova-startup-cover'),null,{timeout:120000});
try{
 for(const slug of process.argv.slice(2).length?process.argv.slice(2):all){
  const id='zeknova-'+slug,out=output+'/'+id,ctx=await browser.newContext({viewport:{width:1280,height:800},deviceScaleFactor:1,serviceWorkers:'block'});
  const page=await ctx.newPage();page.setDefaultTimeout(90000);
  const errors=[],mutations=[];page.on('pageerror',e=>{errors.push(e.message);console.error(id,e.message);});
  page.on('request',r=>{if(r.method()==='POST'&&r.url().includes('/api/'))mutations.push(new URL(r.url()).pathname);});
  try{
   await page.goto(server.base+'#worlds');const card=page.locator('[data-world="'+id+'"]');const launch=new URL(await card.getByText('Explore / Play').getAttribute('href'),server.base);launch.searchParams.set('survey','1');await page.goto(launch.href);await ready(page);
   const report={world:id,url:new URL(page.url()).search,viewport:[1280,800],time:new Date(),errors,mutations,measurements:{},guardians:[]};
   const geometryDigest=()=>page.evaluate(async()=>{
    const g=ZekNovaGame,buf=g.terrain.heightGrid,hash=await crypto.subtle.digest('SHA-256',buf);
    return Array.from(new Uint8Array(hash),n=>n.toString(16).padStart(2,'0')).join('');
   });
   report.terrainDigest=await geometryDigest();await page.reload();await ready(page);assert.equal(await geometryDigest(),report.terrainDigest);
   const select=page.getByRole('combobox',{name:'World survey'});
   for(const key of ['overview','forest','desert','highlands','arctic','wetlands','settlement','landmark','arena']){
    if(key!=='overview')await select.selectOption('visit/'+key);
    await select.selectOption(key);
    const biome=['forest','desert','highlands','arctic','wetlands'].includes(key);
    if(biome){
     const perf=await page.evaluate(async()=>{
      const g=ZekNovaGame,r=g.renderer,native=r.render,times=[];let calls=0,triangles=0;
      await new Promise((resolve,reject)=>{const timeout=setTimeout(()=>{r.render=native;reject(Error('No live game frames'));},45000);
       r.render=function(scene,camera,...args){if(scene===g.scene&&camera===g.camera){times.push(performance.now());if(times.length>=102){clearTimeout(timeout);r.render=native;resolve();}}const rr=r.info.render,oldCalls=rr.drawCalls??rr.calls,oldTriangles=rr.triangles;const result=native.call(this,scene,camera,...args);calls=(rr.drawCalls??rr.calls)-oldCalls;triangles=rr.triangles-oldTriangles;return result;};});
      const d=times.slice(13).map((v,i)=>v-times[i+12]).sort((a,b)=>a-b),q=p=>+d[Math.ceil(d.length*p)-1].toFixed(2);
      return {n:d.length,median:q(.50),p95:q(.95),max:q(1),backend:r.backend?.isWebGPUBackend?'WebGPU':'WebGL',lastSubmissionCalls:calls,lastSubmissionTriangles:triangles,memory:r.info.memory??null};
     });
     report.measurements[key]=perf;
    }
    const jpg=await page.evaluate(async()=>{
      const g=ZekNovaGame,r=g.renderer;r.render(g.scene,g.camera);if(r.backend?.isWebGPUBackend)await r.backend.device.queue.onSubmittedWorkDone();return r.domElement.toDataURL('image/jpeg',.91).split(',')[1];
    });
    await writeFile(out+'/'+key+'.jpg',Buffer.from(jpg,'base64'));
   }
   await select.selectOption('');
   report.geometry=await page.evaluate(()=>{
    const g=ZekNovaGame,t=g.terrain,l=g.worldLandscape.land;
    const ok=(x,z)=>!t.isWaterAt(x,z,.32)&&!t.isObstacleAt(x,z,.6);
    const N=89,step=2,coord=i=>(i-44)*step,cell=v=>Math.min(88,Math.max(0,Math.round(v/step)+44)),idx=(x,z)=>cell(z)*N+cell(x),h=(i,j)=>t.heightAt(coord(i),coord(j));
    const [sx,sz]=l.plots[0],start=idx(sx,sz),queue=[start],seen=new Set(queue);
    for(let i=0;i<queue.length;i++){const n=queue[i],a=n%N,b=Math.floor(n/N);for(const [dx,dz] of [[0,1],[0,-1],[1,0],[-1,0]]){const x=a+dx,z=b+dz,k=z*N+x;if(x<0||x>=N||z<0||z>=N||seen.has(k)||!ok(coord(x),coord(z))||Math.abs(h(x,z)-h(a,b))>2.25)continue;seen.add(k);queue.push(k);}}
    function near(x,z,r){for(let dx=-r;dx<=r;dx+=2)for(let dz=-r;dz<=r;dz+=2)if(seen.has(idx(x+dx,z+dz)))return true;return false;}
    const project=globalThis.ZGE.engine.world.getResource('game.project').project;
    const resources=project.worlds.main.entities.filter(e=>e.components.zeknova.kind==='resource').map(e=>{const [x,,z]=e.components.transform.position;return {id:e.id,reachable:near(x,z,2)};});
    return {nativeSeed:t.seed,cells:seen.size,spawnDry:ok(sx,sz),buildable:l.plots.map(([x,z])=>({x,z,clear:t.isBuildable(x,z),reachable:near(x,z,2)})),resources,
     arenas:l.arenas.map(([x,z],i)=>({number:i+1,x,z,reachable:near(x,z,2),center:ok(x,z),lanes:Array.from({length:8},(_,k)=>k*Math.PI/4).filter(a=>[2,4,6,8].every(v=>ok(x+v*Math.cos(a),z+v*Math.sin(a)))).length})),
     minHeight:Math.min(...t.heightGrid),maxHeight:Math.max(...t.heightGrid)};
   });
   report.construction=await page.evaluate(()=>{
    const g=ZekNovaGame,t=g.terrain,b=g.buildings,res=g.simulation.resources,[cx,cz]=g.worldLandscape.land.plots[0];
    const collection=[],before=g.missionStats.resourcesCollected;
    for(const e of t.resourceNodes.filter(n=>n.userData.studioEntityId?.startsWith('deposit-')||n.userData.studioEntityId==='settlement-escrow')){const type=e.userData.resource,value=res[type];g.collectResource(e);collection.push({type,credited:res[type]>value,consumed:!e.visible});}
    const placed=[],selected=b.selectedType;
    for(const type of ['power','water']){
      b.selectedType=type;let record=null;
      for(let ring=0;ring<=10&&!record;ring++)for(let i=0;i<16&&!record;i++){const a=i*Math.PI/8,x=cx+ring*Math.cos(a),z=cz+ring*Math.sin(a);if(b.isValidSite(type,x,z,t))record=b.place({x,z},res,t);}
      placed.push({type,placed:!!record,x:record?.x,z:record?.z});
    }
    b.selectedType=selected;return {placed,collection,resourceEvents:g.missionStats.resourcesCollected-before};
   });
   assert.ok(report.construction.placed.every(p=>p.placed),JSON.stringify(report.construction));
   for(let i=1;i<=12;i++){
    await select.selectOption('boss/'+i);
    if(i===8){
     await page.waitForFunction(()=>!!ZekNovaGame.bossManager.boss?.userData.bossHqModel?.root,null,{timeout:55000});
     await select.selectOption('arena');await page.waitForTimeout(400);
     const photo=await page.evaluate(()=>{const g=ZekNovaGame;g.renderer.render(g.scene,g.camera);return g.renderer.domElement.toDataURL('image/jpeg',.91).split(',')[1];});
     await writeFile(out+'/arena.jpg',Buffer.from(photo,'base64'));await select.selectOption('');
    }
    const row=await page.evaluate(()=>{
     const g=ZekNovaGame,m=g.bossManager;
     if(!m.active)throw Error('Rehearsal did not stage');
     const claims=(g.missionStats.claimedBossRewards??[]).length;
     const row={id:m.config.id,mission:m.config.missionId,biome:m.config.biome,center:[m.center.x,m.center.z],phases:[],peak:0};
     for(const fraction of [.98,.6,.28]){
      m.lastBossHealth=m.boss.userData.health=m.maxHealth*fraction;
      let found=false,sawShot=false;
      for(let k=0;k<370;k++){m.update(.05);row.peak=Math.max(row.peak,m.pool.active.length);sawShot ||= m.pool.active.some(s=>s.patternId.startsWith('score22_'));if(sawShot&&g.combatPractice.phrase?.opened){found=true;break;}}
      row.phases.push({id:m.phase.id,recovery:found});
     }
     m.lastBossHealth=m.boss.userData.health=0;m.update(.05);
     row.resolved=!m.active;row.rehearsalRewards=(g.missionStats.claimedBossRewards??[]).length-claims;return row;
    });
    const anchor=report.geometry.arenas[i-1];row.centerOffset=Math.hypot(row.center[0]-anchor.x,row.center[1]-anchor.z);assert.ok(row.centerOffset<2,'guardian stays within two metres of its staging anchor');assert.ok(row.resolved);assert.equal(row.rehearsalRewards,0);assert.ok(row.phases.every(p=>p.recovery));report.guardians.push(row);
   }
   // Supply the normal readiness director with an in-memory first-mission
   // fixture, and let it route and stage through the production tick.
   const firstMission=createCampaignTiers()[0].missions[0];
   await page.evaluate(mission=>{
     const g=ZekNovaGame,original=g.getMissionContext.bind(g),prepared=original();
     for (const o of mission.subObjectives) {
       if(o.kind==='building')prepared.buildings[o.key]=o.target;
       if(o.kind==='biomeBuilding')prepared.biomes[o.biome].buildings[o.key]=o.target;
       if(o.kind==='biomeEither')prepared.biomes[o.biome].buildings[o.keys[0]]=o.target;
       if(o.kind==='biomeVisit')prepared.biomes[o.biome].visited=true;
       if(o.kind==='biomeResource')prepared.biomes[o.biome].resources=o.target;
       if(o.kind==='biomeStat')prepared.biomes[o.biome].stats[o.key]=o.target;
     }
     g.getMissionContext=()=>({...prepared,bossDefeats:g.missionStats.bossDefeats});
   },firstMission);
   await page.waitForFunction(id=>ZekNovaGame.bossManager.active&&ZekNovaGame.bossManager.config.missionId===id,firstMission.id,{timeout:12000});
   report.campaignStaging=await page.evaluate(()=>{
     const g=ZekNovaGame,m=g.bossManager,p=g.player.group.position,approach=g.worldLandscape.approach(m.config),officerDistance=Math.hypot(approach.x-p.x,approach.z-p.z);
     const center=[m.center.x,m.center.z],mission=m.config.missionId;
     m.lastBossHealth=m.boss.userData.health=0;m.update(.05);
     return {mission,center,officerDistance,earnedReward:!!g.missionStats.bossDefeats[mission]};
   });
   assert.ok(report.campaignStaging.officerDistance<3);
   assert.ok(report.campaignStaging.earnedReward);
   assert.equal(report.guardians.length,12);assert.deepEqual(errors,[]);assert.deepEqual(mutations,[]);await writeFile(out+'/runtime.json',JSON.stringify(report,null,2));
   await page.goto(server.base+'#worlds');await card.locator('img').evaluate(i=>i.decode());await card.screenshot({path:out+'/library.jpg',quality:89});
   await card.getByText('Open in Studio').click();await page.waitForFunction(()=>document.querySelector('#status')?.textContent.includes('Editing the actual ZekNova world'),null,{timeout:120000});
   await page.screenshot({path:out+'/studio.jpg',quality:89});
   console.log('survey',id,JSON.stringify(report.measurements),JSON.stringify(report.geometry));
  }finally{await ctx.close();}
 }
}finally{await browser.close();await server.close();}
