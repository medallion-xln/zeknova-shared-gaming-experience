import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import {localProjectServer} from '../tests/helpers/local-project-server.mjs';
import {PROJECT_LADDER,BIOMES} from '../src/game/CampaignPlan.js';
import {MISSION_OBJECTIVES} from '../src/game/Missions.js';

// Exercise the regular campaign director using a disposable mission ledger.
const world={biomes:{},bossDefeats:{},stats:{},buildings:{}};
for(const id of BIOMES)world.biomes[id]={visited:true,resources:99,stats:{},buildings:{}};
for(const {mission} of PROJECT_LADDER)for(const row of MISSION_OBJECTIVES[mission]){
  const area=world.biomes[row.biome];
  if(row.kind==='boss')world.bossDefeats[row.missionId]=true;
  if(row.kind==='biomeBuilding')area.buildings[row.key]=row.target;
  if(row.kind==='biomeEither')area.buildings[row.keys[0]]=row.target;
  if(row.kind==='biomeStat')area.stats[row.key]=99;
}
const server=await localProjectServer();
let browser;
try{
  browser=await chromium.launch({args:['--use-angle=metal','--disk-cache-size=1048576']});
  const page=await browser.newPage({viewport:{width:1280,height:800},reducedMotion:'no-preference'});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.request.post(server.base+'api/session.php',{data:{displayName:'Dawn',email:'dawn@example.invalid',teamName:'Arrival',teamCode:'HORIZON-01'}});
  await page.goto(server.base+'?game=zeknova&webgl=1');
  await page.getByRole('button',{name:'LAUNCH ZEKNOVA'}).click();
  await page.waitForFunction(()=>globalThis.ZekNovaGame?.planetArt?.ready && globalThis.ZekNovaFinale && !document.querySelector('#zeknova-startup-cover'),null,{timeout:120000});
  const result=await page.evaluate(world=>{
    const g=ZekNovaGame, f=ZekNovaFinale.director;
    g.openingExperience?.finish({skipped:true});
    g.diplomacyShown=true;g.trainingDiplomacyPending=false;
    if(g.paused)g.togglePause();
    const before=g.getMissionContext;
    g.getMissionContext=()=>world;
    delete world.bossDefeats['tower-ring'];
    const early=f.check();
    world.bossDefeats['tower-ring']=true;
    const fired=f.check();
    g.getMissionContext=before;
    return [early,fired,g.paused,f.snapshot().arrivalPlaying];
  },world);
  assert.deepEqual(result,[false,true,true,true]);
  const at=sec=>page.waitForFunction(t=>document.querySelector('.zk-arrival-film')?.currentTime>=t,sec,{timeout:33000});
  const summary=page.locator('.zk-finale-close');
  await at(1);
  assert.equal(await summary.isVisible(),false);
  assert.equal(await page.evaluate(()=>ZekNovaMusic.snapshot().current),null);
  await at(17);
  if(process.env.ZK_ARRIVAL_PREVIEW)await page.screenshot({path:process.env.ZK_ARRIVAL_PREVIEW});
  await summary.waitFor({timeout:14000});
  console.log('Automatic arrival and summary passed');
  await page.locator('.zk-arrival-replay').click();
  await at(.35);
  await page.keyboard.press('Escape');
  await summary.waitFor();
  assert.equal(await page.locator('.zk-arrival-film').count(),0);
  await summary.click();
  assert.deepEqual(await page.evaluate(()=>[ZekNovaGame.paused,ZekNovaFinale.director.alreadySeen()]),[false,true]);
  await page.emulateMedia({reducedMotion:'reduce'});
  await page.evaluate(async()=>{
    const {CampaignFinale,finaleSummary}=await import('/src/game/CampaignFinale.js');
    const g=ZekNovaGame;
    g.sound.engine.mix.muted=true;
    new CampaignFinale({game:g,storage:null}).show(finaleSummary(g));
  });
  await summary.waitFor();
  assert.equal(await page.locator('video.zk-arrival-film').count(),0);
  await page.locator('.zk-arrival-replay').click();
  await at(.25);
  assert.equal(await page.locator('video.zk-arrival-film').evaluate(v=>v.muted),true);
  await page.locator('.zk-arrival-skip').click();
  await page.route('**/cinematics/arrival.mp4',r=>r.abort());
  await page.locator('.zk-arrival-replay').click();
  await summary.waitFor({timeout:12000});
  await summary.click();
  assert.deepEqual(errors,[]);
  console.log('Skip, replay, reduced motion, mute, media failure and return passed');
}finally{
  await browser?.close();
  await server.close();
}
