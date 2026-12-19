// Run with `node scripts/visual-review.mjs ensign --world`. The temporary
// campaign is isolated. The turntable uses the game's renderer and live pose.
import assert from 'node:assert/strict';
import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { localProjectServer } from '../tests/helpers/local-project-server.mjs';

const rank=process.argv.slice(2).find(arg=>!arg.startsWith('--')) ?? 'ensign';
assert(['ensign','lieutenant','captain'].includes(rank));
const directory=await mkdtemp(join(tmpdir(),'frontier-'));
console.log(directory);
const server=await localProjectServer();
const errors=new Set();
const desktop={width:1440,height:900};
let browser;
try {
  browser=await chromium.launch({args:process.platform==='darwin'?['--use-angle=metal']:[]});
  const context=await browser.newContext({viewport:desktop});
  const page=await context.newPage();
  page.on('pageerror',error=>errors.add(error.message));
  page.on('console',msg=>{
    if (msg.type()==='error' && /GPUValidationError|WebGL.*error|shader error/i.test(msg.text())) errors.add(msg.text().split('\n')[0]);
  });
  const session=await context.request.post(server.base+'api/session.php',{data:{
    displayName:'Nova',email:'nova@example.invalid',teamName:'Atlas',teamCode:'ART-12',
  }});
  assert(session.ok());
  const capture=async(name,clip)=>{
    await page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>requestAnimationFrame(done)))));
    await page.screenshot({path:join(directory,name+'.png'),clip});
  };
  const checkHud=async()=>{
    const collisions=await page.evaluate(()=>{
      const elements=['.top-hud','.right-hud','.left-hud','.toast-stack','.zeknova-first-fifteen',
        '.interaction-prompt','.action-pad','#weapon-system-status','#special-attack-status',
        '.zk-game-mode-badge','.mode-switcher','.team-chat','#advisor-toggle','.zk-controls-toggle','.zk-minimap'];
      const rects=elements.map(name=>[name,document.querySelector(name)]).filter(([,el])=>el?.checkVisibility())
        .map(([name,el])=>[name,el.getBoundingClientRect()]);
      const problems=[];
      for(const [i,[a,r]] of rects.entries()){
        if(r.x < -1 || r.y < -1 || r.right>innerWidth+1 || r.bottom>innerHeight+1)problems.push([a,'outside view']);
        for(const [b,t] of rects.slice(i+1)){
          if(r.right>t.left+1 && t.right>r.left+1 && r.bottom>t.top+1 && t.bottom>r.top+1)problems.push([a,b]);
        }
      }
      return problems;
    });
    if(collisions.length)errors.add(JSON.stringify([page.viewportSize(),collisions]));
  };
  await page.goto(server.base+'?game=zeknova&qaRank='+rank+(process.argv.includes('--webgl')?'&webgl=1':''));
  await page.getByRole('button',{name:'LAUNCH ZEKNOVA'}).click();
  await page.waitForFunction(()=>globalThis.ZekNovaGame?.planetArt?.ready &&
    ZekNovaGame.officerPresentation?.dimensions?.bones>20 && !document.querySelector('#zeknova-startup-cover'),null,{timeout:120000});
  await page.locator('#viewport canvas').first().focus();
  const info=await page.evaluate(()=>{
    const g=ZekNovaGame;
    // Stop incoming actors from walking in front of the review camera.
    g.updateEnemies=()=>{};
    g.processEnemySpawning=()=>{};
    return {rank:g.player.officerClass,renderer:ZekNovaVisualThemeManager.rendererBackend()};
  });
  console.log(info);
  assert.equal(info.rank,rank);
  await page.waitForTimeout(1300);
  await capture('start');
  await checkHud();
  if(process.argv.includes('--world')){
    await page.keyboard.press('Escape');
    await page.locator('.pause-card').waitFor({state:'visible'});
    await capture('pause');
    await page.keyboard.press('Escape');
    await page.keyboard.press('Tab');
    await page.locator('.build-dock').waitFor({state:'visible'});
    await capture('command');
    await page.keyboard.press('Tab');
    await page.locator('#weapon-system-status').waitFor({state:'visible'});
    for(const [width,height] of [[1100,720],[900,690],[720,720],[390,844]]){
      await page.setViewportSize({width,height});
      await page.waitForTimeout(450);
      await capture('field-'+width);
      await checkHud();
    }
    await page.setViewportSize(desktop);
    await page.evaluate(()=>{
      const g=ZekNovaGame, art=g.planetArt;
      // Sample both ends of the campaign's lighting clock on the same terrain.
      clearInterval(art.timer);
      art.update(g.player.group.position,.5);
    });
    await capture('day');
    await page.evaluate(()=>ZekNovaGame.planetArt.update(ZekNovaGame.player.group.position,0));
    await capture('night');
    await page.evaluate(()=>ZekNovaGame.planetArt.update(ZekNovaGame.player.group.position,.5));
  }
  if(!process.argv.includes('--hud')){
    await page.evaluate(async()=>{
      const T=await import('./assets/vendor/three.module.min.js');
      const g=ZekNovaGame, actor=g.player.group;
      const model=g.player.hqModels?.marine??actor.children.find(o=>o.userData.targetHeight===1.82);
      const position=new T.Vector3(), target=new T.Vector3();
      const original=g.renderer.render;
      g.scene.background=new T.Color('#394f62');
      g.scene.children.filter(o=>o.isLight).forEach(o=>o.layers.enable(11));
      model.traverse(o=>o.layers.enable(11));
      const camera=new T.PerspectiveCamera(32,1.6,.01,100);
      camera.layers.set(11);
      g.renderer.render=function(scene,main,...args){
        if(scene!==g.scene)return original.call(this,scene,main,...args);
        actor.updateMatrixWorld(true);
        const a=window.reviewAngle??-1.3;
        target.set(0,1.37,.46);
        position.set(Math.sin(a)*4.65,.22,Math.cos(a)*4.65).add(target);
        camera.position.copy(actor.localToWorld(position));
        camera.lookAt(actor.localToWorld(target));
        camera.updateMatrixWorld();
        return original.call(this,scene,camera,...args);
      };
    });
    await page.addStyleTag({content:'#game-shell > :not(#viewport),body > :not(:has(#viewport),#game-shell,style,script),#viewport > :not(canvas) {visibility:hidden!important}'});
    const samples=[];
    for(const id of ['voidsting','singularity','thunderclaw']){
      await page.evaluate(id=>ZekNovaGame.selectWeapon(id),id);
      await page.waitForFunction(id=>ZekNovaGame.officerPresentation.state.weapon===id&&!ZekNovaGame.officerPresentation.state.equip,id);
      const sample=await page.evaluate(async id=>{
        const {Vector3}=await import('./assets/vendor/three.module.min.js');
        const p=ZekNovaGame.player, actor=p.group;
        const model=p.hqModels?.marine??actor.children.find(o=>o.userData.targetHeight===1.82);
        const point=node=>actor.worldToLocal(node.getWorldPosition(new Vector3()));
        const at=name=>point(model.getObjectByName(name));
        const mount=model.getObjectByName('weapon-'+id);
        const support=mount.getObjectByName('ZGE support grip');
        return {id,visible:mount.visible,center:at('Hips').x,hand:at('RightHand').distanceTo(point(mount)),
          support:support?at('LeftHand').distanceTo(point(support)):0};
      },id);
      samples.push(sample);
      assert(sample.visible&&Math.abs(sample.center)<.22&&sample.hand>.12&&sample.hand<.38&&sample.support<.08,JSON.stringify(sample));
      for(const [key,a] of [['right',-1.28],['left',1.04],['front',-.35]]){
        await page.evaluate(a=>window.reviewAngle=a,a);
        await capture(id+'-'+key,{x:330,y:115,width:780,height:635});
      }
    }
    await writeFile(join(directory,'poses.json'),JSON.stringify({...info,samples},null,2));
  }
  assert.deepEqual([...errors],[]);
} finally {
  await browser?.close();
  await server.close();
}
