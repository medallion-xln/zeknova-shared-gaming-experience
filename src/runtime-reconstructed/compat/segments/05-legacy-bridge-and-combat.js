import { WEAPON_RANGES } from '../src/game/WeaponProfiles.js';
globalThis.ZekNovaLegacyBridge=Object.freeze({
  async start(user){
    if(!user)throw new Error("An authenticated ZekNova user is required.");
    Wd=user;
    try{localStorage.setItem(dr,JSON.stringify(user))}catch{}
    return kR(user)
  },
  dispose(){
    _s?.dispose?.();
    _s=null;
    globalThis.ZekNovaGame=null
  }
});

/* Runtime-efficient Marine weapon system: plasma pistol, burst rifle, and minigun/rocket. */
const zkWeaponProfiles={
  voidsting:{name:"VOIDSTING",type:"9-SHOT PLASMA PISTOL",magazine:9,damage:3,range:WEAPON_RANGES.voidsting,cooldown:260,recharge:5000,color:8651007,ammo:"PLASMA CHARGE"},
  singularity:{name:"SINGULARITY",type:"10-ROUND BURST RIFLE",magazine:30,damage:5,range:WEAPON_RANGES.singularity,cooldown:3000,color:12535039,ammo:"CRYSTAL SLUGS"},
  thunderclaw:{name:"THUNDERCLAW",type:"HEAVY MINIGUN",magazine:80,damage:7,range:WEAPON_RANGES.thunderclaw,cooldown:10000,color:16755780,ammo:"KINETIC BELT"}
};
const zkRankArmoryStyles={
  ensign:{label:"ENSIGN BALLISTIC ARMORY",identity:"BALLISTIC",colors:{voidsting:6740991,singularity:6159868,thunderclaw:16755780},effects:{voidsting:"ballistic",singularity:"ballistic",thunderclaw:"ballistic"}},
  lieutenant:{label:"LIEUTENANT ENERGY ARMORY",identity:"LASER",colors:{voidsting:4517375,singularity:4880639,thunderclaw:8445183},effects:{voidsting:"laser",singularity:"laser",thunderclaw:"laser"}},
  captain:{label:"CAPTAIN HEAVY ARMORY",identity:"MISSILE / HEAVY",colors:{voidsting:16763904,singularity:16744576,thunderclaw:16755780},effects:{voidsting:"missile",singularity:"missile",thunderclaw:"heavy"}}
};
function zkArmoryStyle(game,id){const rank=game.user?.officerClass??"ensign",rankStyle=zkRankArmoryStyles[rank]??zkRankArmoryStyles.ensign;return{rank,...rankStyle,color:rankStyle.colors[id]??zkWeaponProfiles[id]?.color,effect:rankStyle.effects[id]??"ballistic"}}
const zkWeaponDefaults=()=>({
  equipped:"voidsting",thunderMode:"minigun",heat:0,
  ammo:{voidsting:{mag:9,reserve:0},singularity:{mag:30,reserve:60},thunderclaw:{mag:80,reserve:160,rockets:4}},
  cacheCollectedAt:{}
});
zR.prototype.weaponStorageKey=function(){return`zeknova.weapons.v1.${this.user?.id??"marine"}` + (globalThis.ZekNovaWorldGeneration ? "." + globalThis.ZekNovaWorldGeneration : "")};
zR.prototype.persistWeaponState=function(){try{localStorage.setItem(this.weaponStorageKey(),JSON.stringify(this.weaponState))}catch{}};
zR.prototype.restoreWeaponState=function(){
  const base=zkWeaponDefaults();try{const saved=JSON.parse(localStorage.getItem(this.weaponStorageKey())||"null");if(saved){base.equipped=zkWeaponProfiles[saved.equipped]?saved.equipped:base.equipped;base.thunderMode=saved.thunderMode==="rocket"?"rocket":"minigun";base.heat=He(Number(saved.heat??0),0,100);for(const id of Object.keys(base.ammo))base.ammo[id]={...base.ammo[id],...(saved.ammo?.[id]??{})};if(saved.cacheCollectedAt&&typeof saved.cacheCollectedAt==="object")for(const[id,at]of Object.entries(saved.cacheCollectedAt)){const time=Number(at);String(id).startsWith("ammo-drop-")&&Number.isFinite(time)&&time>0&&(base.cacheCollectedAt[String(id)]=time)}}}catch{}base.ammo.voidsting.mag=He(Number(base.ammo.voidsting.mag??9),1,9),base.ammo.voidsting.reserve=0;this.weaponState=base;this.equippedWeapon=base.equipped
};
zR.prototype.selectWeapon=function(id){
  if(!zkWeaponProfiles[id])return;
  const now=performance.now();if(Number(this.rifleBurstActiveUntil??0)>now||Number(this.minigunBurstActiveUntil??0)>now){this.ui.showToast("Firing cycle committed","Finish the active burst before changing weapons.","warning");return}
  this.weaponState.equipped=id;this.equippedWeapon=id;this.player.equippedWeapon=id;this.player.hqModels?.equipWeapon?.(id);this.persistWeaponState();this.updateWeaponHud();
  const profile=zkWeaponProfiles[id];this.ui.showToast(`${profile.name} equipped`,`${profile.type} online.${id==="thunderclaw"?" Press X to switch minigun and rocket modes.":""}`,"success")
};
zR.prototype.toggleThunderclawMode=function(){
  if(this.weaponState?.equipped!=="thunderclaw")return;
  if(Number(this.minigunBurstActiveUntil??0)>performance.now()){this.ui.showToast("Minigun firing","Rocket mode is locked until the current belt burst finishes.","warning");return}
  this.weaponState.thunderMode=this.weaponState.thunderMode==="rocket"?"minigun":"rocket";this.persistWeaponState();this.updateWeaponHud();
  this.ui.showToast("THUNDERCLAW MODE",this.weaponState.thunderMode==="rocket"?"Rocket chamber armed · 5m AOE":"Heavy minigun spooled · sustained fire","warning")
};
function zkSettleDueReload(game, now) {
  if (game.finishWeaponReload && now >= game.weaponReloadUntil) game.finishWeaponReload();
}
zR.prototype.reloadWeapon=function(){
  const id=this.weaponState?.equipped,profile=zkWeaponProfiles[id],ammo=this.weaponState?.ammo?.[id],now=performance.now();zkSettleDueReload(this,now);if(!profile||!ammo||this.finishWeaponReload)return;
  if(id==="voidsting"){this.ui.showToast("VOIDSTING SELF-CHARGING",`${ammo.mag}/9 plasma shots ready. The cell automatically recharges for five seconds after the ninth shot.`,"info");return}
  if(id==="thunderclaw"&&this.weaponState.thunderMode==="rocket"){this.ui.showToast("ROCKET RACK","Rockets are a separate ammunition type. Use CRAFT ROCKETS to replenish the rack.","info");return}
  if(Number(this.rifleBurstActiveUntil??0)>now||Number(this.minigunBurstActiveUntil??0)>now){this.ui.showToast("Weapon cycle active","Finish the current burst before reloading.","warning");return}
  const needed=profile.magazine-ammo.mag,loaded=Math.min(needed,ammo.reserve);if(loaded<=0){this.ui.showToast("No reserve ammunition","Mine iron ore and use CRAFT AMMO in the weapon panel.","warning");return}
  this.weaponReloadUntil=performance.now()+1100;this.ui.showToast(`${profile.name} reloading`,`${loaded} ${profile.ammo.toLowerCase()} transferring.`,"info");
  const finish = () => {
    if (this.finishWeaponReload !== finish || this.disposed) return;
    window.clearTimeout(this.weaponReloadTimer);
    this.finishWeaponReload = null;
    this.weaponReloadUntil = 0;
    ammo.mag += loaded;
    ammo.reserve -= loaded;
    this.persistWeaponState();
    this.updateWeaponHud();
  };
  this.finishWeaponReload = finish;
  this.weaponReloadTimer = window.setTimeout(finish, 1100);
};
zR.prototype.craftWeaponAmmo=function(){
  const id=this.weaponState?.equipped,ammo=this.weaponState?.ammo?.[id],resources=this.simulation?.resources;if(!ammo||!resources)return;
  if(id==="voidsting"){this.ui.showToast("NO AMMUNITION REQUIRED","Voidsting carries nine self-charging plasma shots, then cools for five seconds.","info");return}
  const rocket=id==="thunderclaw"&&this.weaponState.thunderMode==="rocket",cost=rocket?4:id==="thunderclaw"?3:2;if(Number(resources.iron??0)<cost){this.ui.showToast("Insufficient iron ore",`${cost} iron ore required to fabricate this ammunition batch.`,"warning");return}
  resources.iron-=cost;let batchLabel;if(id==="singularity")ammo.reserve+=30,batchLabel="30 rifle crystal slugs";else if(rocket)ammo.rockets+=2,batchLabel="2 Thunderclaw rockets";else ammo.reserve+=80,batchLabel="80 minigun kinetic-belt rounds";
  this.persistWeaponState();this.updateWeaponHud();this.updateHud(!0);this.save();this.ui.showToast("AMMUNITION FABRICATED",`${batchLabel} added from ${cost} iron ore.`,"success")
};
zR.prototype.mountWeaponHud=function(){
  if(document.getElementById("weapon-system-status"))return;
  const armory=zkArmoryStyle(this,this.weaponState?.equipped??"voidsting"),panel=document.createElement("section");panel.id="weapon-system-status";panel.className=`weapon-system-status rank-${armory.rank}`;panel.innerHTML=`<header><span>${armory.label}</span><b id="weapon-mode-label"></b></header><nav>${Object.entries(zkWeaponProfiles).map(([id,p],index)=>`<button type="button" data-weapon-id="${id}"><em>0${index+1}</em><strong>${p.name}</strong><small>${p.type}</small></button>`).join("")}</nav><div class="weapon-readout"><strong id="weapon-ammo-readout"></strong><span id="weapon-heat-readout"></span></div><footer><button type="button" data-weapon-reload>C · RELOAD</button><button type="button" data-weapon-craft>CRAFT AMMO</button></footer>`;
  const anchor=document.getElementById("special-attack-status");(anchor?.parentElement??document.body).appendChild(panel);
  panel.querySelectorAll("[data-weapon-id]").forEach(button=>button.addEventListener("click",()=>this.selectWeapon(button.dataset.weaponId)));
  panel.querySelector("[data-weapon-reload]")?.addEventListener("click",()=>this.reloadWeapon());panel.querySelector("[data-weapon-craft]")?.addEventListener("click",()=>this.craftWeaponAmmo());this.updateWeaponHud()
};
zR.prototype.updateWeaponHud=function(){
  const panel=document.getElementById("weapon-system-status");if(!panel||!this.weaponState)return;const id=this.weaponState.equipped,profile=zkWeaponProfiles[id],ammo=this.weaponState.ammo[id],rocket=id==="thunderclaw"&&this.weaponState.thunderMode==="rocket",armory=zkArmoryStyle(this,id);panel.className=`weapon-system-status rank-${armory.rank}`;const heading=panel.querySelector("header span");if(heading)heading.textContent=armory.label;
  panel.querySelectorAll("[data-weapon-id]").forEach(button=>button.classList.toggle("active",button.dataset.weaponId===id));
  const reloadButton=panel.querySelector("[data-weapon-reload]"),craftButton=panel.querySelector("[data-weapon-craft]"),needsReload=id!=="voidsting"&&!rocket&&ammo.mag<=0&&ammo.reserve>0,outOfAmmo=id!=="voidsting"&&!rocket&&ammo.mag<=0&&ammo.reserve<=0;reloadButton?.classList.toggle("needs-reload",needsReload);if(reloadButton)reloadButton.disabled=id==="voidsting"||rocket,reloadButton.textContent=needsReload?"C · RELOAD NOW":"C · RELOAD";if(craftButton)craftButton.disabled=id==="voidsting",craftButton.textContent=id==="singularity"?"CRAFT SLUGS":rocket?"CRAFT ROCKETS":id==="thunderclaw"?"CRAFT BELT":"SELF-CHARGING";
  const now=performance.now(),rifleActive=Number(this.rifleBurstActiveUntil??0)>now,minigunActive=Number(this.minigunBurstActiveUntil??0)>now,rifleCooldown=Math.max(0,Number(this.rifleCooldownUntil??0)-now),minigunCooldown=Math.max(0,Number(this.minigunCooldownUntil??0)-now);let status="READY";
  const pistolCooldown=Math.max(0,Number(this.pistolRechargeUntil??0)-now);if(id==="voidsting"&&ammo.mag<=0&&pistolCooldown<=0)ammo.mag=9,this.pistolRechargeUntil=0,this.persistWeaponState();if(this.weaponReloadUntil>now)status="RELOADING…";else if(id==="voidsting")status=pistolCooldown>0?`CELL COOLING ${(pistolCooldown/1000).toFixed(1)}s`:"READY";else if(id==="singularity"&&rifleActive)status=`BURST ${Math.min(10,Number(this.rifleBurstRound??0))}/10`;else if(id==="singularity"&&rifleCooldown>0)status=`COOLDOWN ${(rifleCooldown/1000).toFixed(1)}s`;else if(id==="thunderclaw"&&!rocket&&minigunActive)status=`FIRING ${Number(this.minigunBurstRound??0)}/${Number(this.minigunBurstSize??30)}`;else if(id==="thunderclaw"&&!rocket&&minigunCooldown>0)status=`COOLDOWN ${(minigunCooldown/1000).toFixed(1)}s`;
  if(outOfAmmo)status="OUT OF AMMO · CRAFT";else if(needsReload)status="EMPTY · PRESS C";else if(rocket&&ammo.rockets<=0)status="OUT OF ROCKETS · CRAFT";di("weapon-mode-label",rocket?`${armory.identity} ROCKET AOE · X TO SWITCH`:id==="thunderclaw"?`${armory.identity} · 30-ROUND BURST · 10s COOLDOWN`:`${armory.identity} · ${profile.type}`);di("weapon-ammo-readout",rocket?`${ammo.rockets} ROCKETS`:id==="voidsting"?`${ammo.mag} / 9 PLASMA SHOTS`: `${ammo.mag} LOADED · ${ammo.reserve} RESERVE · ${profile.ammo}`);di("weapon-heat-readout",status)
};
function zkWeaponAimPoint(target){const point=new w;if(!target)return point;const weakPoint=target.userData?.isMissionBoss?target.getObjectByName?.("bossWeakPoint"):null;if(weakPoint)return weakPoint.getWorldPosition(point);const height=target.userData?.isMissionBoss?Math.max(3.4,Number(target.userData?.bossHqBounds?.height??0)*Number(target.scale?.y??1)*.58):1.35;return point.copy(target.position).add(new w(0,height,0))}
zR.prototype.findHostileWeaponTarget=function(range){if(!this.player)return null;const boss=this.bossManager?.active?this.bossManager.boss:null;if(boss?.visible&&Number(boss.userData.health)>0){const dx=boss.position.x-this.player.group.position.x,dz=boss.position.z-this.player.group.position.z,physicalRadius=Math.max(3.4,Number(boss.userData.collisionRadius??0));if(Math.hypot(dx,dz)-physicalRadius<=Number(range))return boss}let target=null,nearest=Number(range);for(const enemy of this.enemies){if(enemy===boss||!enemy.visible||Number(enemy.userData.health)<=0||enemy.userData.enemyType==="burrower"&&enemy.userData.roleState!=="emerged")continue;const distance=enemy.position.distanceTo(this.player.group.position);if(distance<=nearest)target=enemy,nearest=distance}return target};
zR.prototype.damageWeaponTarget=function(enemy,damage,color,weaponId=null){if(!enemy||!enemy.visible||Number(enemy.userData.health)<=0)return!1;const floor=this.reconciliationNonlethal?1:0;enemy.userData.health=Math.max(floor,Number(enemy.userData.health??50)-Math.max(0,Number(damage)||0));const pushMap={voidsting:1,singularity:3,thunderclaw:5};let push=pushMap[weaponId];if(push==null){const d=Number(damage);push=d===3?1:d===5?3:d===7?5:1}if(push>0&&this.player?.group?.position&&!enemy.userData.isMissionBoss){const dir=enemy.position.clone().sub(this.player.group.position);dir.y=0;if(dir.lengthSq()>1e-6){dir.normalize();const nextX=Kt.clamp(enemy.position.x+dir.x*push,-79,79),nextZ=Kt.clamp(enemy.position.z+dir.z*push,-79,79);if(!this.terrain?.isObstacleAt(nextX,nextZ,.65)&&!this.terrain?.isWaterAt(nextX,nextZ,.3)){enemy.position.x=nextX;enemy.position.z=nextZ;const isAir=enemy.userData.enemyType==="skyray"||enemy.userData.enemyType==="stalker"&&false;enemy.position.y=this.terrain.heightAt(nextX,nextZ)+(isAir?5:0)}}}else if(push>0&&enemy.userData.isMissionBoss){const dir=enemy.position.clone().sub(this.player.group.position);dir.y=0;if(dir.lengthSq()>1e-6){dir.normalize();const nextX=Kt.clamp(enemy.position.x+dir.x*push*.35,-79,79),nextZ=Kt.clamp(enemy.position.z+dir.z*push*.35,-79,79);if(!this.terrain?.isObstacleAt(nextX,nextZ,.65)){enemy.position.x=nextX;enemy.position.z=nextZ}}}if(enemy.userData.isMissionBoss){const now=performance.now();enemy.userData.bossStunUntil=now+20;const last=Number(enemy.userData.bossLastHitAt??0),consecutive=now-last<600?Number(enemy.userData.bossConsecutiveHits??0)+1:1;enemy.userData.bossConsecutiveHits=consecutive;enemy.userData.bossLastHitAt=now;if(consecutive>=4){enemy.userData.bossStunUntil=now+120;enemy.userData.bossConsecutiveHits=0;enemy.userData.bossStunnedAt=now}}this.player.xp+=3;this.spawnImpactPulse(enemy.position.clone().add(new w(0,1.3,0)),color);return!0};
zR.prototype.showWeaponLock=function(target,color){
  if(!target)return;this.weaponLockTarget=target,this.weaponLockUntil=performance.now()+520;
  if(this.weaponLockMarker){this.weaponLockMarker.material?.color?.setHex?.(color);return}
  const marker=new R(new tt(.82,.055,8,40),new Je({color,transparent:!0,opacity:.92,depthTest:!1}));marker.renderOrder=80,this.weaponLockMarker=marker,this.scene.add(marker);const animate=()=>{if(this.disposed||performance.now()>Number(this.weaponLockUntil??0)){this.scene.remove(marker),marker.geometry.dispose(),marker.material.dispose(),this.weaponLockMarker=null,this.weaponLockTarget=null;return}const locked=this.weaponLockTarget;if(locked?.visible){marker.position.copy(zkWeaponAimPoint(locked)),marker.quaternion.copy(this.camera.quaternion);const pulse=(locked.userData?.isMissionBoss?1.9:1)+Math.sin(performance.now()*.018)*.1;marker.scale.setScalar(pulse)}requestAnimationFrame(animate)};requestAnimationFrame(animate)
};
zR.prototype.autoAimAtWeaponTarget=function(target,color){
  if(!target||!this.player||Number(target.userData.health)<=0)return!1;const dx=target.position.x-this.player.group.position.x,dz=target.position.z-this.player.group.position.z;if(Math.hypot(dx,dz)<.001)return!1;const desired=Math.atan2(dx,dz),current=this.player.group.rotation.y,turn=Math.atan2(Math.sin(desired-current),Math.cos(desired-current));this.player.group.rotation.y=current+turn,this.showWeaponLock(target,color);return!0
};
zR.prototype.fireVisibleWeaponBeam=function(origin,endpoint,color,radius=.12){
  const direction=endpoint.clone().sub(origin),length=Math.max(.1,direction.length()),midpoint=origin.clone().add(endpoint).multiplyScalar(.5),group=new Ge;
  const core=new R(new ve(radius,radius,length,10),new Je({color,transparent:!0,opacity:.98})),glow=new R(new ve(radius*2.8,radius*2.8,length,10),new Je({color,transparent:!0,opacity:.24})),muzzle=new R(new Se(radius*4.2,14,10),new Je({color,transparent:!0,opacity:.9}));
  core.quaternion.setFromUnitVectors(new w(0,1,0),direction.normalize()),glow.quaternion.copy(core.quaternion),core.position.copy(midpoint),glow.position.copy(midpoint),muzzle.position.copy(origin),group.add(core,glow,muzzle),this.scene.add(group);
  window.setTimeout(()=>{this.scene.remove(group);for(const mesh of group.children){mesh.geometry?.dispose?.();mesh.material?.dispose?.()}},idSafeBeamDuration(radius))
};
function idSafeBeamDuration(radius){return radius>=.12?240:130}
zR.prototype.spawnWeaponExplosion=function(center,color,radius=6){
  const group=new Ge,core=new R(new Se(.9,18,12),new Je({color,transparent:!0,opacity:.9})),shell=new R(new Se(1.15,18,12),new Je({color:16763904,transparent:!0,opacity:.42,wireframe:!0}));group.add(core,shell),group.position.copy(center),group.scale.setScalar(.18),this.scene.add(group);const began=performance.now(),animate=()=>{const progress=Math.min(1,(performance.now()-began)/520),scale=.18+(radius*.72)*(1-Math.pow(1-progress,3));group.scale.setScalar(scale),core.material.opacity=.9*(1-progress),shell.material.opacity=.5*(1-progress);if(progress<1&&!this.disposed){requestAnimationFrame(animate);return}this.scene.remove(group);for(const mesh of group.children){mesh.geometry?.dispose?.();mesh.material?.dispose?.()}};requestAnimationFrame(animate)
};
zR.prototype.launchThunderclawRocket=function(origin,endpoint,target,color){
  const missile=this.acquirePlayerProjectile("missile",color),direction=endpoint.clone().sub(origin).normalize(),start=origin.clone(),began=performance.now();missile.position.copy(start),missile.scale.setScalar(1.65),missile.quaternion.setFromUnitVectors(new w(0,1,0),direction);
  const fly=()=>{if(this.disposed){this.releasePlayerProjectile(missile);return}const progress=Math.min(1,(performance.now()-began)/520),eased=1-Math.pow(1-progress,2);missile.position.lerpVectors(start,endpoint,eased),missile.position.y+=Math.sin(progress*Math.PI)**2*2.4;if(progress<1){requestAnimationFrame(fly);return}this.releasePlayerProjectile(missile);let hits=0;for(const enemy of this.enemies){if(!enemy.visible||Number(enemy.userData.health)<=0||enemy.position.distanceTo(endpoint)>6)continue;if(this.damageWeaponTarget(enemy,enemy===target?105:64,color,"thunderclaw"))hits+=1}this.spawnWeaponExplosion(endpoint,color,6),this.chargeSpecial(12+hits*4),this.ui.showToast("THUNDERCLAW DETONATION",hits?`${hits} target${hits===1?"":"s"} caught in the six-meter blast radius.`:"Rocket impact confirmed; no ZekNovans were inside the blast radius.",hits?"success":"warning")};requestAnimationFrame(fly)
};
zR.prototype.launchTrackedRifleRound=function(origin,target,endpoint,profile,onHit=null){
  const projectile=this.acquirePlayerProjectile(profile.projectileKind??"ballistic",profile.color),start=origin.clone(),began=performance.now(),duration=He(start.distanceTo(endpoint)/52*1000,180,760);projectile.position.copy(start),projectile.scale.setScalar(Number(profile.projectileScale??1.35));
  const fly=()=>{if(this.disposed){this.releasePlayerProjectile(projectile);return}const progress=Math.min(1,(performance.now()-began)/duration),liveEndpoint=target?.visible&&Number(target.userData.health)>0?zkWeaponAimPoint(target):endpoint;projectile.position.lerpVectors(start,liveEndpoint,1-Math.pow(1-progress,2)),projectile.rotation.x+=.18,projectile.rotation.y+=.24;if(progress<1){requestAnimationFrame(fly);return}this.releasePlayerProjectile(projectile);const wid=profile.weaponId??(profile.damage===3?"voidsting":profile.damage===5?"singularity":profile.damage===7?"thunderclaw":null);if(this.damageWeaponTarget(target,profile.damage,profile.color,wid)){onHit?.(),this.chargeSpecial(Number(profile.specialCharge??3))}};requestAnimationFrame(fly)
};
function zkResolveOfficerShot(game,id,range,color){
  const target=game.findHostileWeaponTarget(range);
  game.autoAimAtWeaponTarget(target,color);
  const aim=game.officerAimDirection?.(),fallback=game.officerMuzzle?.(id)??game.player.group.position.clone().add(new w(0,1.27,0));
  const direction=aim??new w(0,0,1).applyAxisAngle(new w(0,1,0),game.player.group.rotation.y);
  const endpoint=target?zkWeaponAimPoint(target):(aim?game.camera.position:fallback).clone().addScaledVector(direction,range);
  const origin=game.prepareOfficerShot?.({weapon:id,endpoint})??fallback;
  return {target,origin,endpoint};
}
zR.prototype.fireRifleBurstRound=function(index,total){
  if(this.disposed||this.paused||this.mode!=="explore"||this.deathStateUntil)return;const profile=zkWeaponProfiles.singularity,ammo=this.weaponState?.ammo?.singularity;if(this.weaponState?.equipped!=="singularity"||!ammo||ammo.mag<=0)return;ammo.mag-=1,this.rifleBurstRound=index+1;
  this.player.hqModels?.recoilWeapon?.("singularity",.72);const style=zkArmoryStyle(this,"singularity"),styled={...profile,color:style.color,weaponId:"singularity",projectileKind:style.effect==="missile"?"missile":"ballistic",projectileScale:style.effect==="missile"?.72:1.35};const {origin,target,endpoint}=zkResolveOfficerShot(this,"singularity",profile.range,style.color),registerHit=()=>{this.rifleBurstHits=Number(this.rifleBurstHits??0)+1,this.rifleBurstDamage=Number(this.rifleBurstDamage??0)+profile.damage};style.effect==="laser"?(this.fireVisibleWeaponBeam(origin,endpoint,style.color,.18),this.damageWeaponTarget(target,profile.damage,style.color,"singularity")&&(registerHit(),this.chargeSpecial(3))):this.launchTrackedRifleRound(origin,target,endpoint,styled,registerHit),this.persistWeaponState(),this.updateWeaponHud()
};
function zkScheduleBurstTimer(game, delay, fire) {
  const timer = window.setTimeout(() => {
    game.weaponBurstTimers.delete(timer);
    fire();
  }, delay);
  game.weaponBurstTimers.add(timer);
}
zR.prototype.startRifleBurst=function(){
  const now=performance.now(),ammo=this.weaponState?.ammo?.singularity;if(!ammo||Number(this.rifleBurstActiveUntil??0)>now)return;if(Number(this.rifleCooldownUntil??0)>now){this.ui.showToast("SINGULARITY CYCLING",`${((this.rifleCooldownUntil-now)/1000).toFixed(1)} seconds remain before the next burst.`,"warning");return}if(ammo.mag<10){this.ui.showToast("FULL BURST REQUIRES 10 ROUNDS",`${ammo.mag} crystal slugs remain in the magazine. Reloading now.`,"warning"),this.reloadWeapon();return}
  const interval=120,total=10,duration=(total-1)*interval;this.rifleBurstRound=0,this.rifleBurstHits=0,this.rifleBurstDamage=0,this.rifleBurstActiveUntil=now+duration+160,this.rifleCooldownUntil=now+duration+3000,!this.prepareOfficerShot&&(this.player.clearControls(),this.player.setMoveTarget(null)),!this.prepareOfficerShot&&this.player.hqModels?.holdPose?.("carryHeavyWeapon",{normalizedTime:.18,duration:(duration+180)/1000}),this.ui.showToast("SINGULARITY BURST",`Ten-round firing cycle committed. ${ammo.mag} rounds loaded before discharge.`,"success");
  for (let index = 0; index < total; index++) {
    zkScheduleBurstTimer(this, index * interval, () => this.fireRifleBurstRound(index, total));
  }
  zkScheduleBurstTimer(this, duration + 850, ()=>{if(this.disposed)return;const hits=Number(this.rifleBurstHits??0),damage=Number(this.rifleBurstDamage??0);this.ui.showToast("SINGULARITY BURST COMPLETE",hits?`${hits}/10 rounds hit for ${damage} total damage. Three-second cycling cooldown active.`:"No hostile was locked inside the rifle's 42-meter range. Ammunition was still consumed.",hits?"success":"warning"),this.persistWeaponState(),this.updateWeaponHud()});
};
zR.prototype.fireMinigunBurstRound=function(index,total){
  if(this.disposed||this.paused||this.mode!=="explore"||this.deathStateUntil)return;const profile=zkWeaponProfiles.thunderclaw,ammo=this.weaponState?.ammo?.thunderclaw;if(this.weaponState?.equipped!=="thunderclaw"||!ammo||ammo.mag<=0)return;ammo.mag-=1,this.minigunBurstRound=index+1;
  const style=zkArmoryStyle(this,"thunderclaw"),styled={...profile,color:style.color,weaponId:"thunderclaw",projectileKind:"ballistic",projectileScale:1.1,specialCharge:2};const {origin,target,endpoint}=zkResolveOfficerShot(this,"thunderclaw",profile.range,style.color),registerHit=()=>{this.minigunBurstHits=Number(this.minigunBurstHits??0)+1,this.minigunBurstDamage=Number(this.minigunBurstDamage??0)+profile.damage};style.effect==="ballistic"?this.launchTrackedRifleRound(origin,target,endpoint,styled,registerHit):(this.fireVisibleWeaponBeam(origin,endpoint,style.color,style.effect==="laser"?.18:.24),this.damageWeaponTarget(target,profile.damage,style.color,"thunderclaw")&&(registerHit(),this.chargeSpecial(2))),this.persistWeaponState(),this.updateWeaponHud()
};
zR.prototype.startMinigunBurst=function(){
  const now=performance.now(),ammo=this.weaponState?.ammo?.thunderclaw;if(!ammo||Number(this.minigunBurstActiveUntil??0)>now)return;if(Number(this.minigunCooldownUntil??0)>now){this.ui.showToast("THUNDERCLAW COOLING",`${((this.minigunCooldownUntil-now)/1000).toFixed(1)} seconds remain in the heavy-barrel cooldown.`,"warning");return}if(ammo.mag<=0){this.reloadWeapon();return}
  const interval=80,total=Math.min(30,ammo.mag),duration=(total-1)*interval;this.minigunBurstRound=0,this.minigunBurstSize=total,this.minigunBurstHits=0,this.minigunBurstDamage=0,this.minigunBurstActiveUntil=now+duration+140,this.minigunCooldownUntil=now+duration+10000,!this.prepareOfficerShot&&this.player.playCombatAnimation?.("carryHeavyWeapon",{timeScale:1}),this.ui.showToast("THUNDERCLAW BURST",`${total} belt-fed rounds committed. A ten-second barrel cooldown follows.`,"warning");
  for (let index = 0; index < total; index++) {
    zkScheduleBurstTimer(this, index * interval, () => this.fireMinigunBurstRound(index, total));
  }
  zkScheduleBurstTimer(this, duration + 300, ()=>{if(this.disposed)return;const hits=Number(this.minigunBurstHits??0),damage=Number(this.minigunBurstDamage??0);this.ui.showToast("THUNDERCLAW COOLING",hits?`${hits}/${total} rounds hit for ${damage} total damage. Ten-second cooldown active.`:`${total} rounds expended without a hostile lock. Ten-second cooldown active.`,hits?"success":"warning"),this.persistWeaponState(),this.updateWeaponHud()});
};
const zkClassWeaponAttack=zR.prototype.attack;
zR.prototype.attack=function(options={}){
  if(!this.weaponState)return zkClassWeaponAttack.call(this,options);
  if(!this.player||this.mode!=="explore"||this.paused||this.deathStateUntil)return;const id=this.weaponState.equipped,profile=zkWeaponProfiles[id],ammo=this.weaponState.ammo[id],now=performance.now(),rocket=id==="thunderclaw"&&this.weaponState.thunderMode==="rocket",cooldown=rocket?1550:profile.cooldown;
  zkSettleDueReload(this,now);
  if(id==="singularity"){this.startRifleBurst();return}if(id==="thunderclaw"&&!rocket){this.startMinigunBurst();return}
  if(id==="voidsting"&&ammo.mag<=0){if(now<Number(this.pistolRechargeUntil??0))return;ammo.mag=9,this.pistolRechargeUntil=0}if(!options.ignoreCooldown&&now-this.lastShotAt<cooldown)return;if(this.weaponReloadUntil>now)return;
  if(rocket?ammo.rockets<=0:id!=="voidsting"&&ammo.mag<=0){this.reloadWeapon();return}
  this.lastShotAt=now;if(rocket)ammo.rockets-=1;else ammo.mag-=1;if(id==="voidsting"&&ammo.mag<=0)this.pistolRechargeUntil=now+Number(profile.recharge??5000),this.ui.showToast("VOIDSTING CELL DEPLETED","Nine plasma shots discharged. Automatic five-second cooling cycle started.","warning");
  if(rocket&&!this.prepareOfficerShot)this.player.playCombatAnimation?.("carryHeavyWeapon",{timeScale:1});
  const style=zkArmoryStyle(this,id),{origin,target,endpoint}=zkResolveOfficerShot(this,id,profile.range,style.color);
  if(rocket)this.launchThunderclawRocket(origin,endpoint,target,style.color);
  else if(style.effect==="laser"){this.fireVisibleWeaponBeam(origin,endpoint,style.color,id==="voidsting"?.18:.2);target&&this.damageWeaponTarget(target,profile.damage,style.color,id);this.chargeSpecial(id==="voidsting"?10:4)}
  else this.launchTrackedRifleRound(origin,target,endpoint,{...profile,color:style.color,weaponId:id,projectileKind:style.effect==="missile"?"missile":"ballistic",projectileScale:style.effect==="missile"?.72:1.2,specialCharge:id==="voidsting"?10:4});
  this.persistWeaponState();this.updateWeaponHud();options.ignoreCooldown||this.updateHud(!0)
};
const zkWeaponInitialize=zR.prototype.initialize;
zR.prototype.initialize=async function(){
  this.restoreWeaponState();this.weaponBurstTimers=new Set();const result=await zkWeaponInitialize.call(this);this.player.equippedWeapon=this.weaponState.equipped;this.player.hqModels?.equipWeapon?.(this.weaponState.equipped);this.mountWeaponHud();
  this.weaponKeyHandler=event=>{if(VR(event.target)||this.paused)return;if(event.code==="Digit1")this.selectWeapon("voidsting");else if(event.code==="Digit2")this.selectWeapon("singularity");else if(event.code==="Digit3")this.selectWeapon("thunderclaw");else if(event.code==="KeyX")this.toggleThunderclawMode();else if(event.code==="KeyC")this.reloadWeapon()};window.addEventListener("keydown",this.weaponKeyHandler);
  this.weaponUpdateTimer=window.setInterval(()=>{if(!this.weaponState)return;this.weaponState.heat=Math.max(0,this.weaponState.heat-1.8),this.updateWeaponHud()},100);return result
};
const zkWeaponDispose=zR.prototype.dispose;
zR.prototype.dispose=function(){window.clearInterval(this.weaponUpdateTimer);window.clearTimeout(this.weaponReloadTimer);this.finishWeaponReload=null;for(const timer of this.weaponBurstTimers??[])window.clearTimeout(timer);this.weaponBurstTimers?.clear();window.removeEventListener("keydown",this.weaponKeyHandler);return zkWeaponDispose.call(this)};

