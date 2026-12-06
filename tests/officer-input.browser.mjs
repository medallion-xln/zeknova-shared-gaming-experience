import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { authorityServer } from './helpers/authority-server.mjs';

const server = await authorityServer({ enabled: false });
const browser = await chromium.launch({args:['--use-angle=metal']});
const page = await browser.newPage({ viewport: { width:1440,height:960 } });
try {
  page.setDefaultTimeout(12000);
  const errors=[];
  page.on('pageerror', e=>errors.push(e.message));
  await page.goto(server.base+'?game=zeknova&world=zeknova-verdant-reclamation&webgl=1');
  await page.waitForFunction(()=>window.ZekNovaGame?.officerPresentation && !document.querySelector('#zeknova-startup-cover'),null,{timeout:90000});
  await page.locator('#viewport canvas').focus();
  await page.evaluate(()=>{
    const g=ZekNovaGame;
    // Keep the course free of combat interruptions. Preserve the actual input,
    // officer step, world collision, camera, armory and rendering.
    g.updateEnemies=()=>{};g.processEnemySpawning=()=>{};g.enemies.length=0;
    g.diplomacyShown=true;g.diplomacyOutcome="force";clearTimeout(g.diplomacyTimer);g.player.clearControls();
    clearTimeout(g.diplomacyIncidentTimer);
    g.ui.showDiplomacy=g.ui.showDiplomacyIncident=()=>{};
    document.getElementById('diplomacy-modal')?.classList.add('hidden');
  });
  await page.locator('#diplomacy-modal').waitFor({state:'hidden'});
  await page.locator('#viewport canvas').focus();
  const points=await page.evaluate(()=>{
    const g=ZekNovaGame, canvas=g.renderer.domElement;
    const scout=g.player.machine.getWorldPosition(g.player.group.position.clone()).project(g.camera);
    const box=canvas.getBoundingClientRect();
    const points=[];
    for(const x of [520,910]){
      for(let y=400;y<620;y+=12){
        const ndc={x:(x-box.left)*2/box.width-1,y:1-(y-box.top)*2/box.height};
        if(document.elementFromPoint(x,y)!==canvas||Math.hypot(ndc.x-scout.x,ndc.y-scout.y)<.24)continue;
        points.push({x,y});break;
      }
    }
    return points;
  });
  assert.equal(points.length,2);
  const aim=()=>page.evaluate(()=>ZekNovaGame.officerAimDirection()?.toArray());
  const position=()=>page.evaluate(()=>ZekNovaGame.player.group.position.toArray());
  const start=await position();
  await page.mouse.move(points[0].x,points[0].y);
  const left=await aim();
  await page.mouse.move(points[1].x,points[1].y);
  const right=await aim();
  assert.ok(left && right && Math.hypot(...left.map((x,i)=>x-right[i]))>.2,'pointing changes the ray');
  const shotCount=()=>page.evaluate(()=>ZekNovaGame.officerPresentation.shots.length);
  const count=await shotCount();
  await page.mouse.click(points[1].x,points[1].y);
  assert.equal(await shotCount(),count+1,'one mouse click commits one shot');
  const projected=await page.evaluate(()=>{
    const g=ZekNovaGame,shot=g.officerPresentation.shots.at(-1);
    const p=g.camera.position.clone().fromArray(shot.endpoint).project(g.camera),box=g.renderer.domElement.getBoundingClientRect();
    return {x:box.left+(p.x+1)*box.width/2,y:box.top+(1-p.y)*box.height/2,route:!!g.player.moveTarget};
  });
  assert.ok(Math.hypot(projected.x-points[1].x,projected.y-points[1].y)<4,'miss travels through the pointed pixel');
  assert.equal(projected.route,false);
  const after=await position();assert.deepEqual([after[0],after[2]],[start[0],start[2]]);
  // Find an unobstructed strip in front of the current camera for both input devices.
  await page.evaluate(()=>{
    const g=ZekNovaGame,t=g.terrain,p=g.player.group.position;
    const d=g.camera.getWorldDirection(p.clone());d.y=0;d.normalize();
    for(let x=-35;x<45;x+=3)for(let z=-36;z<36;z+=3){
      let ok=true;
      const from=p.clone().set(x,t.walkHeightAt(x,z,false),z);
      const to=from.clone();
      for(let i=0;i<=20;i+=.2){
        const a=x+i*d.x,b=z+i*d.z;to.set(a,t.walkHeightAt(a,b,false),b);
        if(t.isWaterAt(a,b)||t.isObstacleAt(a,b,.7)||g.interiorCollision?.clipOfficer(from,to)<1){ok=false;break;}
        from.copy(to);
      }
      if(ok){p.set(x,t.walkHeightAt(x,z,false),z);g.player.stamina=100;return;}
    }
    throw Error('No clear movement course');
  });
  await page.waitForTimeout(250);
  const routePoint=await page.evaluate(()=>{
    const g=ZekNovaGame,c=g.renderer.domElement,box=c.getBoundingClientRect();
    const scout=g.player.machine.getWorldPosition(g.player.group.position.clone()).project(g.camera);
    for(let y=560;y<790;y+=10)for(let x=500;x<940;x+=20){
      if(document.elementFromPoint(x,y)!==c)continue;
      const ndc={x:(x-box.left)*2/box.width-1,y:1-(y-box.top)*2/box.height};
      if(Math.hypot(ndc.x-scout.x,ndc.y-scout.y)<.2)continue;
      g.raycaster.setFromCamera(ndc,g.camera);
      const p=g.raycaster.intersectObject(g.terrain.mesh,false)[0]?.point;
      if(p && p.distanceTo(g.player.group.position)>3 && !g.terrain.isWaterAt(p.x,p.z))return {x,y};
    }
  });
  assert.ok(routePoint,'visible walkable terrain');
  await page.keyboard.down('Alt');
  await page.mouse.click(routePoint.x,routePoint.y);
  await page.keyboard.up('Alt');
  assert.ok(await page.evaluate(()=>Boolean(ZekNovaGame.player.moveTarget)),'Alt-click routes to terrain');
  assert.equal(await shotCount(),count+1);
  await page.evaluate(()=>ZekNovaGame.player.clearControls());
  await page.mouse.move(points[1].x,points[1].y);
  const beforeHit=await page.evaluate(()=>{
    const g=ZekNovaGame, enemy=g.spawnEnemy(true,'stalker');
    enemy.userData.hostile=true;enemy.userData.guardian=false;
    const ray=g.officerAimDirection();
    for(const distance of [10,8,6,14]){
      enemy.position.copy(g.camera.position).addScaledVector(ray,distance);enemy.position.y-=1.2;
      enemy.updateMatrixWorld(true);
      if(g.findHostileWeaponTarget(38)===enemy)break;
    }
    window.officerInputEnemy=enemy;
    return enemy.userData.health;
  });
  await page.waitForTimeout(650);
  assert.ok(await page.evaluate(()=>ZekNovaGame.findHostileWeaponTarget(38)===window.officerInputEnemy));
  await page.mouse.click(points[1].x,points[1].y);
  await page.waitForFunction(hp=>window.officerInputEnemy.userData.health<hp,beforeHit,{timeout:3000});
  await page.evaluate(()=>{window.officerInputEnemy.visible=false;ZekNovaGame.enemies.length=0;});
  await page.keyboard.down('Shift');await page.keyboard.down('w');
  await page.waitForFunction(()=>ZekNovaGame.player.stamina<94);
  await page.keyboard.up('w');await page.keyboard.up('Shift');
  await page.waitForFunction(()=>ZekNovaGame.player.velocity.lengthSq()===0);
  const stopped=await position();await page.waitForTimeout(350);
  assert.deepEqual(await position(),stopped);
  await page.waitForFunction(()=>ZekNovaGame.player.stamina===100);
  await page.evaluate(()=>{
    const p=ZekNovaGame.player;p.setMoveTarget(p.group.position.clone().addScalar(15));
    window.dispatchEvent(new Event('blur'));
  });
  assert.equal(await page.evaluate(()=>ZekNovaGame.player.moveTarget),null);
  // Exercise the native Gamepad API boundary with repeatable stick positions.
  await page.evaluate(()=>{
    window.testPad={mapping:'standard',connected:true,axes:[0,-.75],buttons:[]};
    Object.defineProperty(navigator,'getGamepads',{configurable:true,value:()=>[window.testPad]});
  });
  await page.waitForFunction(()=>ZekNovaGame.player.velocity.length()>.5);
  await page.evaluate(()=>{window.testPad.axes=[.11,-.10];});
  await page.waitForFunction(()=>ZekNovaGame.player.velocity.lengthSq()===0);
  const centered=await position();await page.waitForTimeout(500);assert.deepEqual(await position(),centered);
  await page.evaluate(()=>{window.testPad.axes=[0,-.75];});
  await page.waitForFunction(()=>ZekNovaGame.player.velocity.length()>.5);
  await page.evaluate(()=>{window.testPad.connected=false;});
  await page.waitForFunction(()=>ZekNovaGame.player.velocity.lengthSq()===0);
  // Time the real movement step on a flat repeating course without harvesting,
  // hazards, walls or map edges affecting the stamina measurement.
  const endurance=await page.evaluate(()=>{
    const game=ZekNovaGame, p=game.player;
    const runner=Object.assign(Object.create(Object.getPrototypeOf(p)),{
      group:p.group.clone(false), velocity:p.velocity.clone().set(0,0,0), moveSpeed:p.moveSpeed,
      travelBoat:{visible:false}, controls:{forward:true,backward:false,left:false,right:false,sprint:true},
      stamina:100, animateMachine(){}, animateAxe(){},
    });
    const ground={isWaterAt:()=>false,isObstacleAt:()=>false,walkHeightAt:()=>0};
    const forward=p.velocity.clone().set(0,0,1), dt=1/60;
    let elapsed=0;
    for(let tick=0;tick<1800;tick++){
      runner.group.position.set(0,0,0);
      runner.update(dt,ground,forward,true,()=>null);
      if(!runner.isSprinting)break;
      elapsed+=dt;
    }
    runner.controls.sprint=runner.controls.forward=false;
    let recovery=0;
    while(runner.stamina<100 && recovery<12){runner.update(dt,ground,forward,true,()=>null);recovery+=dt;}
    runner.stamina=50;runner.controls.forward=runner.controls.sprint=true;
    ground.isObstacleAt=()=>true;
    runner.update(dt,ground,forward,true,()=>null);
    return {elapsed,recovery,blockedStamina:runner.stamina};
  });
  assert.ok(Math.abs(endurance.elapsed-16.5)<.04,JSON.stringify(endurance));
  assert.ok(endurance.recovery>6.9 && endurance.recovery<7.2);
  assert.ok(endurance.blockedStamina>50,'sprinting against a wall recovers stamina');
  await page.keyboard.down('w');
  await page.evaluate(()=>{
    const el=document.createElement('input');el.id='chat-focus-fixture';document.body.append(el);el.focus();
  });
  assert.equal(await page.evaluate(()=>ZekNovaGame.player.controls.forward),false);
  await page.keyboard.up('w');
  await page.evaluate(()=>document.getElementById('chat-focus-fixture').remove());
  await page.locator('#viewport canvas').focus();
  // A save or knockback can place the officer inside a standing trunk.
  const trunk=await page.evaluate(()=>{
    const g=ZekNovaGame,t=g.terrain,p=g.player.group.position;
    const dir=g.camera.getWorldDirection(p.clone());dir.y=0;dir.normalize();
    for(const tree of t.harvestableTrees){
      const {x,z}=tree.position;
      if(!tree.visible||tree.userData.falling||Math.abs(x)>78||Math.abs(z)>78||t.isWaterAt(x,z,.7))continue;
      const exit=p.clone().set(x+dir.x*2,t.walkHeightAt(x,z,false),z+dir.z*2);
      if(!t.isObstacleAt(x,z,.34)||t.isObstacleAt(exit.x,exit.z,.34)||t.isWaterAt(exit.x,exit.z,.7))continue;
      const start=p.clone().set(x,t.walkHeightAt(x,z,false),z);
      if(g.interiorCollision?.clipOfficer(start,exit)<1)continue;
      p.copy(start);
      return {x,z};
    }
    throw Error('No standing trunk with a dry exit');
  });
  const jump=async()=>{
    const since=await page.evaluate(()=>performance.now());
    await page.keyboard.press('Space');
    await page.waitForFunction(since=>ZekNovaGame.officerPresentation.animations.some(a=>a.t>=since&&a.action==='ascent'),since);
    await page.waitForFunction(since=>ZekNovaGame.officerPresentation.animations.some(a=>a.t>=since&&a.action==='land'),since);
    const gap=await page.evaluate(()=>{
      const g=ZekNovaGame,p=g.player.group.position;
      return p.y-g.terrain.walkHeightAt(p.x,p.z,false);
    });
    assert.ok(Math.abs(gap)<.01,`landing height differs from the ground by ${gap}`);
  };
  await jump();
  await page.keyboard.down('w');
  await jump();
  await page.waitForFunction(({x,z})=>{
    const g=ZekNovaGame,p=g.player.group.position;
    return Math.hypot(p.x-x,p.z-z)>1.5&&!g.terrain.isObstacleAt(p.x,p.z,.34);
  },trunk);
  await page.keyboard.up('w');
  const canvas=page.locator('#viewport canvas');
  for(const weapon of ['voidsting','singularity','thunderclaw']){
    await canvas.dispatchEvent('pointerleave');
    await page.evaluate(id=>ZekNovaGame.selectWeapon(id),weapon);
    for(const action of ['idle','aim']){
      if(action==='aim')await page.mouse.move(points[1].x+1,points[1].y);
      await page.waitForFunction(({weapon,action})=>{
        const g=ZekNovaGame,p=g.player,mount=p.group.getObjectByName('weapon-'+weapon);
        if(!mount?.visible||g.officerPresentation.state.action!==action)return false;
        const mesh=mount.children[0],dir=p.velocity.clone().set(-1,0,0).transformDirection(mesh.matrixWorld);
        const up=p.velocity.clone().set(0,1,0).transformDirection(mesh.matrixWorld);
        const forward=p.velocity.clone().set(Math.sin(p.group.rotation.y),0,Math.cos(p.group.rotation.y));
        return dir.dot(forward)>.8&&up.y>.8;
      },{weapon,action});
    }
  }
  assert.deepEqual(errors,[]);
  console.log(endurance);
  console.log('Verified cursor aim, damage, Alt-click travel, sprint, focus and gamepad input, jumping inside a trunk, escape, and all three weapon orientations.');
} catch(error) {
  console.error(await page.evaluate(()=>{
    const g=window.ZekNovaGame;
    return {mode:g?.gameMode,paused:g?.paused,focus:document.activeElement?.outerHTML?.slice(0,100),focused:document.hasFocus(),
      modals:[...document.querySelectorAll('.modal-layer')].filter(n=>n.getBoundingClientRect().height).map(n=>n.id),
      hp:g?.player?.health,stamina:g?.player?.stamina,velocity:g?.player?.velocity.toArray(),coordinates:g?.player?.group.position.toArray(),controls:g?.player?.controls,
      pad:window.testPad?.axes,route:g?.player?.moveTarget,weapon:g?.weaponState?.equipped,score:g?.officerPresentation?.shots.length};
  }));
  throw error;
} finally { await browser.close();await server.close(); }
