import assert from 'node:assert/strict';
import { writeFile, mkdir, readdir } from 'node:fs/promises';
import { chromium } from 'playwright';
import { authorityServer } from '../tests/helpers/authority-server.mjs';
import { biomeAt } from '../src/world/Biomes.js';
import { scores } from '../src/game/encounters/CampaignScores.js';
import { GAMEPLAY_STATES } from '../src/game/GameplayStates.js';

const server=await authorityServer({enabled:false});
const out='docs/engine/evidence/zge22';
const browser=await chromium.launch({args:process.platform==='darwin'?['--use-angle=metal']:[]});
const report={staged:[], errors:[]};
try {
  await mkdir(out,{recursive:true});
  const context=await browser.newContext({viewport:{width:960,height:640}});
  const session=await context.request.post(server.base+'api/session.php',{data:{displayName:'Encounter Survey',email:'practice@example.invalid',teamName:'Encounter Survey',teamCode:'SCORE-22'}});
  assert.equal(session.status(),201);
  for(const entry of GAMEPLAY_STATES){
    const page=await context.newPage();
    page.on('pageerror',e=>report.errors.push({boss:entry?.number??0,error:e.message}));
    try {
      await page.goto(server.base+'?game=zeknova&webgl=1&safe=1&combat22=1'+(entry?'&boss='+entry.number:''));
      await page.getByRole('button',{name:'LAUNCH ZEKNOVA',exact:true}).click();
      await page.waitForFunction(()=>!!globalThis.ZekNovaGame?.combatPractice,null,{timeout:45000});
      await page.waitForFunction(id=>{const m=ZekNovaGame.bossManager;return m.config?.id===id&&m.boss?.userData.bossHqModel?.root;},entry.bossId,{timeout:50000});
      await page.locator('#zeknova-startup-cover').waitFor({state:'detached'});
      const row=await page.evaluate(()=>{
        const game=ZekNovaGame,m=game.bossManager,record={id:m.config.id,phases:[],peak:0,forms:[]};
        record.officer=game.player.group.position.toArray();record.center=m.center.toArray();record.boss=m.boss.position.toArray();
        game.paused=true;
        for(const [index,fraction] of [.98,.60,.28].entries()){
          m.boss.userData.health=m.maxHealth*fraction;
          m.lastBossHealth=m.boss.userData.health;
          let frames=0,finished=0,previous=null;
          const observed=new Set();
          while(frames++<1000){
            m.update(.05);
            for(const shot of m.pool.active){
              if(shot.patternId.startsWith('score22_'))observed.add(shot.patternId);
            }
            record.peak=Math.max(record.peak,m.pool.active.length);
            const phrase=game.combatPractice.phrase;
            if(phrase?.opened&&phrase!==previous){finished++;previous=phrase;}
            if(observed.size&&finished>=new Set(phrase?.score.forms??[]).size&&phrase?.opened)break;
          }
          if(!observed.size || !game.combatPractice.phrase?.opened)throw Error('Missing shots or recovery in phase '+(index+1)+' '+JSON.stringify({pos:m.boss.position,pattern:m.lastPattern,elapsed:m.elapsed,policy:game.combatPractice.pacing,hint:document.querySelector('[aria-label="Local guardian practice"]').textContent}));
          record.phases.push(m.phase.id);record.forms.push([...observed]);
        }
        if(record.id==='highlands_sentinel_prime'){
          const hp=m.boss.userData.health;
          game.damageWeaponTarget(m.boss,30,0x8aefff,'voidsting');
          if(m.boss.userData.health<hp){
            m.schedulePattern('fixture');
            record.fractured=document.querySelector('[aria-label="Local guardian practice"]').textContent.includes('Fractured facet');
          }
        }
        const mission=m.config.missionId;
        if(record.id==='forest_max_orphanage'){
          game.player.group.position.copy(m.boss.position);game.paused=false;
          document.body.dispatchEvent(new KeyboardEvent('keydown',{bubbles:true,code:'KeyG'}));game.paused=true;
          record.parley=!m.active&&game.missionStats.bossDefeats[mission]?.resolution==='stand-down';
        }else{m.lastBossHealth=m.boss.userData.health=0;m.update(.05);}
        record.defeated=!!game.missionStats.bossDefeats[mission];
        record.claims=game.missionStats.claimedBossRewards.length;
        return record;
      });
      assert.deepEqual(row.phases,['phase_1','phase_2','phase_3']);assert.ok(row.peak<=48&&row.defeated&&row.claims>0);
      for(const position of [row.officer,row.center,row.boss])assert.equal(biomeAt(position[0]).id,entry.biome);
      for(const [i,phase] of scores[entry.bossId].entries())
        assert.deepEqual([...new Set(row.forms[i])].sort(),[...new Set(phase.forms.map(f=>'score22_'+f))].sort(),entry.bossId+' phase '+(i+1));
      if(entry.bossId==='forest_max_orphanage')assert.ok(row.parley);
      if(entry.bossId==='highlands_sentinel_prime')assert.ok(row.fractured);
      report.staged.push(row);console.log(entry.number,row.id,row.peak);
    }catch(e){report.errors.push({boss:entry?.number??0,error:e.message});console.error(entry?.number,e.message);if(report.errors.length>=3)break;}
    finally{await page.close();}
  }
  const files=await readdir(server.directory+'/data');report.campaignWrites=files.filter(f=>/^(team-|room-)/.test(f));
  assert.deepEqual(report.errors,[]);assert.equal(report.staged.length,12);assert.deepEqual(report.campaignWrites,[]);
}finally{await writeFile(out+'/campaign-browser.json',JSON.stringify(report,null,2));await browser.close();await server.close();}
