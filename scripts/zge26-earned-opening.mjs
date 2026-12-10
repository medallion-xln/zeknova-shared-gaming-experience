import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { writeFile } from 'node:fs/promises';
import { authorityServer } from '../tests/helpers/authority-server.mjs';
import { walkOfficer } from '../tests/helpers/drive-native-officer.mjs';
import { biomeAt } from '../src/world/Biomes.js';

const output = 'docs/engine/evidence/zge26';
const diagnostic = process.argv.includes('--diagnostic');
const firstMission = process.argv.includes('--first-mission');
const teamCode=process.env.ZGE26_OPENING_TEAM;
const resumeDirectory=process.env.ZGE26_RESUME_DIRECTORY;
const resultPath=output+(diagnostic?(teamCode?'/canonical-spawn-recovery.json':'/canonical-spawn-diagnostic.json'):resumeDirectory?'/earned-resumed-mission.json':firstMission?'/earned-first-mission.json':'/earned-opening.json');
const server = await authorityServer({enabled:false,directory:resumeDirectory??null});
const browser = await chromium.launch({args:['--use-angle=metal']});
const report = {world:'zeknova', earnedGuardians:[], inputs:[], errors:[]};
const page = await browser.newPage({viewport:{width:1280,height:800}});
page.on('pageerror',error=>report.errors.push(error.message));
const canvas=page.locator('#viewport canvas');
const sample=()=>page.evaluate(()=>{
  const g=ZekNovaGame;
  const p=g.player.group.position;
  return { position:g.player.group.position.toArray(), resources:{...g.simulation.resources},
    harvested:g.harvestedTreeIds.size, mined:g.minedRockIds.size, collected:g.missionStats.resourcesCollected,
    structures:g.buildings.records.map(r=>({type:r.type,x:r.x,z:r.z})), missions:Object.keys(g.missionStats.bossDefeats??{}),
    stage:document.querySelector('[aria-label="Field training"]')?.dataset.step, staged:Boolean(g.qaGameplayState),
    rank:g.user.officerClass, mode:g.mode, paused:g.paused, wet:g.terrain.isWaterAt(p.x,p.z,.2), recovery:g.spawnRecovery,
    authoredLandingWet:g.terrain.isWaterAt(0,6,.34),
    blocked:g.terrain.isObstacleAt(p.x,p.z,.34), objective:document.querySelector('[data-mission-clarity]')?.innerText?.slice(0,160) };
});

async function harvest(kind, amounts, steps=125) {
  const inaccessible=new Set();
  for(let step=0;step<steps;step++){
    const current=await sample();
    if(Object.entries(amounts).every(([resource,target])=>current.resources[resource]>=target))return true;
    const target=await page.evaluate(({kind,inaccessible})=>{
      const g=ZekNovaGame,p=g.player.group.position,yaw=g.officerPresentation.camera.yaw;
      const items=kind==='tree'?g.terrain.harvestableTrees:g.terrain.mineableRocks;
      const node=items.filter(item=>item.visible&&!item.userData.falling&&!inaccessible.includes(item.uuid))
        .reduce((best,item)=>!best||item.position.distanceTo(p)<best.position.distanceTo(p)?item:best,null);
      if(!node)return null;
      const {x,z}=node.position;
      const distance=Math.hypot(x-p.x,z-p.z);
      const alternatives=[['w',Math.sin(yaw),Math.cos(yaw)],['s',-Math.sin(yaw),-Math.cos(yaw)],
        ['d',-Math.cos(yaw),Math.sin(yaw)],['a',Math.cos(yaw),-Math.sin(yaw)]];
      const candidates=alternatives.map(([key,dx,dz])=>{
        const tx=p.x+1.5*dx,tz=p.z+1.5*dz;
        const rejected=g.terrain.isObstacleAt(tx,tz,.42)||g.terrain.isWaterAt(tx,tz,.4);
        return {key,cost:Math.hypot(x-tx,z-tz)+(rejected?8:0)};
      }).sort((a,b)=>a.cost-b.cost);
      return {distance,key:candidates[0].key,point:[x,z],target:node.uuid};
    },{kind,inaccessible:[...inaccessible]});
    if(!target)return false;
    if(target.distance>4.8){
      if(!await walkOfficer(page,target.point,{tolerance:3.8,attempts:2,maxSteps:17})){
        await page.keyboard.down(target.key);
        await page.waitForTimeout(320);
        await page.keyboard.up(target.key);
        const after=await sample();
        if(Math.hypot(after.position[0]-target.point[0],after.position[2]-target.point[1])>=target.distance-.5)inaccessible.add(target.target);
      }
    }else{
      await page.keyboard.press('e');
      await page.waitForTimeout(kind==='rock'?600:430);
    }
    report.inputs.push({kind,...target});
  }
  return false;
}

