import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';
import {chromium} from 'playwright';
import {authorityServer} from '../../tests/helpers/authority-server.mjs';
import {attachProbe} from './pcm-probe.mjs';
const server=await authorityServer(),browser=await chromium.launch({args:['--use-angle=metal','--disable-renderer-backgrounding','--disable-background-timer-throttling']});
const pages=[],report={errors:[]};
const counts=p=>p.evaluate(()=>Object.fromEntries(['weapon.pulse','weapon.confirm','step.floor'].map(k=>[k,measured.filter(r=>r.key===k&&r.peak>.0005).length])));
try{
  for(let i=0;i<2;i++){
    const context=await browser.newContext({viewport:{width:900,height:600}}),p=await context.newPage();pages.push(p);
    const r=await context.request.post(server.base+'api/session.php',{data:{displayName:'Guardian Audio '+i,email:'guardian-audio-'+i+'@example.invalid',teamName:'Forest Audio',teamCode:'FOREST-AUDIO'}});
    assert.equal(r.status(),201);p.on('pageerror',e=>report.errors.push(e.message));
    await p.goto(server.base+'?game=zeknova&authority=1&encounter=forest&webgl=1');
    await p.getByRole('button',{name:'LAUNCH ZEKNOVA',exact:true}).click();
    await p.waitForFunction(()=>globalThis.ZekNovaAuthority?.client.state==='online'&&globalThis.ZekNovaGame?.sound,null,{timeout:90000});
    await p.locator('#viewport canvas').focus();await p.keyboard.press('j');await p.evaluate(attachProbe);
  }
  const [a,b]=pages;
  await a.getByRole('button',{name:'Begin rehearsal',exact:true}).click();await a.locator('#viewport canvas').focus();
  await a.waitForFunction(()=>['warning','flight','rest'].includes(ZekNovaAuthority.client.replica.state.objective.stage));
  await a.keyboard.press('Space');
  await b.waitForFunction(()=>measured.some(r=>r.key==='weapon.pulse'&&r.peak>.001),null,{timeout:12000});
  await b.waitForTimeout(800);report.first=await Promise.all(pages.map(counts));
  assert.deepEqual(report.first.map(r=>r['weapon.pulse']),[1,1]);
  report.accepted=await a.evaluate(()=>{const c=ZekNovaAuthority.client,p=c.replica.state.players[c.playerId];return {hit:p.shotHit,shot:p.lastShot};});
  assert.equal(report.first[0]['weapon.confirm'],Number(Boolean(report.accepted.hit)));assert.equal(report.first[1]['weapon.confirm'],0);
  await b.context().setOffline(true);await b.waitForFunction(()=>ZekNovaAuthority.client.state==='recovering');
  await a.keyboard.press('Space');await a.waitForTimeout(800);
  await b.context().setOffline(false);await b.waitForFunction(()=>ZekNovaAuthority.client.state==='online');await b.waitForTimeout(600);
  report.reconnected=await counts(b);assert.equal(report.reconnected['weapon.pulse'],1);
  await a.keyboard.press('Space');await b.waitForFunction(()=>measured.filter(r=>r.key==='weapon.pulse'&&r.peak>.001).length===2);
  report.final=await Promise.all(pages.map(counts));assert.deepEqual(report.final.map(r=>r['weapon.pulse']),[3,2]);
  await a.keyboard.down('d');await a.waitForTimeout(1400);await a.keyboard.up('d');await b.waitForTimeout(300);
  report.motion=await Promise.all(pages.map(counts));
  assert.ok(report.motion.every(row=>row['step.floor']>0),'Both audible officer rigs should plant feet');
  assert.deepEqual(report.errors,[]);
}catch(e){report.failure=e.message;console.error(e);process.exitCode=1;}
finally{await writeFile(new URL('../../docs/engine/evidence/zge28/authority-audio.json',import.meta.url),JSON.stringify(report,null,2)+'\n');await browser.close();await server.close();}
