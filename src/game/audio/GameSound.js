import { AdaptiveScore } from './AdaptiveScore.js';
import { RoomSounds } from './RoomSounds.js';
import { roadDistance } from '../../world/PlanetLayout.js';
import { BOSS_CONFIGS } from '../BossSystem.js';
import { biomeAt } from '../../world/Biomes.js';
import { LEVEL_KEYS, FLAG_KEYS } from './GameAudioEngine.js';

const surfaces = {forest:'grass', desert:'sand', highlands:'rock', arctic:'snow', wetlands:'dirt'};
const roles = new Set(['stalker','spitter','saboteur','skyray','burrower','juggernaut']);

/**
 * The special-attack cue, taken from the gauge rather than from the call.
 *
 * ZGE-31: this used to hang off a wrap of `game.specialAttack`. That worked
 * until CompanionDrone.js installed its own `specialAttack`, which fires the
 * companion cannon and returns WITHOUT calling the method it replaced — so for
 * every rank that owns a cannon (all three authored ones) the audio wrap sat in
 * a branch nothing ever took, and the loudest cue in the kit was silent. Re-run
 * of scripts/audio/officer-audio.mjs is what surfaced it.
 *
 * The gauge is the one fact every path agrees on: it is full, and then it is
 * not. Reading that edge means no later override can take the cue away again.
 * `previous` is NaN on the first tick, so a restored save cannot open with one.
 */
export function specialCue(previous, gauge, state = {}) {
  const before = Number(previous), after = Number(gauge);
  if (!(before >= 100) || !(after < before)) return null;
  if (state.paused === true || state.mode !== 'explore') return null;
  const rank = typeof state.officerClass === 'string' && state.officerClass ? state.officerClass : null;
  return rank ? 'weapon.' + rank + '.special' : 'weapon.special';
}

function mountControls(engine) {
  const host = document.querySelector('#pause-overlay .pause-actions');
  if (!host) return;
  const details = document.createElement('details');
  details.className = 'zk-sound-mix pause-option';
  const summary = document.createElement('summary');
  summary.textContent = 'Sound settings';
  details.append(summary);
  for (const bus of LEVEL_KEYS) {
    if (bus==='music' && document.getElementById('zk-music')) continue;
    const row=document.createElement('label'), input=document.createElement('input');
    const label={master:'Master',music:'Music',effects:'Effects',ambience:'Ambience',voice:'Voice',ui:'Interface',
      space:'Acoustics'}[bus];
    input.type='range'; input.min='0'; input.max='100'; input.value=String(engine.mix[bus]*100);
    input.addEventListener('input',()=>engine.set(bus,Number(input.value)/100));
    row.append(label,input); details.append(row);
  }
  for (const [key,label] of [['hrtf','Headphone 3D sound'],['muted','Mute all sound'],['gentle','Reduced sound intensity']]) {
    if (!FLAG_KEYS.includes(key)) continue;
    const row=document.createElement('label'),input=document.createElement('input');
    input.type='checkbox'; input.checked=engine.mix[key]; input.addEventListener('change',()=>engine.set(key,input.checked));
    row.append(label,input); details.append(row);
  }
  host.prepend(details); return details;
}

export class GameSound {
  constructor(game,engine,world,authority=null) {
    this.authority=authority;
    this.score=new AdaptiveScore(engine);
    this.game=game; this.engine=engine; this.world=(world||'zeknova').replace(/^zeknova-/,'');
    this.controller=new AbortController(); this.restore=[]; this.buildings=new WeakMap(); this.enemies=new WeakMap();
    this.rockets=new Map(); this.falling=new Set(); this.contacts={}; this.cooldowns=new Map(); this.lastRound=-Infinity;
  }

  play(key,options) { return this.engine.play(key,options); }
  snapshot() { return this.engine.snapshot(); }

  once(key,ms,options,channel=key) {
    const now=performance.now();
    if ((this.cooldowns.get(channel)??0)>now) return;
    this.cooldowns.set(channel,now+ms);
    this.play(key,options);
  }

