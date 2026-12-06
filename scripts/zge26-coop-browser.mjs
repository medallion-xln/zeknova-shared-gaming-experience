import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { authorityServer } from '../tests/helpers/authority-server.mjs';

const output = process.argv[2] ?? 'docs/engine/evidence/zge26';
await mkdir(output, { recursive: true });
const world = process.env.ZGE26_COOP_WORLD ?? 'zeknova-verdant-reclamation';
const revision = world === 'zeknova'
  ? JSON.parse(await readFile(new URL('../games/zeknova/project.json',import.meta.url),'utf8')).metadata.game.revision
  : 5;
const file=world==='zeknova-verdant-reclamation'?'forest-expedition':'forest-expedition-'+world;
const browser = await chromium.launch({ args: ['--use-angle=metal'] });
let server = await authorityServer({ persistent: true });
const directory = server.directory;
const port = Number(new URL(server.base).port);
const report = { world, revision, run: 'field-team', phases: [], errors: [], checks: [] };
const pages = [], contexts = [], held = [new Set(), new Set()];
const legacyWrites = [];

function checkpoint(name, details) {
  report.checks.push({ name, ...details });
  console.log(name);
}

const observe = page => page.evaluate(() => {
  const { client } = ZekNovaAuthority;
  const { players, objective } = client.replica.state;
  return { players, self: players[client.playerId], objective, campaign: client.release,
    epoch: client.replica.epoch, version: client.replica.version, system: client.state };
});

function sanitize(value) {
  return { stage: value.objective.stage, hp: value.objective.hp, phase: value.objective.phase,
    tick: value.objective.tick, version: value.version, resolution: value.objective.resolution,
    officers: Object.values(value.players).map(p => ({ hp: p.hp, hits: p.hits, credits: p.credits,
      timber: p.timber, iron: p.iron, seq: p.seq })) };
}

async function enrol(index) {
  const response = await contexts[index].request.post(server.base + 'api/session.php', { data: {
    displayName: `Field officer ${index + 1}`, email: `zge26-officer-${index}@example.invalid`, teamName: 'Forest Field Team', teamCode: 'ZGE26-FIELD'
  } });
  assert.equal(response.status(), 201);
}

async function boot(page) {
  await page.getByRole('button', { name: 'LAUNCH ZEKNOVA', exact: true }).click();
  await page.waitForFunction(() => document.querySelector('.fatal-error') || (globalThis.ZekNovaAuthority?.choir && ZekNovaAuthority.client.state === 'online'), null, { timeout: 105000 });
  assert.equal(await page.locator('.fatal-error').count(),0,'Cooperative game launch failed');
  await page.locator('#viewport canvas').focus();
}

async function control(index) {
  const page = pages[index], { self, players, objective:o } = await observe(page);
  if (!report.phases.includes(o.phase)) report.phases.push(o.phase);
  if (o.complete || o.stage === 'fallen' || self.hp === 0) return;
  const down = Object.values(players).find(p => p.id !== self.id && p.hp === 0);
  let x = o.bossX + 4 * Math.cos(o.angle), z = o.bossZ + 4 * Math.sin(o.angle);
  if (o.pattern === 1) { x = -Math.sin(o.angle) * 2; z = Math.cos(o.angle) * 2; }
  if (o.stage === 'intro') { x = 0; z = 1; }
  if (down) {
    x = down.x; z = down.z;
    if (Math.hypot(x-self.x,z-self.z)<2) await page.keyboard.press('e');
  }
  const dx = x-self.x, dz = z-self.z, keys = new Set();
  if (Math.abs(dx)>.4) keys.add(dx>0?'d':'a');
  if (Math.abs(dz)>.4) keys.add(dz>0?'s':'w');
  for (const key of held[index]) if (!keys.has(key)) await page.keyboard.up(key);
  for (const key of keys) if (!held[index].has(key)) await page.keyboard.down(key);
  held[index] = keys;
  if (o.stage==='flight' && Math.hypot(dx,dz)>2.8 && self.dashAt<=o.tick) await page.keyboard.press('v');
  await page.keyboard.press('Space');
}

