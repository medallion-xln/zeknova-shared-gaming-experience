import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { localProjectServer } from '../tests/helpers/local-project-server.mjs';

const server = await localProjectServer();
let browser;
try {
  browser = await chromium.launch({ args: process.platform === 'darwin' ? ['--use-angle=metal'] : [] });
  const context = await browser.newContext({ viewport:{width:1440,height:1000} });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', error => { errors.push(error.message); console.error(error.message); });
  const enroll = name => ({teamName:'Recovery crew',teamCode:'RECOVERY-12',displayName:name,email:name+'@example.invalid'});
  const mate = await browser.newContext();
  const officer = await context.request.post(server.base+'api/session.php',{data:enroll('Pilot')});
  assert.equal(officer.status(),201);

  const launch = async () => {
    await page.goto(server.base+'?game=zeknova');
    await page.getByRole('button',{name:'LAUNCH ZEKNOVA'}).click();
    await page.waitForFunction(()=>globalThis.ZekNovaGame?.planetArt?.ready && !document.querySelector('#zeknova-startup-cover'),null,{timeout:120000});
    console.log('Loaded', await page.evaluate(()=>[ZekNovaGame.campaignId,ZGE.persistence().revision]));
  };
  const save = async () => (await context.request.get(server.base+'api/save.php')).json();
  await launch();
  const training = page.getByRole('complementary',{name:'Field training'});
  await training.waitFor();
  await training.getByText('Leave training early').click();
  await training.getByRole('button',{name:'Skip training and begin patrol'}).click();
  await page.waitForFunction(()=>ZGE.persistence().state==='saved');
  await page.locator('[data-diplomacy="share"]').click();
  await context.setOffline(true);
  // Exercise a partial objective with no Guardian victory to infer it from.
  const pickup = await page.evaluate(()=>{
    const g=ZekNovaGame;
    const node=g.terrain.resourceNodes.find(n=>n.visible && n.userData.resource);
    if(!node) throw Error('No regional pickup available');
    g.collectResource(node);
    return {...g.aoResourceCollected};
  });
  assert.ok(Object.values(pickup).includes(1));
  await page.locator('#save-button').click();
  await page.waitForFunction(()=>['retrying','degraded'].includes(ZGE.persistence().state));
  await page.locator('#zge-save-recovery').waitFor();
  await context.setOffline(false);
  await page.waitForFunction(()=>ZGE.persistence().state==='saved');
  const first = await save();
  assert.ok(first.save.player);
  assert.deepEqual(first.save.missionStats.aoResourceCollected,pickup);
  assert.equal(first.save.diplomacy.outcome,"share");
  assert.equal(first.save.zge.extra.training.complete,true);
  await page.evaluate(()=>localStorage.clear());
  assert.equal(first.save.campaignId,first.campaignId);
  console.log('Reconnected and saved',first.save.persistence.revision);
  await launch();
  assert.ok(await page.evaluate(()=>ZGE.persistence().revision>0));
  assert.deepEqual(await page.evaluate(()=>ZekNovaGame.aoResourceCollected),pickup,'regional pickup restored from server after offline save');
  assert.equal(await training.count(),0,'training completion restored from the server');
  const join = await mate.newPage();
  await join.goto(server.base+'?game=zeknova');
  await join.getByRole('textbox',{name:'Callsign'}).fill('Partner');
  await join.getByRole('textbox',{name:'Email'}).fill('partner@example.invalid');
  await join.getByRole('button',{name:'Join an existing team'}).click();
  await join.getByRole('textbox',{name:'Team code'}).fill('recovery-12');
  await join.getByRole('button',{name:'COMPLETE ENLISTMENT'}).click();
  await join.getByRole('button',{name:'LAUNCH ZEKNOVA'}).waitFor();
  const teammate = (await (await mate.request.get(server.base+'api/session.php')).json()).user;
  assert.equal(teammate.teamCode,first.save.user.teamCode);
  assert.equal(teammate.teamName,first.save.user.teamName);
  const reset = await mate.request.post(server.base+'api/reset.php',{data:{campaignId:first.campaignId,officerId:teammate.id}});
  assert.equal(reset.status(),200);
  const {gameId} = await reset.json();
  await page.locator('#zge-save-recovery').filter({hasText:'restarted'}).waitFor();
  assert.equal(await page.evaluate(()=>ZGE.persistence().state),'conflict');
  await launch();
  assert.equal(await page.evaluate(()=>ZekNovaGame.campaignId),gameId);
  await training.waitFor();
  await page.locator('#save-button').click();
  await page.waitForFunction(()=>ZGE.persistence().state==='saved');
  const final = await save();
  assert.equal(final.save.campaignId,gameId);
  assert.equal(Object.keys(final.save.missionStats.aoResourceCollected).length,0,'reset clears all regional counts');
  assert.deepEqual(errors,[]);
  console.log('PASS: team reset, stale session isolation, reload and fresh save');
} finally {
  await browser?.close();
  await server.close();
}