  wrap(owner,key,around) {
    const original=owner?.[key];
    if(typeof original!=='function') return;
    const self=this;
    function wrapped(...args) {
      if(self.disposed) return original.apply(this,args);
      return around(original.bind(this),args);
    }
    owner[key]=wrapped;
    this.restore.push(()=>{if(owner[key]===wrapped)owner[key]=original;});
  }

  install() {
    const g=this.game;
    g.sound=this;
    if(g.multiplayerRoom && !this.authority){
      this.room=new RoomSounds();
      this.wrap(g.multiplayerRoom,'playerSnapshot',(call,args)=>({...call(...args),sound:this.room.snapshot()}));
      this.wrap(g.multiplayerRoom,'applyPlayers',(call,args)=>{const result=call(...args);this.room.receive(args[0],g.multiplayerRoom);return result;});
    }
    this.panel=mountControls(this.engine);
    const {signal}=this.controller;
    document.addEventListener('click',event=>{
      const button=event.target.closest?.('button');
      if (button && !button.disabled && !button.closest('#viewport') && !button.matches('[data-build]'))
        this.once('ui.select',75);
    },{signal});
    document.addEventListener('visibilitychange',()=>{if(document.hidden){this.score.hush();this.engine.silence();}},{signal});
    this.wrap(g.ui,'showToast',(call,args)=>{
      const result=call(...args), title=String(args[0]);
      if (/rank up|promot/i.test(title)) this.play('ui.rank');
      else if (/mission complete|campaign complete|victory/i.test(title)) this.once('ui.complete',900,{gain:.72});
      else if (/mission crisis|mission start|mission unlocked/i.test(title)) this.once('ui.mission',500);
      else if (/unavailable|insufficient|materials required|landing zone required/i.test(title)) this.once('ui.error',450);
      else if (args[2]==='danger'||args[2]==='warning') this.once('ui.warning',4500,{gain:.56});
      else if (args[2]==='success') this.once('ui.confirm',1000,{gain:.62});
      return result;
    });
    // Automatic work uses the same reward path. Keep the officer's hands
    // free while the companion is harvesting a distant target.
    this.wrap(g,'updateMechAssist',(call,args)=>{
      this.assisting=true;
      try{return call(...args);}finally{this.assisting=false;}
    });
    this.wrap(g,'chopTree',(call,[tree])=>{
      const hp=tree?.userData.health??3,falling=tree?.userData.falling;
      const result=call(tree);
      if(!falling&&tree?.userData.health<hp){
        const final=!!tree.userData.falling,cracked=tree.userData.health===1;
        this.work('chop',tree,'wood',final,options=>{
          if(cracked)this.play('impact.wood',{...options,gain:.46});
          if(final){
            this.falling.add(tree);
            this.play('resource.split',options);this.play('resource.fall',options);
            this.play('resource.collect',{gain:.75});
          }
        });
      }
      return result;
    });
    this.wrap(g,'mineRock',(call,[rock])=>{
      const before=g.lastMineAt,visible=rock?.visible;
      const result=call(rock);
      if(visible&&g.lastMineAt!==before){
        const final=!rock.visible;
        const stony=rock.userData.rockTier==='small'||/stone/i.test(rock.userData.rockKind??'');
        this.work('mine',rock,stony?'stone':'ore',final,options=>{
          if(final){this.play('resource.fragments',options);this.play('resource.collect');}
          else this.play('impact.stone',{...options,gain:.34});
        });
      }
      return result;
    });
    for (const [method,count] of [['collectResource',()=>g.missionStats.resourcesCollected],['collectPowerUp',()=>g.collectedPowerUpIds.size]]) {
      this.wrap(g,method,(call,args)=>{const before=count(),result=call(...args);if(count()>before)this.play('resource.collect',{point:args[0]?.position});return result;});
    }
    this.wrap(g.buildings,'place',(call,args)=>{
      const result=call(...args);
      this.play(result?'build.complete':'build.invalid',result?{point:result}:undefined);
      return result;
    });
    this.wrap(g,'selectBuild',(call,args)=>{const old=g.buildings.selectedType,result=call(...args);
      if(g.buildings.selectedType && g.buildings.selectedType!==old)this.play('build.preview'); return result;});
    this.wrap(g,'attack',(call,args)=>{
      const w=g.weaponState,ammo=w?.ammo?.[w.equipped];
      const count=w?.equipped==='thunderclaw' && w.thunderMode==='rocket'?ammo?.rockets:ammo?.mag;
      const before=g.lastShotAt;
      const result=call(...args);
      if(count===0 && g.lastShotAt===before && !g.paused && g.mode==='explore')this.once('weapon.empty',300);
      return result;
    });
    this.wrap(g,'reloadWeapon',(call,args)=>{const before=g.weaponReloadUntil,result=call(...args);
      if(g.weaponReloadUntil>performance.now()&&g.weaponReloadUntil!==before){
        this.play('weapon.reload');
        this.loadingWeapon={id:g.weaponState?.equipped,until:g.weaponReloadUntil};
      }
      return result;});
    this.wrap(g,'spawnWeaponExplosion',(call,args)=>{const result=call(...args);this.play('weapon.explosion',{point:args[0]});return result;});
    this.wrap(g,'craftWeaponAmmo',(call,args)=>{
      const ammo=g.weaponState?.ammo?.[g.weaponState.equipped];
      const before=ammo&&(ammo.reserve??0)+(ammo.rockets??0),result=call(...args);
      if(ammo && (ammo.reserve??0)+(ammo.rockets??0)>before)this.play('resource.transfer');
      return result;
    });
    this.wrap(g,'launchThunderclawRocket',(call,args)=>{
      this.launchOrigin=args[0];
      try { return call(...args); } finally { this.launchOrigin=null; }
    });
    this.wrap(g,'acquirePlayerProjectile',(call,args)=>{
      const mesh=call(...args);
      if(this.launchOrigin && args[0]==='missile' && mesh){
        const slot='missile-'+mesh.uuid;
        this.rockets.set(mesh,slot);
        this.play('weapon.flight',{slot,point:this.launchOrigin,loop:true});
      }
      return mesh;
    });
    this.wrap(g,'releasePlayerProjectile',(call,args)=>{
      const mesh=args[0],slot=this.rockets.get(mesh);
      if(slot){this.engine.stop(slot,.04);this.rockets.delete(mesh);}
      return call(...args);
    });
    this.wrap(g,'fireEnemyProjectile',(call,args)=>{const before=g.enemyProjectiles.length,result=call(...args);
      if(g.enemyProjectiles.length>before)this.actorSound(args[0],'attack');return result;});
    const m=g.bossManager;
    this.wrap(m?.pool,'acquire',(call,args)=>{
      const result=call(...args);
      if(result && m.active)this.once('boss.'+m.config.id+'.strike',260,{point:m.boss?.position},'guardian-volley');
      return result;
    });
    this.wrap(m,'finish',(call,args)=>{
      const active=m.active,id=m.config?.id,point=m.boss?.position,result=call(...args);
      if(active && !m.active && id){
        this.score.victory(id);
        this.lastCombatAt=-Infinity;
        this.play('boss.'+id+'.defeat',{point});
        this.once('ui.complete',900,{gain:.72});
      }
      return result;
    });
    this.wrap(m,'startEncounter',(call,args)=>{
      const started=call(...args);
      if(started && m.active){
        const base='boss.'+m.config.id+'.';
        this.score.prepare(m.config.id);
        this.play('foley.reveal',{slot:'reveal'});
        this.engine.preload(['1','strike','2','3','defeat'].map(suffix=>base+suffix));
        this.once('ui.mission',500);
      }
      return started;
    });
    this.wrap(m,'schedulePattern',(call,args)=>{
      if(m.active)this.guardianCue();
      return call(...args);
    });
    this.wrap(g,'dispose',(call,args)=>{this.dispose();return call(...args);});
    this.bindMusic();
    const first=Object.values(BOSS_CONFIGS).find(b=>!g.missionStats?.bossDefeats?.[b.missionId]);
    const guardians=Object.keys(BOSS_CONFIGS);
    if(first){guardians.splice(guardians.indexOf(first.id),1);guardians.unshift(first.id);}
    this.engine.preload(['resource.stone','resource.ore','resource.wood','resource.fall','resource.ground',
      'resource.split','resource.fragments',...guardians.map(id=>'boss.'+id+'.1')]);
    this.timer=setInterval(()=>this.tick(),100);
    return this;
  }