try {
  for (let i = 0; i < 2; i++) {
    const recordVideo=!process.argv[2]&&world==='zeknova-verdant-reclamation'&&i===0?{dir:directory+'/recordings',size:{width:960,height:600}}:undefined;
    const context = await browser.newContext({viewport:{width:1280,height:800},recordVideo});
    const page = await context.newPage();contexts.push(context);pages.push(page);
    page.on('pageerror',e=>report.errors.push({officer:i+1,message:e.message}));
    page.on('console',message=>{if(message.text().startsWith('ZekNova failed to start.'))report.errors.push({officer:i+1,message:message.text()});});
    page.on('request',r=>{
      if (r.method()!=='GET' && /\/api\/(save|multiplayer|progression|reset)\.php/.test(r.url())) legacyWrites.push(r.method()+new URL(r.url()).pathname);
    });
    await enrol(i);
    await page.goto(server.base+'#worlds');
    await page.locator(`[data-world="${world}"]`).getByRole('button',{name:'Co-op Forest expedition'}).click();
    await page.getByLabel('Shared run name').fill(report.run);
    await page.getByRole('button',{name:'Open Forest expedition'}).click();
    await boot(page);
  }
  const [leader,partner] = pages;
  const initial = await observe(leader), other = await observe(partner);
  assert.equal(initial.epoch,other.epoch);
  assert.notEqual(initial.self.id,other.self.id);
  assert.equal(initial.campaign.world,world);
  assert.equal(initial.campaign.revision,revision);
  assert.equal(other.campaign.digest,initial.campaign.digest);
  checkpoint('Two separately authenticated officers joined the pinned world release', { before: sanitize(initial) });
  await Promise.all(pages.map(async page => {
    await page.waitForFunction(() => ZekNovaAuthority.remoteMotion.some(peer => peer.rigged), null, { timeout: 18000 });
    await page.evaluate(() => {
      const trace = window.zgeRemoteRigTrace = { states: [], walkSamples: [], castPhases: [] };
      function collect() {
        const authority = window.ZekNovaAuthority;
        if (!authority) return;
        const peers = authority.remoteMotion;
        const phase = authority.client.replica.state.objective.phase;
        const expectedCue = ['Resonance', 'Rising Chorus', 'Full Canticle'][phase - 1];
        if (authority.choir.motion?.state.cue === expectedCue && !trace.castPhases.includes(phase)) trace.castPhases.push(phase);
        for (const peer of peers.filter(peer => peer.rigged)) {
          if (!trace.states.includes(peer.state)) trace.states.push(peer.state);
          if (peer.state === 'walk' && trace.walkSamples.length < 20 && !trace.walkSamples.includes(peer.cycle)) trace.walkSamples.push(peer.cycle);
        }
        requestAnimationFrame(collect);
      }
      requestAnimationFrame(collect);
    });
  }));
  await leader.getByRole('button',{name:'Begin expedition',exact:true}).click();
  await leader.locator('#viewport canvas').focus();
  let rejoinedInCombat = false;
  for(let step=0;step<310;step++){
    const a=await observe(leader);
    if(a.objective.complete)break;
    if(a.objective.stage==='fallen')throw Error('Both officers fell before completion');
    await Promise.all(pages.map((_,i)=>control(i)));
    if(!rejoinedInCombat && a.objective.phase >= 2 && a.objective.stage === 'flight'){
      await contexts[1].setOffline(true);
      await partner.waitForFunction(()=>ZekNovaAuthority.client.state==='recovering');
      await contexts[1].setOffline(false);
      await partner.waitForFunction(()=>ZekNovaAuthority.client.state==='online');
      const restored=await observe(partner);
      assert.equal(restored.epoch,a.epoch);
      assert.ok(restored.objective.tick>=a.objective.tick);
      assert.ok(restored.objective.hp<=a.objective.hp);
      rejoinedInCombat = true;
      checkpoint('Independent disconnect and reconnect retained the live fight', { before:sanitize(a), after:sanitize(restored) });
    }
    if(step===16){
      await server.close({preserve:true});
      await leader.waitForFunction(()=>ZekNovaAuthority.client.state==='recovering');
      server=await authorityServer({persistent:true,directory,port});
      await Promise.all(pages.map(p=>p.waitForFunction(()=>ZekNovaAuthority.client.state==='online')));
      const restored=await observe(leader);
      assert.equal(restored.epoch,a.epoch);
      assert.ok(restored.objective.tick>=a.objective.tick);
      assert.ok(restored.objective.hp<=a.objective.hp);
      checkpoint('PHP restarted during combat with the same authority epoch', { before:sanitize(a), after:sanitize(restored) });
    }
    await leader.waitForTimeout(155);
  }
  for(let i=0;i<2;i++)for(const key of held[i])await pages[i].keyboard.up(key);
  await Promise.all(pages.map(p=>p.waitForFunction(()=>ZekNovaAuthority.client.replica.state.objective.complete)));
  const [a,b]=await Promise.all(pages.map(observe));
  assert.deepEqual(a.objective,b.objective);
  assert.ok(rejoinedInCombat);
  report.remoteMotion = await Promise.all(pages.map(page => page.evaluate(() => window.zgeRemoteRigTrace)));
  for (const peer of report.remoteMotion) {
    assert(peer.states.includes('walk') && peer.states.includes('fire') && peer.walkSamples.length > 1);
    assert.deepEqual(peer.castPhases, [1, 2, 3]);
  }
  assert.deepEqual(report.phases,[1,2,3]);
  assert.ok(a.self.hits>0&&b.self.hits>0);
  assert.ok(Math.hypot(a.self.x-initial.self.x,a.self.z-initial.self.z)>.5);
  assert.ok(Math.hypot(b.self.x-other.self.x,b.self.z-other.self.z)>.5);
  assert.equal(a.objective.resolution.rewardedOfficers,2);
  for(const officer of [a.self,b.self])assert.deepEqual([officer.credits,officer.timber,officer.iron],[100,25,15]);
  await leader.screenshot({path:output+'/'+file+'-completed.jpg',quality:86});
  checkpoint('Both officers earned the same server-owned outcome and settlement', { result:sanitize(a) });
  const retrySequences=await Promise.all(pages.map(page=>page.evaluate(()=>{
    const client=ZekNovaAuthority.client;
    if(!client.intent({kind:'ready'}))throw Error('Retry intent was not queued');
    return client.sequence;
  })));
  await Promise.all(pages.map((page,i)=>page.waitForFunction(sequence=>{
    const client=ZekNovaAuthority.client;
    return client.replica.state.players[client.playerId].seq>=sequence;
  },retrySequences[i])));
  const retry=await observe(leader);
  assert.deepEqual(retry.objective,a.objective);
  assert.ok(Object.values(retry.players).every(p=>p.credits===100));
  checkpoint('Concurrent retry intents preserved completed state and credits', { result:sanitize(retry) });
  await enrol(1);
  await partner.reload();await boot(partner);
  const final=await observe(partner);
  assert.equal(final.epoch,a.epoch);assert.equal(final.self.id,b.self.id);
  assert.deepEqual(final.objective,a.objective);
  assert.deepEqual([final.self.credits,final.self.timber,final.self.iron],[100,25,15]);
  assert.deepEqual(legacyWrites,[]);
  assert.deepEqual((await readdir(directory+'/data')).filter(name=>/^(team-|room-)/.test(name)),[]);
  assert.deepEqual(report.errors,[]);
  checkpoint('Fresh authentication restored the same officer and original reward receipt', { result:sanitize(final) });
  report.status='PASS';
} catch(error) {
  report.status='FAIL';report.failure=error.message;process.exitCode=1;console.error(error.message);
  await pages.at(0)?.screenshot({path:output+'/'+file+'-diagnostic.jpg',quality:84}).catch(()=>{});
} finally {
  await writeFile(output+'/'+file+'.json',JSON.stringify({...report,legacyWrites},null,2)+'\n');
  const video=pages[0]?.video();
  if(video){
    await Promise.all(contexts.map(context=>context.close()));
    if(report.status==='PASS')await video.saveAs(output+'/'+file+'.webm');
  }
  await browser.close();await server.close();await rm(directory,{recursive:true,force:true});
}
