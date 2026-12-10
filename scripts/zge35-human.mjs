import assert from 'node:assert/strict';
import {open} from 'node:fs/promises';
import {chromium} from 'playwright';
import {localProjectServer} from '../tests/helpers/local-project-server.mjs';

const [output,mode]=process.argv.slice(2);
const testLane = ['smoke','control','bare'].includes(mode);
const observe = mode !== 'bare';
assert.ok(output,'Supply a new JSONL output file.');
const file=await open(output,'wx');
const server=await localProjectServer();
const browser=await chromium.launch({headless:testLane,args:['--use-angle=metal']});
try{
  const page=await browser.newPage();
  await page.route('**/*',r=>r.request().url().startsWith(server.base)?r.continue():r.abort());
  const eventTypes = new Set();
  if(observe) await page.exposeFunction('recordLocalPlaytest',async row=>{
    await file.write(JSON.stringify(row)+'\n');
    eventTypes.add(row.type);
  });
  if(observe) await page.addInitScript(mode=>{
    const observed=()=> {
      const g=window.ZekNovaGame;
      if(!g?.player||!g.simulation)return null;
      const m=g.bossManager,p=g.player;
      return {
        mission:document.querySelector('#objective-title')?.textContent,
        requirements:document.querySelector('#sub-objective-list')?.innerText,
        resources:{...g.simulation.resources},stats:g.missionStats,region:g.currentAO?.id,
        position:p.group.position.toArray(),speed:p.velocity.length(),health:p.health,
        structures:g.buildings.records.map(b=>[b.id,b.type,b.health]),
        weapon:g.weaponState?.equipped,lastShotAt:g.lastShotAt,specialGauge:g.specialAttackGauge,
        boss:m?.active?{id:m.config?.id,hp:m.boss?.userData.health,deaths:m.playerDeaths,
          elapsed:m.elapsed,gradeComponents:m.metrics(),weakPointOpen:performance.now()<Number(m.boss?.userData.weakPointUntil)}:null,
        defeats:g.missionStats?.bossDefeats??{},shots:g.officerPresentation?.shots.slice(-1),
        weakPointHitSupported:window.ZekNovaCombatResults?.support?.weakPoint??false,
      };
    };
    let publisher, attachedGame;
    function attachOutcomes(game) {
      // Forward native calls with the original receiver, arguments and result.
      // Only the external JSONL receives the before/after observation.
      const damage = game.damageWeaponTarget;
      game.damageWeaponTarget = function(target, ...args) {
        const health = target?.userData?.health;
        const exposed = target === this.bossManager?.boss &&
          performance.now() < Number(target?.userData?.weakPointUntil);
        const resolved = damage.call(this, target, ...args);
        if (exposed && resolved === true && target.userData.health < health)
          window.recordLocalPlaytest({at:Date.now(),type:'boss-damage-in-weak-window',
            weapon:args[2],before:health,after:target.userData.health});
        return resolved;
      };
      const special = game.specialAttack;
      game.specialAttack = function(...args) {
        const gauge = this.specialAttackGauge;
        const result = special.apply(this,args);
        if (gauge >= 100 && this.specialAttackGauge < gauge)
          window.recordLocalPlaytest({at:Date.now(),type:'special-spent',before:gauge,after:this.specialAttackGauge});
        return result;
      };
      attachedGame = game;
    }
    setInterval(()=>{
      const row=observed();if(!row)return;
      const source=window.ZekNovaCombatResults?.publisher;
      if(mode!=='control' && source && attachedGame!==window.ZekNovaGame)attachOutcomes(window.ZekNovaGame);
      if(source&&source!==publisher){
        publisher=source;source.subscribe(result=>window.recordLocalPlaytest({at:Date.now(),type:'combat',result}));
      }
      window.recordLocalPlaytest({at:Date.now(),type:'sample',...row});
    },1000);
    addEventListener('keydown',e=>{
      if(window.ZekNovaGame&&!e.repeat&&['KeyQ','KeyV','KeyZ','KeyX','Space'].includes(e.code))
        window.recordLocalPlaytest({at:Date.now(),type:'control',code:e.code});
    },true);
    if(mode==='smoke'||mode==='control')window.playtestObserverReady=()=>Boolean(publisher && (mode==='control'||attachedGame===window.ZekNovaGame));
    window.checkPlaytestObserver=()=>{
      const identity=()=>{const g=ZekNovaGame;return JSON.stringify([g.simulation.resources,g.player.group.position,g.player.health,g.missionStats,g.buildings.records,g.bossManager?.boss?.userData.health]);};
      const before=identity(); observed();return identity()===before;
    };
  },mode);
  if(testLane)await page.request.post(server.base+'api/session.php',{data:{displayName:'Recorder QA',email:'recorder@example.invalid',teamName:'Recorder QA',teamCode:'RECORDER-QA'}});
  await page.goto(server.base+'?game=zeknova&webgl=1');
  if(testLane){
    await page.getByRole('button',{name:'LAUNCH ZEKNOVA',exact:true}).click();
    await page.waitForFunction(()=>window.ZekNovaGame?.planetArt?.ready,null,{timeout:120000});
    await page.waitForFunction(()=>window.ZekNovaCombatResults?.publisher,null,{timeout:90000});
    if(observe){
      assert.ok(await page.evaluate(()=>checkPlaytestObserver()));
      await page.waitForFunction(()=>window.playtestObserverReady(),null,{timeout:90000});
    }
    await page.waitForTimeout(1000);
    // This reproducible input belongs exclusively to the smoke/control worlds.
    const probe = await page.evaluate(()=>{
      const g=ZekNovaGame,m=g.bossManager;
      if(!m.active)m.startEncounter({missionId:'grid',seed:35,force:true});
      const target=m.boss;
      if(!target)throw Error('Missing staged Guardian');
      target.userData.weakPointUntil=performance.now()+2000;
      const before=target.userData.health;
      const accepted=g.damageWeaponTarget(target,8,0xffffff,'voidsting');
      const after=target.userData.health;
      g.specialAttackGauge=100;g.specialAttack();
      return {accepted,before,after,spent:100-g.specialAttackGauge};
    });
    assert.ok(probe.accepted && probe.after<probe.before);
    assert.equal(probe.spent,100);
    await page.waitForTimeout(250);
    if(observe)assert.ok(eventTypes.has('combat'));
    if(mode==='smoke'){
      assert.ok(eventTypes.has('boss-damage-in-weak-window'));
      assert.ok(eventTypes.has('special-spent'));
    }
    await file.write(JSON.stringify({type:'verification',mode,probe})+'\n');
  }else{
    console.log('Fresh local campaign. Enlist and follow the human checklist. Close the game window to finish.');
    await page.waitForEvent('close',{timeout:0});
  }
}finally{await browser.close();await server.close();await file.close();}