  work(kind,object,material,final,after){
    const point=object.position.clone(),field=this.game.officerPresentation?.field;
    const play=()=>{
      if(this.disposed||this.game.paused||document.hidden)return;
      const options={point,clip:this.clipTo(point)};
      this.play('resource.'+material,{...options,pitch:final?.89:1});
      after(options);
    };
    if(!this.assisting)this.play(kind==='chop'?'resource.swing':'foley.survey',{gain:kind==='chop'?.58:1});
    if(field)field.begin(kind,object,material,final,!!this.assisting,play);
    else play();
  }

  bindMusic() {
    if(this.engine.context)this.score.bind(globalThis.ZekNovaMusic?.director?.elements);
  }

  scout(kind,point) {
    if(this.game.paused||this.game.player.health<=0)return;
    this.once('scout.'+kind,kind==='assist'?2600:950,{point,clip:this.clipTo(point),slot:'scout'});
  }

  traversal(id) {
    if(this.game.paused)return;
    this.once('ability.'+id,120,{slot:'ability.'+id});
  }

  outdoors(p,region,now) {
    if(this.interior){
      this.weather=null;
      this.engine.stop('weather',.48);
      this.engine.stop('wildlife',.4);
      return;
    }
    const {terrain,planetArt}=this.game;
    // Anchor gusts to the ground. A passing officer can walk through them.
    const old=this.weather, changed=old?.region!==region;
    if(changed||Math.hypot(old.x-p.x,old.z-p.z)>17){
      this.weather={region,x:p.x+6,y:p.y+3,z:p.z-4};
      this.engine.stop('weather',.55);
    }
    const point=this.weather;
    const rain=region==='highlands'||region==='wetlands';
    const strength=planetArt?.strength??.45;
    const gain=rain?Math.max(0,(strength-.33)*1.65):.29+.76*strength;
    this.play('climate.'+region,{slot:'weather',point,clip:this.clipTo(point),loop:true,gain});
    this.engine.level('weather',gain,.52);
    if(changed){
      this.engine.stop('wildlife',.32);
      this.nextCall=now+850+Math.random()*1700;
    }
    if(now<this.nextCall || this.game.bossManager?.active)return;
    this.nextCall=now+5800+Math.random()*8100;
    const angle=Math.random()*Math.PI*2,d=7+Math.random()*12;
    const x=p.x+Math.sin(angle)*d;
    let z=p.z+Math.cos(angle)*d;
    const river=terrain.riverCenterAt?.(x);
    if(region==='wetlands'&&Math.abs(river-p.z)<20)z=river;
    const altitude={forest:5,highlands:9,wetlands:.25,desert:.18,arctic:1}[region];
    const perch={x,y:(terrain.heightAt?.(x,z)??p.y)+altitude,z};
    this.play('wild.'+region,{slot:'wildlife',point:perch,clip:this.clipTo(perch),gain:1-.52*strength});
  }

