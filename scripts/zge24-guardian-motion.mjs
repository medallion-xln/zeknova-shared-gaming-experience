import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';
import {authorityServer} from '../tests/helpers/authority-server.mjs';
const output='docs/engine/evidence/zge24',server=await authorityServer(),browser=await chromium.launch({args:['--use-angle=metal']});
const report={world:'zeknova-verdant-reclamation',errors:[],requests:[]};
try{
 const context=await browser.newContext({viewport:{width:1280,height:800}});
 const page=await context.newPage();
 page.on('pageerror',e=>report.errors.push(e.message));
 page.on('request',r=>{if(r.method()!=='GET'&&r.url().includes('/api/'))report.requests.push(r.url());});
 await page.goto(server.base+'#worlds');await page.locator('[data-world="zeknova-verdant-reclamation"]').getByText('Explore / Play').click();
 await page.waitForFunction(()=>globalThis.ZekNovaGame?.officerPresentation?.dimensions?.bones>0&&!document.querySelector('#zeknova-startup-cover'),null,{timeout:120000});
 await page.getByRole('combobox',{name:'World survey'}).selectOption('boss/8');
 await page.waitForFunction(()=>ZekNovaGame.bossManager.boss?.userData.bossHqModel?.root,null,{timeout:90000});
 await page.locator('#viewport canvas').focus();
 const recording=page.evaluate(()=>new Promise(resolve=>{
   const stream=ZekNovaGame.renderer.domElement.captureStream(24);
   const recorder=new MediaRecorder(stream,{mimeType:'video/webm;codecs=vp8'}),parts=[];
   recorder.ondataavailable=e=>parts.push(e.data);
   recorder.onstop=()=>{for(const t of stream.getTracks())t.stop();const reader=new FileReader();reader.onload=()=>resolve(reader.result.split(',')[1]);reader.readAsDataURL(new Blob(parts,{type:'video/webm'}));};
   recorder.start();setTimeout(()=>recorder.stop(),4500);
 }));
 const before=await page.evaluate(()=>{const m=ZekNovaGame.bossManager;return {id:m.config.id,hp:m.boss.userData.health,phase:m.phase.id};});
 await page.keyboard.press('Space');await page.waitForTimeout(90);await page.screenshot({path:output+'/guardian-jump.jpg',quality:86});
 await page.keyboard.press('z');
 await page.waitForFunction(hp=>ZekNovaGame.bossManager.boss?.userData.health<hp,before.hp,{timeout:18000});
 await page.waitForFunction(()=>ZekNovaGame.combatPractice?.phrase?.opened||ZekNovaGame.bossManager.pool.active.length>0,null,{timeout:18000});
 await page.screenshot({path:output+'/guardian-live.jpg',quality:86});
 report.firstPhase=before;report.after=await page.evaluate(()=>{const g=ZekNovaGame,m=g.bossManager;return {hp:m.boss.userData.health,phase:m.phase.id,phrase:g.combatPractice.phrase?.id,player:g.officerPresentation.animations};});
 await writeFile(output+'/guardian-motion.webm',Buffer.from(await recording,'base64'));
 assert.ok(report.after.player.some(p=>p.action==='fire'&&p.rigBones>0));assert.ok(report.after.player.some(p=>p.action==='ascent'&&p.rigBones>0));
 assert.deepEqual(report.requests,[]);assert.deepEqual(report.errors,[]);
 report.passed=true;
}finally{
 await writeFile(output+'/guardian-live.json',JSON.stringify(report,null,2));
 await browser.close();await server.close();
}
