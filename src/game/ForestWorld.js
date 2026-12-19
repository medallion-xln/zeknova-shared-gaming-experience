import { installAmberFord } from './AmberFord.js';
import { civilizations } from '../world/Civilizations.js';
import { mountForestReport } from '../ui/ForestReport.js';

// Both SCOUT and the officer can finish a tree, including during startup.
// Attribute only the explicit collect command. The existing room event and
// shared tension still apply to all other harvests.
export function attributeOfficerHarvest(game){
  const collect=game.harvestNearest;
  if(typeof collect!=='function')return ()=>{};
  function harvest(...args){
    const room=this.multiplayerRoom,send=room?.queueRelationEvent;
    if(!send)return collect.apply(this,args);
    const own=Object.hasOwn(room,'queueRelationEvent');
    room.queueRelationEvent=function(event){
      if(event?.reason==='A sacred ZekNovan tree was felled'){
        return send.call(this,{...event,reason:'Officer harvested timber'});
      }
      return send.call(this,event);
    };
    try{return collect.apply(this,args);}
    finally{
      if(own)room.queueRelationEvent=send;
      else delete room.queueRelationEvent;
    }
  }
  game.harvestNearest=harvest;
  return ()=>{if(game.harvestNearest===harvest)game.harvestNearest=collect;};
}

// Clients can request a report. Only the server determines time and progression.
export function installForestWorld(game,user){
  let queued;
  const ford=installAmberFord(game,command=>{
    if(closed)return;
    queued=command;
    refresh();
  });
  const report=mountForestReport(ford.choose);
  const detachHarvest=attributeOfficerHarvest(game);
  const identity={campaignId:game.campaignId,officerId:String(user.id),campaignTeam:user.teamCode};
  let timer,request,closed=false,last,seen,notice,refreshPending=false;
  const controller=new AbortController();
  const options={signal:controller.signal};
  function dispose(){
    if(closed)return;
    closed=true;
    clearTimeout(timer);clearTimeout(notice);
    controller.abort();request?.abort();
    detachHarvest();
    ford.dispose();
    report.dispose();
    delete game.forestWorld;
    delete game.civilizations;
    delete game.diplomacy;
    delete game.worldStrategy;
    if(game.dispose===wrappedDispose)game.dispose=original;
  }
  const original=game.dispose;
  const wrappedDispose=function(...args){
    dispose();
    return original?.apply(this,args);
  };
  game.dispose=wrappedDispose;
  function announce(regions){
    if(closed||game.disposed)return;
    if(document.hidden||game.paused||game.bossManager?.active||game.openingExperience?.isProtected()||
       document.getElementById('zeknova-startup-cover')){
      notice=setTimeout(()=>announce(regions),3000);return;
    }
    const residents=Object.values(regions).reduce((sum,region)=>sum+region.population,0);
    const crisis=game.amberFord;
    const note=crisis?.active?'Water dispute at Amber Ford. Open Pause → Civilizations → Amber Ford.':
      crisis?.last?'The ford council has ruled. Open Civilizations → Amber Ford for the result.':
      residents+' residents across five settlements. Open Pause → Civilizations for my report.';
    game.ui?.showToast?.('SCOUT · Planetary update',note,'info');
  }
  async function refresh(){
    if(closed||game.disposed)return;
    if(request){refreshPending=true;return;}
    refreshPending=false;
    clearTimeout(timer);
    if(document.hidden)return;
    const command=queued;queued=null;
    let delay=30000;
    request=new AbortController();
    const timeout=setTimeout(()=>request.abort(),8000);
    try{
      const result=await fetch('./api/forest.php',{method:'POST',cache:'no-store',credentials:'same-origin',
        headers:{'Content-Type':'application/json'},body:JSON.stringify(command?{...identity,ford:command}:identity),signal:request.signal});
      if([401,403,409].includes(result.status)){
        closed=true;
        clearTimeout(notice);
        delete game.forestWorld;
        delete game.civilizations;
        delete game.diplomacy;
        delete game.worldStrategy;
        ford.dispose();
        report.offline('Session changed. Reload your campaign for a current report.');
        return;
      }
      if(!result.ok)throw Error('Report unavailable');
      const data=await result.json(),s=data.forest;
      if(closed||game.disposed)return;
      if(s?.version!==1||s.campaignId!==identity.campaignId||game.campaignId!==s.campaignId||
         !Number.isSafeInteger(s.tick)||s.tick<last?.forest.tick)throw Error('Invalid campaign clock');
      const regions={...data.regions,forest:s};
      if(Object.keys(civilizations).some(id=>regions[id]?.tick!==s.tick))throw Error('Missing settlement');
      if(data.diplomacy?.tick!==s.tick||data.strategy?.tick!==s.tick)throw Error('Council clock mismatch');
      const caughtUp=data.nextTickAt>data.serverTime;
      if(caughtUp){
        const previous=last??(data.previous && {...data.previous.regions,forest:data.previous});
        if(previous && s.tick>previous.forest.tick && (!last||s.tick-last.forest.tick>=2)){
          seen={previous,arrival:regions,council:data.previous?.council,arrivalCouncil:data.diplomacy};
          clearTimeout(notice);
          notice=setTimeout(()=>announce(regions),4000);
        }
        if(data.ford.active && !game.amberFord?.active){
          clearTimeout(notice);
          notice=setTimeout(()=>announce(regions),3000);
        }
        last=regions;
      }
      game.forestWorld=s;
      game.civilizations=regions;
      game.diplomacy=data.diplomacy;
      game.worldStrategy=data.strategy;
      ford.update(data.ford,data.action);
      report.paint(regions,data,seen);
      delay=caughtUp?Math.min(data.ford.active?15000:60000,(data.nextTickAt-data.serverTime)*1000+500):2000;
    }catch{
      if(!closed&&command)ford.failed();
      if(!closed)report.offline(last?'Showing the last received report. Reconnecting…':'Unable to reach the settlements. Retrying…');
    }finally{
      clearTimeout(timeout);
      request=null;
      if(!closed)timer=setTimeout(refresh,refreshPending?0:delay);
    }
  }
  // Save completion can race an earlier tab refresh. Fetch once more when
  // the current request completes, including when the report is already open.
  document.addEventListener('visibilitychange',refresh,options);
  window.addEventListener('online',refresh,options);
  window.addEventListener('zeknova:hud-tab',e=>{if(e.detail.id==='forest')refresh();},options);
  refresh();
  return { dispose };
}
