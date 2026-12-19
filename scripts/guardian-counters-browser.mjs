import assert from 'node:assert/strict';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { GAMEPLAY_STATES } from '../src/game/GameplayStates.js';
import { chromium } from 'playwright';
import { localProjectServer } from '../tests/helpers/local-project-server.mjs';

const server = await localProjectServer();
const directory = await mkdtemp(join(tmpdir(),'guardian-'));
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
  await page.goto(server.base+'?game=zeknova&boss=3'+(process.argv.includes('--webgl')?'&webgl=1':''));
  await page.getByRole('button',{name:'LAUNCH ZEKNOVA'}).click();
  await page.waitForFunction(()=>globalThis.ZekNovaGame?.planetArt?.ready && !document.querySelector('#zeknova-startup-cover'),null,{timeout:120000});
  await page.locator('#viewport canvas').first().focus();
  const status=()=>page.evaluate(()=>{
    const g=ZekNovaGame,m=g.bossManager,c=g.guardianCounters?.active;
    return {id:m.config?.id,active:m.active,elapsed:m.elapsed,phase:m.phase?.id,mode:g.mode,health:g.player.health,
      paused:g.paused,step:c?.step.kind,won:c?.won,at:m.nextAttackAt,index:m.attackIndex,pos:g.player.group.position.toArray(),
      jump:g.officerPresentation?.state?.phase};
  });
  console.log(await status());
  await page.waitForFunction(()=>ZekNovaGame.guardianCounters?.active?.step.kind==='jump',null,{timeout:20000});
  await page.waitForFunction(()=>ZekNovaGame.guardianCounters.active.step.end-ZekNovaGame.bossManager.elapsed<1.55);
  await page.screenshot({path:join(directory,'cue.png')});
  await page.waitForFunction(()=>{
    const g=ZekNovaGame,c=g.guardianCounters.active;
    return c?.step.kind==='jump' && c.step.end-g.bossManager.elapsed<.51 && !c.until;
  },null,{timeout:30000});
  assert.equal(await page.locator('.guardian-counter strong').textContent(),'Press SPACE NOW');
  const rise=page.evaluate(()=>new Promise(resolve=>{
    const g=ZekNovaGame, p=g.player.group.position, ground=p.y;
    let peak=0,n=0;
    function frame(){
      peak=Math.max(peak,p.y-ground);
      if((peak>0 && g.officerPresentation.state.phase==='grounded')||++n>250)resolve({peak,ground,y:p.y});
      else requestAnimationFrame(frame);
    }
    frame();
  }));
  await page.keyboard.press('Space');
  const jump=await rise;
  console.log(jump,await status());
  await page.screenshot({path:join(directory,'result.png')});
  assert.ok(jump.peak>1.5&&jump.peak<1.65);
  assert.ok(Math.abs(jump.y-jump.ground)<.04);
  assert.equal((await status()).won,true);
  const impact=await page.evaluate(()=>{
    const g=ZekNovaGame,m=g.bossManager, hp=m.boss.userData.health;
    g.damageWeaponTarget(m.boss,5,0x84ffee,'voidsting');
    return [hp-m.boss.userData.health,m.damageOutbox.at(-1)?.amount];
  });
  assert.deepEqual(impact,[10,10]);
  // Use the real encounter manager with fixed time steps on an isolated save.
  const results=await page.evaluate(rows=>{
    const game=ZekNovaGame,m=game.bossManager,results=[];
    m.cleanup(false);
    for (const row of rows){
      const started=m.startEncounter({missionId:row.missionId,force:true});
      if(!started)throw Error('Could not start '+row.missionId);
      m.debugPlayerDamage=false;
      const p=game.player.group.position;
      // Place the officer on a dry approach inside this Guardian's own arena.
      for(let i=0;i<32;i++){
        const a=i*Math.PI/16,x=m.center.x+6*Math.cos(a),z=m.center.z+6*Math.sin(a);
        if(game.terrain.isWaterAt(x,z,.45)||game.terrain.isObstacleAt(x,z,.6))continue;
        p.set(x,game.terrain.walkHeightAt(x,z,false),z);
        break;
      }
      if(Math.hypot(p.x-m.center.x,p.z-m.center.z)>m.radius)throw Error('Missing staging point for '+row.bossId);
      const phases=[],spawn=p.clone();
      for(const hp of [.95,.55,.22]){
        p.copy(spawn);
        m.boss.userData.health=m.lastBossHealth=hp*m.maxHealth;
        m.update(.05);
        for(let i=0;i<150&&!game.guardianCounters.active;i++)m.update(.05);
        const fight=game.guardianCounters.active;
        if(!fight)throw Error('No signature for '+JSON.stringify([m.config.id,m.phase.id,m.nextAttackAt,m.elapsed]));
        phases.push({phase:m.phase.id,name:fight.plan.name,first:fight.step.kind});
        // Feed measured positions to the live manager, independent of rendering speed.
        // The real keyboard jump and damage event were checked before this sweep.
        for(let beat=0;!fight.until && beat<5;beat++){
          const s=fight.step, dest={...s.origin};
          if(s.normal){dest.x+=s.normal.x*(s.radius+.25);dest.z+=s.normal.z*(s.radius+.25);}
          if(s.kind==='escape')dest.x+=s.radius+.3;
          if(s.kind==='refuge'||s.kind==='return')Object.assign(dest,s.center);
          if(s.kind==='move')dest.z+=s.radius+.1;
          if(s.kind==='hits'){
            for(let i=0;i<s.radius;i++)game.damageWeaponTarget(m.boss,3,0x84ffee,'voidsting');
          }
          for(let frame=0;fight.step===s&&!fight.until&&frame<130;frame++){
            const t=Math.min(1,(m.elapsed+.05-s.start)/s.seconds*1.5);
            p.x=s.origin.x+(dest.x-s.origin.x)*t;
            p.z=s.origin.z+(dest.z-s.origin.z)*t;
            p.y=game.terrain.walkHeightAt(p.x,p.z,false)+(s.kind==='jump'&&s.end-m.elapsed<.35?1:0);
            m.update(.05);
          }
        }
        if(!fight.won)throw Error('Counter failed '+JSON.stringify([m.config.id,m.phase.id,fight.step]));
        p.y=game.terrain.walkHeightAt(p.x,p.z,false);
      }
      results.push({id:m.config.id,phases});
      m.cleanup(false);
      if(game.guardianCounters.active||!document.querySelector('.guardian-counter').hidden)throw Error('Stale cue');
    }
    return results;
  },GAMEPLAY_STATES);
  assert.deepEqual(results.map(r=>r.id),GAMEPLAY_STATES.map(r=>r.bossId));
  assert.equal(new Set(results.map(r=>r.phases[0].name)).size,12);
  for(const row of results)assert.deepEqual(row.phases.map(p=>p.phase),['phase_1','phase_2','phase_3']);
  console.log(results.map(r=>[r.id,r.phases[0].name,r.phases[0].first]));
  assert.deepEqual(errors,[]);
} catch(error) {
  console.log(errors);
  await page?.screenshot({path:join(directory,'error.png')});
  throw error;
} finally {
  await browser?.close();
  await server.close();
}
