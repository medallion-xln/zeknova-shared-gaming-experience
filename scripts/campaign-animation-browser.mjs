// Run with node scripts/campaign-animation-browser.mjs [--webgl] [--record].
import {GAMEPLAY_STATES} from '../src/game/GameplayStates.js';
import assert from 'node:assert/strict';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { localProjectServer } from '../tests/helpers/local-project-server.mjs';

const server = await localProjectServer();
const directory = await mkdtemp(join(tmpdir(),'performance-'));
console.log(directory);
const errors = [];
let browser;
try {
  browser = await chromium.launch({args:process.platform === 'darwin' ? ['--use-angle=metal'] : []});
  const context = await browser.newContext({viewport:{width:1280,height:800},recordVideo:process.argv.includes('--record') ? {dir:directory,size:{width:1280,height:800}} : undefined});
  const page = await context.newPage();
  page.on('pageerror', error => {errors.push(error.message);console.log('ERROR',error.message)});
  await context.request.post(server.base+'api/session.php',{data:{
    displayName:'Nova', email:'nova@example.invalid',teamName:'Atlas',teamCode:'ART-12',
  }});
  const capture=name=>page.screenshot({path:join(directory,name+'.png')});
  await page.goto(server.base+'?game=zeknova&qaRank=ensign'+(process.argv.includes('--webgl')?'&webgl=1':''));
  await page.getByRole('button',{name:'LAUNCH ZEKNOVA'}).click();
  await page.waitForFunction(()=>globalThis.ZekNovaGame?.planetArt?.ready && ZekNovaGame.officerPresentation?.dimensions?.bones>20 && !document.querySelector('#zeknova-startup-cover'),null,{timeout:120000});
  await page.locator('#viewport canvas').first().focus();
  const wait=fn=>page.waitForFunction(fn,null,{timeout:30000});
  const intro=async row=>{
    await page.evaluate(row=>{
      const g=ZekNovaGame,m=g.bossManager;
      if(m.active)m.cleanup(false);
      if(!m.startEncounter({missionId:row.missionId,force:true}))throw Error(row.missionId);
      m.debugPlayerDamage=false;
      const p=g.player.group.position;
      for(let i=0;i<32;i++){
        const a=i*Math.PI/16,x=m.center.x+7*Math.cos(a),z=m.center.z+7*Math.sin(a);
        if(g.terrain.isWaterAt(x,z,.4)||g.terrain.isObstacleAt(x,z,.6))continue;
        p.set(x,g.terrain.walkHeightAt(x,z,false),z);
        break;
      }
      g.player.setMoveTarget(null);
    },row);
    await wait(()=>ZekNovaGame.bossManager.elapsed>.69).catch(async err=>{
      console.log(await page.evaluate(()=>{const g=ZekNovaGame,m=g.bossManager;return [g.paused,m.elapsed,m.active,m.config?.id,g.player.health,g.mode,g.player.group.position.toArray()]}));throw err;
    });
    const card=page.locator('.zk-guardian-intro');
    assert(await card.isVisible(),row.bossName);
    assert.equal(await card.locator('strong').textContent(),row.bossName);
    const info=await page.evaluate(()=>{
      const g=ZekNovaGame,b=g.bossManager.boss;
      const height=(b.userData.bossHqBounds?.height??2.2)*b.scale.y;
      const center=b.position.clone();center.y+=height*.5;
      const ndc=center.project(g.camera);
      return {x:ndc.x,y:ndc.y,marker:b.getObjectByName('bossWeakPoint')?.layers.mask};
    });
    assert(Math.abs(info.x)<.32&&Math.abs(info.y)<.42,JSON.stringify(info));
    assert.equal(info.marker,0);
    console.log(row.number,row.bossName,info);
    await capture('intro-'+row.number+(page.viewportSize().width===390?'-mobile':''));

  };
  // Simulate isolated events on an ephemeral save, then run the actual
  // encounter manager, renderer and camera at normal speed.
  await page.evaluate(()=>{
    const g=ZekNovaGame;
    g.processEnemySpawning=()=>{};
    g.updateEnemyUnit=()=>{};
  });
  await wait(()=>ZekNovaGame.companionDrone?.state?.stats?.frames>12);
  const reaction=async kind=>{
    await page.waitForFunction(kind=>ZekNovaGame.companionDrone.state.reaction===kind&&
      ZekNovaGame.scene.getObjectByName('SCOUT reaction')?.visible,kind,{timeout:14000});
    await page.waitForTimeout(235);
    await capture(kind);
    await wait(()=>!ZekNovaGame.companionDrone.state.reaction);
  };
  await page.evaluate(()=>ZekNovaGame.player.health-=8);
  await reaction('concern');
  await page.evaluate(()=>ZekNovaGame.player.health+=8);
  await reaction('relief');
  await page.evaluate(()=>{const g=ZekNovaGame;g.missionStats.bossDefeats.grid=true;g.traversal.sync();});
  await reaction('victory');
  await page.evaluate(()=>ZekNovaGame.traversal.assist('dash'));
  await reaction('assist');
  const restored=()=>page.evaluate(()=>{
    const g=ZekNovaGame;
    return !!g.bossManager.boss.getObjectByName('bossWeakPoint').layers.mask&&
      !document.documentElement.classList.contains('zk-introducing')&&!g.planetArt.ecology.introFocus;
  });
  for(const row of GAMEPLAY_STATES){
    await intro(row);
    if(row.number===1){
      await page.keyboard.press('KeyW');
      await wait(()=>document.querySelector('.zk-guardian-intro').hidden);
      await page.waitForTimeout(200);
      assert.equal(await page.locator('.zk-guardian-intro').isVisible(),false);
    }
    if(row.number===1)assert(await restored());
    if(process.argv.includes('--record')&&row.number!==1)await wait(()=>ZekNovaGame.bossManager.elapsed>1.95);
    if(row.number===3){
      await wait(()=>ZekNovaGame.guardianCounters.active);
      assert.equal(await page.locator('.zk-guardian-intro').isVisible(),false);
      assert(await restored());
      await capture('cue');
    }
  }
  await page.emulateMedia({reducedMotion:'reduce'});
  await page.setViewportSize({width:390,height:844});
  await intro(GAMEPLAY_STATES[4]);
  await page.keyboard.press('Space');
  await wait(()=>document.querySelector('.zk-guardian-intro').hidden);
  assert(await restored());
  assert.deepEqual(errors,[]);
  await context.close();
}finally{await browser?.close();await server.close();}