/* Persistent outpost siege health, destruction, and half-cost field repair. */
const zkOutpostMaxHealth=1000;
function zkNormalizeBuildingHealth(record,isNew=false){if(!record)return record;const legacy=Number(record.healthSchemaVersion??0)!==1;record.maxHealth=zkOutpostMaxHealth,record.healthSchemaVersion=1;if(legacy||!Number.isFinite(Number(record.health)))record.health=zkOutpostMaxHealth;record.health=He(Number(record.health),0,zkOutpostMaxHealth),record.integrity=record.health/10;if((legacy||isNew)&&!Number(record.healthUpdatedAt))record.healthUpdatedAt=Date.now();return record}
function zkBuildingModel(manager,record){let found=null;manager?.group?.traverse?.(object=>{if(!found&&String(object.userData?.buildingId??"")===String(record?.id??""))found=object});return found}
function zkApplyBuildingVisual(manager,record){zkNormalizeBuildingHealth(record);const model=zkBuildingModel(manager,record);if(!model)return;model.userData.baseScale??={x:model.scale.x,y:model.scale.y,z:model.scale.z};const base=model.userData.baseScale,destroyed=Number(record.health)<=0;model.visible=!0,model.scale.set(Number(base.x??1),destroyed?Number(base.y??1)*.18:Number(base.y??1),Number(base.z??1)),model.rotation.z=destroyed?.08:0;model.traverse?.(object=>{if(!(object instanceof R))return;for(const material of Array.isArray(object.material)?object.material:[object.material]){if(!material)continue;material.transparent=destroyed,material.opacity=destroyed?.48:1}})}
const zkHealthAddRecord=LR.prototype.addRecord;
LR.prototype.addRecord=function(record){zkNormalizeBuildingHealth(record,!0);if(record?.type==="water"&&this.utilityTerrain)record.y=this.utilityTerrain.heightAt(Number(record.x),Number(record.z));const result=zkHealthAddRecord.call(this,record);zkApplyBuildingVisual(this,record);return result};
function zkDamageBuilding(game,record,amount,attacker="ZekNovan assault"){if(!game?.buildings||!record||Number(record.health??zkOutpostMaxHealth)<=0)return!1;zkNormalizeBuildingHealth(record);const before=Number(record.health),damage=Math.max(1,Math.round(Number(amount)||0));record.health=Math.max(0,before-damage),record.integrity=record.health/10,record.healthUpdatedAt=Date.now(),zkApplyBuildingVisual(game.buildings,record),game.buildings.rebuildUtilityLinks?.();const label=eo.find(item=>item.type===record.type)?.label??record.type,remaining=Math.round(record.health);game.spawnImpactPulse?.(new w(Number(record.x),Number(record.y)+1,Number(record.z)),16755252);if(remaining<=0)game.ui.showToast(`${label} destroyed`,`${attacker} reduced the outpost installation from ${zkOutpostMaxHealth} health to zero. Approach the wreck and press E to rebuild it for half cost.`,"danger");else if(performance.now()-Number(game.lastOutpostDamageToastAt??0)>700)game.lastOutpostDamageToastAt=performance.now(),game.ui.showToast(`${label} under attack`,`${attacker} inflicted ${damage} damage · ${remaining}/${zkOutpostMaxHealth} health remains.`,"danger");game.updateHud(!0),window.clearTimeout(game.outpostDamageSaveTimer),game.outpostDamageSaveTimer=window.setTimeout(()=>game.save(),180);return!0}
function zkRepairCost(game,record){const full=game.buildings?.effectiveCost?.(record.type)??{};return Object.fromEntries(Object.entries(full).map(([key,value])=>[key,Math.max(1,Math.ceil(Number(value)*.5))]))}
zR.prototype.findNearestDamagedBuilding=function(range=5.5){if(!this.player||!this.buildings)return null;let nearest=null,distance=Number(range);for(const record of this.buildings.records){zkNormalizeBuildingHealth(record);if(Number(record.health)>=zkOutpostMaxHealth)continue;const next=Math.hypot(Number(record.x)-this.player.group.position.x,Number(record.z)-this.player.group.position.z);if(next<=distance)nearest=record,distance=next}return nearest?{record:nearest,distance}:null};
zR.prototype.repairBuilding=function(record){if(!record||!this.simulation||!this.buildings)return!1;zkNormalizeBuildingHealth(record);if(Number(record.health)>=zkOutpostMaxHealth)return!1;const cost=zkRepairCost(this,record),shortfalls={};for(const[key,value]of Object.entries(cost)){const missing=Math.max(0,Number(value)-Number(this.simulation.resources[key]??0));if(missing>0)shortfalls[key]=missing}const label=eo.find(item=>item.type===record.type)?.label??record.type;if(Object.keys(shortfalls).length){this.ui.showToast("Repair materials required",`You need ${GR(shortfalls)} to restore ${label}. Repairs cost half of its original construction resources.`,"warning");return!1}for(const[key,value]of Object.entries(cost))this.simulation.resources[key]-=Number(value);record.health=zkOutpostMaxHealth,record.maxHealth=zkOutpostMaxHealth,record.integrity=100,record.healthUpdatedAt=Date.now(),record.sabotagedUntil=0,zkApplyBuildingVisual(this.buildings,record),this.buildings.rebuildUtilityLinks?.(),this.spawnImpactPulse(new w(Number(record.x),Number(record.y)+1,Number(record.z)),6619135),this.ui.showToast(`${label} repaired`,`${zkOutpostMaxHealth}/${zkOutpostMaxHealth} health restored for ${GR(cost)}.`,"success"),this.updateHud(!0),this.save();return!0};
const zkRepairHarvest=zR.prototype.harvestNearest;
zR.prototype.harvestNearest=function(){const damaged=this.findNearestDamagedBuilding?.(5.5);if(damaged&&this.repairBuilding(damaged.record))return;return zkRepairHarvest.call(this)};
zkJuggernautSiegeImpact=function(game,record){zkDamageBuilding(game,record,75,"The Ram's siege impact")};
zkSabotageRecord=function(game,enemy,record){if(!record||Number(record.health??zkOutpostMaxHealth)<=0)return;const now=performance.now();Object.defineProperty(record,"sabotagedUntil",{value:now+8e3,writable:!0,configurable:!0,enumerable:!1}),zkDamageBuilding(game,record,35,`${enemy.userData.enemyNickname} sabotage`)};
const zkOutpostEnemyUpdate=zR.prototype.updateEnemyUnit;
zR.prototype.updateEnemyUnit=function(enemy,delta){const result=zkOutpostEnemyUpdate.call(this,enemy,delta),role=String(enemy?.userData?.enemyType??"");if(!enemy?.userData?.guardian&&enemy?.userData?.hostile!==!1&&Number(enemy?.userData?.health)>0&&["stalker","spitter","skyray"].includes(role)){enemy.userData.outpostAttackCooldown=Number(enemy.userData.outpostAttackCooldown??0)-delta;const range=role==="stalker"?3.4:18,target=(this.buildings?.records??[]).filter(record=>Number(record.health??zkOutpostMaxHealth)>0).map(record=>({record,distance:Math.hypot(Number(record.x)-enemy.position.x,Number(record.z)-enemy.position.z)})).filter(entry=>entry.distance<=range).sort((a,b)=>a.distance-b.distance)[0];if(target&&enemy.userData.outpostAttackCooldown<=0){enemy.userData.outpostAttackCooldown=role==="stalker"?3.2:5.2;const damage=role==="stalker"?24:role==="spitter"?28:22;if(role!=="stalker")this.createBeamEffect(enemy.position.clone().add(new w(0,1.5,0)),new w(Number(target.record.x),Number(target.record.y)+1,Number(target.record.z)),role==="spitter"?16744576:4517375);zkDamageBuilding(this,target.record,damage,`${enemy.userData.enemyLabel??"ZekNovan"} fire`)}}return result};
const zkOutpostUtilityStatus=LR.prototype.utilityNetworkStatus;
LR.prototype.utilityNetworkStatus=function(){const status=zkOutpostUtilityStatus.call(this),destroyed=this.records.filter(record=>Number(record.health??zkOutpostMaxHealth)<=0),destroyedIds=new Set(destroyed.map(record=>record.id));return{...status,disconnected:Math.max(0,status.disconnected-destroyed.filter(record=>status.records.includes(record)).length),records:status.records.filter(record=>!destroyedIds.has(record.id)),destroyed:destroyed.length}};
const zkDestroyedOutpostTargetFilter=zR.prototype.updateEnemyUnit;
zR.prototype.updateEnemyUnit=function(enemy,delta){if(!this.buildings?.records?.some(record=>Number(record.health??zkOutpostMaxHealth)<=0))return zkDestroyedOutpostTargetFilter.call(this,enemy,delta);const records=this.buildings.records;this.buildings.records=records.filter(record=>Number(record.health??zkOutpostMaxHealth)>0);try{return zkDestroyedOutpostTargetFilter.call(this,enemy,delta)}finally{this.buildings.records=records}};

