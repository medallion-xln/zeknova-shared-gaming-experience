import { chromium } from 'playwright';
import { writeFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
import { authorityServer } from '../../tests/helpers/authority-server.mjs';
import { GAMEPLAY_STATES } from '../../src/game/GameplayStates.js';
const server=await authorityServer({enabled:false});
const browser=await chromium.launch({args:process.platform==='darwin'?['--use-angle=metal']:[]});
const results=[],errors=[];
try {
  const context=await browser.newContext({viewport:{width:960,height:640}});
  await context.request.post(server.base+'api/session.php',{data:{displayName:'Mission Surveyor',email:'mission-surveyor@example.invalid',teamName:'Planet Survey',teamCode:'PLANET-SURVEY'}});
  for(const state of GAMEPLAY_STATES)for(const kind of ['mission','boss']){
    const page=await context.newPage();page.on('pageerror',err=>errors.push(err.message));
    try {
      await page.goto(server.base+'?game=zeknova&webgl=1&safe=1&'+kind+'='+state.number);
      await page.getByRole('button',{name:'LAUNCH ZEKNOVA',exact:true}).click();
      await page.waitForFunction(({id,kind})=>{const g=globalThis.ZekNovaGame;return g?.qaGameplayState?.missionId===id&&g.planetArt?.ready&&(kind==='mission'||(g.bossManager?.active&&g.planetArt.ecology.court.length>0));},{id:state.missionId,kind},{timeout:90000});
      const row=await page.evaluate(()=>{const g=ZekNovaGame,q=g.qaGameplayState;return {number:q.number,kind:q.kind,mission:q.missionId,officer:g.player.officerClass,boss:g.bossManager.active?g.bossManager.config.name:null,location:[g.player.group.position.x,g.player.group.position.z],court:g.planetArt.ecology.court.length};});
      assert.equal(row.officer,state.rank);if(kind==='boss')assert.equal(row.boss,state.bossName);results.push(row);console.log(kind,state.number,row.mission);
    }finally{await page.close();}
  }
  await writeFile('artifacts/world-rebuild/qa/mission-entry.json',JSON.stringify({results,errors},null,2));assert.deepEqual(errors,[]);
}finally{await browser.close();await server.close();}
