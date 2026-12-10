import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';
import {chromium} from 'playwright';
import {authorityServer} from '../../tests/helpers/authority-server.mjs';
import {attachProbe,arm} from './pcm-probe.mjs';
const server=await authorityServer({enabled:false}),browser=await chromium.launch({args:['--use-angle=metal']});
const page=await browser.newPage({viewport:{width:900,height:650}}),report={errors:[]};page.on('pageerror',e=>report.errors.push(e.message));
try{
  await page.goto(server.base+'?game=zeknova&world=zeknova-verdant-reclamation&webgl=1');
  await page.waitForFunction(()=>globalThis.ZekNovaGame?.sound&&!document.querySelector('#zeknova-startup-cover'));
  await arm(page);await page.evaluate(attachProbe);
  await page.keyboard.press('p');await page.waitForTimeout(300);
  await page.locator('#zk-music-toggle').click();await page.waitForTimeout(250);
  await page.locator('#zk-music-toggle').click();await page.locator('#viewport canvas').focus();await page.keyboard.press('p');
  await page.evaluate(async()=>{
    const g=ZekNovaGame,p=g.player.group.position,{createInteriorCollision}=await import('./src/game/InteriorCollision.js');
    // Enclose the officer in four nearby fixture walls; any direction reaches the existing obstacle solver.
    const boxes=[];for(const sign of [-1,1]){
      boxes.push({min:{x:p.x+sign*1.2-.12,y:p.y-1,z:p.z-2},max:{x:p.x+sign*1.2+.12,y:p.y+3,z:p.z+2}},
        {min:{x:p.x-2,y:p.y-1,z:p.z+sign*1.2-.12},max:{x:p.x+2,y:p.y+3,z:p.z+sign*1.2+.12}});
    }
    window.collisionBefore=g.interiorCollision;g.interiorCollision=createInteriorCollision(boxes);
  });
  await page.keyboard.down('w');await page.waitForTimeout(900);await page.keyboard.up('w');
  await page.evaluate(async()=>{
    const g=ZekNovaGame,p=g.player.group.position,m=g.bossManager,wait=ms=>new Promise(r=>setTimeout(r,ms));
    g.interiorCollision=window.collisionBefore;
    const update=g.updateEnemies,spawn=g.processEnemySpawning;
    g.updateEnemies=()=>{};g.processEnemySpawning=()=>{};
    for(const actor of g.enemies)actor.removeFromParent();g.enemies.length=0;
    const actors=[];
    for(const [i,role] of ['stalker','saboteur','spitter','skyray','burrower'].entries()){
      const actor=g.spawnEnemy(true,role);if(actor?.userData.enemyType!==role)throw Error('Idle fixture '+role);
      actor.position.copy(p);actor.position.z+=i+4;actors.push(actor);
    }
    // Keep each real actor stationary for a complete natural idle interval.
    await wait(10500);
    const burrower=actors.at(-1);
    burrower.userData.roleState='submerged';burrower.userData.stateTimer=15;
    for(let i=0;i<45;i++){g.updateEnemyUnit(burrower,.05);await wait(50);}
    g.updateEnemies=update;g.processEnemySpawning=spawn;
    if(m.active)m.cleanup(false);
    if(!m.startEncounter({missionId:'grid',force:true}))throw Error('Stagger encounter refused');
    p.copy(m.boss.position);p.z+=3;
    for(let i=0;i<5;i++){g.damageWeaponTarget(m.boss,8,0xffffff,'singularity');await wait(125);}
    await wait(400);
  });
  report.rows=await page.evaluate(()=>measured.filter(r=>r.peak>.0005));
  for(const key of ['ui.select','move.contact','impact.metal',...['stalker','saboteur','spitter','skyray','burrower'].map(k=>'enemy.'+k+'.idle')]){
    assert.ok(report.rows.some(r=>r.key===key),key);
  }
  assert.deepEqual(report.errors,[]);
}catch(e){report.failure=e.message;console.error(e);process.exitCode=1;}
finally{await writeFile(new URL('../../docs/engine/evidence/zge28/contact-audio.json',import.meta.url),JSON.stringify(report,null,2)+'\n');await browser.close();await server.close();}