/* Renewable ecology, field ammunition caches, expanded ore, and mission rollback. */
const zkTreeRegrowthMs=3*60*60*1000;
const zkOperationalBuildingCounts=LR.prototype.countByType;
LR.prototype.countByType=function(){const records=this.records;this.records=records.filter(record=>Number(record.health??zkOutpostMaxHealth)>0);try{return zkOperationalBuildingCounts.call(this)}finally{this.records=records}};

function zkResetTree(game,tree){
  if(!tree)return;tree.userData.falling=!1,tree.userData.health=Number(tree.userData.maxHealth??1),tree.rotation.z=0,tree.position.y=game.terrain.heightAt(tree.position.x,tree.position.z),tree.visible=tree.userData.biomeVisible!==!1,game.terrain.updateTreeInstance(tree)
}
zR.prototype.regrowTrees=function(now=Date.now(),notify=!1){
  this.treeHarvestedAt||(this.treeHarvestedAt=new Map);let count=0;
  for(const[id,harvestedAt]of [...this.treeHarvestedAt])if(now-Number(harvestedAt)>=zkTreeRegrowthMs){this.treeHarvestedAt.delete(id),this.harvestedTreeIds.delete(id);const tree=this.terrain?.harvestableTrees?.find(candidate=>String(candidate.userData.treeId)===String(id));zkResetTree(this,tree),count+=1}
  if(count&&notify)this.ui.showToast("Forest regeneration",`${count} harvested tree${count===1?" has":"s have"} regrown after the three-hour recovery cycle.`,"success");return count
};
const zkRegrowthRestore=zR.prototype.restore;
zR.prototype.restore=function(snapshot){
  const result=zkRegrowthRestore.call(this,snapshot);this.treeHarvestedAt=new Map;const savedTimes=snapshot?.worldProgress?.treeHarvestedAt??{},fallback=Math.max(0,Date.parse(snapshot?.updatedAt??"")||Date.now());
  for(const id of this.harvestedTreeIds)this.treeHarvestedAt.set(String(id),Number(savedTimes[id]??fallback));if(!Number.isFinite(Number(this.missionStats.treesChopped)))this.missionStats.treesChopped=this.harvestedTreeIds.size;this.regrowTrees(Date.now(),!1);return result
};

