import { biomeAt } from '../world/Biomes.js';
import { isScriptedConfrontationActor } from './GameMode.js';
import { PRIME_R1_MANIFEST_SHA256 } from '../world/PrimeR1Authority.js';
import { learnHabits, patrolApproach, planRegion, readGuardianOrder, regionalMemory, responseRole } from '../world/SentinelGridPolicy.js';
import { mountGridPanel } from '../ui/SentinelGridPanel.js';

const grants=new WeakSet();
const scope='zeknova-world-v1';
const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
const point=p=>({x:p.x,z:p.z});

function ceasefire(game){
  const truce=globalThis.ZekNovaRelationsPanel?.ceasefire;
  return !!truce && performance.now()<truce.endsAt && (game.lastShotAt||0)<=truce.startedAt+50;
}

function ordinaryPatrol(actor){
  const u=actor.userData;
  return u?.hostile && u.health>0 && !u.worldJuggernautSlot && !u.commissioningId &&
    !u.authoredPatrol && !isScriptedConfrontationActor(actor);
}

export async function requestGridSession(user,campaignId){
  const response=await fetch('./api/sentinel-grid.php',{
    credentials:'same-origin',cache:'no-store',signal:AbortSignal.timeout(3000),
  });
  if(!response.ok)return null;
  const grant=await response.json();
  if(grant.tier!=='R1_LIMITED'||grant.scope!==scope||grant.officerId!==String(user.id)||
    grant.teamCode!==user.teamCode||!campaignId||grant.campaignId!==campaignId||
    grant.manifestHash!==PRIME_R1_MANIFEST_SHA256||!/^[a-f0-9]{32}$/.test(grant.sessionId))return null;
  grants.add(grant);
  return Object.freeze(grant);
}

function sameOfficer(game,grant){
  return grant.officerId===String(game.user?.id)&&grant.teamCode===game.user?.teamCode &&
    (game.campaignId==null||game.campaignId===grant.campaignId);
}

function sample(game,quantum,recovering){
  const p=game.player.group.position, stats=game.missionStats;
  const residents=(game.residentNPCs??[]).filter(n=>n.visible && n.userData?.residentId!=null);
  const threats=(game.enemies??[]).filter(e=>e.userData?.hostile && e.userData.health>0 && e.visible);
  const buildings=(game.buildings?.records??[]).filter(b=>b.health>0||b.health==null);
  return {
    ...point(p),region:biomeAt(p.x).id,shot:Number(game.lastShotAt)||0,observedAt:performance.now(),
    harvest:(stats?.treesChopped??0)+(stats?.resourcesCollected??0)+
      (game.minedRockIds?.size??Object.keys(stats?.rockMinedAt??{}).length),
    built:buildings.length, civilian:game.gameMode==='civilian',
    hostile:!!game.enemySpawnProfile().hostile, training:!!game.openingExperience?.isProtected(),
    boss:!!game.bossManager?.active, recovering,
    board:{
      quantum,tension:game.diplomacyTension??50,ceasefire:ceasefire(game),
      actors:residents.map(n=>({id:String(n.userData.residentId),role:'civilian',position:point(n.position)})),
      threats:threats.map((e,i)=>({id:e.userData.entityId??String(i),position:point(e.position)})),
      infrastructure:buildings.map(b=>({id:String(b.id),type:b.type,position:point(b),
        status:b.health<(b.maxHealth??b.health)?'damaged':'operational'})),
    },
  };
}

// The native resident controller keeps ownership of navigation, separation and
// animation. Only assign dry, nearby destinations that increase threat distance.
function shelterTarget(game,resident,threats,shelter){
  const p=resident.position;
  const safety=q=>Math.min(...threats.map(t=>distance(q,t.position)));
  const current=safety(p);
  if(current>14)return null;
  const {home,roamCenter}=resident.userData;
  for(const q of [shelter,home,roamCenter]){
    if(!q||distance(p,q)>22||safety(q)<current+2)continue;
    if(game.terrain.isWaterAt(q.x,q.z,.35)||game.terrain.isObstacleAt(q.x,q.z,.35))continue;
    return p.clone().set(q.x,game.terrain.heightAt(q.x,q.z),q.z);
  }
  return null;
}

