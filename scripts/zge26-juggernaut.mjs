import { chromium } from 'playwright';
import { writeFile } from 'node:fs/promises';
import { authorityServer } from '../tests/helpers/authority-server.mjs';

const output='docs/engine/evidence/zge26',server=await authorityServer();
const browser=await chromium.launch({args:['--use-angle=metal']});
const page=await browser.newPage({viewport:{width:1280,height:800}});
const result={world:'zeknova-verdant-reclamation',role:'juggernaut',actions:[],errors:[]};
page.on('pageerror',e=>result.errors.push(e.message));
const canvas=page.locator('#viewport canvas');
const info=()=>page.evaluate(id=>{
  const g=ZekNovaGame,p=g.player.group.position;
  const list=g.enemies.filter(e=>e.userData.worldJuggernautSlot&&e.userData.health>0).sort((a,b)=>a.position.distanceTo(p)-b.position.distanceTo(p));
  const actor=id?g.enemies.find(e=>e.uuid===id):list[0];
  const sx=actor?.position.x-p.x,sz=actor?.position.z-p.z,yaw=g.officerPresentation.camera.yaw;
  const a=sx*Math.sin(yaw)+sz*Math.cos(yaw),b=-sx*Math.cos(yaw)+sz*Math.sin(yaw);
  return {health:g.player.health,mode:g.mode,actor:actor?{id:actor.uuid,slot:actor.userData.worldJuggernautSlot,
    hp:actor.userData.health,role:actor.userData.juggernautState,position:actor.position.toArray(),rig:!!actor.userData.hqModel,
    distance:actor.position.distanceTo(p),key:Math.abs(a)>Math.abs(b)?a>0?'w':'s':b>0?'d':'a'}:null,
    defeated:g.missionStats.enemiesDefeated};
},result.target);
try{
  await page.goto(server.base+'?game=zeknova&world='+result.world+'&rev=5&qaRank=lieutenant');
  await page.waitForFunction(()=>!!globalThis.ZekNovaGame?.officerPresentation&&ZekNovaGame.enemies.some(e=>e.userData.worldJuggernautSlot)&&!document.querySelector('#zeknova-startup-cover'),null,{timeout:120000});
  await page.getByRole('combobox',{name:'World survey'}).selectOption('visit/highlands');
  await canvas.focus();
  result.before=await info();result.target=result.before.actor.id;
  await page.locator('[data-weapon-id="thunderclaw"]').click();await canvas.focus();
  for(let i=0;i<112;i++){
    const state=await info();
    if(!state.actor||state.actor.hp<=0){result.defeated=true;break;}
    if(i%12===0||!result.actions.length)result.actions.push(state);
    if(state.actor.distance>25&&state.health>30){
      await page.keyboard.down(state.actor.key);await page.waitForTimeout(340);await page.keyboard.up(state.actor.key);
    }
    await page.keyboard.press('z');
    if(i%9===7)await page.keyboard.press('c');
    if(i===8)await page.screenshot({path:output+'/juggernaut-encounter.jpg',quality:83});
    if(state.health<25&&state.health>0&&state.actor.distance<11){
      await page.keyboard.down('s');await page.waitForTimeout(270);await page.keyboard.up('s');
    }
    await page.waitForTimeout(420);
  }
  result.finish=await info();
  result.trace=await page.evaluate(id=>ZekNovaGame.officerPresentation.enemies.filter(a=>a.id===id),result.target);
  result.status=result.defeated&&result.finish.defeated>result.before.defeated&&result.trace.some(a=>a.state==='death'&&a.rigBones>0)?'PASS':'PARTIAL';
} catch(error){result.status='PARTIAL';result.failure=error.message;}
finally{await writeFile(output+'/juggernaut.json',JSON.stringify(result,null,2)+'\n');console.log(result.status,result.failure??'');await browser.close();await server.close();}
