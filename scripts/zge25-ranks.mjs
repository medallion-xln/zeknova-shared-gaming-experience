import {chromium} from 'playwright';
import {mkdir,writeFile} from 'node:fs/promises';
import {authorityServer} from '../tests/helpers/authority-server.mjs';
const out='docs/engine/evidence/zge25',server=await authorityServer();
const browser=await chromium.launch({args:['--use-angle=metal']});
const rows=[];
try {
 for(const rank of ['ensign','lieutenant','captain']){
  const page=await browser.newPage({viewport:{width:1280,height:800}});
  const row={rank,errors:[],shots:[]};rows.push(row);
  const folder=out+'/'+rank;await mkdir(folder,{recursive:true});
  page.on('pageerror',e=>row.errors.push(e.message));
  const shot=name=>page.screenshot({path:folder+'/'+name+'.jpg',quality:88});
  const wait=(fn,arg,time=60000)=>page.waitForFunction(fn,arg,{timeout:time});
  await page.goto(server.base+'?game=zeknova&world=zeknova-verdant-reclamation&rev=5&qaRank='+rank);
  try{
   await wait(rank=>globalThis.ZekNovaGame?.user.officerClass===rank&&ZekNovaGame.officerPresentation?.dimensions.bones>=20&&!document.querySelector('#zeknova-startup-cover'),rank,110000);
   const info=()=>page.evaluate(()=>{const g=ZekNovaGame,p=g.player;return{dimensions:g.officerPresentation.dimensions,scale:p.group.scale.toArray(),pos:p.group.position.toArray(),health:p.health,camera:g.officerPresentation.camera};});
   row.rest=await info();await shot('rest');
   const canvas=page.locator('#viewport canvas');await canvas.focus();
   await page.keyboard.down('w');await page.waitForTimeout(300);row.walk=await info();await shot('walk');await page.keyboard.up('w');
   await page.keyboard.down('Shift');await page.keyboard.down('s');await page.waitForTimeout(320);row.sprint=await info();await shot('sprint');await page.keyboard.up('s');await page.keyboard.up('Shift');
   await page.keyboard.press('Space');
   await wait(()=>ZekNovaGame.officerPresentation.state.phase==='ascent',null,3000);
   await shot('takeoff');
   await wait(()=>ZekNovaGame.officerPresentation.animations.some(a=>a.action==='land'),null,3800);await shot('grounded');
   row.motion=await page.evaluate(()=>ZekNovaGame.officerPresentation.animations.slice());
   for(const weapon of ['voidsting','singularity','thunderclaw']){
    await wait(()=>performance.now()>Number(ZekNovaGame.rifleBurstActiveUntil??0)&&performance.now()>Number(ZekNovaGame.minigunBurstActiveUntil??0),null,5000);
    await page.locator('[data-weapon-id="'+weapon+'"]').click();await canvas.focus();
    const initial=await page.evaluate(()=>ZekNovaGame.officerPresentation.shots.length);
    await page.mouse.move(710,408);await page.mouse.down({button:'right'});
    await page.mouse.move(713,weapon==='singularity'?363:weapon==='thunderclaw'?459:408,{steps:5});await page.waitForTimeout(260);
    await page.keyboard.press('z');
    try{
     await wait(({weapon,initial})=>{const s=ZekNovaGame.officerPresentation.shots;return s.length>initial&&s.at(-1)?.weapon===weapon;},{weapon,initial},5000);
     await shot(weapon);await page.waitForTimeout(80);
     const data=await page.evaluate(({weapon,initial})=>({camera:ZekNovaGame.officerPresentation.camera,shots:ZekNovaGame.officerPresentation.shots.slice(initial).filter(s=>s.weapon===weapon).slice(0,6)}),{weapon,initial});
     row.shots.push({weapon,...data});
    }catch(e){row.shots.push({weapon,error:e.message});}
    await page.mouse.up({button:'right'});await page.waitForTimeout(270);
   }
  }catch(e){row.failure=e.message;}
  finally{await page.close();await writeFile(out+'/rank-matrix.json',JSON.stringify(rows,null,2));console.log(rank,row.failure??row.shots.map(x=>[x.weapon,x.shots?.[0]?.supportGap,x.shots?.[0]?.barrelErrorDegrees]));}
 }
}finally{await browser.close();await server.close();}
