import assert from 'node:assert/strict';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { GAMEPLAY_STATES } from '../src/game/GameplayStates.js';
import { chromium } from 'playwright';
import { localProjectServer } from '../tests/helpers/local-project-server.mjs';

const server = await localProjectServer();
const directory = await mkdtemp(join(tmpdir(),'traversal-'));
console.log(directory);
const errors = [];
let browser, page;
try {
  browser = await chromium.launch({args:process.platform === 'darwin' ? ['--use-angle=metal'] : []});
  const context = await browser.newContext({viewport:{width:1360,height:850}});
  page = await context.newPage();
  page.on('pageerror', error => errors.push(error.message));
  await context.request.post(server.base+'api/session.php',{data:{
    displayName:'Guardian', email:'guardian@example.invalid',teamName:'Guardian',teamCode:'ART-12',
  }});
  const launch=async()=>{
    await page.goto(server.base+'?game=zeknova'+(process.argv.includes('--webgl')?'&webgl=1':''));
    await page.getByRole('button',{name:'LAUNCH ZEKNOVA'}).click();
    await page.waitForFunction(()=>globalThis.ZekNovaGame?.planetArt?.ready && !document.querySelector('#zeknova-startup-cover'),null,{timeout:120000});
    await page.locator('#viewport canvas').first().focus();
  };
  await launch();
  const wait=fn=>page.waitForFunction(fn,null,{timeout:8000});
  const state=()=>page.evaluate(()=>{
    const g=ZekNovaGame,t=g.traversal;
    return {mask:t.mask,p:g.player.group.position.toArray(),phase:g.officerPresentation.state.phase,
      assist:t.support,robot:g.companionDrone?.state?.traversal,charges:t.charges,mode:g.mode};
  });
  const settle=()=>wait(()=>ZekNovaGame.officerPresentation.state.phase==='grounded');
  async function award(first,last) {
    // Exercise the actual reward and cleanup paths with isolated campaign data.
    await page.evaluate(rows=>{
      const m=ZekNovaGame.bossManager;
      for(const row of rows){
        if(!m.active)m.startEncounter({missionId:row.missionId,force:true});
        if(m.config.missionId!==row.missionId)throw Error('Wrong Guardian');
        m.finish();
      }
    },GAMEPLAY_STATES.slice(first,last));
    await page.waitForFunction(mask=>ZekNovaGame.traversal.mask===mask,2**last-1,{timeout:8000});
  }
  console.log('start',await state());
  assert.equal((await state()).mask,0);
  await award(0,1);
  await page.keyboard.down('Space');
  await wait(()=>ZekNovaGame.traversal.support==='boost');
  console.log('boost',await state());
  await page.keyboard.up('Space');
  await settle();
  await award(1,3);
  const checkpoint=page.waitForResponse(response=>{
    const request=response.request();
    return request.url().includes('api/save.php')&&request.method()==='POST'&&
      Object.keys(request.postDataJSON()?.missionStats?.bossDefeats??{}).length===3;
  });
  await page.locator('#save-button').click();
  assert.ok((await checkpoint).ok());
  await page.waitForFunction(()=>ZGE.persistence().state==='saved');
  const saved=(await (await context.request.get(server.base+'api/save.php')).json()).save;
  assert.equal(Object.keys(saved.missionStats.bossDefeats).length,3);
  await page.evaluate(()=>{localStorage.clear();sessionStorage.clear();});
  await launch();
  console.log('reloaded',await state());
  assert.equal((await state()).mask,7);
  await page.keyboard.press('Escape');
  await page.locator('.zk-pause-tabs [data-tab=traversal]').click({timeout:5000});
  assert.equal(await page.locator('.zk-traversal li[data-ready=true]').count(),3);
  await page.screenshot({path:join(directory,'panel.png')});
  await page.locator('.zk-traversal button').click();
  await page.locator('#viewport canvas').first().focus();
  await wait(()=>!ZekNovaGame.paused);
  const start=await state();
  await page.keyboard.press('t');
  await wait(()=>ZekNovaGame.traversal.charges===0);
  await wait(()=>!ZekNovaGame.traversal.burst);
  const dashed=await state();
  console.log('dash',start,dashed);
  assert.ok(Math.hypot(start.p[0]-dashed.p[0],start.p[2]-dashed.p[2])>1);
  await page.keyboard.press('Space');
  await wait(()=>ZekNovaGame.officerPresentation.state.phase==='fall');
  await page.keyboard.press('Space');
  await wait(()=>ZekNovaGame.traversal.jumpedTwice);
  const second=await state();
  assert.equal(second.phase,'ascent');
  assert.equal(second.robot,'double');
  await settle();
  await award(3,12);
  await page.keyboard.press('Space');
  await wait(()=>ZekNovaGame.officerPresentation.state.phase==='fall');
  await page.keyboard.down('Space');
  await wait(()=>ZekNovaGame.traversal.support==='hover');
  console.log('sky hold',await state());
  await page.screenshot({path:join(directory,'hover.png')});
  await page.keyboard.up('Space');
  await page.keyboard.press('n');
  await wait(()=>ZekNovaGame.traversal.rebound>0);
  await page.keyboard.press('Space');
  await wait(()=>ZekNovaGame.traversal.support==='spring');
  await settle();
  assert.deepEqual(errors,[]);
} catch(error) {
  console.log(errors.slice(0,4),await page?.evaluate(()=>{const g=globalThis.ZekNovaGame;return {mask:g?.traversal?.mask,paused:g?.paused,pos:g?.player?.group?.position?.toArray(),phase:g?.officerPresentation?.state?.phase,modal:document.documentElement.hasAttribute('data-game-input-modal')};}));
  await page?.screenshot({path:join(directory,'error.png')});
  throw error;
} finally {
  await browser?.close();
  await server.close();
}