  guardianCue() {
    const m=this.game.bossManager;
    if(!m?.active)return;
    const phase=m.config.phases.findIndex(p=>p.id===m.phase?.id)+1;
    this.once('boss.'+m.config.id+'.'+Math.max(1,phase),420,{point:m.boss?.position});
  }

  /**
   * How much of the line from the listener's head to a point survives the
   * interior geometry: 1 is clear, 0 fully blocked. ZGE-28 asked this question
   * only of installation loops; every world voice asks it now, so an enemy
   * calling out from the far side of a wall is muffled rather than present.
   */
  clipTo(point) {
    const head=this.head;
    if(!head || !point) return undefined;
    return this.game.interiorCollision?.clipCamera(head,{x:point.x,y:(point.y??0)+1.4,z:point.z})??1;
  }

  actorSound(actor,cue) {
    const role=actor?.userData?.enemyType;
    if(roles.has(role)) this.play('enemy.'+role+'.'+cue,{point:actor.position,clip:this.clipTo(actor.position)});
  }

  fired(style) {
    this.lastCombatAt=performance.now();
    if(style==='minigun') {
      if(performance.now()-this.lastRound>220) this.play('weapon.spinup');
      this.play('weapon.rotor',{slot:'rotor',loop:true});
      this.lastRound=performance.now();
    }
    const rank=this.game.user?.officerClass;
    const ranked=rank==='captain'||rank==='lieutenant';
    const key='weapon.'+(ranked && style!=='rocket'?rank+'.':'')+style;
    this.play(key);this.room?.record(key);
    this.once('foley.tail',180,{gain:style==='minigun'?.38:.74,pitch:style==='pulse'?1.26:.88});
  }