const zkAmmoCacheRespawnMs=60*60*1000;
PR.prototype.addAmmoDrops=function(perBiome=6){
  if(this.ammoDropsAdded)return;this.ammoDropsAdded=!0;const random=new pn(this.seed+7331),profiles=[{kind:"ammo-rifle",label:"RIFLE SLUGS",color:12535039},{kind:"ammo-minigun",label:"KINETIC BELT",color:16755780},{kind:"ammo-rockets",label:"ROCKETS",color:16744576}],crateGeometry=new le(1.15,.72,.88),bandGeometry=new le(1.22,.14,.94),ringGeometry=new tt(.82,.055,8,28),markerGeometry=new qs(.24,0),darkMaterial=new ie({color:1056555,roughness:.55,metalness:.72});let placed=0;
  for(const area of zkAreasOfOperation){const slotsForArea=perBiome+(area.id==="wetlands"?1:0);const minX=Math.max(-77,Number(area.center.x)-15),maxX=Math.min(77,Number(area.center.x)+15);for(let slot=0;slot<slotsForArea;slot+=1){let attempts=0;while(attempts<180){attempts+=1;const x=random.range(minX,maxX),z=random.range(-77,77),y=this.heightAt(x,z),occupied=[...this.nearby(x,z,2.4)].some(node=>node.visible&&(node.userData.harvestableTree||node.userData.rockId||String(node.userData.powerUpKind??"").startsWith("ammo-")));if(this.isWaterAt(x,z,.5)||y>17||Math.hypot(x,z)<14||this.isObstacleAt(x,z,1.35)||occupied)continue;const profile=profiles[placed%profiles.length],group=new Ge,material=new ie({color:profile.color,emissive:profile.color,emissiveIntensity:1.65,roughness:.3,metalness:.65}),crate=new R(crateGeometry,darkMaterial),band=new R(bandGeometry,material),ring=new R(ringGeometry,new Je({color:profile.color,transparent:!0,opacity:.82})),marker=new R(markerGeometry,material);ring.rotation.x=Math.PI/2,ring.position.y=.55,marker.position.y=1.35,group.add(crate,band,ring,marker),group.position.set(x,y+.62,z),group.rotation.y=random.range(0,Math.PI*2),group.userData.powerUpId=`ammo-drop-${area.id}-${slot}`,group.userData.powerUpKind=profile.kind,group.userData.ammoLabel=profile.label,group.userData.ammoBiome=area.id,group.userData.baseY=group.position.y,group.userData.collisionRadius=.75,this.powerUpNodes.push(group),this.group.add(group),this.spatialIndex.insert(group,x,z,.8),placed+=1;break}}
  }this.ammoDropCount=placed,console.info(`ZekNova placed ${placed} personal ammunition caches across ${zkAreasOfOperation.length} biomes · 1 hour respawn.`)
};
PR.prototype.refreshAmmoDrops=function(collectedAt={},now=Date.now()){
  let respawned=0;for(const node of this.powerUpNodes){if(!String(node.userData.powerUpKind??"").startsWith("ammo-"))continue;const id=String(node.userData.powerUpId??""),pickedAt=Number(collectedAt[id]??0),available=!pickedAt||now-pickedAt>=zkAmmoCacheRespawnMs;if(available&&pickedAt)delete collectedAt[id];if(available&&!node.visible)respawned+=1;node.visible=available}return respawned
};

