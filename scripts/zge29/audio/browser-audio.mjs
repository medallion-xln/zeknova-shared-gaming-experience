import {attachProbe} from '../../audio/pcm-probe.mjs'; // ZGE-29 copy of scripts/audio/browser-audio.mjs (output redirected)
import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';
import {authorityServer} from '../../../tests/helpers/authority-server.mjs';
import {BOSS_CONFIGS} from '../../../src/game/BossSystem.js';

const renderer=process.argv[2]??'webgl';
const server=await authorityServer({enabled:false});
const browser=await chromium.launch({args:['--use-angle=metal','--enable-unsafe-webgpu','--enable-precise-memory-info']});
const page=await browser.newPage({viewport:{width:1000,height:720}}),errors=[];
const report={requestedRenderer:renderer,errors,exercises:[]};
page.on('pageerror',error=>errors.push(error.message));
const checkpoint=()=>writeFile(new URL('../../../artifacts/zge29/phase6/campaign-'+renderer+'.json',import.meta.url),JSON.stringify(report,null,2)+'\n');
try{
  await page.goto(server.base+'?game=zeknova&'+renderer+'=1');
  await page.getByRole('textbox',{name:'Callsign',exact:true}).fill('ZGE28 Test');
  await page.getByRole('textbox',{name:'Email',exact:true}).fill('zge28@example.invalid');
  await page.getByRole('textbox',{name:'New team name',exact:true}).fill('Audio Lab');
  await page.getByRole('button',{name:'COMPLETE ENLISTMENT',exact:true}).click();
  await page.getByRole('button',{name:'LAUNCH ZEKNOVA',exact:true}).click();
  await page.waitForFunction(()=>!!globalThis.ZekNovaGame?.sound && !document.querySelector('#zeknova-startup-cover'),null,{timeout:120000});
  await page.locator('#viewport canvas').focus();
  await page.keyboard.press('k');
  await page.waitForFunction(()=>ZekNovaGame.sound.engine.context?.state==='running');
  report.backend=await page.evaluate(()=>{const r=ZekNovaGame.renderer;return {webgpu:Boolean(r.backend?.isWebGPUBackend),webgl:Boolean(r.isWebGLRenderer||r.backend?.isWebGLBackend),context:r.getContext?.()?.constructor?.name};});
  await page.evaluate(attachProbe);
  await page.evaluate(()=>{
    const g=ZekNovaGame;
    // This fixture uses a disposable signed-in colony. Keep the first-contact dialog out of the way.
    g.diplomacyShown=true;g.diplomacyOutcome='share';g.paused=false;
  });
  const sample=async(name,fn,delay=420)=>{
    const start=await page.evaluate(()=>window.measured.length);
    await fn();await page.waitForTimeout(delay);
    const rows=await page.evaluate(start=>window.measured.slice(start).map(r=>({...r})),start);
    report.exercises.push({name,audible:[...new Set(rows.filter(r=>r.peak>.0005).map(r=>r.key))],rows});
    await checkpoint();
  };
  await page.waitForFunction(()=>ZekNovaGame.officerPresentation.dimensions.bones>0);
  const resetCourse=()=>page.evaluate(()=>{
    const g=ZekNovaGame,p=g.player,t=g.terrain,yaw=g.officerPresentation.camera.yaw;
    if(!window.walkStart){
      for(let x=-12;x<=12&&!window.walkStart;x+=2)for(let z=16;z<65&&!window.walkStart;z+=2){
        let clear=true;
        for(let d=0;d<23;d+=.5){
          const a=x+d*Math.sin(yaw),b=z+d*Math.cos(yaw);
          if(t.isWaterAt(a,b,.35)||t.isObstacleAt(a,b,.6)){clear=false;break;}
        }
        if(clear)window.walkStart={x,y:t.heightAt(x,z),z};
      }
    }
    if(!window.walkStart)throw Error('No unobstructed walking course');
    p.group.position.copy(window.walkStart);p.velocity.set(0,0,0);p.stamina=100;
  });
  await resetCourse();
  await sample('walk',async()=>{await page.keyboard.down('w');await page.waitForTimeout(1400);await page.keyboard.up('w');});
  await resetCourse();
  await sample('sprint',async()=>{await page.keyboard.down('Shift');await page.keyboard.down('w');await page.waitForTimeout(1400);await page.keyboard.up('w');await page.keyboard.up('Shift');});
  await sample('jump-land',()=>page.keyboard.press('Space'),1100);
  for(const [digit,name,delay] of [['1','pulse',560],['2','rifle',1600],['3','minigun',3100]]){
    await sample(name, async()=>{await page.keyboard.press(digit);await page.keyboard.press('z');},delay);
  }
  await sample('rocket',async()=>{await page.keyboard.press('x');await page.keyboard.press('z');},1100);
  await sample('reload',async()=>{await page.keyboard.press('2');await page.keyboard.press('c');},1400);
  await sample('harvesting',async()=>page.evaluate(async()=>{
    const g=ZekNovaGame,p=g.player.group.position;
    const tree=g.terrain.harvestableTrees.find(t=>t.visible&&!t.userData.falling);
    p.copy(tree.position);p.z+=2;for(let n=0;n<12&&tree.visible&&!tree.userData.falling;n++){g.chopTree(tree);await new Promise(r=>setTimeout(r,360));}
    await new Promise(r=>setTimeout(r,900));
    const rock=g.terrain.mineableRocks.find(t=>t.visible);
    p.copy(rock.position);p.z+=2;
    for(let i=0;i<5&&rock.visible;i++){g.miningCooldownRemaining=0;g.mineRock(rock);await new Promise(r=>setTimeout(r,450));}
  }),500);
  await sample('construction',async()=>page.evaluate(async()=>{
    const g=ZekNovaGame,p=g.player.group.position,m=g.buildings,t=g.terrain;
    Object.assign(g.simulation.resources,{minerals:900,credits:900,iron:900,biomass:900});
    g.selectBuild('power');
    let built;
    for(let x=-48;!built&&x<-22;x+=2)for(let z=14;z<45&&!built;z+=2){
      if(!m.isValidSite('power',x,z,t))continue;
      p.copy(t.findSafeSpawn(x,z+5));built=m.place({x,z},g.simulation.resources,t);
    }
    if(!built)throw Error('No valid Solar Grid site');
    g.selectBuild('power');m.place({x:built.x+1,z:built.z},g.simulation.resources,t);
    await new Promise(r=>setTimeout(r,700));
  }),850);
  for(const role of ['stalker','saboteur','spitter','skyray','burrower','juggernaut']){
    await sample('enemy '+role,()=>page.evaluate(async role=>{
      const g=ZekNovaGame;
      const enemy=g.enemies.find(e=>e.userData.enemyType===role && e.userData.health>0)??g.spawnEnemy(true,role);
      if(enemy?.userData.enemyType!==role)throw Error('Requested '+role+' but game supplied '+enemy?.userData.enemyType);
      enemy.position.copy(g.player.group.position);enemy.position.x+=3;enemy.userData.hostile=true;
      await new Promise(r=>setTimeout(r,550));
      g.damageWeaponTarget(enemy,6,0xffffff,'singularity');
      await new Promise(r=>setTimeout(r,340));
      g.damageWeaponTarget(enemy,3000,0xffffff,'singularity');
    },role),350);
  }
  // These independent encounter fixtures share one browser. Keep the team heartbeat
  // from restoring the previous fixture's arena between phase changes.
  await page.evaluate(()=>{ZekNovaGame.multiplayerRoom?.dispose?.();});
  for(const config of Object.values(BOSS_CONFIGS)){
    await sample('guardian '+config.id,()=>page.evaluate(async id=>{
      const g=ZekNovaGame,m=g.bossManager;if(m.active)m.cleanup(false);
      if(!m.startEncounter({missionId:id,force:true})) throw Error('Encounter rejected '+id);
      g.player.health=100;g.paused=false;g.player.group.position.copy(m.center);g.player.group.position.z+=4;
      // Native emergence allows two seconds before the first scheduled pattern.
      await new Promise(r=>setTimeout(r,1250));
      const approach=()=>{
        // Stage the listening officer next to the current actor for phase and defeat takes.
        const p=g.player;p.clearControls();p.setMoveTarget(null);p.velocity.set(0,0,0);
        const q=m.boss.position;p.group.position.set(q.x+3,g.terrain.heightAt(q.x+3,q.z),q.z);
      };
      const previous=m.debugPlayerDamage;m.debugPlayerDamage=true;
      m.damagePlayer(9,'audio-regression','native-hit');
      for(let phase=0;phase<3;phase++){
        approach();
        m.boss.userData.health=m.maxHealth*[.98,.57,.23][phase];
        // This is a saved-health checkpoint. Set the tracked value as well, so the
        // shield system does not interpret fixture setup as an incoming attack.
        m.lastBossHealth=m.boss.userData.health;
        m.update(.016);
        if(m.phase.id!==m.config.phases[phase].id)throw Error('Unexpected authored phase '+m.phase.id);
        m.schedulePattern(m.config.phases[phase].patterns[0]);
        await new Promise(r=>setTimeout(r,1450));
      }
      m.debugPlayerDamage=previous;
      approach();m.boss.userData.health=0;m.lastBossHealth=0;m.update(.016);
      if(m.active)throw Error('Defeated encounter still active');
    },config.missionId),420);
  }
  report.engine=await page.evaluate(()=>ZekNovaGame.sound.snapshot());
  const expected={walk:['step.'],sprint:['step.'],'jump-land':['move.takeoff','move.land'],pulse:['weapon.pulse'],rifle:['weapon.rifle'],
    minigun:['weapon.minigun','weapon.rotor','weapon.spindown'],rocket:['weapon.rocket','weapon.flight','weapon.explosion'],
    harvesting:['resource.wood','resource.ground','resource.fragments','resource.collect'],construction:['build.complete','build.invalid']};
  for(const {name,audible} of report.exercises){
    let required=expected[name]??[];
    if(name.startsWith('guardian '))required=[1,2,3,'defeat'].map(phase=>'boss.'+name.split(' ')[1]+'.'+phase);
    if(name.startsWith('enemy '))required=['hurt','death'].map(cue=>'enemy.'+name.split(' ')[1]+'.'+cue);
    for(const key of required)assert.ok(audible.some(k=>k.startsWith(key)),name+' missing '+key);
  }
  assert.deepEqual(report.errors,[]);
  console.log(report.exercises.map(({name,audible})=>[name,audible]));
} catch(error){report.failure=error.message;console.error(error.message);process.exitCode=1;}
finally{await checkpoint();await browser.close();await server.close();}
