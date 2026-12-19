import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { localProjectServer } from '../tests/helpers/local-project-server.mjs';

// Temporary PHP data directory. No production session or team saves.
const server=await localProjectServer();
let browser;
try {
  browser=await chromium.launch({args:process.platform==='darwin'?['--use-angle=metal']:[]});
  const context=await browser.newContext({viewport:{width:1280,height:800}});
  const page=await context.newPage(), errors=[];
  page.on('pageerror',e=>{console.error(e.message);errors.push(e.message);});
  page.on('console',m=>{if(/sentinel|worker|module script/i.test(m.text()))console.log(m.text().slice(0,280));});
  page.on('response',r=>{if(r.url().includes('sentinel-v3'))console.log(r.status(),r.url().split('/').pop());});
  await context.request.post(server.base+'api/session.php',{data:{
    displayName:'Orion',email:'orion@example.invalid',teamName:'Sentinel',teamCode:'SENTRY-V3',
  }});
  await page.goto(server.base+'?game=zeknova&webgl=1');
  const launch=page.getByRole('button',{name:'LAUNCH ZEKNOVA'});
  await page.waitForFunction(()=>!!globalThis.ZekNovaGame || [...document.querySelectorAll('button')].some(b=>b.textContent.includes('LAUNCH ZEKNOVA')));
  if(await launch.isVisible())await launch.click();
  await page.waitForFunction(()=>!!globalThis.ZekNovaGame?.planetArt?.ready&&!document.querySelector('#zeknova-startup-cover'),null,{timeout:120000});
  const status=()=>page.evaluate(()=>globalThis.ZekNovaSentinelV3?.status());
  assert.ok(await status(),'review missing');
  const active=process.env.ZEKNOVA_SENTINEL_R1!=='0';
  const tier=()=>page.evaluate(()=>ZekNovaSentinelPrimeR1.status().authority.tier);
  assert.equal(await tier(),active?'R1_LIMITED':'R0');
  await page.evaluate(()=>{if(!ZekNovaGame.paused)ZekNovaGame.togglePause();});
  await page.locator('[data-tab=sentinel]').click();
  const card=page.locator('[data-sentinel-version="nine-experts-v3"]');
  await card.waitFor();
  await page.waitForFunction(()=>['unavailable','ready','stopped'].includes(ZekNovaSentinelV3.status().phase),null,{timeout:25000});
  const s=await status();
  console.log('Campaign check',active,s.phase,await card.innerText());
  assert.equal(s.phase,'ready');
  assert.equal(s.tier,active?'R1_LIMITED':'R0');
  assert.equal(s.canDispatch,active);
  assert.equal(s.canMutateLiveWorld,active);
  assert.equal(s.offer,null,'training blocks construction');
  assert.equal(s.planner,'zeknova-utilities-v8');
  assert.equal(s.review.planner,s.planner);
  assert.equal(await card.getAttribute('data-planner'),s.planner);
  assert.ok(s.review.steps.every(t=>t.choices.some(c=>c.id===t.advice)));
  assert.equal(s.review.tier,'R0');
  assert.equal(s.review.canDispatch,false);
  assert.equal(s.review.canMutateLiveWorld,false);
  assert.deepEqual(s.review.steps.map(t=>t.simulations),[24,24,24]);
  assert.deepEqual(s.review.steps.map(t=>t.memory),[0,1,2]);
  assert.equal(await tier(),active?'R1_LIMITED':'R0');
  if(process.env.ZK_V3_PREVIEW)await page.screenshot({path:process.env.ZK_V3_PREVIEW});
  // Finish training and give only this isolated fixture ample supplies.
  const baseline=await page.evaluate(()=>{
    const g=ZekNovaGame;
    g.openingExperience?.finish({skipped:true});
    g.diplomacyShown=true;
    g.trainingDiplomacyPending=false;
    g.diplomacyOutcome='share';
    if(!g.paused) g.togglePause();
    Object.assign(g.simulation.resources,{minerals:300,iron:300,biomass:300,credits:300});
    return g.buildings.records.length;
  });
  const reopen=async()=>{
    await page.evaluate(()=>{if(!ZekNovaGame.paused)ZekNovaGame.togglePause();});
    await page.locator('[data-tab=overview]').click();
    await page.locator('[data-tab=sentinel]').click();
    await page.waitForFunction(()=>ZekNovaSentinelV3.status().phase==='ready');
  };
  await reopen();
  const button=card.locator('[data-v3-build]');
  if(active) {
    const quote=(await status()).offer;
    assert.equal(quote?.type,'power');
    await button.evaluate(b=>b.click());
    assert.equal((await status()).completed,0,'scripted clicks cannot spend');
    await page.evaluate(()=>{ZekNovaGame.simulation.resources.minerals=0;});
    await button.click();
    assert.equal((await status()).completed,0,'stale approval cancelled');
    assert.equal(await page.evaluate(()=>ZekNovaGame.buildings.records.length),baseline);
    await page.evaluate(()=>{ZekNovaGame.simulation.resources.minerals=300;});
    await reopen();
    await button.click();
    const built=await status();
    assert.equal(built.completed,1);
    assert.equal(built.lastOrder.type,'power');
    assert.equal(await page.evaluate(()=>ZekNovaGame.buildings.records.length),baseline+1);
    assert.equal(await page.evaluate(()=>ZekNovaGame.simulation.resources.minerals),300-quote.cost.minerals);
    await reopen();
    assert.equal((await status()).review.missing.includes('power'),false);
    // Water requires biomass. With power online, the other service can
    // proceed without waiting for more biomass or authorizing a second build.
    await page.evaluate(()=>Object.assign(ZekNovaGame.simulation.resources,{biomass:0,energy:300}));
    await reopen();
    const alternative=await status();
    assert.equal(alternative.offer?.type,'communications');
    assert.equal(alternative.review.steps[0].advice,'data');
    assert.ok(!alternative.review.steps[0].choices.some(c=>c.id==='water'));
    assert.equal(alternative.completed,1);
    assert.equal(await page.evaluate(()=>ZekNovaGame.buildings.records.length),baseline+1);
    await page.evaluate(()=>{ZekNovaGame.simulation.resources.biomass=300;});
  } else {
    assert.equal((await status()).offer,null);
    assert.equal(await button.isVisible(),false);
  }
  // Fully served sites never expose a build order.
  const count=await page.evaluate(()=>{
    const {buildings,player}=ZekNovaGame;
    const {x,z}=player.group.position;
    const n=buildings.records.length;
    for(const type of ['power','communications','water']) buildings.records.push({id:'preview-'+type,type,x,z,health:100});
    return n;
  });
  await page.locator('[data-tab=overview]').click();
  await page.locator('[data-tab=sentinel]').click();
  await card.getByText('All three utilities are connected').waitFor();
  assert.deepEqual((await status()).review.steps.map(t=>t.advice),['hold','hold','hold']);
  assert.equal(await page.evaluate(n=>{
    const rows=ZekNovaGame.buildings.records;
    const staged=rows.splice(n);
    return staged.length===3 && staged.every(b=>b.health===100);
  },count),true);
  await reopen();
  if(active) assert.ok((await status()).offer);
  await page.evaluate(()=>ZGE.engine.events.emit('persistence:state',{state:'conflict'}));
  assert.equal((await status()).phase,'stopped');
  assert.equal((await status()).tier,'R0');
  assert.equal((await status()).canDispatch,false);
  assert.equal(await button.isVisible(),false);
  assert.equal((await status()).review,null);
  assert.equal(await tier(),'R0');
  assert.deepEqual(errors,[]);
  console.log('v3 worker, HUD, isolated authority and disposal passed');
} finally {
  await browser?.close();
  await server.close();
}