PR.prototype.addSupplementalMines=function(count=36){
  if(this.supplementalMinesAdded)return;this.supplementalMinesAdded=!0;const random=new pn(this.seed+9041),stoneMaterial=new ie({color:5793374,roughness:.9,metalness:.1,flatShading:!0}),oreMaterial=new ie({color:10388991,emissive:2631935,emissiveIntensity:1.55,roughness:.34,flatShading:!0}),chunkGeometry=new qs(.62,1);let placed=0,attempts=0;
  while(placed<count&&attempts<count*100){attempts+=1;const zone=placed%3===0?-36:placed%3===1?0:36,x=random.range(zone-22,zone+22),z=random.range(-77,77),y=this.heightAt(x,z),scale=random.range(.42,2.75),radius=.7+scale*.72,occupied=[...this.nearby(x,z,radius+1.8)].some(node=>node.visible&&(node.userData.harvestableTree||node.userData.rockId));if(this.isWaterAt(x,z,.55)||y>17||Math.hypot(x,z)<14||this.isObstacleAt(x,z,radius+1.4)||occupied)continue;const group=new Ge,chunks=scale<.8?2:scale<1.6?3:scale<2.25?4:5;for(let index=0;index<chunks;index+=1){const ore=index===chunks-1||index===Math.floor(chunks/2),mesh=new R(chunkGeometry,ore?oreMaterial:stoneMaterial),offset=(index-(chunks-1)/2)*.44*scale;mesh.position.set(offset,random.range(-.05,.24)*scale,(index%2?-.22:.22)*scale),mesh.scale.set(scale*random.range(.65,1.15),scale*random.range(.52,1.08),scale*random.range(.58,1.1)),mesh.rotation.set(random.range(0,.65),random.range(0,Math.PI),random.range(0,.48)),mesh.castShadow=!0,mesh.receiveShadow=!0,group.add(mesh)}group.position.set(x,y+.32*scale,z),group.userData.rockId=`supplemental-ore-${placed}`,group.userData.rockKind=scale<.8?"compact iron stone":scale<1.6?"iron seam":scale<2.25?"massive iron outcrop":"giant iron formation",group.userData.rockTier=scale<.8?"small":scale<1.6?"medium":scale<2.25?"large":"giant",group.userData.health=scale<.8?1:scale<1.6?2:scale<2.25?3:4,group.userData.maxHealth=group.userData.health,group.userData.minerals=Math.round(7+scale*11),group.userData.ironYield=Math.round(2+scale*3.6),group.userData.collisionRadius=radius,group.userData.visualScale=scale,this.mineableRocks.push(group),this.group.add(group),this.spatialIndex.insert(group,x,z,radius),placed+=1
  }
};

