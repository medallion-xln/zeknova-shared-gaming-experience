import { guardianTactics, startStep, sampleStep, missReason } from './GuardianTactics.js';
import { OFFICER_RADIUS } from '../OfficerScale.js';
import { counterView } from './GuardianCounterView.js';

export function installGuardianCounters(game, makeView=counterView) {
  const m=game?.bossManager;
  if(!m?.update || game.guardianCounters) return;
  const view=makeView(game);
  const update=m.update, defense=m.resolveDefense, hit=game.damageWeaponTarget;
  const dispose=game.dispose, cleanup=m.cleanup;
  let actor,phase,fight=null,nextIndex=0;

  function clear() {
    if(!fight)return;
    if(fight.won && fight.actor.userData.weakPointUntil===fight.glowUntil)
      fight.actor.userData.weakPointUntil=0;
    fight=null;
    view.hide();
  }
  const current=()=>fight && m.active && m.boss===fight.actor && m.phase===fight.phase;
  const exposed=()=>current() && fight.won && m.elapsed<fight.until;
  function open(x,z,from) {
    return Math.hypot(x-m.center.x,z-m.center.z)<m.radius-.6 &&
      Math.abs(x)<84 && Math.abs(z)<84 && !game.terrain.isObstacleAt(x,z,OFFICER_RADIUS,{from}) && !game.terrain.isWaterAt(x,z,.22);
  }
  function beginStep() {
    const p=game.player.group.position;
    const s=startStep(fight,p,m.boss.position,m.elapsed,open,
      !game.player.isFlying?.()&&!game.terrain.isWaterAt(p.x,p.z,.1));
    s.shot=game.lastShotAt;
    m.nextAttackAt=s.end+.5;
    game.sound?.guardianCue?.();
    view.begin(fight);
  }
  function begin(plan) {
    const {x,z}=game.player.group.position;
    fight={actor,phase,plan,index:0,home:{x,z}};
    m.lastPattern='signature_'+m.config.id;
    m.boss.userData.bossHqModel?.playAttack?.(m.lastPattern);
    beginStep();
  }
  function resolve(won) {
    fight.won=won;
    fight.duration=won?fight.plan.opening:1.4;
    fight.until=m.elapsed+fight.duration;
    m.nextAttackAt=fight.until;
    nextIndex=m.attackIndex+2;
    if(won){
      game.traversal?.onCounter();
      m.defenseUntil=m.elapsed;
      m.nextDefenseAt=Math.max(m.nextDefenseAt??0,fight.until+.5);
      game.sound?.play?.('ui.confirm',{gain:.65});
    }else{
      // One bounded impact per failed sequence. Native invulnerability,
      // difficulty scaling, attribution and respawn rules still apply.
      m.damagePlayer(6,m.lastPattern,'signature');
    }
    view.resolve(won,fight.duration,won?'':missReason(fight.step));
  }
  function tick() {
    if(fight.until!==undefined){
      if(m.elapsed>=fight.until){clear();return;}
      if(fight.won){
        // Refresh against simulation time so a pause cannot spend the opening.
        fight.glowUntil=performance.now()+(fight.until-m.elapsed)*1000;
        actor.userData.weakPointUntil=fight.glowUntil;
      }
      view.cooldown(fight.until-m.elapsed,fight.duration,fight.won);
      return;
    }
    const s=fight.step, p=game.player.group.position;
    if(s.kind==='guard' && game.lastShotAt!==s.shot)s.broken='Firing broke the truce';
    const height=s.kind==='jump'?p.y-game.terrain.walkHeightAt(p.x,p.z,false):0;
    const result=sampleStep(s,p,m.elapsed,height);
    view.update(s,result);
    if(!result.done)return;
    if(result.ready && fight.index+1<fight.plan.steps.length){
      fight.index++;
      beginStep();
    }else resolve(result.ready);
  }

  // Insert the signature between complete native attacks without advancing
  // the seeded attack index or erasing existing projectiles.
  m.update=function(dt) {
    if(!m.active || actor!==m.boss || phase!==m.phase){
      clear();
      actor=m.boss;
      phase=m.phase;
      nextIndex=game.combatPractice?1:0;
    }
    const build=m.active && guardianTactics[m.config?.id];
    if(build && actor && !fight && m.attackIndex>=nextIndex &&
        m.elapsed+dt>=m.nextAttackAt && m.elapsed>=m.transitionUntil &&
        game.player.health>0 && game.mode==='explore' && !game.paused){
      if(m.telegraphs.length || m.pool.active.length)m.nextAttackAt=m.elapsed+dt+.25;
      else begin(build(Math.max(0,m.config.phases.indexOf(phase))));
    }
    if(exposed()){
      // During a guard break the Guardian stays put long enough to retaliate.
      actor.userData.bossStunUntil=Math.max(actor.userData.bossStunUntil??0,performance.now()+50);
    }
    game.sentinelGrid?.guardian(m);
    const result=update.call(this,dt);
    if(!current() || game.player.health<=0)clear();
    else tick();
    return result;
  };
  m.resolveDefense=function(amount) {
    if(exposed())return amount;
    return defense.call(this,amount);
  };
  game.damageWeaponTarget=function(target,amount,...args) {
    if(!current() || target!==m.boss)return hit.call(this,target,amount,...args);
    const before=target.userData.health;
    // Apply once before native recording so local HP and shared events agree.
    const damage=exposed()?Math.min(250,amount*2):amount;
    const result=hit.call(this,target,damage,...args);
    if(current() && !fight.until && fight.step.kind==='hits' &&
       args[1]!=='companion-cannon' && target.userData.health<before)fight.step.hits++;
    return result;
  };
  m.cleanup=function(...args){clear();return cleanup.apply(this,args);};
  game.guardianCounters={get active(){return fight;},get exposed(){return Boolean(exposed());}};
  game.dispose=function(...args) {
    clear();
    view.dispose();
    m.update=update;
    m.resolveDefense=defense;
    m.cleanup=cleanup;
    game.damageWeaponTarget=hit;
    delete game.guardianCounters;
    game.dispose=dispose;
    return dispose?.apply(this,args);
  };
}
