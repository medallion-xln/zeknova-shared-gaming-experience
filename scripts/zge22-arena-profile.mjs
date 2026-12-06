import {chromium} from 'playwright';
import {writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {biomeAt} from '../src/world/Biomes.js';
import {authorityServer} from '../tests/helpers/authority-server.mjs';

const output=process.env.ZGE_EVIDENCE_DIR??'docs/engine/evidence/zge22';
const server=await authorityServer({enabled:false}),browser=await chromium.launch({args:process.platform==='darwin'?['--use-angle=metal']:[]});
try{
  const page=await browser.newPage({viewport:{width:1280,height:800}});
  await page.request.post(server.base+'api/session.php',{data:{displayName:'Arena Profiler',email:'arena@example.invalid',teamCode:'TIMING-22',teamName:'Timing'}});
  await page.goto(server.base+'?game=zeknova&boss=8&combat22=1');
  await page.getByRole('button',{name:'LAUNCH ZEKNOVA',exact:true}).click();
  await page.waitForFunction(()=>{const g=globalThis.ZekNovaGame;return g?.combatPractice&&g.planetArt?.ready&&g.bossManager.boss?.userData.bossHqModel?.root;},null,{timeout:70000});
  const measurement=await page.evaluate(async()=>{
    const g=ZekNovaGame,m=g.bossManager;
    m.lastBossHealth=m.boss.userData.health=m.maxHealth*.29;
    const values=[],counts=[],forms=new Set();
    const original=g.renderer.render;
    return new Promise((resolve,reject)=>{
      const timeout=setTimeout(()=>{g.renderer.render=original;reject(Error('Incomplete arena frame sample'));},45000);
      let last,warm=70;
      g.renderer.render=function(scene,camera,...args){
        const result=original.call(this,scene,camera,...args);
        if(scene!==g.scene||camera!==g.camera||m.phase.id!=='phase_3')return result;
        const now=performance.now();
        if(last&&warm<=0){
          values.push(now-last);counts.push(m.pool.active.length);
          if(g.combatPractice.phrase)forms.add(g.combatPractice.phrase.form);
        }
        last=now;warm--;
        if(values.length===600){
          clearTimeout(timeout);g.renderer.render=original;
          const ordered=values.toSorted((a,b)=>a-b);
          const at=p=>Number(ordered[Math.floor(p*ordered.length)].toFixed(2));
          resolve({viewport:[innerWidth,innerHeight],webGPU:!!g.renderer.backend?.isWebGPUBackend,frames:values.length,peak:m.peakProjectiles,
            activeFrames:counts.filter(n=>n>0).length,forms:[...forms],phase:m.phase.id,p50:at(.5),p95:at(.95),p99:at(.99),
            worst:+ordered.at(-1).toFixed(2),withinBudget:values.filter(ms=>ms<=1000/60).length});
        }
        return result;
      };
    });
  });
  measurement.location=await page.evaluate(()=>({officer:ZekNovaGame.player.group.position.toArray(),center:ZekNovaGame.bossManager.center.toArray(),boss:ZekNovaGame.bossManager.boss.position.toArray()}));
  for(const pos of Object.values(measurement.location))assert.equal(biomeAt(pos[0]).id,'forest');
  await page.waitForFunction(()=>ZekNovaGame.bossManager.pool.active.some(shot=>shot.patternId.startsWith('score22_')),null,{timeout:12000});
  await page.screenshot({path:output+'/campaign-forest-phase3.png'});
  await page.keyboard.down('d');await page.keyboard.press('x');await page.keyboard.up('d');
  measurement.dodgeWindowObserved=await page.evaluate(()=>Number(ZekNovaGame.bossRollIFrameUntil)>performance.now()-300);
  console.log(measurement);assert.ok(measurement.activeFrames>0);assert.ok(measurement.dodgeWindowObserved);await writeFile(output+'/campaign-forest-performance.json',JSON.stringify(measurement,null,2));
}finally{await browser.close();await server.close();}