const zkAmmoPowerUp=zR.prototype.collectPowerUp;
zR.prototype.collectPowerUp=function(node){
  const kind=String(node?.userData?.powerUpKind??"");if(!kind.startsWith("ammo-"))return zkAmmoPowerUp.call(this,node);if(!node.visible||!this.weaponState)return;const id=String(node.userData.powerUpId??"");if(!id)return;this.weaponState.cacheCollectedAt??={};const pickedAt=Number(this.weaponState.cacheCollectedAt[id]??0);if(pickedAt&&Date.now()-pickedAt<zkAmmoCacheRespawnMs){node.visible=!1;return}
  const ammo=this.weaponState.ammo;let description;if(kind==="ammo-rifle")ammo.singularity.reserve+=30,description="+30 rifle crystal slugs";else if(kind==="ammo-minigun")ammo.thunderclaw.reserve+=80,description="+80 minigun kinetic-belt rounds";else ammo.thunderclaw.rockets+=2,description="+2 Thunderclaw rockets";this.weaponState.cacheCollectedAt[id]=Date.now(),node.visible=!1,this.nearestPowerUp=null,this.spawnImpactPulse(node.position.clone(),kind==="ammo-rifle"?12535039:kind==="ammo-minigun"?16755780:16744576),this.persistWeaponState(),this.updateWeaponHud(),this.updateHud(!0),this.recordPersonalObjective?.("ammo-drop","Field ammunition recovery goal completed"),this.ui.showToast("AMMUNITION CACHE SECURED",`${description}. Personal cache respawn: 1 hour.`,"success")
};
const zkAmmoInteraction=zR.prototype.updateResourceInteraction;
zR.prototype.updateResourceInteraction=function(){const result=zkAmmoInteraction.call(this),node=this.nearestPowerUp,kind=String(node?.userData?.powerUpKind??"");if(node?.visible&&kind.startsWith("ammo-"))this.ui.setInteraction(`Press <kbd>E</kbd> to recover ${String(node.userData.ammoLabel??"AMMUNITION")}`);return result};
zR.prototype.refreshPersonalAmmoCaches=function(now=Date.now(),notify=false){if(!this.weaponState||!this.terrain)return 0;this.weaponState.cacheCollectedAt??={};const respawned=this.terrain.refreshAmmoDrops?.(this.weaponState.cacheCollectedAt,now)??0;if(respawned){this.persistWeaponState();notify&&this.ui.showToast("Ammunition caches replenished",`${respawned} personal field cache${respawned===1?" is":"s are"} available again.`,"success")}return respawned};

