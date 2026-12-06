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
    const marker=saved.project.worlds.main.entities.find(e=>e.components.zeknovaObjective?.type==='build');
    const complete=play.getByRole('heading',{name:'All missions complete',exact:true});
    let last;
    // Sample the native pointer preview. Camera framing and occupied plots vary by build.
    for(const fy of [.38,.46,.3,.54,.62,.22,.7]){
      for(const fx of [.72,.65,.57,.49,.41,.33,.79,.25]){
        const x=box.x+box.width*fx,y=box.y+box.height*fy;
        if(!await play.evaluate(({x,y})=>document.elementFromPoint(x,y)===ZekNovaGame.renderer.domElement,{x,y}))continue;
        await play.mouse.move(x,y);
        await play.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))));
        last=await play.evaluate(marker=>{
          const g=ZekNovaGame,m=g.buildings,p=g.pointerWorld,t=g.terrain;
          const [mx,,mz]=marker.components.transform.position;
          return {x:p.x,z:p.z,selected:m.selectedType,paused:g.paused,
            within:Math.hypot(p.x-mx,p.z-mz)<marker.components.zeknovaObjective.radius,
            valid:m.isValidSite('power',p.x,p.z,t)&&!t.protectedTerritoryAt(p.x,p.z),
            resources:g.simulation.resources,block:m.zkBuildingModels?.lastPlacementBlock,
            feedback:document.querySelector('.studio-mission-feedback')?.textContent};
        },marker);
        if(!last.within||!last.valid)continue;
        await play.mouse.click(x,y);
        try{await complete.waitFor({timeout:1300});break;}catch(error){if(error.name!=='TimeoutError')throw error;}
      }
      if(await complete.isVisible())break;
    }
    assert.ok(await complete.isVisible(),'Native Solar Grid placement did not complete the mission: '+JSON.stringify(last));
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
