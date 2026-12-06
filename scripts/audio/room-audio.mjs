import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';
import {chromium} from 'playwright';
import {authorityServer} from '../../tests/helpers/authority-server.mjs';
import {attachProbe} from './pcm-probe.mjs';

const server=await authorityServer({enabled:false});
const browser=await chromium.launch({args:['--use-angle=metal','--disable-background-timer-throttling','--disable-renderer-backgrounding']});
const pages=[],report={errors:[]};
try{
  for(let index=0;index<2;index++){
    const context=await browser.newContext({viewport:{width:800,height:600}});
    const response=await context.request.post(server.base+'api/session.php',{data:{displayName:'Sound Officer '+index,
      email:'room-audio-'+index+'@example.invalid',teamName:'Sound Room',teamCode:'SOUND-ROOM'}});
    assert.equal(response.status(),201);
    const page=await context.newPage();pages.push(page);
    page.on('pageerror',e=>report.errors.push(e.message));
    await page.goto(server.base+'?game=zeknova&webgl=1');
    await page.getByRole('button',{name:'LAUNCH ZEKNOVA',exact:true}).click();
    await page.waitForFunction(()=>!!globalThis.ZekNovaGame?.sound?.room && !document.querySelector('#zeknova-startup-cover'),null,{timeout:90000});
    await page.locator('#viewport canvas').focus();await page.keyboard.press('j');
    await page.waitForFunction(()=>ZekNovaGame.sound.engine.context?.state==='running');
    await page.evaluate(attachProbe);
    await page.evaluate(()=>{ZekNovaGame.diplomacyShown=true;ZekNovaGame.diplomacyOutcome='share';ZekNovaGame.paused=false;});
  }
  const [sender,listener]=pages;
  await listener.waitForFunction(()=>ZekNovaGame.multiplayerRoom.connected&&ZekNovaGame.multiplayerRoom.remotePlayers.size===1);
  await listener.waitForTimeout(1500);
  report.trace=[];
  for(const [i,p] of pages.entries())p.on('response',async r=>{
    if(!r.url().includes('api/multiplayer.php')||report.trace.length>16)return;
    try{const data=await r.json(),sent=r.request().postDataJSON()?.player?.sound;
      report.trace.push({i,sent,received:data.players?.map(v=>v.sound)});}catch{}
  });
  const count=page=>page.evaluate(()=>measured.filter(row=>row.key==='weapon.pulse' && row.peak>.001).length);
  await sender.keyboard.press('1');await sender.keyboard.press('z');
  await listener.waitForFunction(()=>measured.some(row=>row.key==='weapon.pulse' && row.peak>.001),null,{timeout:10000});
  await listener.waitForTimeout(2800);
  report.initial={sender:await count(sender),listener:await count(listener)};
  assert.deepEqual(report.initial,{sender:1,listener:1});
  await listener.route('**/api/multiplayer.php',route=>route.abort());
  await listener.waitForFunction(()=>!ZekNovaGame.multiplayerRoom.connected);
  await sender.keyboard.press('z');await listener.waitForTimeout(1800);
  await listener.unroute('**/api/multiplayer.php');
  await listener.waitForFunction(()=>ZekNovaGame.multiplayerRoom.connected);
  await listener.waitForTimeout(1400);
  report.afterReconnect=await count(listener);assert.equal(report.afterReconnect,1);
  await sender.keyboard.press('z');
  await listener.waitForFunction(()=>measured.filter(row=>row.key==='weapon.pulse'&&row.peak>.001).length===2);
  report.afterFreshRound={sender:await count(sender),listener:await count(listener)};
  report.peerOutput=await listener.evaluate(()=>measured.filter(row=>row.key==='weapon.pulse'));
  assert.equal(report.errors.length,0);
}catch(error){report.failure=error.message;report.diagnostics=await Promise.all(pages.map(p=>p.evaluate(()=>({position:ZekNovaGame.player.group.position.toArray(),paused:ZekNovaGame.paused,shots:ZekNovaGame.officerPresentation.shots.length,
  room:ZekNovaGame.sound.room.snapshot(),hidden:document.hidden,heard:measured.filter(r=>r.key.startsWith('weapon')).map(r=>[r.key,r.peak]),peers:[...ZekNovaGame.multiplayerRoom.remotePlayers.values()].map(p=>p.position.toArray())})).catch(()=>null)));console.error(error);process.exitCode=1;}
finally{await writeFile(new URL('../../docs/engine/evidence/zge28/room-audio.json',import.meta.url),JSON.stringify(report,null,2)+'\n');await browser.close();await server.close();}