export function installSentinelGrid({game,grant,executor,commands,clock,shadow}){
  if(!clock || !commands?.installed || !shadow?.installed || !grants.has(grant) ||
     !sameOfficer(game,grant) || commands.identityIntegration!==shadow.identityIntegration)
    throw Error('Sentinel Grid needs a matching campaign and strategic runtime.');
  grants.delete(grant);
  const identity=commands.identityIntegration;
  const world=identity.worldId;
  const token=executor.authorize({manifestHash:grant.manifestHash,
    authorizationId:grant.scope, sessionId:grant.sessionId});
  const storageKey='zeknova.sentinel.v1.'+JSON.stringify([world,grant.campaignId,grant.officerId]);
  let saved;
  try{saved=JSON.parse(localStorage.getItem(storageKey));}catch{}
  const memory=regionalMemory(saved);
  const records=[],recent=[],restores=[],evacuating=new Map(),mobilized=new Set();
  const counts={decisions:0,completed:0,redirected:0,withdrawn:0,sheltered:0,adapted:0};
  let before,plan,pending,age=0,next=0,nextSave=10,grace=0,lastTip=-20,ambient=false;
  let panel,closed=false,sequence=null,stationReady=false;

  function remember(){
    try{localStorage.setItem(storageKey,JSON.stringify(memory));}catch{}
  }
  function record(message,region=plan?.region){
    records.unshift({at:Math.floor(age),region,message});
    if(records.length>10)records.pop();
  }
  function status(){
    return Object.freeze({...executor.status(),grid:structuredClone({
      ...counts,stationReady,region:plan?.region, order:plan?.order, label:plan?.label, hint:plan?.hint,
      habit:plan?.habit,planId:plan?.planId, memory, records, pending:pending?.id??null,
    })});
  }
  function restoreResidents(keep=new Set()){
    for(const [npc,entry] of evacuating){
      if(keep.has(npc))continue;
      if(npc.userData.target===entry.target)npc.userData.target=entry.previous;
      evacuating.delete(npc);
    }
  }
  function restoreOrder(){
    if(sequence && sequence.orders[sequence.phase]===sequence.next)
      sequence.orders[sequence.phase]=sequence.original;
    sequence=null;
  }
  function stop(reason='operator-stop'){
    if(!closed){
      closed=true;
      executor.killSwitch(reason);
      restoreOrder();restoreResidents();remember();
      for(const restore of restores.reverse())restore();
      restores.length=0;
      document.documentElement.dataset.zeknovaPrimeAuthority='r0';
      panel?.paint();
    }
    return status();
  }
  function fail(error){
    stop('world-fallback:'+error.message);
    console.warn('Sentinel Grid returned to scripted play.',error);
  }
  function bind(owner,key,fn){
    if(typeof owner?.[key]!=='function')throw Error('Missing game hook '+key);
    const original=owner[key], own=Object.hasOwn(owner,key);
    const wrapped=fn(original);
    owner[key]=wrapped;
    restores.push(()=>{if(owner[key]===wrapped){if(own)owner[key]=original;else delete owner[key];}});
  }

  // Each native faction must establish its own perimeter. Prime's mask is
  // intersected with the live NPC menu and rechecked by the narrow executor.
  // No crew, stockpile or target is ever borrowed from the human faction.
  function muster(o,q,faction){
    if(pending && pending.quantum<q){
      commands.advanceToQuantum(q);
      const result=commands.getCommand(pending.id);
      if(result?.status!=='completed'||result.factionId!==pending.faction)throw Error('Settlement order did not complete');
      mobilized.add(pending.faction);
      counts.completed++;
      pending=null;
      record('Settlement perimeter secured');
    }
    if(o.training||o.boss||pending||commands.activeByFaction.size)return;
    if(!faction||mobilized.has(faction))return;
    if(faction===identity.humanFactionId||!identity.settlements.some(s=>s.factionId===faction))
      throw Error('Settlement identity mismatch');
    const candidate=commands.captureCommandContext(faction,{quantum:q,readOnly:true});
    const hold=candidate.candidateSet.entries[0];
    if(!hold.legal||hold.actionKey!=='hold_settlement_perimeter')return;
    const decision=shadow.runForFaction(faction,{quantum:q,upstreamMask:[1,0,0,0,0,0],upstreamMaskSource:'campaign-perimeter'});
    if(decision.recommendation.selectedActionIndex!==0 || decision.observation.observationId!==candidate.observation.observationId ||
       decision.recommendation.factionId!==faction||decision.recommendation.worldId!==world)throw Error('Invalid settlement recommendation');
    const result=executor.execute(decision,{authorityToken:token});
    pending={id:result.executedCommand.commandId,quantum:q,faction};
    record('Settlement guards took their posts');
  }

  function protect(o){
    const keep=new Set();
    const targets=new Map(plan.shelter.map(a=>[a.actorId,a.targetId]));
    for(const npc of game.residentNPCs??[]){
      const id=String(npc.userData.residentId);
      if(!targets.has(id))continue;
      const nearest=o.board.infrastructure.find(b=>b.id===targets.get(id));
      const target=shelterTarget(game,npc,o.board.threats,nearest?.position);
      if(!target)continue;
      const old=evacuating.get(npc);
      if(!old||old.target!==npc.userData.target){
        evacuating.set(npc,{previous:npc.userData.target,target});
        npc.userData.target=target;
        counts.sheltered++;
      }
      keep.add(npc);
    }
    if([...keep].some(n=>!lastSheltered.has(n)))record('Residents are moving away from danger');
    restoreResidents(keep);
    lastSheltered=keep;
  }
  let lastSheltered=new Set();

  function decide(){
    const q=clock.currentQuantum();
    if(!Number.isSafeInteger(q)||q<commands.currentQuantum||q-commands.currentQuantum>86400)
      throw Error('Stale strategic clock');
    const o=sample(game,q,grace>0);
    if(!o.training && game.player.health>0)learnHabits(memory,o,before);
    before=o.training ? null : {x:o.x,z:o.z,region:o.region,built:o.built,shot:o.shot,harvest:o.harvest};
    const previous=plan;
    plan=planRegion(o,memory,plan);
    counts.decisions++;
    const faction=identity.nearestSettlementFaction(o);
    muster(o,q,faction);
    stationReady=mobilized.has(faction);
    if(!stationReady||o.training||o.boss||game.residentShelterActive||o.civilian||o.board.ceasefire)restoreResidents();
    else protect(o);
    if(previous?.order!==plan.order||previous?.region!==o.region){
      record(plan.label);
      if(!o.training&&!o.boss&&age-lastTip>=18 && (plan.habit||['truce','relief'].includes(plan.order))){
        game.ui?.showToast?.('Sentinel Grid · '+plan.label,plan.hint,'info');
        lastTip=age;
      }
    }
    if(age>=nextSave){remember();nextSave=age+10;}
  }

  function advance(dt){
    if(game.disposed||!sameOfficer(game,grant)||identity.worldId!==world||!commands.installed||!executor.enabled){
      stop('campaign-ended');return;
    }
    if(game.paused||document.hidden||!game.player||!Number.isFinite(dt)||dt<=0)return;
    clock.advanceCampaignTime(dt);
    age+=Math.min(.1,dt);
    grace=Math.max(0,grace-dt);
    if(game.player.health<=35)grace=8;
    if(age>=next){next=age+1;decide();}
  }
  function directed(){
    return !closed && !!plan && !game.paused && !document.hidden && (game.mode==='explore'||game.mode==='command') &&
      game.gameMode!=='civilian' && !game.openingExperience?.isProtected() && !game.bossManager?.active &&
      !game.diplomacyIncidentActive && !game.qaGameplayState && game.player?.health>0;
  }

  function guardian(manager){
    if(manager!==game.bossManager)return;
    if(sequence && (manager.attackOrders!==sequence.orders||manager.phase?.id!==sequence.phase ||
       !manager.active||manager.playerCount?.()>1))restoreOrder();
    if(closed||game.paused||document.hidden||!sameOfficer(game,grant)||game.gameMode==='civilian'||game.openingExperience?.isProtected()||
       !manager.active||manager.playerCount?.()>1||game.player.health<=35||!plan?.habit||
       manager.elapsed<manager.nextAttackAt-.5||manager.telegraphs.length||manager.pool.active.length||
       game.guardianCounters?.active||game.qaGameplayState)return;
    const key=manager.phase?.id,orders=manager.attackOrders,order=orders?.[key];
    if(sequence?.index===manager.attackIndex)return;
    const next=readGuardianOrder(order,manager.attackIndex,plan.habit);
    if(!next)return;
    orders[key]=next;
    sequence={orders,phase:key,original:sequence?.original??order,next,index:manager.attackIndex};
    counts.adapted++;
    record(plan.habit==='mobile'?'Guardian is covering your route':'Guardian is tracking your firing position');
  }

  try{
    bind(game,'processEnemySpawning',native=>function(dt,...rest){
      if(!closed)try{advance(dt);}catch(error){fail(error);}
      if(!directed())return native.call(this,dt,...rest);
      if(ceasefire(game)||grace>0){
        if(!this.openingExperience?.isProtected() && this.enemyTimer+dt>=(this.enemySpawnDelay??8)){
          if(!held)counts.withdrawn++;
          held=true;
        }
        return;
      }
      held=false;
      ambient=true;
      try{return native.call(this,dt,...rest);}finally{ambient=false;}
    });
    bind(game,'spawnEnemy',native=>function(hostile,type,...rest){
      let role;
      if(ambient && stationReady && directed() && hostile && type==null && this.firstVisibleContactSpawned &&
          plan.region===biomeAt(game.player.group.position.x).id){
        try{
          const active=this.enemies.filter(ordinaryPatrol).map(e=>e.userData.enemyType);
          role=responseRole(plan,active,recent,Object.keys(this.missionStats.bossDefeats??{}).length);
        }catch(error){fail(error);}
      }
      const actor=native.call(this,hostile,role??type,...rest);
      if(role&&actor?.userData?.enemyType===role){
        recent.push(role);if(recent.length>1)recent.shift();
        counts.redirected++;
        record('Patrol deployed a '+role[0].toUpperCase()+role.slice(1));
      }
      return actor;
    });
    let held=false;
    const hooks=Object.freeze({
      standDown(actor){
        return ceasefire(game) && ordinaryPatrol(actor) && directed();
      },
      approach(actor,goal){
        if(!stationReady||!ordinaryPatrol(actor)||!directed()||grace>0||ceasefire(game)||
           distance(goal,game.player.group.position)>1||plan.region!==biomeAt(goal.x).id)return null;
        try{
          const q=patrolApproach(plan.order,actor.position,goal,before,actor.id);
          if(!q||Math.abs(q.x)>82||Math.abs(q.z)>82||
             game.terrain.isWaterAt(q.x,q.z,.6)||game.terrain.isObstacleAt(q.x,q.z,.6))return null;
          return q;
        }catch(error){fail(error);return null;}
      },
      weather(strength){
        return closed||!plan||game.bossManager?.active||game.paused||!game.player||
          plan.region!==biomeAt(game.player.group.position.x).id ? strength :
          Math.max(0,Math.min(1,strength+plan.weather));
      },
      guardian(manager){if(!closed)try{guardian(manager);}catch(error){fail(error);}},
    });
    game.sentinelGrid=hooks;
    restores.push(()=>{if(game.sentinelGrid===hooks)delete game.sentinelGrid;});
    panel=mountGridPanel(status,stop);
    document.documentElement.dataset.zeknovaPrimeAuthority='r1-limited';
    window.addEventListener('pagehide',remember);
    restores.push(()=>window.removeEventListener('pagehide',remember));
    const utilities=grant.v3Scope==='utility-build-once-v1' ? Object.freeze({
      allowed:()=>!closed && executor.enabled && !executor.killed && !game.disposed &&
        game.campaignId===grant.campaignId && sameOfficer(game,grant) && identity.worldId===world,
      completed:order=>record('V3 built '+order.label+' at '+order.x+', '+order.z,biomeAt(order.x).id),
    }) : null;
    return Object.freeze({status,stop,utilities,dispose(){stop('disposed');panel.dispose();}});
  }catch(error){stop('installation-failed');throw error;}
}
