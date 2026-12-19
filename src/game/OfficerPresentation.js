import { officerGroundHeight } from './OfficerTerrainMovement.js';
import { createOfficerWeaponIK } from './OfficerWeaponIK.js';
import { Traversal, traversalKeys } from './Traversal.js';
import { traversalView } from '../ui/TraversalView.js';
import { createShoulderCamera } from './ShoulderCamera.js';
import { coverCylinder, isHostileTarget, pickAimTarget, segmentHitsCylinder } from './AimAssist.js';
import { weaponRange } from './WeaponProfiles.js';
import { bindShoulderLook } from './ShoulderLookInput.js';
import { createOfficerFingers } from './animation/OfficerFingers.js';
import { fieldActions } from './animation/FieldActions.js';
import { bindPose } from './animation/PoseLayer.js';
import { contactProbe } from './audio/AnimatedFootContacts.js';
import { createOfficerGrounding } from './animation/OfficerGrounding.js';
import { applyOfficerAccents, WEAPON_RECOIL } from './animation/OfficerAccents.js';
import { poseBurrower, poseJuggernaut } from './animation/CreatureAccents.js';
import { createGuardianIntro } from './animation/GuardianIntro.js';
import { bindEncounterPresentation } from './animation/EncounterPresentation.js';
import { Box3, OrthographicCamera, Vector3 } from '../../assets/vendor/three.module.min.js';
import {
  OFFICER_HEIGHT, OFFICER_MUZZLE_HEIGHT, OFFICER_RADIUS, updateOfficerStamina,
} from './OfficerScale.js';

const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const blend = (dt, rate) => 1-Math.exp(-dt*rate);
const BUILD_HALF_HEIGHT = 22;
const BUILD_AXIS_OFFSET = 32;

