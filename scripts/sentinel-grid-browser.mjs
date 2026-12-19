import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { localProjectServer } from '../tests/helpers/local-project-server.mjs';

// Isolated PHP data, cookies and storage. Never join a player's campaign.
const server = await localProjectServer();
const errors = [];
let browser;
try {
  browser = await chromium.launch({args:process.platform==='darwin' ? ['--use-angle=metal'] : []});
  const context = await browser.newContext({viewport:{width:1280,height:800}});
  const page = await context.newPage();
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', m => {
    if (/Sentinel Grid (is in observation|returned to scripted)|could not ingest a perception/.test(m.text())) errors.push(m.text());
  });
  await context.request.post(server.base+'api/session.php',{data:{
    displayName:'Orion',email:'orion@example.invalid',teamName:'Sentinel',teamCode:'SENTRY-R1',
  }});
  async function launch(options='') {
    await page.goto(server.base+'?game=zeknova&webgl=1'+options);
    const button = page.getByRole('button',{name:'LAUNCH ZEKNOVA'});
    await page.waitForFunction(()=>!!globalThis.ZekNovaGame || [...document.querySelectorAll('button')].some(b=>b.textContent.includes('LAUNCH ZEKNOVA')));
    if(await button.isVisible())await button.click();
    await page.waitForFunction(()=>!!globalThis.ZekNovaGame?.planetArt?.ready&&!document.querySelector('#zeknova-startup-cover'),null,{timeout:120000});
  }
  await launch();
  const read = () => page.evaluate(()=>ZekNovaSentinelGrid.status());
  const first = await read();
  assert.equal(first.authority.tier,'R1_LIMITED');
  assert.equal(first.executionCount,0);
  assert.equal(first.authority.canEscalateAuthority,false);
  await page.evaluate(()=>{
    const g=ZekNovaGame;
    g.diplomacyShown=true;
    g.diplomacyOutcome='force';
    g.trainingDiplomacyPending=false;
    g.openingExperience?.finish({skipped:true});
    g.paused=false;
    g.enemySpawnDelay=1000;
    g.firstVisibleContactSpawned=true;
    window.shots=setInterval(()=>g.attack(),350);
  });
  await page.waitForFunction(()=>ZekNovaSentinelGrid.status().grid.habit==='entrenched');
  await page.evaluate(()=>{
    clearInterval(window.shots);
    const g=ZekNovaGame;
    g.enemySpawnDelay=.1;
    g.enemyTimer=1234;
  });
  await page.waitForFunction(()=>ZekNovaSentinelGrid.status().grid.redirected===1);
  const active=await read();
  assert.equal(active.grid.completed,1);
  assert.equal(active.grid.stationReady,true);
  assert.equal(await page.evaluate(()=>{
    const commands=ZekNovaForestDefensiveCommandIntegrationV2;
    const [command]=commands.captureRuntimeSnapshot().commands;
    return command.status==='completed'&&command.actionIndex===0&&
      command.factionId!==commands.identityIntegration.humanFactionId;
  }),true);
  assert.equal(active.grid.order,'entrenched');
  assert.equal(active.grid.region,'highlands');
  assert.equal(await page.evaluate(()=>ZekNovaGame.enemies.some(e=>e.userData.enemyType==='skyray')),true);
  await page.evaluate(()=>ZekNovaGame.togglePause());
  await page.locator('[data-tab=sentinel]').click();
  const panel=page.locator('.zk-grid-panel');
  await panel.getByText('Firing position spotted',{exact:true}).waitFor();
  const paused=(await read()).grid.decisions;
  await page.waitForTimeout(1100);
  assert.equal((await read()).grid.decisions,paused);
  if(process.env.ZK_SENTINEL_PREVIEW)await page.screenshot({path:process.env.ZK_SENTINEL_PREVIEW});
  await panel.getByText('Resume game').click();
  const count=await page.evaluate(()=>{
    const g=ZekNovaGame;
    ZekNovaRelationsPanel.beginCeasefire();
    g.enemySpawnDelay=.1;
    g.enemyTimer=1234;
    return g.enemies.length;
  });
  await page.waitForFunction(()=>ZekNovaSentinelGrid.status().grid.order==='truce');
  assert.equal((await read()).grid.withdrawn,1);
  assert.equal(await page.evaluate(()=>ZekNovaGame.enemies.length),count);
  assert.deepEqual(await page.evaluate(()=>{
    const g=ZekNovaGame;
    const patrol=g.enemies.find(e=>e.userData.enemyType==='skyray');
    return [g.sentinelGrid.standDown(patrol),g.sentinelGrid.standDown({userData:{...patrol.userData,isMissionBoss:true}})];
  }),[true,false]);
  await page.evaluate(()=>ZekNovaGame.togglePause());
  await page.locator('[data-tab=sentinel]').click();
  await panel.getByText('Use scripted AI for this session').click();
  assert.equal((await read()).authority.tier,'R0');
  assert.equal(await page.evaluate(()=>!!ZekNovaGame.sentinelGrid),false);
  await panel.getByText('Resume game').click();
  assert.equal(await page.evaluate(()=>ZekNovaGame.paused),false);

  await launch();
  const restored=await read();
  assert.equal(restored.authority.tier,'R1_LIMITED');
  assert.ok(restored.grid.memory.highlands.entrenched>0);
  assert.equal(restored.grid.memory.forest.entrenched,0);
  await page.evaluate(()=>{
    const g=ZekNovaGame;
    g.diplomacyShown=true;
    g.diplomacyOutcome='force';
    g.trainingDiplomacyPending=false;
    g.openingExperience?.finish({skipped:true});
    g.paused=false;
    window.shots=setInterval(()=>g.attack(),350);
  });
  await page.waitForFunction(()=>ZekNovaSentinelGrid.status().grid.order==='entrenched');
  const guardian=await page.evaluate(()=>{
    clearInterval(window.shots);
    const g=ZekNovaGame,m=g.bossManager;
    if(!m.startEncounter({missionId:'advanced-research',force:true}))throw Error('Could not stage Sentinel Prime');
    const phase=m.phase.id;
    const order=['arc_railgun_lanes','arc_rotating_burst','arc_tracking_volley'];
    m.attackOrders[phase]=order;
    m.attackIndex=1;
    m.elapsed=m.nextAttackAt-.25;
    const playerCount=m.playerCount;
    m.playerCount=()=>2;
    m.update(.01);
    const coop=m.attackOrders[phase]===order;
    m.playerCount=playerCount;
    m.update(.01);
    const solo=m.attackOrders[phase][1];
    const changed=ZekNovaSentinelGrid.status().grid.adapted;
    ZGE.engine.events.emit('persistence:state',{state:'conflict'});
    const reverted=m.attackOrders[phase]===order && !g.sentinelGrid;
    m.cleanup(false);
    return {coop,solo,changed,reverted};
  });
  assert.deepEqual(guardian,{coop:true,solo:'arc_tracking_volley',changed:1,reverted:true});
  await launch('&sentinel=off');
  assert.equal(await page.evaluate(()=>ZekNovaSentinelPrimeR1.status().authority.tier),'R0');
  await page.evaluate(()=>{if(!ZekNovaGame.paused)ZekNovaGame.togglePause();});
  await page.locator('[data-tab=overview]').waitFor();
  assert.equal(await page.locator('[data-tab=sentinel]').count(),0);
  assert.deepEqual(errors,[]);
  console.log('Sentinel Grid passed · NPC order, live patrol, pause, ceasefire, rollback, regional memory, solo and shared Guardian behavior, R0 reload');
} finally {
  await browser?.close();
  await server.close();
}