async function placePower(region) {
  const before=(await sample()).structures.length;
  await page.locator('#mode-button').click();
  try{
    await page.locator('[data-build="power"]').click();
    await page.waitForTimeout(400);
    const sites=await page.evaluate(async target=>{
      const {biomeAt}=await import('./src/world/Biomes.js');
      const g=ZekNovaGame, bounds=g.renderer.domElement.getBoundingClientRect(),out=[];
      for(const y of [.53,.61,.69,.44,.38,.77])for(const x of [.48,.41,.59,.32,.68,.25,.75]){
        const sx=bounds.left+x*bounds.width,sy=bounds.top+y*bounds.height;
        if(document.elementFromPoint(sx,sy)!==g.renderer.domElement)continue;
        g.raycaster.setFromCamera({x:x*2-1,y:1-y*2},g.camera);
        const hit=g.raycaster.intersectObject(g.terrain.mesh,false)[0];
        if(hit&&(!target||biomeAt(hit.point.x).id===target)&&g.buildings.isValidSite('power',hit.point.x,hit.point.z,g.terrain))out.push([sx,sy]);
      }
      return out;
    },region);
    for(const [x,y] of sites.slice(0,10)){
      await page.mouse.click(x,y);
      if((await sample()).structures.length>before){
        if(!region)await page.screenshot({path:output+'/earned-opening-construction.jpg',quality:86});
        return true;
      }
    }
    return false;
  }finally{
    await page.locator('#mode-button').click();
    await canvas.focus();
  }
}

const missionFacts=()=>page.evaluate(async()=>{
  const {bossReadiness}=await import('./src/game/Missions.js');
  const g=ZekNovaGame;
  const {checks}=bossReadiness('grid',g.getMissionContext());
  const manager=g.bossManager;
  return { checks, guardian:manager.active?{id:manager.config.id,hp:manager.boss.userData.health,phase:manager.phase.id}:null,
    earned:Object.keys(g.missionStats.bossDefeats??{}),playerHp:g.player.health };
});

async function approachRegion(x,name) {
  const choices=await page.evaluate(x=>{
    const g=ZekNovaGame,t=g.terrain,p=g.player.group.position,bank=Math.sign(p.z-t.riverCenterAt(p.x))||1;
    const positions=[];
    for(const offset of [15,19,24,28,33,40]){
      const safe=t.findSafeSpawn(x,t.riverCenterAt(x)+offset*bank);
      if(!positions.some(point=>Math.hypot(point[0]-safe.x,point[1]-safe.z)<2))positions.push([safe.x,safe.z]);
    }
    return positions;
  },x);
  for(const point of choices){
    if(await walkOfficer(page,point,{tolerance:1.75})&&await placePower(name))return true;
  }
  return false;
}

async function runFirstMission(){
  await canvas.focus();
  report.firstMission={visits:[],fight:[]};
  const resolveFirstContact=async()=>{
    const choice=page.locator('#diplomacy-modal [data-diplomacy="negotiate"]');
    if(await choice.isVisible()){
      await choice.click();await canvas.focus();
      report.firstMission.firstContact='Negotiate a Safe Zone';
    }
  };
  for(const [x,name] of [[-36,'desert'],[-72,'forest'],[0,'highlands'],[36,'arctic'],[72,'wetlands']]){
    report.firstMission.currentRegion=name;
    await writeFile(resultPath,JSON.stringify(report,null,2)+'\n');
    if((await sample()).structures.some(record=>record.type==='power'&&biomeAt(record.x).id===name)){
      report.firstMission.visits.push({name,placed:true,existingOpeningPlacement:true,facts:await missionFacts()});
      continue;
    }
    assert.ok(await harvest('tree',{credits:12},80),`Unable to earn construction credits for ${name}`);
    assert.ok(await harvest('rock',{iron:8,minerals:24},80),`Unable to earn construction minerals for ${name}`);
    const placed=await approachRegion(x,name);
    await resolveFirstContact();
    const facts=await missionFacts();
    report.firstMission.visits.push({name,placed,facts});
    await writeFile(resultPath,JSON.stringify(report,null,2)+'\n');
    assert.ok(placed,`No valid normal Solar Grid placement completed in ${name}`);
  }
  const training=page.getByText('Leave training early',{exact:true});
  if(await training.isVisible()){
    await training.click();await page.getByRole('button',{name:'Skip training and begin patrol'}).click();
    report.firstMission.leftTrainingThroughUI=true;
  }
  await canvas.focus();
  await resolveFirstContact();
  const desert=await page.evaluate(()=>{
    const g=ZekNovaGame,t=g.terrain,p=g.player.group.position,bank=Math.sign(p.z-t.riverCenterAt(p.x))||1;
    const target=t.findSafeSpawn(-36,t.riverCenterAt(-36)+16*bank);
    return [target.x,target.z];
  });
  await walkOfficer(page,desert,{tolerance:3});
  await page.waitForFunction(()=>ZekNovaGame.bossManager.active&&ZekNovaGame.bossManager.config.id==='desert_sunscar_colossus',null,{timeout:14000});
  report.firstMission.guardianEntered=true;
  await resolveFirstContact();
  await page.screenshot({path:output+'/earned-sunscar.jpg',quality:86});
  await page.locator('[data-weapon-id="thunderclaw"]').click();await canvas.focus();
  for(let step=0;step<270;step++){
    const facts=await missionFacts();
    if(step%10===0)report.firstMission.fight.push(facts);
    if(facts.earned.includes('grid')){report.earnedGuardians.push('grid');break;}
    if(!facts.guardian&&step>5)break;
    await page.keyboard.press('z');
    if(step%12===6)await page.keyboard.press('c');
    if(step%17===9)await page.keyboard.press('q');
    if(step%5===0){
      const side=step%10===0?'d':'a';await page.keyboard.down(side);await page.waitForTimeout(220);await page.keyboard.up(side);
    }
    await page.waitForTimeout(350);
  }
  report.firstMission.finish=await missionFacts();
  if(report.earnedGuardians.includes('grid')){
    await page.waitForFunction(async()=>Boolean((await (await fetch('./api/save.php')).json()).save?.missionStats?.bossDefeats?.grid),null,{timeout:25000,polling:500});
    report.firstMission.durable=true;
  }
}

