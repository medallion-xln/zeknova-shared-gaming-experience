import {chromium} from 'playwright';
import {writeFile} from 'node:fs/promises';
import {authorityServer} from '../tests/helpers/authority-server.mjs';
import {GAMEPLAY_STATES} from '../src/game/GameplayStates.js';
const server=await authorityServer(),browser=await chromium.launch({args:['--use-angle=metal']}),rows=[];
try{
 const p=await browser.newPage({viewport:{width:1000,height:680}});
 await p.goto(server.base+'?game=zeknova&world=zeknova-verdant-reclamation&rev=5');
 const survey=p.getByRole('combobox',{name:'World survey'});
 await p.waitForFunction(()=>!!globalThis.ZekNovaGame?.officerPresentation,null,{timeout:120000});
 for(const entry of GAMEPLAY_STATES){
  const row={number:entry.number,expected:entry.bossId};
  try{
   await survey.selectOption('boss/'+entry.number);
   await p.waitForFunction(id=>{const m=ZekNovaGame.bossManager;return m.config?.id===id&&m.boss?.userData.bossHqModel?.root;},entry.bossId,{timeout:35000});
   Object.assign(row,await p.evaluate(()=>{const g=ZekNovaGame,m=g.bossManager;return {active:m.active,id:m.config.id,biome:m.config.biome,center:m.center.toArray(),phase:m.phase.id,registered:m.config.phases.map(p=>p.id),asset:m.boss.userData.bossHqModel.root.name};}));
  }catch(e){row.error=e.message;}
  finally{
   // This is an asset and phase registration check, not a gameplay victory.
   await p.evaluate(()=>{const m=ZekNovaGame.bossManager;if(m.active)m.cleanup(false);});
   rows.push(row);await writeFile('docs/engine/evidence/zge24/guardian-asset-staging.json',JSON.stringify(rows,null,2));console.log(row.number,row.asset??row.error);
  }
 }
}finally{await browser.close();await server.close();}
