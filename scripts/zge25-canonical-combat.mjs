import {chromium} from 'playwright';
import {writeFile} from 'node:fs/promises';
import {authorityServer} from '../tests/helpers/authority-server.mjs';
import assert from 'node:assert/strict';
const out='docs/engine/evidence/zge25',s=await authorityServer(),b=await chromium.launch({args:['--use-angle=metal']});
const report={errors:[]};
try{
 const p=await b.newPage({viewport:{width:1280,height:800}});p.on('pageerror',e=>report.errors.push(e.message));
 await p.request.post(s.base+'api/session.php',{data:{displayName:'Canonical survey',email:'canonical-survey@example.invalid',teamName:'Canonical survey',teamCode:'ZGE25-CANONICAL'}});
 await p.goto(s.base+'?game=zeknova');
 await p.getByRole('button',{name:'LAUNCH ZEKNOVA',exact:true}).click();
 const wait=(fn,args,timeout=20000)=>p.waitForFunction(fn,args,{timeout});
 await wait(()=>!!globalThis.ZekNovaGame?.planetArt?.ready&&ZekNovaGame.officerPresentation?.dimensions.bones>0&&!document.querySelector('#zeknova-startup-cover'),null,125000);
 const training=p.getByText('Leave training early',{exact:true});if(await training.isVisible()){await training.click();await p.getByRole('button',{name:'Skip training and begin patrol'}).click();}
 const state=()=>p.evaluate(()=>({defeats:ZekNovaGame.missionStats.enemiesDefeated,health:ZekNovaGame.player.health,actors:ZekNovaGame.enemies.filter(e=>e.userData.hostile&&!e.userData.isMissionBoss&&!e.userData.worldJuggernautSlot&&e.userData.health>0).map(e=>({id:e.uuid,role:e.userData.enemyType,hp:e.userData.health,rig:!!e.userData.hqModel}))}));
 const canvas=p.locator('#viewport canvas');await canvas.focus();
 await wait(()=>ZekNovaGame.enemies.some(e=>e.userData.hostile&&!e.userData.isMissionBoss&&!e.userData.worldJuggernautSlot&&e.userData.hqModel),null,35000);
 report.before=await state();
 await p.locator('[data-weapon-id="singularity"]').click();await canvas.focus();
 for(let i=0;i<32;i++){
  await p.keyboard.press('z');await p.waitForTimeout(470);
  if((await state()).defeats>report.before.defeats)break;
 }
 report.after=await state();
 report.trace=await p.evaluate(()=>ZekNovaGame.officerPresentation.enemies.filter(a=>['hit','death','attack'].includes(a.state)));
 report.kills=report.after.defeats-report.before.defeats;
 assert.ok(report.kills>0);assert.ok(report.trace.some(a=>a.state==='death'&&a.rigBones>0));
 report.passed=true;
 await p.screenshot({path:out+'/canonical-combat.jpg',quality:88});
}finally{await writeFile(out+'/canonical-combat.json',JSON.stringify(report,null,2));await b.close();await s.close();}
