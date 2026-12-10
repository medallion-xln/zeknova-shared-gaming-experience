import {chromium} from 'playwright';
import {mkdir,writeFile,readFile} from 'node:fs/promises';
import {authorityServer} from '../tests/helpers/authority-server.mjs';
const out='docs/engine/evidence/zge24';
const records=[];
const ids=['zeknova','zeknova-verdant-reclamation','zeknova-shattered-frontier','zeknova-ashfall-meridian','zeknova-ancient-convergence','zeknova-eclipse-basin'];
const wanted=process.argv.slice(2);
const server=await authorityServer(),browser=await chromium.launch({args:process.platform==='darwin'?['--use-angle=metal']:[]});
try {
 for(const id of ids.filter(id=>!wanted.length||wanted.includes(id))) {
  const context=await browser.newContext({viewport:{width:1280,height:800}}),page=await context.newPage(),folder=out+'/'+id;
  const result={id,errors:[],warnings:[],sections:{},biomes:{}};records.push(result);
  await mkdir(folder,{recursive:true});
  page.on('pageerror',e=>result.errors.push(String(e)));
  page.on('console',m=>{if(['error','warning'].includes(m.type())&&result.warnings.length<70)result.warnings.push(m.text().slice(0,420));});
  page.setDefaultTimeout(140000);
  const game=fn=>page.evaluate(fn);
  const shot=name=>page.screenshot({path:folder+'/'+name+'.jpg',quality:86,timeout:20000});
  const check=async(name,fn)=>{try{result.sections[name]={ok:true,...await fn()};}catch(error){result.sections[name]={ok:false,error:error.message};console.log(id,name,error.message.split('\n')[0]);}};
  const wait=(fn,arg,timeout=32000)=>page.waitForFunction(fn,arg,{timeout});
  try{
   await page.goto(server.base+'#worlds');
   await page.locator('[data-world="'+id+'"]').getByText(id==='zeknova'?'Play campaign':'Explore / Play',{exact:true}).click();
   if(id==='zeknova'){
    await page.getByRole('textbox',{name:'Callsign',exact:true}).fill('Gameplay Survey');
    await page.getByRole('textbox',{name:'Email',exact:true}).fill('gameplay-survey@example.invalid');
    await page.getByRole('textbox',{name:'New team name',exact:true}).fill('Gameplay Survey');
    await page.getByRole('button',{name:'COMPLETE ENLISTMENT',exact:true}).click();
    await page.getByRole('button',{name:'LAUNCH ZEKNOVA',exact:true}).click();
   }
   await wait(()=>!!globalThis.ZekNovaGame?.officerPresentation&&!document.querySelector('#zeknova-startup-cover'),null,140000);
   await wait(()=>globalThis.ZekNovaGame?.officerPresentation?.dimensions?.bones>0,null,140000);
   if(id==='zeknova')await wait(()=>!!ZekNovaGame.planetArt?.ready,null,120000);
   const read=()=>game(()=>{const g=ZekNovaGame;return {p:g.player.group.position.toArray(),f:g.officerPresentation.camera,dimensions:g.officerPresentation.dimensions,health:g.player.health};});
   result.baseline=await read();await shot('officer-follow');
   if(id==='zeknova-verdant-reclamation'){
    const before=JSON.parse(await readFile(out+'/before-officer.json','utf8'));
    await page.evaluate(before=>{const g=ZekNovaGame;g.paused=true;g.camera.position.fromArray(before.camera);g.camera.quaternion.fromArray(before.quaternion);},before);
    await shot('officer-same-baseline-camera');
    await game(()=>{ZekNovaGame.paused=false;});
   }
   if(id==='zeknova'){
    const training=page.getByText('Leave training early',{exact:true});
    if(await training.isVisible()){await training.click();await page.getByRole('button',{name:'Skip training and begin patrol'}).click();}
   }
   await page.locator('#viewport canvas').focus();
   await check('movement',async()=>{
    const start=(await read()).p;
    for(const key of ['w','d','a','s']){
     await page.keyboard.down(key);await page.waitForTimeout(560);await page.keyboard.up(key);
     const end=(await read()).p,meters=Math.hypot(end[0]-start[0],end[2]-start[2]);
     if(meters>.8)return {meters,key};
    }
    throw Error('No movement from native keyboard');
   });
   await check('camera',async()=>{
    const initial=(await read()).f,box=await page.locator('#viewport canvas').boundingBox();
    await page.mouse.move(box.x+box.width*.55,box.y+box.height*.51);
    await page.mouse.down({button:'middle'});await page.mouse.move(box.x+box.width*.62,box.y+box.height*.53,{steps:5});await page.mouse.up({button:'middle'});
    const after=(await read()).f;
    if(Math.abs(initial.yaw-after.yaw)<.04||after.clearance<.27)throw Error('Orbit or ground clearance failed');
    await shot('orbit');return {initial,after};
   });
   await check('jump',async()=>{
    await page.locator('#viewport canvas').focus();
    const base=(await read()).p[1];
    await page.keyboard.press('Space');await wait(()=>ZekNovaGame.officerPresentation.state.phase==='ascent',null,2500);
    const max=await game(async()=>{let high=-Infinity;for(let i=0;i<35;i++){await new Promise(requestAnimationFrame);high=Math.max(high,ZekNovaGame.player.group.position.y);}return high;});
    await wait(()=>ZekNovaGame.officerPresentation.animations.some(a=>a.action==='land'),null,2500);
    await page.keyboard.press('Space');await page.waitForTimeout(150);await shot('jump');
    await page.waitForTimeout(320);await shot('landing');
    if(max-base<.5||max-base>1.1)throw Error('Jump apex outside contract');
    return {apex:max-base,transitions:await game(()=>ZekNovaGame.officerPresentation.animations)};
   });
   const select=page.getByRole('combobox',{name:'World survey'});
   const biomes=['desert','forest','highlands','arctic','wetlands'];
   const nativeEnemy=biome=>page.evaluate(biome=>ZekNovaGame.enemies.find(e=>e.userData.hostile&&e.userData.health>0&&!e.userData.isMissionBoss&&!e.userData.worldJuggernautSlot&&(biome==='current'||e.userData.authoredPatrol===biome+'-patrol'))?.uuid??null,biome);
   for(const biome of (id==='zeknova'?['current']:biomes)){
    const biomeResult={};result.biomes[biome]=biomeResult;
    try{
     if(biome!=='current')await select.selectOption('visit/'+biome+'-patrol');
     await wait(b=>ZekNovaGame.enemies.some(e=>e.userData.health>0&&e.userData.hostile&&(b==='current'?!e.userData.worldJuggernautSlot:e.userData.authoredPatrol===b+'-patrol')),biome,22000);
     const contact=await nativeEnemy(biome);
     await wait(id=>{const e=ZekNovaGame.enemies.find(e=>e.uuid===id);return !!(e?.userData.hqModel||e?.userData.hqModels);},contact,12000).catch(()=>{});
     biomeResult.contact=await page.evaluate(id=>{const e=ZekNovaGame.enemies.find(e=>e.uuid===id),u=e?.userData;if(!u)return null;return {role:u.enemyType,slot:u.authoredPatrol,model:!!(u.hqModel||u.hqModels),perception:u.perception,position:e.position.toArray()};},contact);
     biomeResult.frames=await game(async()=>{const times=[];for(let i=0;i<102;i++)times.push(await new Promise(requestAnimationFrame));const d=times.slice(13).map((t,i)=>t-times[i+12]).sort((a,b)=>a-b);return {n:d.length,median:d[44],p95:d[84],max:d.at(-1),memory:ZekNovaGame.renderer.info.memory,controller:ZekNovaGame.officerPresentation.costs};});
     if(result.sections.combat?.ok)continue;
     await check('combat',async()=>{
      const enemy=await nativeEnemy(biome);if(!enemy)throw Error('The observed contact left the scene');
      const measure=()=>page.evaluate(id=>{const g=ZekNovaGame,e=g.enemies.find(e=>e.uuid===id);return {hp:e?.userData.health??null,role:e?.userData.enemyType,model:!!(e?.userData.hqModel||e?.userData.hqModels),e:e?.position.toArray(),p:g.player.group.position.toArray(),hpPlayer:g.player.health,shots:g.lastShotAt,defeats:g.missionStats.enemiesDefeated};},enemy);
      const start=await measure();
      await page.waitForTimeout(700);await shot('enemy-contact');
      await page.locator('#viewport canvas').focus();
      for(let count=0;count<110;count++){
       await page.keyboard.press('z');await page.waitForTimeout(count===0?100:265);
       if(count===0)await shot('fire');
       const current=await measure();
       if(current.hp==null||current.hp<=0)break;
       if(current.hpPlayer<26){await page.keyboard.down('s');await page.waitForTimeout(800);await page.keyboard.up('s');}
      }
      let done=await measure();
      if(done.hp===0){await shot('enemy-defeat');await page.waitForTimeout(500);done=await measure();}
      if(done.shots===start.shots||done.hp!==null||!(done.defeats>start.defeats))throw Error('Native fire did not resolve target '+JSON.stringify({start,done}));
      return {start,done};
     });
    }catch(e){biomeResult.error=e.message;}
   }
   result.trace=await game(()=>({officer:ZekNovaGame.officerPresentation.animations,enemy:ZekNovaGame.officerPresentation.enemies,patrols:ZekNovaGame.worldPatrols?.trace??[]}));
   if(id!=='zeknova')await check('refresh',async()=>{await page.reload();await wait(()=>!!globalThis.ZekNovaGame?.officerPresentation,null,140000);return {revision:await page.locator('html').getAttribute('data-game-project-revision')};});
  }catch(e){result.fatal=e.message;console.log('fatal',id,e.message);}
  finally{await context.close();await writeFile(folder+'/report.json',JSON.stringify(result,null,2));console.log('certified samples',id);}
 }
}finally{await browser.close();await server.close();}