try {
  if(teamCode){
    const response=await page.request.post(server.base+'api/session.php',{data:{displayName:'Opening field officer',
      email:'zge26-campaign@example.invalid',teamName:'ZGE26 Campaign Survey',teamCode}});
    assert.equal(response.status(),201);
  }
  await page.goto(server.base+'?game=zeknova');
  if(!teamCode){
    await page.getByRole('textbox',{name:'Callsign',exact:true}).fill('Opening field officer');
    await page.getByRole('textbox',{name:'Email',exact:true}).fill('zge26-campaign@example.invalid');
    await page.getByRole('textbox',{name:'New team name',exact:true}).fill('ZGE26 Campaign Survey');
    await page.getByRole('button',{name:'COMPLETE ENLISTMENT',exact:true}).click();
  }
  await page.getByRole('button',{name:'LAUNCH ZEKNOVA',exact:true}).click();
  await page.waitForFunction(()=>globalThis.ZekNovaGame?.officerPresentation?.dimensions.bones>=20&&!document.querySelector('#zeknova-startup-cover'),null,{timeout:125000});
  report.initial=await sample();assert.equal(report.initial.staged,false);assert.equal(report.initial.missions.length,0);
  await canvas.focus();
  if(resumeDirectory&&firstMission){
    assert.ok(report.initial.structures.some(r=>r.type==='power'),'Saved campaign checkpoint was not restored');
    report.afterReload=report.initial;
    report.persisted=true;
    report.status='Resumed an earned campaign checkpoint';
    await writeFile(resultPath,JSON.stringify(report,null,2)+'\n');
    await runFirstMission();
  }else if(diagnostic){
    for(const key of ['w','a','s','d']){
      await page.keyboard.down(key);await page.waitForTimeout(500);await page.keyboard.up(key);
      const state=await sample();report.inputs.push({key,position:state.position,wet:state.wet,blocked:state.blocked});
    }
    report.status='Spawn diagnostic captured';
  }else{
  report.earnedTimber=await harvest('tree',{timber:1,credits:12});
  report.earnedIron=await harvest('rock',{iron:8});
  report.afterHarvest=await sample();
  assert.ok(report.earnedTimber&&report.earnedIron,'Ordinary input did not earn required Solar Grid materials within the control window');
  report.built=await placePower();assert.ok(report.built,'No Solar Grid placement succeeded through normal construction controls');
  report.afterBuild=await sample();
  await page.screenshot({path:output+'/earned-opening-construction.jpg',quality:86});
  await page.waitForFunction(async()=>{
    const response=await fetch('./api/save.php');
    return response.ok&&(await response.json()).save?.buildings?.some(r=>r.type==='power');
  },null,{timeout:25000,polling:500});
  report.persisted=true;
  await page.reload();await page.getByRole('button',{name:'LAUNCH ZEKNOVA',exact:true}).click();
  await page.waitForFunction(()=>!!globalThis.ZekNovaGame?.officerPresentation&&!document.querySelector('#zeknova-startup-cover'),null,{timeout:125000});
  report.afterReload=await sample();assert.ok(report.afterReload.structures.some(r=>r.type==='power'));
  report.status='PASS for earned opening and reload';
  await writeFile(resultPath,JSON.stringify(report,null,2)+'\n');
  if(firstMission)await runFirstMission();
  }
}catch(error){
  report.status='PARTIAL';report.failure=error.message;
  if(!page.isClosed())await page.screenshot({path:output+'/earned-opening-diagnostic.jpg',quality:86}).catch(()=>{});
}finally{
  await writeFile(resultPath,JSON.stringify(report,null,2)+'\n');
  console.log(report.status,report.failure??'');
  await browser.close();await server.close();
}
