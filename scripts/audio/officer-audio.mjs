import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';
import {chromium} from 'playwright';
import {authorityServer} from '../../tests/helpers/authority-server.mjs';
import {attachProbe,arm} from './pcm-probe.mjs';
const server=await authorityServer({enabled:false}),browser=await chromium.launch({args:['--use-angle=metal']});
const page=await browser.newPage({viewport:{width:900,height:650}}),report={ranks:{},errors:[]};
page.on('pageerror',e=>report.errors.push(e.message));
try{
  await page.goto(server.base+'?game=zeknova&world=zeknova-verdant-reclamation&webgl=1');
  await page.waitForFunction(()=>globalThis.ZekNovaGame?.sound&&!document.querySelector('#zeknova-startup-cover'),null,{timeout:90000});
  await arm(page);
  await page.evaluate(attachProbe);
  // Force a delivery failure for a cold key and exercise the production FLAC fallback.
  await page.route('**/ui.error.ogg',r=>r.fulfill({status:404,body:''}));
  const master=page.waitForResponse(r=>r.url().endsWith('/ui.error.flac'));
  await page.evaluate(()=>ZekNovaGame.ui.showToast('Route unavailable','Blocked course','info'));
  report.fallbackStatus=(await master).status();
  await page.waitForFunction(()=>measured.some(r=>r.key==='ui.error'&&r.peak>.001));
  for(const rank of ['ensign','lieutenant','captain']){
    await page.evaluate(async rank=>{
      const g=ZekNovaGame;await g.applyOfficerRank(rank);g.chargeSpecial(100);
      g.rifleCooldownUntil=0;g.minigunCooldownUntil=0;g.pistolRechargeUntil=0;
      g.weaponState.ammo.voidsting.mag=9;g.weaponState.ammo.singularity.mag=50;g.weaponState.ammo.thunderclaw.mag=70;
      g.paused=false;g.diplomacyShown=true;g.diplomacyOutcome='share';
    },rank);
    const before=await page.evaluate(()=>measured.length);
    for(const [key,delay] of [['1',900],['2',1700],['3',3000]]){
      await page.keyboard.press(key);await page.keyboard.press('z');await page.waitForTimeout(delay);
    }
    await page.keyboard.press('q');await page.waitForTimeout(650);
    const rows=await page.evaluate(n=>measured.slice(n).filter(r=>r.peak>.0005),before);
    report.ranks[rank]=rows.filter(r=>r.key.startsWith('weapon.'));
    for(const style of ['pulse','rifle','minigun','special']){
      const key='weapon.'+(rank==='ensign' && style!=='special'?'':rank+'.')+style;
      assert.ok(rows.some(r=>r.key===key),key);
    }
  }
  const invalid=await page.evaluate(async()=>{
    const g=ZekNovaGame,start=measured.length;
    g.damageWeaponTarget(null,90,0,'voidsting');
    g.sound.impact({confirmed:true,target:'player',combatResult:{connected:true,damageApplied:false}});
    await new Promise(r=>setTimeout(r,270));return measured.slice(start).map(r=>r.key);
  });
  report.rejected=invalid.filter(k=>k==='weapon.confirm'||k.startsWith('suit.'));assert.deepEqual(report.rejected,[]);
  await page.evaluate(()=>{const g=ZekNovaGame;g.weaponState.ammo.singularity.mag=0;});
  await page.keyboard.press('2');await page.keyboard.press('z');await page.waitForTimeout(320);
  report.empty=await page.evaluate(()=>measured.some(r=>r.key==='weapon.empty'&&r.peak>.0005));
  assert.ok(report.empty);assert.deepEqual(report.errors,[]);
}catch(e){report.failure=e.message;console.error(e);process.exitCode=1;}
finally{await writeFile(new URL('../../docs/engine/evidence/zge28/officer-audio.json',import.meta.url),JSON.stringify(report,null,2)+'\n');await browser.close();await server.close();}