export function installOfficerPresentation(game) {
  const prototype=Object.getPrototypeOf(game.player), nativeUpdate=prototype.update, nativeCamera=game.updateExploreCamera;
  const nativeAlign=game.alignExploreCameraToPlayer,nativeDispose=game.dispose;
  const nativeEnemy=game.updateEnemyUnit,nativeEnemyGroup=game.updateEnemies;
  const nativeTarget=game.findHostileWeaponTarget;
  const rigCache=new WeakMap(), weaponRigs=new WeakMap(), animations=[], enemies=[], shots=[], costs={officer:0,camera:0,enemy:0,frames:0};
  const groundingEnabled=new URLSearchParams(location.search).get('rigGrounding')!=='0';
  let groundRoot, fingers, grounding, ankleContact, footIK=null;
  const travelView=traversalView(game);
  const traversal=game.traversal=new Traversal(game,travelView.unlock);
  let previousActor, extractedOfficer, state, yaw=game.player.group.rotation.y, pitch=.18, aim=false;
  let counterViewWeight=0;
  let poseWeight=0, lastEnemySample=0, trackedGuardian, guardianBearing, guardianModel, guardianHeight;
  const controls = game.controls;
  const nativeControlsUpdate = controls?.update;
  const nativeToggleMode = game.toggleMode, nativeResize = game.resize;
  const combatCamera = game.camera;
  const buildCamera = new OrthographicCamera(-1, 1, 1, -1, combatCamera.near, combatCamera.far);
  const orbitSettings = controls && {
    object: controls.object, enableRotate: controls.enableRotate, enableDamping: controls.enableDamping,
    minZoom: controls.minZoom, maxZoom: controls.maxZoom,
  };
  const shoulder=createShoulderCamera(combatCamera,{
    heightAt:(x,z)=>game.terrain.heightAt(x,z),
    obstructed:(x,y,z,floor)=>y<floor+3.2&&game.terrain.isObstacleAt(x,z,.21),
    clipSolid:(from,to)=>game.interiorCollision?.clipCamera(from,to)??1,
  });
  const reducedMotion=matchMedia('(prefers-reduced-motion: reduce)');
  let options={distance:4.8,sensitivity:1,invert:false};
  try{options={...options,...JSON.parse(sessionStorage.getItem('zeknova.camera.v1')||'{}')};}catch{}
  const sample=new Vector3(),horizontal=new Vector3(), aimPoint=new Vector3();
  const previousPosition=new Vector3(),verticalProbe=new Vector3();
  let inputAt, shotFrame, shotEndpoint, recoilProfile=WEAPON_RECOIL.pulse;
  const viewDirection=new Vector3();
  const canvas=game.renderer.domElement, controller=new AbortController(), {signal}=controller;
  const field=fieldActions(game,reducedMotion);
  const intro=createGuardianIntro(game,signal);
  bindEncounterPresentation(game,intro.interrupt);
  const add=(target,event,handler,flags={})=>target.addEventListener(event,handler,{...flags,signal});
  const input=e=>/INPUT|TEXTAREA|SELECT|BUTTON/.test(e.target?.tagName);
  const canLook=()=>!game.paused&&game.player.health>0;
  const canControl=()=>canLook()&&game.mode==='explore'&&!document.documentElement.hasAttribute('data-game-input-modal');
  let pointerAim=false, dragAim=false, pointerX=0, pointerY=0, lastPointer=-Infinity;
  const heading=()=>pointerAim
    ? viewDirection.set(pointerX,pointerY,.5).unproject(combatCamera).sub(combatCamera.position).normalize()
    : viewDirection.set(Math.sin(yaw)*Math.cos(pitch),-Math.sin(pitch),Math.cos(yaw)*Math.cos(pitch));
  function track(list,row){list.push({...row,t:performance.now()});if(list.length>160)list.shift();}
  const playerRoot=p=>p.hqModels?.marine??p.group.children.find(o=>o.userData?.targetHeight===OFFICER_HEIGHT);
  function rig(root){
    if(!root)return null;
    if(!rigCache.has(root))rigCache.set(root,bindPose(root));
    return rigCache.get(root);
  }
  const config=document.createElement('fieldset');
  config.innerHTML='<legend>Over-the-shoulder camera</legend><label>Follow distance <input aria-label="Follow distance" type="range" min="3.4" max="8" step="0.1"></label> <label>Sensitivity <input aria-label="Camera sensitivity" type="range" min="0.3" max="2" step="0.1"></label> <label><input type="checkbox"> Invert vertical look</label>';
  config.className='officer-camera-settings';
  const [distanceInput,sensitivityInput,invertInput]=config.querySelectorAll('input');
  distanceInput.value=options.distance;sensitivityInput.value=options.sensitivity;invertInput.checked=options.invert;
  add(config,'change',()=>{options={distance:+distanceInput.value,sensitivity:+sensitivityInput.value,invert:invertInput.checked};sessionStorage.setItem('zeknova.camera.v1',JSON.stringify(options));});
  document.querySelector('.pause-card')?.append(config);
  for (const label of document.querySelectorAll('[data-action="fire"] kbd')) label.textContent='Click / Z';
  const hint=document.createElement('small');
  hint.textContent='Point to aim · Click or Z to fire · Right-drag to turn · Alt-click terrain to walk or SCOUT-01 to talk · Space to jump';
  config.append(hint);
  const cursor=document.createElement('div');cursor.className='officer-aim';cursor.hidden=true;cursor.setAttribute('aria-hidden','true');document.body.append(cursor);
  function clearPointerAim(){
    pointerAim=false;
    aim=dragAim;
    if(canvas.classList.contains('officer-pointer-aim'))canvas.classList.remove('officer-pointer-aim');
    cursor.style.left=cursor.style.top='';
    cursor.hidden=!aim;
  }
  function pointAt(event){
    if(event.pointerType!=='mouse'||event.altKey||game.gameMode==='civilian'||!canControl()||dragAim){
      clearPointerAim();return false;
    }
    const box=canvas.getBoundingClientRect();
    pointerX=(event.clientX-box.left)/box.width*2-1;
    pointerY=1-(event.clientY-box.top)/box.height*2;
    if(!pointerAim)canvas.classList.add('officer-pointer-aim');
    lastPointer=performance.now();
    pointerAim=aim=true;
    cursor.style.left=event.clientX+'px';cursor.style.top=event.clientY+'px';
    cursor.hidden=false;
    return true;
  }
  add(canvas,'pointermove',e=>{if(!e.buttons)pointAt(e);});
  add(canvas,'pointerleave',clearPointerAim);
  add(window,'blur',clearPointerAim);
  add(document,'visibilitychange',()=>{if(document.hidden)clearPointerAim();});
  game.fireAtPointer=event=>{
    if(!pointAt(event))return false;
    game.player.setMoveTarget(null);
    inputAt=performance.now();
    game.attack();
    return true;
  };
  add(window,'keydown',e=>{
    if(!canControl()||input(e)||e.repeat)return;
    const action=traversalKeys[e.code];
    if(action && !e.metaKey && !e.ctrlKey && !e.altKey){
      e.preventDefault();e.stopImmediatePropagation();
      if(action==='jump'||traversal.has(action))traversal.press(action);
      else travelView.locked(action);
    }
    if(e.code==='KeyZ'){e.preventDefault();e.stopImmediatePropagation();inputAt=performance.now();game.attack();}
  },{capture:true});
  add(window,'keyup',e=>{if(e.code==='Space')traversal.held=false;},{capture:true});
  add(window,'blur',()=>traversal.release());
  add(document,'visibilitychange',()=>{if(document.hidden)traversal.release();});
  add(window,'zeknova:hud-tab',()=>traversal.release());
  const look=bindShoulderLook(canvas,{
    enabled:canControl,
    onTurn(dx,dy){
      guardianBearing=undefined;
      yaw-=dx*options.sensitivity;
      pitch=clamp(pitch+(options.invert?-1:1)*dy*options.sensitivity,-.37,.85);
    },
    onAim(held){dragAim=held&&canControl();clearPointerAim();},
    onFire(){
      if(!aim||!canControl())return;
      inputAt=performance.now();
      game.attack();
    },
  });
  game.officerAimDirection=()=>aim?heading().clone():null;
  // Body extents are measured once per model; skinned bounds are costly per frame.
  const bodyExtents=new WeakMap(),body={x:0,z:0,bottom:0,top:0,radius:0};
  function bodyOf(enemy){
    const u=enemy.userData,root=u.isMissionBoss?u.bossHqModel?.root:u.hqModel?.root;
    let extent=bodyExtents.get(enemy);
    if(!extent||extent.root!==root){
      let bottom=0,top=u.isMissionBoss?Math.max(3.4,guardianHeight??0):1.8;
      if(root){
        const box=new Box3().setFromObject(root);
        if(!box.isEmpty()&&box.max.y-box.min.y>.4){bottom=box.min.y-enemy.position.y;top=box.max.y-enemy.position.y;}
      }
      extent={root,bottom:clamp(bottom,-1,6),top:clamp(top,.8,16)};
      bodyExtents.set(enemy,extent);
    }
    body.x=enemy.position.x;body.z=enemy.position.z;
    body.bottom=enemy.position.y+extent.bottom;body.top=enemy.position.y+extent.top;
    body.radius=u.isMissionBoss?clamp(Number(u.collisionRadius??3.4)*.8,1.6,6):clamp(Number(u.collisionRadius??.7),.55,1.6);
    return body;
  }
  // Line of fire from the muzzle to the body's chest: terrain, building walls and
  // world-kit solids all block it. Assistance never selects an occluded enemy.
  const fireOrigin=new Vector3(),fireTarget={x:0,y:0,z:0};
  function lineOfFire(from,b){
    const ty=b.bottom+(b.top-b.bottom)*.55,dx=b.x-from.x,dy=ty-from.y,dz=b.z-from.z;
    const length=Math.hypot(dx,dy,dz);
    if(length<1e-3)return true;
    const terrain=game.terrain,steps=Math.max(6,Math.ceil(Math.hypot(dx,dz)/1.25));
    for(let i=1;i<steps;i++){
      const f=i/steps;
      if(from.y+dy*f<terrain.heightAt(from.x+dx*f,from.z+dz*f)-.05)return false;
    }
    const stop=Math.max(0,(length-b.radius)/length);
    fireTarget.x=from.x+dx*stop;fireTarget.y=from.y+dy*stop;fireTarget.z=from.z+dz*stop;
    // Tree trunks and rocks (same radii as movement collision) block; canopy foliage does not.
    const reach=Math.hypot(fireTarget.x-from.x,fireTarget.z-from.z)/2+4;
    const near=terrain.nearby?.((from.x+fireTarget.x)/2,(from.z+fireTarget.z)/2,reach)??[];
    for(const object of near){const c=coverCylinder(object);if(c&&segmentHitsCylinder(from,fireTarget,c))return false;}
    for(const o of terrain.worldEnvironmentObstacles??[]){
      if(segmentHitsCylinder(from,fireTarget,{x:o.x,z:o.z,radius:Number(o.radius??.7),bottom:-1e9,top:terrain.heightAt(o.x,o.z)+4}))return false;
    }
    return (game.interiorCollision?.clipCamera?.(from,fireTarget)??1)>=.999;
  }
  const muzzle=()=>fireOrigin.copy(game.officerMuzzle?.()??game.player.group.position).setY(Math.max(fireOrigin.y,game.player.group.position.y+.9));
  let weaponLock=null;
  const aimCandidate=(range,now)=>{
    const from=muzzle();
    return pickAimTarget({
      origin:game.camera.position,forward:heading(),player:game.player.group.position,
      enemies:game.enemies,range,bodyOf,previous:weaponLock,now,canSee:(enemy,b)=>lineOfFire(from,b),
    });
  };
  game.findHostileWeaponTarget=function(range){
    const now=performance.now();
    if(weaponLock&&!isHostileTarget(weaponLock.target))weaponLock=null;
    let target;
    if(aim)target=aimCandidate(range,now);
    else{
      target=nativeTarget.call(this,range);
      // The native picker ignores peaceful status and walls; fall back to the nearest visible hostile.
      const from=muzzle();
      if(target&&(!isHostileTarget(target)||!lineOfFire(from,bodyOf(target)))){
        target=null;let nearest=range;
        for(const e of this.enemies){
          if(!isHostileTarget(e))continue;
          const d=e.position.distanceTo(this.player.group.position);
          if(d<=nearest&&lineOfFire(from,bodyOf(e))){target=e;nearest=d;}
        }
      }
    }
    weaponLock=target?{target,at:now}:weaponLock;
    return target;
  };
  game.officerMuzzle=()=>{
    const player=game.player,root=playerRoot(player),equipped=game.weaponState?.equipped??'voidsting';
    const mount=root?.getObjectByName('weapon-'+equipped)?.getObjectByName('ZGE muzzle');
    return mount?.getWorldPosition(new Vector3())??player.group.position.clone().add(sample.set(0,OFFICER_MUZZLE_HEIGHT,0));
  };

  function weaponRig(root) {
    if(!root)return null;
    if(!weaponRigs.has(root))weaponRigs.set(root,createOfficerWeaponIK(root,rig(root)));
    return weaponRigs.get(root);
  }
  game.prepareOfficerShot=({weapon,endpoint})=>{
    const player=game.player, root=playerRoot(player);
    if(pointerAim){const ray=heading();player.group.rotation.y=Math.atan2(ray.x,ray.z);}
    else if(look.active)player.group.rotation.y=yaw;
    const forward=horizontal.set(Math.sin(player.group.rotation.y),0,Math.cos(player.group.rotation.y));
    const grip=weaponRig(root)?.align(weapon,endpoint,forward,1,0,true);
    const style=weapon==='thunderclaw'?(game.weaponState.thunderMode==='rocket'?'rocket':'minigun')
      :weapon==='singularity'?'rifle':'pulse';
    field.fire(style,grip?.origin);
    game.sound?.fired(style);
    recoilProfile=WEAPON_RECOIL[style];
    shotEndpoint=endpoint.clone();
    poseWeight=1;
    track(shots,{
      weapon,style,rank:player.officerClass,origin:grip?.origin.toArray()??null,endpoint:endpoint.toArray(),
      barrelErrorDegrees:grip?.barrelErrorDegrees??null,supportGap:grip?.supportGap??null,
      gripBone:grip?.gripBone??null,inputMs:inputAt===undefined?null:performance.now()-inputAt,
    });
    inputAt=undefined;
    shotFrame=shots.at(-1);
    if(state)state.fire=recoilProfile.seconds;
    return grip?.origin;
  };

  prototype.update=function(dt,terrain,forward,enabled,traverse){
    if(this!==game.player)return nativeUpdate.call(this,dt,terrain,forward,enabled,traverse);
    const began=performance.now();
    look.advance(dt);
    if(pointerAim&&(!canControl()||game.gameMode==='civilian'))clearPointerAim();
    if(previousActor!==this){
      if(previousActor){traversal.reset();field.reset();}
      previousActor=this;grounding?.reset();
      state={vertical:0,phase:'grounded',action:'idle',health:this.health,shot:game.lastShotAt,landing:0,fire:0,hit:0,equip:0,lowering:0,recovery:0,lateral:0,weapon:game.weaponState?.equipped,
        air:0, turn:0, stoppedAgo:Infinity, moving:false, facing:this.group.rotation.y, defeat:0};
    }
    const root=playerRoot(this),pose=rig(root);pose?.restore();
    if(root!==groundRoot){
      rig(groundRoot)?.restore();
      fingers?.dispose();
      groundRoot=root;
      fingers=createOfficerFingers(root);
      // Imported bounds include all three props, even the hidden ones. Their
      // combined center can be a meter away from the armature's ground origin.
      const frame=root?.userData.normalizationFrame;
      if(frame)frame.position.set(0,frame.position.y,0);
      ankleContact=contactProbe(root);
      grounding=groundingEnabled&&root&&pose?createOfficerGrounding(root,pose):null;
    }
    const position=this.group.position,y=position.y;
    const solids=game.interiorCollision;
    if(solids)previousPosition.copy(position);
    traversal.beforeMove(dt,this,state,forward,enabled && canControl(),terrain);
    const staminaBefore=this.stamina;
    const movement=nativeUpdate.call(this,dt,terrain,forward,enabled,traverse);
    traversal.travel(dt,this,terrain,traverse,movement);
    if(solids&&enabled){
      verticalProbe.set(position.x,y,position.z);
      const fraction=solids.clipOfficer(previousPosition,verticalProbe);
      if(fraction<1){
        traversal.burst=null;
        position.x=previousPosition.x+(position.x-previousPosition.x)*fraction;
        position.z=previousPosition.z+(position.z-previousPosition.z)*fraction;
        movement.traversalMode=terrain.isWaterAt(position.x,position.z)?traverse(position.x,position.z):null;
        position.y=officerGroundHeight(terrain,position.x,position.z,movement.traversalMode);
        this.velocity.x=this.velocity.z=0;this.moveTarget=null;movement.blockedByObstacle=true;
        if(fraction===0){this.isSprinting=false;this.stamina=updateOfficerStamina(staminaBefore,dt,false,false);}
      }
    }
    if(this.isFlying()){
      state.phase='grounded';state.vertical=0;
    }else if(state.phase==='ascent'||state.phase==='fall'){
      // Native movement can be disabled mid-jump (e.g. construction). Sample
      // the surface at the accepted position even when no horizontal step ran.
      const surface=terrain.isWaterAt(position.x,position.z)?traverse(position.x,position.z):null;
      const floor=officerGroundHeight(terrain,position.x,position.z,surface);
      const gravity=traversal.descent(dt,state);
      let next=y+(state.vertical-gravity*dt/2)*dt;
      if(solids&&next>y){
        previousPosition.set(position.x,y,position.z);
        verticalProbe.set(position.x,next,position.z);
        const fraction=solids.clipOfficer(previousPosition,verticalProbe);
        if(fraction<1){next=y+(next-y)*fraction;state.vertical=0;}
      }
      state.vertical-=gravity*dt;
      if(state.vertical<=0&&next<=floor+.01){position.y=floor;state.impactSpeed=state.vertical;field.land(position,game.sound?.surface??'dirt',state.vertical);state.phase='grounded';state.vertical=0;state.landing=.22;traversal.land();}
      else {position.y=Math.max(floor,next);state.phase=state.vertical>0?'ascent':'fall';}
    }
    if(pointerAim){const ray=heading();this.group.rotation.y=Math.atan2(ray.x,ray.z);}
    else if(canLook()&&(!enabled||look.active||performance.now()-(game.lastShotAt??0)>240))this.group.rotation.y=yaw;
    if(game.lastShotAt!==state.shot){state.shot=game.lastShotAt;state.fire=recoilProfile.seconds;}
    if(this.health<state.health)state.hit=.29;
    const extracted=this.health>=100&&(extractedOfficer===this
      ||state.health<100&&(state.health<=0||state.lastPosition?.distanceToSquared(position)>9));
    if(extracted){
      extractedOfficer=undefined;traversal.reset();field.reset();
      state.vertical=0;state.phase='grounded';state.fire=0;state.hit=0;state.landing=0;state.recovery=.36;
      state.air=state.turn=0;state.stoppedAgo=Infinity;
      grounding?.reset();
    }
    travelView.update(traversal,state);
    state.lastPosition??=new Vector3();
    state.lastPosition.copy(position);
    state.health=this.health;state.fire=Math.max(0,state.fire-dt);state.hit=Math.max(0,state.hit-dt);state.landing=Math.max(0,state.landing-dt);
    if(state.weapon!==game.weaponState?.equipped){state.weapon=game.weaponState?.equipped;state.equip=.24;}
    state.equip=Math.max(0,state.equip-dt);
    const dodging=!!traversal.burst||Number(game.bossRollIFrameUntil)>performance.now()||Number(game.rollingShotCooldownUntil)-performance.now()>3850;
    const moving=Math.hypot(this.velocity.x,this.velocity.z)>.2;
    const facing=this.group.rotation.y;
    const yawDelta = facing - state.facing;
    const pivot = Math.atan2(Math.sin(yawDelta), Math.cos(yawDelta)) / Math.max(.01, dt);
    state.facing = facing;
    state.turn += ((moving ? 0 : clamp(pivot / 3, -1, 1)) - state.turn) * blend(dt, 12);
    if (state.moving && !moving && state.phase === 'grounded') {
      state.stoppedAgo = 0;
      game.sound?.once('move.stop',300);
    }
    if (!moving && Math.abs(pivot)>1.2) game.sound?.once('move.turn',520);
    if (movement.blockedByObstacle && this.hasMovementInput()) game.sound?.once('move.contact',800);
    state.stoppedAgo += dt * (moving ? 2 : 1);
    state.moving = moving;
    const air = state.phase === 'ascent' ? .84 : state.phase === 'fall' ? .48 : 0;
    state.air += (air - state.air) * blend(dt, state.phase === 'grounded' ? 18 : 14);
    state.defeat = this.health <= 0 ? Math.min(1, state.defeat + dt / .51) : 0;
    const forwardSpeed=this.velocity.x*Math.sin(facing)+this.velocity.z*Math.cos(facing);
    const lateralSpeed=-this.velocity.x*Math.cos(facing)+this.velocity.z*Math.sin(facing);
    const gait=Math.abs(lateralSpeed)>Math.abs(forwardSpeed) ? (lateralSpeed<0?'strafe-left':'strafe-right') : (forwardSpeed<0?'walk-backward':'walk');
    const interacting=field.update(dt,state,enabled,dragAim||dodging);
    state.harvest=interacting?field.kind:null;
    const reloading=Number(game.weaponReloadUntil)>performance.now();
    state.recovery=Math.max(0,state.recovery-dt);
    const action=this.health<=0?'death':state.recovery?'respawn':state.phase!=='grounded'?state.phase:state.landing?'land':dodging?'dodge':state.hit?'hit':state.fire?'fire':reloading?'reload':state.equip?'equip':interacting?'interact':!enabled?'construction':aim?(moving?'aim-strafe':'aim'):moving?this.isSprinting&&gait==='walk'?'sprint':gait:'idle';
    if(action!==state.action){game.sound?.movement(action,state.action,state.impactSpeed??state.vertical);state.action=action;track(animations,{action,rigBones:pose?.count??0,atY:position.y,velocityY:state.vertical});}
    poseWeight+=(Number(aim||state.fire>0)-poseWeight)*blend(dt,18);
    const walkingSurface=state.phase==='grounded'&&!dodging&&!state.recovery&&this.health>0&&!this.isFlying()&&movement.traversalMode!=='boat';
    if(!pose && game.sound){
      state.body??=this.group.getObjectByName('characterBody');
      const height=state.body?.position.y;
      if(walkingSurface && moving && Number.isFinite(height)){
        const slope=height-state.bodyHeight;
        if(state.bodySlope<0 && slope>=0)game.sound.footstep(this.isSprinting,movement.traversalMode==='bridge'?'metal':undefined);
        state.bodySlope=slope;state.bodyHeight=height;
      } else {state.bodyHeight=undefined;state.bodySlope=0;}
    }
    if(pose){
      if (this.health > 0) {
        if(!moving)pose.rotate('Spine',Math.sin(performance.now()*.003)*.032,0,.018);
        applyOfficerAccents(pose, { stoppedAgo:state.stoppedAgo, landingAgo:.22-state.landing, recoveryAgo:.36-state.recovery,
          air:state.air, turn:state.phase==='grounded'&&!dodging?state.turn:0 });
      }
      field.locomotion(pose,state,dt,forwardSpeed,pivot,walkingSurface,this.isSprinting);
      const grounded=state.phase==='grounded'&&!dodging&&!state.recovery&&this.health>0&&!this.isFlying()
        &&!movement.traversalMode&&!terrain.isWaterAt(position.x,position.z,.12);
      state.lateral+=(clamp(lateralSpeed/4.25,-1,1)*Number(grounded&&moving)-state.lateral)*blend(dt,14);
      if(grounded&&Math.abs(state.lateral)>.001){
        pose.rotate('LeftUpLeg',0,.24*state.lateral,-.13*state.lateral);
        pose.rotate('RightUpLeg',0,.24*state.lateral,-.13*state.lateral);
      }
      footIK=grounding?.update({dt,actorPosition:position,
        forward:horizontal.set(Math.sin(this.group.rotation.y),0,Math.cos(this.group.rotation.y)),
        grounded,moving,sampleGround:(x,z)=>terrain.walkHeightAt(x,z,false)})??null;
      game.sound?.feet(footIK,moving,this.isSprinting,grounded);
      const fallback=walkingSurface && moving && (!footIK || !grounded);
      if(ankleContact?.(fallback))game.sound?.footstep(this.isSprinting,movement.traversalMode==='bridge'?'metal':undefined);

      if(dodging&&!state.fire)pose.rotate('Spine',.27);
      if(interacting)field.gesture(root,pose,weaponRig(root));
      if(reloading)pose.rotate('Spine',.1);
      if(this.health<=0&&this.officerClass!=='ensign'){
        const fall=state.defeat*state.defeat*(3-2*state.defeat);
        pose.rotate('Hips',1.05*fall,0,.14*fall);pose.rotate('LeftUpLeg',-.38*fall);pose.rotate('RightLeg',.34*fall);
      }
      const carrying=enabled&&game.gameMode!=='civilian';
      if((carrying||poseWeight>.015)&&this.health>0&&!interacting){
        const lookPitch=clamp(pitch,-.34,.52)*poseWeight;
        const recoil = state.fire / recoilProfile.seconds;
        if(recoil>0){
          const kick=recoilProfile.spine*recoil*(reducedMotion.matches?.45:1);
          pose.rotate('Spine',-kick,-kick*.32,kick*.19);
          pose.rotate('Head',kick*.54);
        }
        pose.rotate('neck',lookPitch*.36);
        pose.rotate('Head',lookPitch*.42);
        const forward=horizontal.set(Math.sin(this.group.rotation.y),0,Math.cos(this.group.rotation.y));
        // Carry the gun forward with the muzzle lowered. The native walk and
        // heavy-weapon clips alone can swing the barrel across the body.
        aimPoint.copy(position).addScaledVector(forward,30);
        state.lowering+=(Number(reloading||dodging)-state.lowering)*blend(dt,14);
        const lower=state.lowering*.23+state.equip/.24*.32+state.hit/.29*.12;
        aimPoint.y+=OFFICER_MUZZLE_HEIGHT-30*(.21+lower);
        if(aim)aimPoint.lerp(sample.copy(game.camera.position).addScaledVector(heading(),32),poseWeight);
        else if(state.fire&&shotEndpoint)aimPoint.lerp(shotEndpoint,poseWeight);
        weaponRig(root)?.align(game.weaponState?.equipped,aimPoint,forward,carrying?1:poseWeight,recoil*recoilProfile.travel);
      }
      fingers?.update(dt,state,carrying&&!interacting&&this.health>0,aim,reducedMotion.matches);
    }
    game.planetArt?.animate?.(dt);
    game.planetArt?.surfaces?.contacts?.update();
    if(shotFrame){shotFrame.recoilFrameMs=performance.now()-shotFrame.t;shotFrame=undefined;}
    costs.frames++;costs.officer+=performance.now()-began;
    return movement;
  };

  function resizeBuildCamera(aspect) {
    buildCamera.aspect = aspect;
    buildCamera.left = -BUILD_HALF_HEIGHT * aspect;
    buildCamera.right = BUILD_HALF_HEIGHT * aspect;
    buildCamera.top = BUILD_HALF_HEIGHT;
    buildCamera.bottom = -BUILD_HALF_HEIGHT;
    buildCamera.updateProjectionMatrix();
  }

  function centerBuildCamera() {
    const focus = game.player.group.position;
    controls?.target.copy(focus);
    // Equal offsets on all three axes give the orthographic view its isometric angle.
    buildCamera.position.copy(focus).addScalar(BUILD_AXIS_OFFSET);
    buildCamera.lookAt(focus);
    buildCamera.updateMatrixWorld();
  }

  function showBuildCamera() {
    if (game.camera === buildCamera) return;
    resizeBuildCamera(combatCamera.aspect);
    centerBuildCamera();
    game.camera = buildCamera;
    if (controls) {
      Object.assign(controls, { object: buildCamera, enableRotate: false, enableDamping: false, minZoom: .55, maxZoom: 2.5 });
    }
  }

  function restoreCombatCamera() {
    if (game.camera !== buildCamera) return;
    combatCamera.aspect = buildCamera.aspect;
    combatCamera.updateProjectionMatrix();
    game.camera = combatCamera;
    if (controls) Object.assign(controls, orbitSettings, { enabled: false });
    shoulder.reset();
  }

  game.resize = function (...args) {
    const result = nativeResize.apply(this, args);
    if (game.camera === buildCamera) resizeBuildCamera(buildCamera.aspect);
    return result;
  };
  game.alignExploreCameraToPlayer=function(){
    if (game.mode === 'command') {
      if (game.camera === buildCamera) centerBuildCamera();
      else showBuildCamera();
      return;
    }
    shoulder.reset();
    game.updateExploreCamera(0);
  };
  game.updateExploreCamera=function(dt){
    if (game.mode === 'command') {
      intro.dismiss();
      showBuildCamera();
      return;
    }
    restoreCombatCamera();
    const began=performance.now(),p=game.player.group.position;
    const boss=game.bossManager?.active?game.bossManager.boss:null;
    if(boss!==trackedGuardian){
      // A parked mouse can leave hover aim set for minutes. Only a recent
      // input or held camera control should take precedence over a reveal.
      if(boss&&pointerAim&&!look.active&&began-lastPointer>600)clearPointerAim();
      trackedGuardian=boss;guardianHeight=undefined;guardianModel=undefined;
      guardianBearing=boss?Math.atan2(boss.position.x-p.x,boss.position.z-p.z):undefined;
    }
    if(guardianBearing!==undefined&&!look.active&&!pointerAim){
      const difference=guardianBearing-yaw;
      const turn=Math.atan2(Math.sin(difference),Math.cos(difference));
      yaw+=turn*blend(dt,8);
      if(Math.abs(turn)<.015)guardianBearing=undefined;
    }
    let distance=options.distance, viewPitch=pitch, framingLift=0;
    if(boss&&!look.active&&!pointerAim){
      const model=boss.userData.bossHqModel?.root;
      if(model&&model!==guardianModel){
        guardianModel=model;
        // Skinned GLBs can report centimeter bounds a second time. Prefer
        // the calibrated actor height when supplied by the model loader.
        const scaled=(boss.userData.bossHqBounds?.height??model.userData.targetHeight)*boss.getWorldScale(sample).y;
        guardianHeight=scaled>0 ? scaled : Math.max(1,new Box3().setFromObject(model).max.y-boss.position.y);
      }
      const height=guardianHeight??3;
      const range=Math.hypot(boss.position.x-p.x,boss.position.z-p.z);
      const facing=Math.sin(yaw)*(boss.position.x-p.x)+Math.cos(yaw)*(boss.position.z-p.z);
      const approach=clamp(1-Math.max(0,range-1)/12,0,1);
      if(facing>range*.35 || range<2.5){
        const elevation=boss.position.y+height*.48-p.y-OFFICER_HEIGHT*.79;
        framingLift=clamp(height*.46-OFFICER_HEIGHT*.79,0,3.1)*approach;
        distance=Math.max(distance,Math.min(14,height*1.63-Math.max(0,facing)*.82));
        viewPitch=clamp(-Math.atan2(elevation-framingLift,distance+range),-.38,.45);
      }
    }
    // Reveal the ground marks while preserving manual aim and camera collision.
    const counter=game.guardianCounters?.active;
    const showFloor=counter && !counter.until && !['hits','still','move'].includes(counter.step.kind);
    if(!boss||look.active||pointerAim||reducedMotion.matches)counterViewWeight=0;
    else counterViewWeight+=(Number(Boolean(showFloor))-counterViewWeight)*blend(dt,6);
    distance+=Math.max(0,7.6-distance)*counterViewWeight;
    viewPitch+=Math.max(0,.46-viewPitch)*counterViewWeight;
    game.officerPresentation.camera=shoulder.update(dt,p,{
      yaw,pitch:viewPitch,distance,framingLift,aiming:dragAim,reducedMotion:reducedMotion.matches,
    });
    intro.update(combatCamera,guardianHeight,look.active||aim||state?.moving||state?.fire||state?.air>.1,reducedMotion.matches);
    // Reticle turns hot whenever a shot fired now would lock and land.
    cursor.classList.toggle('locked',aim&&!!aimCandidate(weaponRange(game.weaponState?.equipped),began));
    costs.camera+=performance.now()-began;
  };
  if (controls) {
    controls.update = function (...args) {
      if (game.mode !== 'command') return nativeControlsUpdate.apply(this, args);
      showBuildCamera();
      const result = nativeControlsUpdate.apply(this, args);
      buildCamera.updateMatrixWorld();
      return result;
    };
  }
  game.toggleMode=function(...args){
    const before=game.mode;
    const result=nativeToggleMode.apply(this,args);
    if(game.mode!==before){
      look.cancel();clearPointerAim();
      game.updateExploreCamera(0);
      game.camera.updateMatrixWorld();
    }
    return result;
  };
  const health=new WeakMap();
  game.updateEnemyUnit=function(actor,dt){
    const at=performance.now(),u=actor.userData;
    if(u.isMissionBoss)return nativeEnemy.call(this,actor,dt);
    if(game.sentinelGrid?.standDown(actor))return game.updateEnemyPatrol(actor,dt);
    const x=actor.position.x,z=actor.position.z,projectiles=game.enemyProjectiles.length,playerHealth=game.player.health;
    const sabotageTimer=u.enemyType==='saboteur'?Number(u.attackCooldown):Infinity;
    const pose=rig(u.hqModel?.root);
    pose?.restore();const result=nativeEnemy.call(this,actor,dt);
    const prior=health.get(actor)??{hp:u.health,state:null,hit:0,attack:0};
    if(prior.hp>u.health)prior.hit=.22;
    if(game.enemyProjectiles.length>projectiles||game.player.health<playerHealth||Number(u.attackCooldown)>sabotageTimer+.1)prior.attack=.27;
    if (game.enemyProjectiles.length===projectiles && (game.player.health<playerHealth || Number(u.attackCooldown)>sabotageTimer+.1)) game.sound?.actorSound(actor,'attack');
    if(prior.hit)pose?.rotate('Spine',-.19*prior.hit/.22,0,.1);
    if (pose && u.enemyType==='juggernaut') {
      poseJuggernaut(pose, prior, u.juggernautState, prior.attack/.27, dt);
      if (prior.juggernautState !== u.juggernautState) {
        track(enemies,{id:u.authoredPatrol??actor.uuid,role:u.enemyType,state:u.juggernautState,rigBones:pose.count});
        prior.juggernautState = u.juggernautState;
      }
    } else if (pose && u.enemyType==='burrower') {
      poseBurrower(pose, prior, u.roleState, prior.attack/.27, dt);
    } else if(prior.attack){
      const impact=prior.attack/.27;
      pose?.rotate('Spine',.26*impact);pose?.rotate('Jaw',.42*impact);
      pose?.rotate('RightArm',-.48*impact);
    }
    if(!prior.attack&&u.enemyType==='skyray'&&pose){
      pose.rotate('Spine',.16,0,Math.sin(at*.005)*.12);pose.rotate('LeftArm',0,0,-.12);pose.rotate('RightArm',0,0,.12);
    }
    if(u.enemyType==='burrower'&&u.roleState!==prior.roleState&&u.roleState==='emerged'){
      prior.attack=.27;
      track(enemies,{id:u.authoredPatrol??actor.uuid,role:u.enemyType,state:'emerge',rigBones:pose?.count??0});
    }
    prior.roleState=u.roleState;
    const state=prior.hit?'hit':prior.attack?'attack':u.perception==='patrol'?'patrol':Math.hypot(actor.position.x-x,actor.position.z-z)>.004?'pursuit':'idle';
    if(prior.state!==state&&at-lastEnemySample>140){
      track(enemies,{id:u.authoredPatrol??actor.uuid,role:u.enemyType,state,rigBones:pose?.count??0});
      prior.state=state;lastEnemySample=at;
    }
    prior.hp=u.health;prior.hit=Math.max(0,prior.hit-dt);prior.attack=Math.max(0,prior.attack-dt);health.set(actor,prior);
    costs.enemy+=performance.now()-at;return result;
  };
  const dying=new WeakMap();
  game.updateEnemies=function(dt){
    const deferred=[];
    for(let i=this.enemies.length-1;i>=0;i--){
      const actor=this.enemies[i],u=actor.userData,pose=rig(u.hqModel?.root);
      if(u.health>0||u.isMissionBoss||!pose)continue;
      const elapsed=(dying.get(actor)??0)+dt;dying.set(actor,elapsed);
      if(elapsed<=dt)track(enemies,{id:u.authoredPatrol??actor.uuid,role:u.enemyType,state:'death',rigBones:pose.count});
      pose.restore();
      if(elapsed>=.38)continue;
      const f=Math.min(1,elapsed/.38);
      pose.rotate('Hips',1.2*f,0,.25*f);pose.rotate('LeftUpLeg',-.65*f);pose.rotate('RightUpLeg',-.8*f);
      deferred.push(actor);this.enemies.splice(i,1);
    }
    const officer = this.player;
    const depleted = officer?.health <= 0;
    try {
      return nativeEnemyGroup.call(this,dt);
    } finally {
      this.enemies.push(...deferred);
      // Some ranks are extracted in one native step, between officer pose updates.
      if (depleted && this.player === officer && officer.health >= 100) extractedOfficer = officer;
    }
  };
  game.officerPresentation={
    animations,enemies,costs,shots,field,
    get footIK(){return footIK;},
    get dimensions(){
      const root=playerRoot(game.player),box=root?new Box3().setFromObject(root):null;
      return {height:OFFICER_HEIGHT,modelTarget:root?.userData?.targetHeight??null,radius:OFFICER_RADIUS,renderHeight:box?box.max.y-box.min.y:null,footGap:box?box.min.y-game.player.group.position.y:null,bones:rig(root)?.count??0};
    },
    get state(){return state?{...state}:null;},
  };
  game.updateExploreCamera(0);
  game.dispose=function(...args){
    field.dispose();intro.dispose();travelView.dispose();delete game.traversal;
    fingers?.dispose();grounding?.reset();rig(groundRoot)?.restore();
    look.dispose();clearPointerAim();controller.abort();config.remove();cursor.remove();prototype.update=nativeUpdate;
    restoreCombatCamera();
    game.resize=nativeResize;
    game.alignExploreCameraToPlayer=nativeAlign;game.updateExploreCamera=nativeCamera;game.toggleMode=nativeToggleMode;
    if(game.controls)game.controls.update=nativeControlsUpdate;
    game.updateEnemyUnit=nativeEnemy;game.updateEnemies=nativeEnemyGroup;game.findHostileWeaponTarget=nativeTarget;
    delete game.fireAtPointer;delete game.officerAimDirection;delete game.officerMuzzle;delete game.prepareOfficerShot;delete game.officerPresentation;
    return nativeDispose.apply(game,args);
  };
}
