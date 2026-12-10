import {chromium} from 'playwright';
import {readFile,writeFile} from 'node:fs/promises';
import {authorityServer} from '../tests/helpers/authority-server.mjs';
const out='docs/engine/evidence/zge25',server=await authorityServer();
const b=await chromium.launch({args:['--use-angle=metal']}),selected=process.argv.slice(2);
const rows=selected.length?await readFile(out+'/role-actions.json','utf8').then(JSON.parse):[];
try {
 for(const region of ['forest','desert','highlands'].filter(r=>!selected.length||selected.includes(r))){
  const p=await b.newPage({viewport:{width:1280,height:800}});
  const row={region,err:[]},previous=rows.findIndex(r=>r.region===region);
  if(previous<0)rows.push(row);else rows[previous]=row;
  p.on('pageerror',e=>row.err.push(e.message));
  try{
   await p.goto(server.base+'?game=zeknova&world=zeknova-shattered-frontier&rev=5&qaRank=lieutenant');
   await p.waitForFunction(()=>globalThis.ZekNovaGame?.officerPresentation?.dimensions.bones>=20,null,{timeout:100000});
   const ui=p.getByRole('combobox',{name:'World survey'}),canvas=p.locator('#viewport canvas'),slot=region+'-patrol';
   await ui.selectOption('visit/'+slot);await canvas.focus();
   await p.waitForFunction(slot=>ZekNovaGame.enemies.some(e=>e.userData.authoredPatrol===slot&&e.userData.hqModel),slot,{timeout:20000});
   const observe=()=>p.evaluate(slot=>{
    const g=ZekNovaGame,p=g.player.group.position,e=g.enemies.find(o=>o.userData.authoredPatrol===slot);
    const playerHp=g.player.health,dist=e?e.position.distanceTo(p):null;
    return {playerHp,dist,enemy:e?.userData.enemyType,positions:e?[p.toArray(),e.position.toArray()]:null,building:g.buildings.records.map(r=>({id:r.id,integrity:r.integrity,sabotaged:Number(r.sabotagedUntil??0)>performance.now()})),attack:g.officerPresentation.enemies.some(a=>a.id===slot&&a.state==='attack')};
   },slot);
   row.start=await observe();
   if(region==='highlands'){
    row.fixture=await p.evaluate(()=>{
     // Put an ordinary Solar Grid into the native building manager, for a
     // disposable AI sabotage fixture. The actor itself remains authored.
     const g=ZekNovaGame,t=g.terrain,e=g.enemies.find(actor=>actor.userData.authoredPatrol==='highlands-patrol');
     const x=e.position.x-.7,z=e.position.z+.6;
     g.buildings.addRecord({id:'zge25-sabotage-fixture',type:'power',x,z,y:t.heightAt(x,z),rotation:0,health:1000,maxHealth:1000,integrity:100});
     return {x,z};
    });
    await p.keyboard.down('s');await p.waitForTimeout(1400);await p.keyboard.up('s');
   }
   for(let tries=0;tries<18;tries++){
    const current=await observe();
    if(current.playerHp<row.start.playerHp||current.building.some(r=>r.sabotaged))break;
    if(region==='forest'&&current.dist>2.4){
     const [pos,enemy]=current.positions;
     const yaw=await p.evaluate(()=>ZekNovaGame.officerPresentation.camera.yaw);
     const dx=enemy[0]-pos[0],dz=enemy[2]-pos[2],a=dx*Math.sin(yaw)+dz*Math.cos(yaw),r=-dx*Math.cos(yaw)+dz*Math.sin(yaw);
     const key=Math.abs(a)>Math.abs(r)?a>0?'w':'s':r>0?'d':'a';
     await p.keyboard.down(key);await p.waitForTimeout(440);await p.keyboard.up(key);
    }
    await p.waitForTimeout(380);
   }
   row.finish=await observe();
   row.damage=row.start.playerHp-row.finish.playerHp;
   row.nativeEffect=row.damage>0||row.finish.building.some(r=>r.sabotaged);
   row.trace=await p.evaluate(slot=>ZekNovaGame.officerPresentation.enemies.filter(a=>a.id===slot),slot);
   await p.screenshot({path:out+'/native-'+region+'-action.jpg',quality:88});
  }catch(e){row.failure=e.message;}
  finally{await p.close();await writeFile(out+'/role-actions.json',JSON.stringify(rows,null,2));console.log(row.region,row.nativeEffect,row.damage,row.failure??'');}
 }
}finally{await b.close();await server.close();}