  movement(action,previous,speed) {
    if(action===previous)return;
    const key={ascent:'move.takeoff',fall:'move.fall',land:'move.land',dodge:'move.dodge',respawn:'suit.respawn',equip:'weapon.equip'}[action];
    if(key)this.room?.record(key);
    if(key)this.once(key,170,{gain:action==='land'?Math.min(1.4,.65+Math.abs(speed)*.06):1});
  }

  feet(feet,moving,sprint,grounded) {
    if(!feet?.length || !grounded) {this.contacts.Left=this.contacts.Right=undefined;return;}
    for (const foot of feet) {
      const previous=this.contacts[foot.side];
      if(!foot.planted)continue;
      this.contacts[foot.side]=foot.contact;
      if(moving && previous!==foot.contact) {
        this.footstep(sprint,this.surface,foot);
      }
    }
  }

  footstep(sprint,surface=this.surface??'dirt',foot) {
    const key='step.'+surface;
    if((this.cooldowns.get('foot')??0)>performance.now())return;
    this.room?.record(key);
    if(sprint)this.once('foley.gear',250,{gain:.76});
    const at=foot?.target;
    const point=at?{x:at[0],y:at[1]-.08,z:at[2]}:undefined;
    this.game.officerPresentation?.field?.step(point,surface,sprint);
    const pitch=(sprint ? .93 : 1)*(foot?.side==='Left' ? .974 : 1.022);
    this.once(key,sprint?110:170,{point,gain:sprint?1.17:.81,pitch},'foot');
  }

  impact(event) {
    const r=event.combatResult;
    if(!event.confirmed || (r && (!r.connected || !r.damageApplied)))return;
    this.lastCombatAt=performance.now();
    if(event.target==='player') {
      const point=r?.sourcePoint;
      if(event.damage>=20)this.once('foley.fracture',540);
      this.once(event.killed?'suit.death':event.damage>=20?'suit.heavy':'suit.light',event.killed?0:350,
        {pitch:({captain:.82,lieutenant:1.08}[this.game.user?.officerClass]??1)},event.killed?'death':'pain');
      if(point)this.play('impact.armor',{point,gain:.6});
      return;
    }
    this.once('weapon.confirm',90);
    const target=this.game.enemies?.find(e=>e.userData.entityId===r?.targetId)|| (event.boss?this.game.bossManager?.boss:null);
    const mechanical=r?.enemyRole==='juggernaut'||/sentinel_prime|max_orphanage|colossus/.test(target?.userData.bossId??'');
    this.play('impact.'+(event.defenseMitigated?'shield':mechanical?'armor':'flesh'),{point:r?.impactPoint});
    if(event.combatResult?.bossStaggered)this.play('impact.metal',{point:r.impactPoint});
    if(!event.boss && roles.has(r?.enemyRole))this.play('enemy.'+r.enemyRole+'.'+(event.killed?'death':'hurt'),{point:r.impactPoint});
  }

