import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';
import {chromium} from 'playwright';
import {authorityServer} from '../tests/helpers/authority-server.mjs';

const s=await authorityServer({enabled:false}), b=await chromium.launch({args:['--use-angle=metal']});
const record={checks:[]};
try {
  const p=await b.newPage({viewport:{width:1280,height:800}});
  await p.goto(s.base+'?game=zeknova&safe=1&webgl=1');
  await p.getByRole('textbox',{name:'Callsign',exact:true}).fill('First Landing');
  await p.getByRole('textbox',{name:'Email',exact:true}).fill('landing@example.invalid');
  await p.getByRole('textbox',{name:'New team name',exact:true}).fill('First Landing Survey');
  await p.getByRole('button',{name:'COMPLETE ENLISTMENT',exact:true}).click();
  await p.getByRole('button',{name:'LAUNCH ZEKNOVA',exact:true}).click();
  await p.waitForFunction(()=>globalThis.ZekNovaGame?.planetArt?.ready);
  const sample=()=>p.evaluate(()=>{const g=ZekNovaGame;return {rank:g.user.officerClass, qa:!!g.qaGameplayState,
    defeats:Object.keys(g.missionStats.bossDefeats).length,p:g.player.group.position.toArray(),trained:g._ffDistance??0,
    health:g.player.health,visits:g.missionStats.biomeVisited,team:g.user.teamCode};});
  record.initial=await sample();assert.equal(record.initial.rank,'ensign');assert.equal(record.initial.qa,false);assert.equal(record.initial.defeats,0);
  record.checks.push('Fresh enrollment and unstaged landing');
  for(const key of ['w','a','d','s']){
    await p.keyboard.down(key);
    try {await p.waitForFunction(initial=>{const v=ZekNovaGame.player.group.position;return Math.hypot(v.x-initial[0],v.z-initial[2])>3;},record.initial.p,{timeout:5000});}
    catch{}finally{await p.keyboard.up(key);}
    const now=await sample();if(Math.hypot(now.p[0]-record.initial.p[0],now.p[2]-record.initial.p[2])>2)break;
  }
  record.after=await sample();assert.ok(Math.hypot(record.after.p[0]-record.initial.p[0],record.after.p[2]-record.initial.p[2])>2);
  record.checks.push('Officer moved through live terrain using keyboard input');
  const gathered=()=>p.evaluate(()=>{const g=ZekNovaGame;return (g.missionStats.resourcesCollected??0)+(g.missionStats.treesChopped??0)+g.minedRockIds.size+g.collectedPowerUpIds.size;});
  const initialGather=await gathered();
  for(let attempt=0;attempt<25&&await gathered()===initialGather;attempt++){
    await p.evaluate(()=>{
      const g=ZekNovaGame,near=[g.findNearestResource(40)?.node,g.findNearestTree(40)?.tree,g.findNearestRock(40)?.rock,g.findNearestPowerUp(40)?.powerUp]
        .filter(Boolean).sort((a,b)=>a.position.distanceTo(g.player.group.position)-b.position.distanceTo(g.player.group.position));
      if(near[0]&&near[0].position.distanceTo(g.player.group.position)>6)
        g.player.setMoveTarget(near[0].position);
    });
    await p.keyboard.press('e');await p.waitForTimeout(580);
  }
  record.collected=await gathered()-initialGather;assert.ok(record.collected>0);
  const saved=await p.waitForFunction(async()=>{
    const body=await (await fetch('api/save.php')).json(),save=body.save;
    return save&&((save.missionStats?.resourcesCollected??0)+(save.missionStats?.treesChopped??0)+(save.worldProgress?.minedRockIds?.length??0)+(save.worldProgress?.collectedPowerUpIds?.length??0))>0;
  },null,{timeout:18000});await saved.dispose();
  record.checks.push('A native harvest was recorded in the persistent team save');
  const mode=p.getByRole('button',{name:/ENTER COMMAND MODE/});
  await mode.click();await p.locator('#build-dock').waitFor();
  await p.getByRole('button',{name:/Solar Grid/}).first().click();
  record.checks.push('Construction dock opened and Solar Grid selected');
  record.status='PASS';
} catch(e){record.error=e.message;record.status='FAIL';process.exitCode=1;}
finally{await writeFile('docs/engine/evidence/zge22/fresh-landing.json',JSON.stringify(record,null,2));console.log(JSON.stringify(record));await b.close();await s.close();}