const zkSustainableWorldInitialize=zR.prototype.initialize;
zR.prototype.initialize=async function(){
  const result=await zkSustainableWorldInitialize.call(this);this.buildings.utilityTerrain=this.terrain;for(const record of this.buildings.records)if(record.type==="water"){record.y=this.terrain.heightAt(Number(record.x),Number(record.z));const model=zkBuildingModel(this.buildings,record);model&&(model.position.y=record.y)}for(const id of [...this.collectedPowerUpIds])String(id).startsWith("ammo-drop-")&&this.collectedPowerUpIds.delete(id);this.terrain.addSupplementalMines(36),this.terrain.addAmmoDrops(6),this.terrain.applyWorldProgress(this.harvestedTreeIds,this.collectedPowerUpIds,this.minedRockIds),this.refreshPersonalAmmoCaches(Date.now(),!1),this.regrowTrees(Date.now(),!1),this.treeRegrowthTimer=window.setInterval(()=>{if(this.regrowTrees(Date.now(),!0))this.save()},60e3),this.ammoCacheRespawnTimer=window.setInterval(()=>this.refreshPersonalAmmoCaches(Date.now(),!0),60e3),this.buildings.rebuildUtilityLinks?.();return result
};
const zkSustainableWorldDispose=zR.prototype.dispose;
zR.prototype.dispose=function(){window.clearInterval(this.treeRegrowthTimer);window.clearInterval(this.ammoCacheRespawnTimer);return zkSustainableWorldDispose.call(this)};