  tick() {
    if(this.disposed)return;
    this.bindMusic();
    const g=this.game,p=g.player?.group?.position;
    if(!p || g.disposed || document.hidden || g.paused) {
      if(!this.quiet){this.score.hush();this.engine.silence();}
      this.loadingWeapon=null;
      this.room?.reset(); this.quiet=true; this.lastRound=-Infinity; return;
    }
    this.quiet=false;
    this.room?.update(g.multiplayerRoom,(key,options)=>this.play(key,options));
    this.engine.listener(p,g.camera);
    for(const [mesh,slot] of this.rockets)this.engine.place(this.engine.slots.get(slot)?.voice,mesh.position);
    if(this.lastRound!==-Infinity && performance.now()-this.lastRound>220) {
      this.engine.stop('rotor');this.play('weapon.spindown');this.lastRound=-Infinity;
    }
    for(const tree of this.falling) if(!tree.visible || !tree.userData.falling) {
      if(!tree.visible)this.play('resource.ground',{point:tree.position});
      this.falling.delete(tree);
    }
    const authority=this.authority;
    const health=authority?authority.client.predicted.hp:g.player.health;
    const maxHealth=Math.max(1,Number(g.player?.maxHealth)||100);
    const now=performance.now();
    this.score.tick(g,(health??maxHealth)/maxHealth,this.lastCombatAt??-Infinity,now);
    if(this.loadingWeapon){
      if(g.weaponState?.equipped!==this.loadingWeapon.id||health<=0)this.loadingWeapon=null;
      else if(now>=this.loadingWeapon.until){
        this.play('foley.lock');
        this.loadingWeapon=null;
      }else if(!g.weaponReloadUntil)this.loadingWeapon=null;
    }
    const special=specialCue(this.specialGauge,g.specialAttackGauge,
      {paused:g.paused,mode:g.mode,officerClass:g.user?.officerClass});
    this.specialGauge=Number(g.specialAttackGauge);
    if(special)this.play(special);
    // The dramatic half of the mix. Scene geometry is only re-read on the
    // throttled pass below, but health and combat change fast enough that the
    // engine has to see them on every tick.
    this.engine.observe({region:this.region??null,interior:this.interior===true,
      health:Math.max(0,Math.min(1,health/maxHealth)),
      combat:Boolean(g.bossManager?.active)||now-(this.lastCombatAt??-Infinity)<4200});
    if(health>0 && health<=26) {
      this.once('suit.heart',1300,{gain:.45}); this.once('suit.breath',2600,{gain:.36});
    }
    if(now<(this.nextScene??0))return;
    this.nextScene=now+330;
    if(authority){
      this.region=authority.choir?'forest':null;
      this.interior=!authority.choir;
      this.play(authority.choir?'env.forest':'env.interior',{slot:'air',loop:true});
      return;
    }
    const region=biomeAt(p.x).id;
    const head={x:p.x,y:p.y+1.3,z:p.z};
    const interior=(g.interiorCollision?.clipCamera(head,{...head,y:head.y+4})??1)<.99;
    this.head=head; this.region=region; this.interior=interior;
    this.outdoors(p,region,now);
    const wet=g.terrain.isWaterAt(p.x,p.z,.15);
    const crossing=wet && g.buildings?.waterTraversalModeAt?.(p.x,p.z,g.waterTraversalUnlocked);
    this.surface=interior?'floor':crossing==='bridge'?'metal':wet?'water':g.planetArt?.ready && roadDistance(p.x,p.z,g.terrain)<1.20?'dirt':surfaces[region];
    const moving=Math.hypot(g.player.velocity?.x??0,g.player.velocity?.z??0)>.35;
    if(wet && moving && crossing && crossing!=='bridge' && !g.player.isFlying?.())this.play('move.wake',{slot:'wake',loop:true});
    else this.engine.stop('wake');
    if(moving && g.player.machine?.visible)this.once('support.'+g.user.officerClass,2500,{point:p,gain:.42},'support');
    for(const resident of g.residentNPCs??[]){
      const q=resident.position;
      if(!resident.visible||Math.hypot(q.x-p.x,q.z-p.z)>12)continue;
      let old=this.enemies.get(resident);
      if(!old){this.enemies.set(resident,{x:q.x,z:q.z,d:0});continue;}
      const travel=Math.hypot(q.x-old.x,q.z-old.z);
      old.d+=travel<3?travel:0;old.x=q.x;old.z=q.z;
      if(old.d>1.9){old.d=0;this.play('resident.'+(resident.userData.residentKind==='traveler'?'traveler':'villager'),{point:q,clip:this.clipTo(q)});}
    }
    this.play('env.'+(interior?'interior':region),{loop:true,slot:'air'});
    if(!interior && this.world!=='zeknova')this.play('env.'+this.world,{loop:true,slot:'world',gain:.54});
    else this.engine.stop('world');
    let nearest,dist=Infinity;
    for(const record of g.buildings?.records??[]) {
      const hp=record.health??1000,old=this.buildings.get(record);
      if(old!==undefined&&hp<old){
        this.play(hp>0?'build.damage':'build.destroy',{point:record,clip:this.clipTo(record)});
        if(hp===0)this.play('impact.structure',{point:record,gain:.5});
      }
      if(old!==undefined&&hp>old)this.play('build.repair',{point:record});
      this.buildings.set(record,hp);
      const d=Math.hypot(record.x-p.x,record.z-p.z);
      if(hp>0 && (g.buildings.utilityOperational?.get(record.id)??true) && !(record.sabotagedUntil>now) && d<dist && d<24){nearest=record;dist=d;}
    }
    if(nearest)this.play('plant.'+nearest.type,{loop:true,slot:'machine',point:nearest,clip:this.clipTo(nearest)});
    else this.engine.stop('machine');
    const guardian=g.bossManager;
    if(guardian?.active && guardian.boss){
      const actor=guardian.boss,a=actor.position;
      let last=this.enemies.get(actor);
      if(!last){last={x:a.x,z:a.z,d:0};this.enemies.set(actor,last);}
      const distance=Math.hypot(last.x-a.x,last.z-a.z);
      last.d+=distance<5?distance:0;last.x=a.x;last.z=a.z;
      if(last.d>2.6){last.d=0;this.play('boss.'+guardian.config.id+'.move',{point:a,clip:this.clipTo(a)});}
    }
    for(const actor of g.enemies??[]) {
      const u=actor.userData,role=u.enemyType,a=actor.position;
      if(!roles.has(role)||u.isMissionBoss||u.health<=0||Math.hypot(a.x-p.x,a.z-p.z)>26)continue;
      let old=this.enemies.get(actor);
      if(!old){old={x:a.x,z:a.z,d:0,next:now+3000+Math.random()*5000,hostile:false};this.enemies.set(actor,old);}
      const d=Math.hypot(old.x-a.x,old.z-a.z);
      old.d+=d<5?d:0; old.x=a.x;old.z=a.z;
      if(role==='burrower' && old.roleState!==u.roleState){
        if(u.roleState==='warning')this.actorSound(actor,'alert');
        if(u.roleState==='emerged')this.actorSound(actor,'attack');
      }
      if(role==='skyray' && old.roleState!==u.roleState && u.roleState==='strafe')this.actorSound(actor,'alert');
      old.roleState=u.roleState;
      if(u.juggernautState!==old.stance){
        if(['telegraph','brace','slam'].includes(u.juggernautState))this.actorSound(actor,'alert');
        if(u.juggernautState==='charge')this.actorSound(actor,'attack');
        old.stance=u.juggernautState;
      }
      if(u.hostile&&!old.hostile)this.actorSound(actor,'alert');
      old.hostile=u.hostile;
      if(old.d>3 && role!=='skyray'){this.actorSound(actor,'stride');old.d=0;}
      if(now>=old.next){this.actorSound(actor,'idle');old.next=now+6800+Math.random()*7500;}
    }
  }

  dispose() {
    if(this.disposed)return;this.disposed=true;clearInterval(this.timer);this.controller.abort();
    for(const restore of this.restore.reverse())restore();
    this.room?.reset();
    this.restore.length=0;this.rockets.clear();this.falling.clear();this.cooldowns.clear();this.panel?.remove();
    this.score.dispose();
    this.head=null;this.region=null;this.interior=false;
    if(this.game.sound===this)delete this.game.sound;
    this.engine.dispose();
  }
}
