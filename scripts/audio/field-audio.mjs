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
  await page.evaluate(async()=>{
    const g=ZekNovaGame,m=g.buildings,p=g.player.group.position,wait=ms=>new Promise(r=>setTimeout(r,ms));
    Object.assign(g.simulation.resources,{iron:300,minerals:900,credits:900,biomass:900});
    const rock=g.terrain.mineableRocks.find(r=>r.visible&&r.userData.rockTier==='small');
    p.copy(rock.position);p.z+=2;g.miningCooldownRemaining=0;g.mineRock(rock);await wait(700);
    const id='audio-field-utility';m.addRecord({type:'power',id,x:p.x+2,y:p.y,z:p.z,health:1000,rotation:0});
    const record=m.records.find(r=>r.id===id);
    await wait(700);record.health=130;await wait(600);
    record.health=0;await wait(600);g.repairBuilding(record);await wait(650);
    g.selectWeapon('singularity');g.craftWeaponAmmo();await wait(400);
  });
  await page.keyboard.press('v');await page.waitForTimeout(450);
  await page.evaluate(async()=>{
    const g=ZekNovaGame,p=g.player.group.position,wait=ms=>new Promise(r=>setTimeout(r,ms));
    for(const rank of ['lieutenant','captain']){
      await g.applyOfficerRank(rank);
      g.player.setControl('forward',true);await wait(3000);g.player.setControl('forward',false);await wait(400);
    }
    g.authoredSettings.ambientThreats=true;
    // Seed one encounter per role from normal actors. Advance their own combat state and locomotion.
    for(const role of ['stalker','saboteur','spitter','skyray','burrower']){
      let enemy=g.enemies.find(a=>a.userData.enemyType===role&&a.userData.health>0);
      if(!enemy){
        for(const old of [...g.enemies])if(!old.userData.isMissionBoss){old.removeFromParent();g.enemies.splice(g.enemies.indexOf(old),1);}
        enemy=g.spawnEnemy(true,role);
      }
      if(enemy?.userData.enemyType!==role)throw Error('Unavailable '+role);
      const actor=g.player.group.position,q=enemy.position,u=enemy.userData;
      q.copy(actor);q.z+=role==='saboteur'?7:role==='stalker'?2.4:6;
      u.guardian=false;u.hostile=true;u.attackCooldown=0;u.stateTimer=.15;
      g.player.health=100;
      if(role==='saboteur')g.buildings.addRecord({type:'power',id:'audio-sabotage',x:q.x,y:q.y,z:q.z,health:1000,rotation:0});
      if(role==='burrower'){u.roleState='warning';u.stateTimer=.9;}
      if(role==='spitter'||role==='skyray')g.fireEnemyProjectile(enemy);
      await wait(8200);
    }
  });
  report.rows=await page.evaluate(()=>measured.filter(r=>r.peak>.0005));
  for(const k of ['resource.stone','resource.transfer','build.damage','build.destroy','build.repair','impact.structure','ui.rank'])assert.ok(report.rows.some(r=>r.key===k),k);
  assert.deepEqual(report.errors,[]);
}catch(e){report.failure=e.message;console.error(e);process.exitCode=1;}
finally{await writeFile(new URL('../../docs/engine/evidence/zge28/field-audio.json',import.meta.url),JSON.stringify(report,null,2)+'\n');await browser.close();await server.close();}
