// Run against an isolated PHP campaign. The local fixtures never write production saves.
import { chromium } from 'playwright';
import fs from 'node:fs/promises';
import { authorityServer } from '../../tests/helpers/authority-server.mjs';
import { GAMEPLAY_STATES } from '../../src/game/GameplayStates.js';
import assert from 'node:assert/strict';
const team=process.argv[2]||'PLANET-SURVEY';
if(!/^[A-Z0-9-]{2,32}$/.test(team))throw Error('Supply a team code');
const out='artifacts/world-rebuild/qa/'+(process.argv[2]?team.toLowerCase()+'/':'');
await fs.mkdir(out,{recursive:true});
const server=await authorityServer({enabled:false});
const browser=await chromium.launch({args:process.platform==='darwin'?['--use-angle=metal']:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const errors=[];
async function enter(label,baseline=false){
  const page=await browser.newPage({viewport:{width:1000,height:660}});
  page.on('pageerror',err=>errors.push(err.message));
  if(baseline)await page.route('**/world/PlanetDirector.js',r=>r.fulfill({contentType:'text/javascript',body:'export class PlanetDirector {install(){return this;}dispose(){}}'}));
  await page.request.post(server.base+'api/session.php',{data:{displayName:label,email:label+'@example.invalid',teamName:'Planet Survey',teamCode:team}});
  await page.goto(server.base+'?game=zeknova&webgl=1&safe=1&mission=1');await page.getByRole('button',{name:'LAUNCH ZEKNOVA',exact:true}).click();
  await page.waitForFunction(base=>!!globalThis.ZekNovaGame?.qaGameplayState&&(base||globalThis.ZekNovaGame?.planetArt?.ready),baseline,{timeout:100000});
  return page;
}
const summary={};
try{
 const page=await enter('SurveyorOne');
 summary.world=await page.evaluate(async states=>{
  const g=ZekNovaGame,t=g.terrain,d=g.planetArt,e=d.ecology,m=g.bossManager;
  g.paused=true;
  const sites=[...e.sites].map(([name,s])=>[name,s.x,s.z]);
  // Compare accepted sites to the original placement function with no new solid footprints.
  const countPads=()=>{const a=[0,0,0,0,0];for(let x=-80;x<=80;x+=3)for(let z=-80;z<=80;z+=3)if(t.isBuildable(x,z))a[Math.min(4,Math.floor((x+90)/36))]++;return a;};
  const after=countPads();let before;
  t.isObstacleAt=e.nativeObstacle;try{before=countPads();}finally{t.isObstacleAt=e.obstacle;}
  const solid=e.discs.every(disc=>t.isObstacleAt(disc.x,disc.z,.35));
  const roster=[];
  for(const state of states){
    if(m.active)m.cleanup(false);
    m.startEncounter({missionId:state.missionId,force:true});d.update(m.center,.5);
    const center=m.center.clone();let clear=[];
    for(let j=0;j<32;j++){const a=j*Math.PI/16,x=center.x+6.8*Math.cos(a),z=center.z+6.8*Math.sin(a);if(Math.max(Math.abs(x),Math.abs(z))<=84&&!t.isObstacleAt(x,z,.75)&&!t.isWaterAt(x,z,.20)&&clear.every(q=>Math.hypot(q[0]-x,q[1]-z)>1.8))clear.push([x,z]);}
    roster.push({mission:state.missionId,boss:m.config.name,court:e.court.length,lanes:clear.length,center:[center.x,center.z]});
    for(const phase of m.config.phases)for(const pattern of phase.patterns){m.schedulePattern(pattern);m.clearTelegraphs();m.pool.clear();}
    m.cleanup(false);
  }
  d.update(g.player.group.position,.5);
  // Navigate using the actual officer update. Gridded planning samples terrain, water,
  // and existing obstacles; no jump or teleport is used between route checkpoints.
  const N=83,xy=k=>[(k%N)*2-82,Math.floor(k/N)*2-82];
  const dry=new Uint8Array(N*N);
  for(let k=0;k<dry.length;k++){const [x,z]=xy(k);dry[k]=!t.isObstacleAt(x,z,1.55)&&!t.isWaterAt(x,z,.65);}
  function nearest(x,z,allowed){let best=-1,dist=Infinity;for(let k=0;k<dry.length;k++)if(dry[k]&&(!allowed||allowed[k]>=0)){const [xx,zz]=xy(k),a=(x-xx)**2+(z-zz)**2;if(a<dist){best=k;dist=a;}}return best;}
  const initial=nearest(-78,25),from=xy(initial),off=g.player;
  off.group.position.set(from[0],t.walkHeightAt(...from),from[1]);off.clearControls();off.flightActive=false;
  let current=initial;const walk=[];
  function travel(x,z,label){
   const parent=new Int32Array(N*N).fill(-1),queue=[current];parent[current]=current;
   for(let j=0;j<queue.length;j++){
    const k=queue[j],[a,b]=xy(k);
    for(const n of [k+1,k-1,k+N,k-N]){
     if(n<0||n>=dry.length||!dry[n]||parent[n]>=0)continue;
     const [c,h]=xy(n);if(Math.hypot(a-c,b-h)>2.01||t.isObstacleAt((a+c)/2,(b+h)/2,1.55)||t.isWaterAt((a+c)/2,(b+h)/2,.65))continue;
     parent[n]=k;queue.push(n);
    }
   }
   const goal=nearest(x,z,parent),route=[];for(let k=goal;k!==current;k=parent[k])route.push(k);
   const dir=off.group.position.clone();let steps=0,blocked=0;
   for(const k of route.reverse()){
    const [a,b]=xy(k);off.clearControls();off.setControl('forward',true);
    for(let j=0;j<35;j++){
     dir.set(a-off.group.position.x,0,b-off.group.position.z);
     if(dir.length()<.28)break;
     const step=off.update(.025,t,dir,true,(x,z)=>g.resolveWaterTraversal(x,z));steps++;
     if(step.blockedByWater||step.blockedByObstacle){blocked++;break;}
    }
    current=k;if(blocked)break;
   }
   off.clearControls();const error=Math.hypot(off.group.position.x-x,off.group.position.z-z);
   walk.push({label,steps,blocked,goalError:+error.toFixed(2)});
  }
  for(const [name,x,z] of [['south forest',-74,23],['south desert',-37,23],['south highlands',1,25],['south arctic',36,25],['south wetlands',73,25],['north wetlands',74,-25],['north arctic',36,-27],['north highlands',0,-24],['north desert',-36,-24],['north forest',-72,-26]])travel(x,z,name);
  for(const row of roster)travel(...row.center,row.mission);
  const fort=e.sites.get('Stronghold'),w=d.walkway;
  const rampChecks=Array.from({length:9},(_,i)=>{const x=w.bounds.cx,z=w.bounds.front-(w.bounds.front-w.bounds.back)*i/8;return {rise:+(t.walkHeightAt(x,z)-t.heightAt(x,z)).toFixed(3),blocked:t.isObstacleAt(x,z,.65)};});
  const builds=[];const manager=g.buildings;
  for(const [i,regionX] of [-72,-36,0,36,72].entries()){
    const order=['power','water','communications','habitat','defense'];
    for(const type of order){
      let placed=null,preview=false,last=null;manager.select(type);
      const cost=manager.effectiveCost(type),stock=Object.fromEntries([...Object.keys(cost),...Object.keys(g.simulation.resources)].map(k=>[k,9999]));
      for(let z=12;z<=56&&!placed;z+=2)for(let x=regionX-13;x<=regionX+13&&!placed;x+=2){
        if(!manager.isValidSite(type,x,z,t))continue;
        const v=off.group.position.clone().set(x,t.heightAt(x,z),z);
        preview=manager.updatePreview(v,t);placed=manager.place(v,stock,t);
        if(!placed)last=[manager.selectedType,manager.canAfford(type,stock),manager.lastConnectionRequirement];
      }
      builds.push({regionX,type,preview,placed:!!placed,last});manager.select(null);
    }
  }
  return {seed:t.seed,sites,solid,rampChecks,buildCellsBefore:before,buildCellsAfter:after,roster,walk,builds};
 },GAMEPLAY_STATES);
 await fs.writeFile(out+'campaign.json',JSON.stringify(summary.world,null,2));console.log('Campaign',JSON.stringify(summary.world.walk),summary.world.builds);
 const peer=await enter('SurveyorTwo');summary.peer=await peer.evaluate(()=>({sites:[...ZekNovaGame.planetArt.ecology.sites].map(([n,s])=>[n,s.x,s.z]),seed:ZekNovaGame.terrain.seed,room:!!ZekNovaGame.multiplayerRoom}));assert.deepEqual(summary.peer.sites,summary.world.sites);
 await page.evaluate(()=>{ZekNovaGame.paused=false;});
 await page.waitForFunction(()=>ZekNovaGame.multiplayerRoom?.remotePlayers?.size>0,null,{timeout:25000});
 await peer.waitForFunction(()=>ZekNovaGame.multiplayerRoom?.remotePlayers?.size>0,null,{timeout:25000});
 summary.peer.mutuallyVisible=true;
 await peer.close();await page.close();
 const frameTest=async baseline=>{
   const page=await enter(baseline?'BaselineFrames':'PlanetFrames',baseline);
   const stats=await page.evaluate(async()=>{
    const g=ZekNovaGame,t=g.terrain;g.player.group.position.set(0,t.heightAt(0,25),25);g.alignExploreCameraToPlayer();
    const gl=document.createElement('canvas').getContext('webgl2'),ext=gl.getExtension('WEBGL_debug_renderer_info');
    const device=gl.getParameter(ext.UNMASKED_RENDERER_WEBGL);gl.getExtension('WEBGL_lose_context')?.loseContext();
    const samples=[];let last=0;
    await new Promise(resolve=>{
     const original=g.renderer.render;
     g.renderer.render=function(scene,camera,...args){const result=original.call(this,scene,camera,...args);
       if(scene===g.scene&&camera===g.camera){const now=performance.now();if(last)samples.push(now-last);last=now;if(samples.length>=150){this.render=original;resolve();}}
       return result;
     };
    });
    const steady=samples.slice(30).sort((a,b)=>a-b),q=p=>Number(steady[Math.floor(steady.length*p)].toFixed(2));
    return {device,viewport:[innerWidth,innerHeight],sampleFrames:steady.length,p50ms:q(.50),p95ms:q(.95),p99ms:q(.99),maxMs:steady.at(-1)};
   });await page.close();return stats;
 };
 if(!process.argv[2]){summary.baseline=await frameTest(true);summary.rebuilt=await frameTest(false);}summary.errors=errors;
 await fs.writeFile(out+'validation.json',JSON.stringify(summary,null,2));console.log('Frames',summary.baseline,summary.rebuilt,'errors',errors);
 assert.ok(summary.world.rampChecks.every(v=>!v.blocked));assert.ok(summary.world.solid);assert.ok(summary.world.builds.every(r=>r.preview&&r.placed));assert.ok(summary.world.roster.every(r=>r.court>=6&&r.lanes>=4));assert.ok(summary.world.walk.every(r=>!r.blocked&&r.goalError<=8));assert.deepEqual(errors,[]);
}finally{await browser.close();await server.close();}
