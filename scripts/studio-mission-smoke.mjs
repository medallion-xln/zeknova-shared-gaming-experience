import assert from 'node:assert/strict';
import { resolve } from 'node:path';

/** Public UI authoring and native gameplay only; no injected game state. */
export async function verifyMissionAuthoring({page,context,base,output,label,failures}){
  await page.getByRole('button',{name:'Missions',exact:true}).click();
  await page.getByRole('button',{name:'New mission',exact:true}).click();
  await page.getByRole('textbox',{name:'Mission title',exact:true}).fill('Studio certification');
  await page.getByRole('button',{name:'Apply mission',exact:true}).click();
  for(const [type,title,reward,amount] of [
    ['reach','Rally point','credits',20],['collect','Collect 10 minerals','iron',10],['build','Build a Solar Grid','credits',15],
  ]){
    await page.getByRole('combobox',{name:'New objective type',exact:true}).selectOption(type);
    await page.getByRole('button',{name:'Add objective',exact:true}).click();
    await page.getByRole('textbox',{name:'Objective title',exact:true}).fill(title);
    if(type==='collect')await page.getByRole('spinbutton',{name:'Required amount',exact:true}).fill('10');
    if(type==='build')await page.getByRole('spinbutton',{name:'Marker radius',exact:true}).fill('40');
    await page.getByRole('combobox',{name:'Reward resource',exact:true}).selectOption(reward);
    await page.getByRole('spinbutton',{name:'Reward amount',exact:true}).fill(String(amount));
    await page.getByRole('button',{name:'Apply objective',exact:true}).click();
  }
  await page.getByRole('button',{name:'Move up',exact:true}).click();
  assert.match(await page.getByRole('listbox',{name:'Objective sequence',exact:true}).innerText(),/2\. Build a Solar Grid/);
  await page.getByRole('button',{name:'Move down',exact:true}).click();
  await page.getByRole('combobox',{name:'ZekNova object to add',exact:true}).selectOption('resource:minerals');
  await page.getByRole('button',{name:'＋ Add to game',exact:true}).click();
  await page.getByRole('spinbutton',{name:'position X',exact:true}).fill('13');
  await page.getByRole('spinbutton',{name:'position Z',exact:true}).fill('12');
  await page.getByRole('button',{name:'Apply transform',exact:true}).click();
  await page.getByRole('searchbox',{name:'Search hierarchy',exact:true}).fill('Game settings');
  await page.locator('[data-entity="settings"]').click();
  await page.getByRole('checkbox',{name:'zeknovaSettings applyStartingResources',exact:true}).check();
  await page.getByRole('checkbox',{name:'zeknovaSettings ambientThreats',exact:true}).uncheck();
  await page.getByRole('checkbox',{name:'zeknovaSettings training',exact:true}).uncheck();
  await page.getByRole('spinbutton',{name:'zeknovaSettings credits',exact:true}).fill('80');
  await page.getByRole('spinbutton',{name:'zeknovaSettings iron',exact:true}).fill('20');
  await page.getByRole('button',{name:'Apply Game settings',exact:true}).click();
  await page.getByRole('button',{name:'Save',exact:true}).click();
  await page.locator('#status').filter({hasText:'Saved ZekNova project r2'}).waitFor();
  await page.getByRole('button',{name:'Reload',exact:true}).click();
  await page.locator('#status').filter({hasText:/Editing the actual ZekNova world/}).waitFor({timeout:90000});
  assert.equal(await page.getByRole('combobox',{name:'Mission',exact:true}).innerText(),'1. Studio certification');
  assert.match(await page.getByRole('listbox',{name:'Objective sequence',exact:true}).innerText(),/1\. Rally point\s+2\. Collect 10 minerals\s+3\. Build a Solar Grid/);
  const saved=await(await context.request.get(base+'api/editor-project.php')).json();
  assert.equal(saved.project.worlds.main.entities.filter(e=>e.components.zeknova.kind==='objective').length,3);
  await page.screenshot({path:resolve(output,`${label}-mission-authoring.png`),fullPage:false});
  const campaignBefore=await(await context.request.get(base+'api/save.php')).json();
  const popup=context.waitForEvent('page');await page.getByRole('link',{name:'Play ZekNova ↗',exact:true}).click();
  const play=await popup,writes=[];play.on('pageerror',error=>failures.push(error.message));
  play.on('request',request=>{if(request.method()==='POST'&&/\/api\//.test(request.url()))writes.push(request.url());});
  try{
    await play.getByRole('button',{name:'Start mission',exact:true}).waitFor({timeout:90000});
    await play.getByRole('button',{name:'Start mission',exact:true}).click();
    await play.getByRole('button',{name:'Collect nearby minerals',exact:true}).click();
    await play.locator('.studio-mission-progress').filter({hasText:'3/3 · Build a Solar Grid'}).waitFor();
    // The preplaced power building from the world-edit smoke must not satisfy
    // this objective. Place a new one through the native construction tool.
    await play.getByRole('button',{name:'Build Solar Grid',exact:true}).click();
    const canvas=play.locator('#viewport canvas'),box=await canvas.boundingBox();assert.ok(box);
    // Test the actual cursor feedback. Shorelines and rock locations vary.
    const feedback=play.locator('.studio-mission-feedback');
    let placed=false;
    for (const [x,y] of [[.42,.36],[.60,.5],[.36,.48],[.52,.35],[.65,.42],[.31,.37],[.41,.55],[.55,.55],[.48,.29],[.62,.32]]) {
      const position={x:box.width*x,y:box.height*y};
      await canvas.hover({position});
      if (!await feedback.filter({hasText:'Site ready'}).waitFor({timeout:900}).then(()=>true,()=>false)) continue;
      await canvas.click({position});
      placed=true;
      break;
    }
    assert.ok(placed,'No buildable site found inside the mission marker: '+await feedback.innerText());
    await play.getByRole('heading',{name:'All missions complete',exact:true}).waitFor({timeout:15000});
    assert.match(await play.locator('.studio-mission-reward').innerText(),/\+35 credits, \+10 iron/);
    assert.deepEqual(writes,[],'playtests cannot write campaign APIs');
    await play.screenshot({path:resolve(output,`${label}-mission-complete.png`),fullPage:false});
    await play.getByRole('button',{name:'Restart playtest',exact:true}).click();
    await play.getByRole('button',{name:'Start mission',exact:true}).waitFor({timeout:90000});
    assert.equal(await play.locator('.studio-mission-hud').getAttribute('data-state'),'ready');
    assert.deepEqual(writes,[],'restart cannot flush campaign save beacons');
    await play.close();
    assert.deepEqual(writes,[],'closing a playtest cannot flush campaign save beacons');
    const campaignAfter=await(await context.request.get(base+'api/save.php')).json();assert.deepEqual(campaignAfter,campaignBefore,'authored playtests leave the authenticated campaign save intact');
    const unchanged=await(await context.request.get(base+'api/editor-project.php')).json();assert.deepEqual(unchanged.project,saved.project,'gameplay and rewards cannot alter source missions');
    return{objectives:3,rewardCredits:35,rewardIron:10,sourceRevision:2,isolated:true,restart:'fresh'};
  }finally{await play.close();}
}
