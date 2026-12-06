import {chromium} from 'playwright';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {authorityServer} from '../tests/helpers/authority-server.mjs';
const server=await authorityServer();
const browser=await chromium.launch({args:['--use-angle=metal']});
const out=process.env.ZGE25_PATROL_EVIDENCE??'docs/engine/evidence/zge25';
await mkdir(out,{recursive:true});
const onlyWorlds=process.argv.slice(2),onlyRegion=process.env.ZGE25_PATROL_REGION;
const record=onlyWorlds.length?await readFile(out+'/enemy-matrix.json','utf8').then(JSON.parse).catch(()=>[]):[];
const regions=['forest','desert','highlands','arctic','wetlands'];
try {
 const worlds=(await(await fetch(server.base+'api/world-library.php')).json()).worlds.filter(w=>w.id!=='zeknova');
 for(const world of worlds.filter(w=>!onlyWorlds.length||onlyWorlds.includes(w.id))){
  const page=await browser.newPage({viewport:{width:1280,height:800}});
  const previous=record.findIndex(r=>r.world===world.id);
  const row={world:world.id,revision:world.published,errors:[],writes:[],contacts:onlyRegion&&previous>=0?record[previous].contacts.filter(c=>c.region!==onlyRegion):[]};
  if(previous<0)record.push(row);else record[previous]=row;
  const dir=out+'/'+world.id;await mkdir(dir,{recursive:true});
  page.on('pageerror',e=>row.errors.push(e.message));
  page.on('request',r=>{if(r.method()!=='GET'&&r.url().includes('/api/'))row.writes.push(r.url());});
  const wait=(fn,arg,time=18000)=>page.waitForFunction(fn,arg,{timeout:time});
  try {
   await page.goto(server.base+'?game=zeknova&world='+world.id+'&rev='+world.published+'&qaRank=lieutenant');
   await wait(()=>globalThis.ZekNovaGame?.officerPresentation?.dimensions.bones>=20&&!document.querySelector('#zeknova-startup-cover'),null,105000);
   const survey=page.getByRole('combobox',{name:'World survey'}),canvas=page.locator('#viewport canvas');
   const photo=(bio,phase)=>page.screenshot({path:dir+'/'+bio+'-'+phase+'.jpg',quality:86});
   for(const region of regions.filter(r=>!onlyRegion||r===onlyRegion)){
    const slot=region+'-patrol',contact={region,slot};row.contacts.push(contact);
    try{
     await survey.selectOption('visit/'+slot);await canvas.focus();
     await wait(id=>ZekNovaGame.enemies.some(e=>e.userData.authoredPatrol===id&&e.userData.health>0&&e.userData.hqModel?.root),slot,25000);
     contact.id=await page.evaluate(slot=>ZekNovaGame.enemies.find(e=>e.userData.authoredPatrol===slot).uuid,slot);
     const state=()=>page.evaluate(id=>{
      const g=ZekNovaGame,e=g.enemies.find(e=>e.uuid===id),u=e?.userData;
      return {enemy:u?{hp:u.health,role:u.enemyType,position:e.position.toArray(),ai:u.perception,roleState:u.roleState,rig:!!u.hqModel}:null,playerHp:g.player.health,player:g.player.group.position.toArray(),defeats:g.missionStats.enemiesDefeated,mode:g.mode,paused:g.paused};
     },contact.id);
     const stage=contact.start=await state();await photo(region,'contact');
     if(stage.enemy.ai==='patrol'){
      // Choose a movement key using native camera-relative axes. No teleport or
      // health changes are applied between approach and defeat.
      const key=await page.evaluate(id=>{
       const g=ZekNovaGame,p=g.player.group.position,e=g.enemies.find(e=>e.uuid===id).position,o=g.officerPresentation.camera.yaw;
       const dz=e.z-p.z,dx=e.x-p.x,a=dx*Math.sin(o)+dz*Math.cos(o),b=-dx*Math.cos(o)+dz*Math.sin(o);
       return Math.abs(a)>Math.abs(b)?a>0?'w':'s':b>0?'d':'a';
      },contact.id);
      await page.keyboard.down(key);await page.waitForTimeout(650);await page.keyboard.up(key);
     }
     await page.waitForTimeout(900);
     contact.beforeFire=await state();
     for(let n=0;n<(region==='wetlands'?47:26);n++){
      const action=await state();
      if(!action.enemy||action.enemy.hp<=0)break;
      if(n%5===0){
        const weapon=n===0||region==='wetlands'&&n>=30?'thunderclaw':'singularity';
        await page.locator('[data-weapon-id="'+weapon+'"]').click();
        await canvas.focus();
      }
      await page.keyboard.press('z');
      if(n===0){await page.waitForTimeout(130);await photo(region,'fire');}
      if(n%9===8)await page.keyboard.press('c');
      if(action.playerHp<35){await page.keyboard.down('s');await page.waitForTimeout(450);await page.keyboard.up('s');}
      await page.waitForTimeout(430);
     }
     await page.waitForTimeout(550);
     contact.end=await state();
     contact.pass=!contact.end.enemy&&contact.end.defeats>stage.defeats;
     contact.trace=await page.evaluate(slot=>({
      ai:ZekNovaGame.worldPatrols.trace.filter(e=>e.id===slot),
      animation:ZekNovaGame.officerPresentation.enemies.filter(e=>e.id===slot),
      shots:ZekNovaGame.officerPresentation.shots.slice(-6),
     }),slot);
     await photo(region,'after');
    }catch(e){contact.error=e.message;}
    console.log(world.id,region,contact.pass??false,contact.error?.split('\n')[0]??contact.end?.enemy?.hp);
    await writeFile(out+'/enemy-matrix.json',JSON.stringify(record,null,2));
   }
  }catch(e){row.failure=e.message;}
  finally{await page.close();await writeFile(out+'/enemy-matrix.json',JSON.stringify(record,null,2));}
 }
}finally{await browser.close();await server.close();}
