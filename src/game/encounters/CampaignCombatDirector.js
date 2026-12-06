import { installWorldPatrols } from '../WorldPatrols.js';
import { BIOMES,biomeAt } from '../../world/Biomes.js';
import { scores, beats, formation } from './CampaignScores.js';
import { regionalPressure } from './RegionalPressure.js';

function openGround(game,x,z) {
  return !game.terrain.isWaterAt(x,z,.65)&&!game.terrain.isObstacleAt(x,z,.65);
}
// A guardian can stand in water or hover over a cliff. Sample a path from the
// officer's feet and orient the attack around its reachable destination.
function refuge(game,m,origin,officer){
  const angle=(m.seed%360)*Math.PI/180+m.attackIndex*.72;
  for(const distance of [4,2]){
    for(let i=0;i<12;i++){
      const a=angle+i*Math.PI/6,c=Math.cos(a),s=Math.sin(a);
      const x=officer.x+distance*c,z=officer.z+distance*s;
      if(Math.hypot(x-m.center.x,z-m.center.z)>m.radius-.8 || Math.hypot(x-origin.x,z-origin.z)<2.5)continue;
      if([.25,.5,.75,1].every(t=>openGround(game,officer.x+distance*c*t,officer.z+distance*s*t)))
        return {x,z,held:false};
    }
  }
  return {x:officer.x,z:officer.z,held:true};
}
export function installCampaignPractice(game,restoreStorage) {
  const m=game.bossManager, ambient=installWorldPatrols(game,game.worldLandscape?.land.encounters)??regionalPressure(game);
  game.worldPatrols=ambient;
  // An authored project spawn is applied after the legacy QA stage. Reconcile
  // an explicitly staged practice visit once, after the complete startup chain.
  if(game.qaGameplayState?.kind==='boss'&&m.active){
    const region=BIOMES.find(b=>b.id===m.config.biome);
    if(biomeAt(m.center.x).id!==region.id){
      const delta=game.terrain.findSafeSpawn(region.center.x,18).sub(m.center);
      m.boss.position.add(delta);m.center.add(delta);
    }
    const officer=game.player.group.position;
    let spawn=m.center.clone();
    for(let i=0;i<12;i++){
      const a=Math.PI/2+i*Math.PI/6,x=m.center.x+Math.cos(a)*5,z=m.center.z+Math.sin(a)*5;
      if(biomeAt(x).id===region.id&&openGround(game,x,z)){
        spawn.set(x,game.terrain.walkHeightAt(x,z,true),z);break;
      }
    }
    officer.copy(spawn);game.player.moveTarget=null;game.player.velocity?.set(0,0,0);
    game.currentAO=region;game.alignExploreCameraToPlayer?.();
    game.player.group.rotation.y=Math.atan2(m.boss.position.x-officer.x,m.boss.position.z-officer.z);
    game.planetArt?.update(officer,.5);game.updateHud?.(true);
  }
  const nativeCamera=game.updateExploreCamera,look=game.camera.position.clone(),eye=look.clone();
  let cameraActor=null,nextClearance=0,floorClearance=0;
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  const nativeUpdate=m.update, nativeSchedule=m.schedulePattern, oldSpawn=game.processEnemySpawning, oldDispose=game.dispose;
  let facetBroken=false;
  let phrase=null,lastDodge=-Infinity,sequence=0,lastText='',actor=null;
  const hud=document.createElement('aside');
  hud.setAttribute('aria-label','Local guardian practice');
  hud.style.cssText='position:fixed;bottom:12%;left:50%;transform:translateX(-50%);max-width:min(38rem,90vw);width:max-content;text-align:center;background:#0c1729ed;color:#f5f7ff;padding:8px 16px;border-radius:6px;border:1px solid #799295;pointer-events:none;font:600 14px/1.45 system-ui;z-index:1800';
  document.body.append(hud);
  function display(s){if(s!==lastText){hud.textContent=s;lastText=s;}}
  display('Solo encounter practice · progress lasts for this visit');
  function cue(multiplier) {
    if(multiplier===1)game.sound?.guardianCue();
    else game.sound?.play(multiplier===2?'ui.confirm':'impact.shield',{point:m.boss?.position,gain:.65});

  }
  function shoot(form,step,origin,a,id,fractured,safe){
    const c=Math.cos(a),s=Math.sin(a);
    let index=0;
    const sx=safe.x-origin.x,sz=safe.z-origin.z;
    for(const note of formation(form,step,{x:sx*c+sz*s,z:-sx*s+sz*c,held:safe.held})){
      if(fractured && index++%2)continue;
      if(m.pool.active.length>=48)break;
      const x=origin.x+note.x*c-note.z*s,z=origin.z+note.x*s+note.z*c;
      const pos=m.center.clone().set(x,game.terrain.heightAt(x,z)+note.y,z);
      const vel=m.center.clone().set(note.dx*c-note.dz*s,note.dy,note.dx*s+note.dz*c);
      m.pool.acquire({position:pos,velocity:vel,damage:5,lifetime:note.life,radius:.39,
        patternId:id,color:m.config.color,scale:1.4,terrainFollow:!note.dy,heightOffset:note.y,
        homing:note.homing??0,homingDelay:.35,homingUntil:.95});
    }
  }
  function schedule(original){
    const band=m.config.phases.indexOf(m.phase),score=scores[m.config.id]?.[band];
    if(!score)return nativeSchedule.call(m,original);
    const form=score.forms[sequence++%score.forms.length];
    const target=game.player.group.position;
    let origin=(['cluster','curtain'].includes(form)?target:m.boss.position).clone();
    const safe=refuge(game,m,origin,target);
    if(safe.held&&Math.hypot(safe.x-origin.x,safe.z-origin.z)<2.5){
      origin=origin.clone();origin.x+=4;
    }
    const id='score22_'+form,aimed=['fan','seek'].includes(form);
    const a=aimed?Math.atan2(target.z-origin.z,target.x-origin.x)+(safe.held?Math.PI/2:0):
      Math.atan2(safe.z-origin.z,safe.x-origin.x);
    const fragment=m.config.id==='highlands_sentinel_prime'&&facetBroken;
    if(fragment)facetBroken=false;
    const count=Math.max(1,beats(form)-(fragment?1:0)),wind=1.35,spacing=.48,life=2.1,rest=1.55;
    const state=phrase={boss:m.boss,phase:m.phase,score,form,id,rest:m.elapsed+wind+(count-1)*spacing+life,opened:false};
    state.end=state.rest+rest;
    m.lastPattern=id;m.boss.userData.bossHqModel?.playAttack?.(id);
    if(m.config.id==='forest_max_orphanage' && band>0)
      m.boss.userData.bossStunUntil=performance.now()+wind*1000;
    cue(1);
    display(score.name+' · '+(safe.held?'Hold your footing. ':score.counter)+(fragment?' · Fractured facet':'')+' · X to evade');
    for(let i=0;i<count;i++){
      const launchPoint=origin.clone();
      if(form==='cluster'){
        launchPoint.x-=Math.sin(a)*(i-1)*2.4;
        launchPoint.z+=Math.cos(a)*(i-1)*2.4;
      }
      const marker=aimed?target.clone():launchPoint.clone();
      if(!aimed&&form!=='cluster'&&form!=='curtain'){
        marker.x=safe.x;marker.z=safe.z;
      }
      const ring=m.addTelegraph(marker,wind+i*spacing,id,()=>{
        if(phrase===state&&m.active&&m.boss===state.boss&&m.phase===state.phase){
          if(i===0)cue(1.5);
          shoot(form,i,launchPoint,a,id,fragment&&beats(form)===1,safe);
        }
      },{radius:aimed||form==='cluster'||form==='curtain'?1.8:1.15,color:m.config.color,chargeAtBoss:i===0,hazardDamage:0});
      ring.visible=true;
    }
  }
  game.updateExploreCamera=function(...args){
    if(!m.active||!m.boss){cameraActor=null;return nativeCamera.apply(this,args);}
    // Keep the officer and the guardian in the same shot, even while strafing.
    const p=game.player.group.position,b=m.boss.position,camera=game.camera;
    const dx=b.x-p.x,dz=b.z-p.z,length=Math.max(.01,Math.hypot(dx,dz)),fx=dx/length,fz=dz/length;
    const height=Math.max(2.5,Math.min(14,(m.boss.userData.bossHqBounds?.height??2.5)*m.boss.scale.y));
    const back=Math.max(8,Math.min(15,7+height*.55));
    if(cameraActor!==m.boss||m.elapsed>=nextClearance){
      floorClearance=p.y;nextClearance=m.elapsed+.12;
      for(let step=1;step<=5;step++){
        const t=step/5,x=p.x-fx*back*t,z=p.z-fz*back*t;
        floorClearance=Math.max(floorClearance,game.terrain.heightAt(x,z)+2.2);
        if(game.terrain.isObstacleAt(x,z,.5))floorClearance=Math.max(floorClearance,p.y+8.5);
      }
    }
    eye.set(p.x-fx*back+fz*1.2,Math.max(p.y+4.7+height*.25,floorClearance),p.z-fz*back-fx*1.2);
    const dt=Number(args[0])||1/60;
    const intro=m.elapsed<1.5&&!reduced.matches&&!game.player.hasMovementInput?.();
    const focus=intro?.78:.61;
    look.set(p.x+dx*focus,p.y+1.6+(b.y+height*.52-p.y-1.6)*focus,p.z+dz*focus);
    if(cameraActor!==m.boss||camera.position.distanceToSquared(eye)>400)camera.position.copy(eye);
    else camera.position.lerp(eye,1-Math.exp(-dt*7));
    cameraActor=m.boss;camera.lookAt(look);
  };
  m.schedulePattern=schedule;
  m.update=function(dt){
    if(actor!==m.boss||phrase&&phrase.phase!==m.phase){phrase=null;actor=m.boss;sequence=0;facetBroken=false;}
    const prior=m.phase;
    nativeUpdate.call(m,dt);
    if(m.active&&m.elapsed<1.5)display(m.config.name+' · '+m.config.title);
    if(m.active&&m.boss&&m.elapsed>1.5&&performance.now()>Number(m.boss.userData.bossStunUntil??0)){
      const id=m.config.id,p=m.boss.position,phase=m.config.phases.indexOf(m.phase);
      if(id==='forest_serephina'||id==='highlands_sentinel_prime'){
        const tempo=id==='forest_serephina'?.45:.7, radius=id==='forest_serephina'?2.2:2.4+phase*.5;
        const a=m.elapsed*tempo+m.seed%7, speed=Math.min(dt*(id==='forest_serephina'?1.1:1.7),1);
        const x=p.x+(m.center.x+Math.sin(a)*radius-p.x)*speed;
        const z=p.z+(m.center.z+Math.cos(a)*(id==='forest_serephina'?1:radius)-p.z)*speed;
        if(openGround(game,x,z)){p.x=x;p.z=z;p.y=game.terrain.heightAt(x,z);}
      }
    }
    if(prior!==m.phase||!m.active){phrase=null;sequence=0;}
    if(!m.active){display('Solo encounter practice · '+ambient.stage+' · progress lasts for this visit');return;}
    if(!phrase)return;
    m.nextAttackAt=Math.max(m.nextAttackAt,phrase.end);
    if(!phrase.opened&&m.elapsed>=phrase.rest){
      phrase.opened=true;cue(2);m.boss.userData.weakPointUntil=performance.now()+1550;
      display(phrase.score.name+' · weak point exposed'+(canParley()?' · G to offer a truce':''));
    }
  };
  function canParley(){return m.config?.id==='forest_max_orphanage'&&m.phase===m.config.phases[2]&&
    ['share','negotiate'].includes(game.diplomacyOutcome)&&Number(game.diplomacyTension??50)<=70;}
  const onKey=e=>{
    if(e.repeat||!m.active||game.paused||game.player.health<=0||/INPUT|TEXTAREA|SELECT/.test(e.target.tagName))return;
    const p=game.player.group.position;
    if(e.code==='KeyG'&&phrase?.opened&&canParley()&&p.distanceTo(m.boss.position)<9){
      game.ui.showToast('Safe passage','Max lowers his back cannon. The children remain under his protection.','success');
      const mission=m.config.missionId;
      m.finish();
      const record=game.missionStats.bossDefeats[mission];
      if(record)record.resolution='stand-down';
      display('Safe passage · Max returns to the orphanage');return;
    }
    if(e.code!=='KeyX'||performance.now()-lastDodge<1400)return;
    game.player.setMoveTarget(null);
    game.player.velocity.set(0,0,0);
    const controls=game.player.controls,forward=Number(controls.forward)-Number(controls.backward),right=Number(controls.right)-Number(controls.left);
    const dir=game.camera.getWorldDirection(p.clone());dir.y=0;dir.normalize();
    const dx=dir.x*(forward||(!right?1:0))-dir.z*right,dz=dir.z*(forward||(!right?1:0))+dir.x*right;
    const len=Math.hypot(dx,dz)||1;
    for(let i=0;i<8;i++){
      const x=p.x+dx/len*.30,z=p.z+dz/len*.30;
      if(!openGround(game,x,z)||Math.hypot(x-m.center.x,z-m.center.z)>m.radius)break;
      p.set(x,game.terrain.walkHeightAt(x,z,true),z);
    }
    lastDodge=performance.now();game.bossRollIFrameUntil=Math.max(game.bossRollIFrameUntil??0,lastDodge+200);
  };
  const nativeHit=game.damageWeaponTarget;
  game.damageWeaponTarget=function(enemy,...args){
    const hp=enemy?.userData?.health,hit=nativeHit.call(this,enemy,...args);
    if(m.active&&enemy===m.boss&&phrase?.opened&&m.elapsed<phrase.end&&
       m.config.id==='highlands_sentinel_prime'&&enemy.userData.health<hp){
      facetBroken=true;display('Halo facet fractured · the next volley is weakened');
    }
    return hit;
  };
  const nativeAI=game.updateEnemyUnit;
  game.updateEnemyUnit=function(enemy,dt){
    if(game.authoredSettings?.ambientThreats!==false&&!game.openingExperience?.isProtected()&&globalThis.ZekNovaGameMode?.mode!=='civilian'&&ambient.guard(enemy,dt))return;
    return nativeAI.call(this,enemy,dt);
  };
  const modeDirector=globalThis.ZekNovaGameMode, oldAmbient=modeDirector?.originalProcessEnemySpawning;
  if(modeDirector?.game===game && game.processEnemySpawning===modeDirector.spawnGate)
    modeDirector.originalProcessEnemySpawning=dt=>ambient.update(dt);
  else game.processEnemySpawning=dt=>{
    if(game.authoredSettings?.ambientThreats!==false&&!game.openingExperience?.isProtected()&&globalThis.ZekNovaGameMode?.mode!=='civilian')ambient.update(dt);
  };
  window.addEventListener('keydown',onKey);
  game.combatPractice={get phrase(){return phrase;},get pacing(){return ambient.stage;}};
  game.dispose=function(...args){
    window.removeEventListener('keydown',onKey);hud.remove();m.schedulePattern=nativeSchedule;m.update=nativeUpdate;
    
    if(modeDirector?.game===game)modeDirector.originalProcessEnemySpawning=oldAmbient;
    game.damageWeaponTarget=nativeHit;game.updateEnemyUnit=nativeAI;game.updateExploreCamera=nativeCamera;game.dispose=oldDispose;
    game.processEnemySpawning=oldSpawn;ambient.dispose?.();delete game.combatPractice;delete game.worldPatrols;
    try{return oldDispose?.apply(this,args);}finally{restoreStorage();}
  };
}
