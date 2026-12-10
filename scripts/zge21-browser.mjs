import assert from 'node:assert/strict';
import { mkdir, writeFile, readdir, readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { chromium } from 'playwright';
import { authorityServer } from '../tests/helpers/authority-server.mjs';
import { showFullHud } from '../tests/helpers/hud-preferences.mjs';
const output=resolve('docs/engine/evidence/zge21/browser');await mkdir(output,{recursive:true});
process.env.TMPDIR=resolve('.local/zge21/browser-profiles');await mkdir(process.env.TMPDIR,{recursive:true,mode:0o700});
const browser=await chromium.launch({headless:true,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const server=await authorityServer();const contexts=[],pages=[],errors=[];
const report={schema:'zge21.browser.v1',renderer:'existing-game-software-webgl',checks:[],errors};
const check=(name)=>{report.checks.push(name);console.log('PASS '+name);};
const state=page=>page.evaluate(()=>structuredClone(ZekNovaAuthority.client.replica.state));
const pause=page=>page.evaluate(()=>{ZekNovaGame.paused=true;ZekNovaGame.player.clearControls();});
const converge=async()=>{
  await Promise.all(pages.map(p=>p.waitForFunction(()=>ZekNovaAuthority.client.pending.length===0 && !ZekNovaAuthority.client.replica.needsSnapshot,{},{timeout:20000})));
  for(let i=0;i<60;i++) {const [a,b]=await Promise.all(pages.map(state));if(JSON.stringify(a)===JSON.stringify(b))return a;await new Promise(r=>setTimeout(r,150));}
  assert.fail('clients failed to converge');
};
try {
  for(const name of ['alice','bob']) {
    const context=await browser.newContext({viewport:{width:1280,height:900},serviceWorkers:'block'});await showFullHud(context);contexts.push(context);
    const response=await context.request.post(server.base+'api/session.php',{data:{displayName:name,email:name+'@example.invalid',teamName:'Browser Calibration',teamCode:'ZGE21-BROWSER'}});assert.equal(response.status(),201);
    const page=await context.newPage();pages.push(page);page.on('pageerror',error=>errors.push({name,message:error.message}));
    await page.goto(server.base+'?game=zeknova&webgl=1&safe=1&authority=1');
    await page.getByRole('button',{name:'LAUNCH ZEKNOVA',exact:true}).click();
    await page.waitForFunction(()=>globalThis.ZekNovaAuthority?.client.state==='online',null,{timeout:120000});
    await pause(page);console.log('JOINED '+name);
    console.log(JSON.stringify(await page.evaluate(()=>({pose:ZekNovaGame.player.group.position.toArray(),camera:ZekNovaGame.camera.position.toArray(),paused:ZekNovaGame.paused}))))
  }
  await converge();check('two independent browser sessions join the same canonical world');
  for(let index=0;index<pages.length;index++) {
    const page=pages[index];await page.evaluate(()=>ZekNovaGame.paused=false);
    const key=index===0?'a':'d';await page.keyboard.down(key);
    await page.waitForFunction(sign=>{const c=ZekNovaAuthority.client;return c.replica.state.players[c.playerId].x*sign>=3.2;},index===0?-1:1,{timeout:45000});
    await page.keyboard.up(key);
    await page.waitForTimeout(500);await pause(page);
    const position=await page.evaluate(()=>{const c=ZekNovaAuthority.client;return c.replica.state.players[c.playerId];});assert.ok(Math.abs(Math.abs(position.x)-4)<=1,JSON.stringify(position));
    await page.getByRole('button',{name:index===0?'Calibrate west':'Calibrate east',exact:true}).click();
    await page.waitForFunction(()=>ZekNovaAuthority.client.pending.length===0);
  }
  let canonical=await converge();assert.equal(canonical.objective.complete,true);
  assert.deepEqual(Object.values(canonical.players).map(p=>p.credits),[10,10]);check('keyboard movement, shared relay completion and canonical rewards agree');
  report.normalClients=await Promise.all(pages.map(p=>p.evaluate(()=>{const c=ZekNovaAuthority.client;return {metrics:structuredClone(c.metrics),elapsedMs:performance.now()-c.metrics.startedAt};})));
  const before=structuredClone(canonical);
  const malicious=await pages[0].evaluate(async()=>{const c=ZekNovaAuthority.client;const r=await fetch(c.endpoint,{method:'POST',credentials:'include',headers:{'Content-Type':'application/json','X-ZGE-Authority':'1'},body:JSON.stringify({protocol:'zeknova.authority.v1',action:'input',worldId:c.worldId,epoch:c.replica.epoch,token:c.token,inputs:[{seq:c.sequence+1,kind:'move',x:10000,z:0}]})});return {status:r.status,body:await r.json()};});
  assert.equal(malicious.status,422);await pages[0].waitForTimeout(250);assert.deepEqual(await converge(),before);check('forged browser teleport is rejected without changing canonical state');
  await pages[0].screenshot({path:resolve(output,'two-client-calibration.png')});
  await pages[0].reload();await pages[0].getByRole('button',{name:'LAUNCH ZEKNOVA',exact:true}).click();
  await pages[0].waitForFunction(()=>globalThis.ZekNovaAuthority?.client.state==='online',null,{timeout:120000});await pause(pages[0]);
  canonical=await converge();assert.equal(canonical.objective.complete,true);assert.deepEqual(Object.values(canonical.players).map(p=>p.credits),[10,10]);
  assert.deepEqual(Object.keys(canonical.players).sort(),Object.keys(before.players).sort());check('browser reload resumes the same principal without duplicate rewards');
  let drops=0,intercepts=0;
  await pages[0].route('**/api/authority.php',async route=>{
    const input=route.request().postDataJSON();intercepts++;
    if(input.action==='input' && drops===0) {const r=await route.fetch();assert.equal(r.status(),200);drops++;await route.abort('failed');return;}
    await new Promise(r=>setTimeout(r,[40,180,90,250][intercepts%4]));await route.continue();
  });
  await pages[0].evaluate(()=>ZekNovaGame.paused=false);await pages[0].keyboard.down('w');await pages[0].waitForTimeout(4000);await pages[0].keyboard.up('w');await pause(pages[0]);
  assert.equal(drops,1);canonical=await converge();check('lost acknowledgment and 40–250 ms jitter recover with bounded input queues');
  await contexts[0].setOffline(true);await pages[0].evaluate(()=>ZekNovaGame.paused=false);await pages[0].keyboard.down('d');await pages[0].waitForTimeout(1600);await pages[0].keyboard.up('d');
  const offline=await pages[0].evaluate(()=>({state:ZekNovaAuthority.client.state,queue:ZekNovaAuthority.client.pending.length}));assert.equal(offline.state,'recovering');assert.ok(offline.queue<=4);
  await pause(pages[0]);await contexts[0].setOffline(false);await pages[0].waitForFunction(()=>ZekNovaAuthority.client.state==='online',null,{timeout:20000});
  canonical=await converge();assert.deepEqual(Object.values(canonical.players).map(p=>p.credits),[10,10]);check('offline client freezes and converges on reconnect without extra rewards');
  report.clients=await Promise.all(pages.map(p=>p.evaluate(()=>{const c=ZekNovaAuthority.client;return {playerId:c.playerId,version:c.replica.version,state:c.state,pending:c.pending.length,metrics:structuredClone(c.metrics),elapsedMs:performance.now()-c.metrics.startedAt,predictionErrorM:Math.hypot(c.predicted.x-c.replica.state.players[c.playerId].x,c.predicted.z-c.replica.state.players[c.playerId].z)};})));
  const records=await readdir(server.directory+'/data');assert.equal(records.filter(x=>x.startsWith('team-')||x.startsWith('room-')).length,0,JSON.stringify(records));check('slice sends no legacy team-save or room writes');
  assert.deepEqual(errors,[]);check('no page exceptions');
  await pages[0].screenshot({path:resolve(output,'recovered.png')});
  const checkpointName=(await readdir(server.store)).find(x=>x.endsWith('.json'));const stored=JSON.parse(await readFile(server.store+'/'+checkpointName,'utf8'));
  report.final={version:stored.version,participants:Object.keys(stored.players).length,objective:stored.objective.complete,eventRetention:stored.events.length};
  const disposed=await pages[0].evaluate(async()=>{const h=ZekNovaAuthority,c=h.client;h.dispose();const before=c.metrics.requests;await new Promise(r=>setTimeout(r,350));return {state:c.state,pending:c.pending.length,requestsStopped:c.metrics.requests===before,panelRemoved:!document.getElementById('zge-authority-deck')};});
  assert.deepEqual(disposed,{state:'disposed',pending:0,requestsStopped:true,panelRemoved:true});check('adapter disposal stops requests and removes owned UI');
  report.status='PASS';
} catch(error) {report.status='FAIL';report.failure=error.stack;console.error(error);for(let i=0;i<pages.length;i++)await pages[i].screenshot({path:resolve(output,`failure-${i}.png`)}).catch(()=>{});process.exitCode=1;}
finally {
  try { await writeFile(resolve(output,'report.json'),JSON.stringify(report,null,2)+'\n'); }
  finally { await Promise.allSettled(contexts.map(c=>c.close())); try { await browser.close(); } finally { await server.close(); } }
}
