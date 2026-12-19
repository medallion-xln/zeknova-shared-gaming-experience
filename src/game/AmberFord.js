import { buildFord } from '../world/AmberFord.js';

const messages={
  saved:'Fieldwork saved. Follow the next amber marker.',
  passed:'You stayed independent. No change to trust.',
  duplicate:'This step was already recorded.',
  committed:'Your earlier choice is already saved. Check Amber Ford.',
  order:'Complete the marked objective first.',
  distance:'Move closer to the marker and try again.',
  sync:'Waiting for your live position. Reconnect and try again.',
  expired:'The council has met. Check Amber Ford for the result and next opportunity.',
  catchup:'The world is catching up. Try again shortly.',
};

export function installAmberFord(game,submit){
  const prompt=document.createElement('button');
  prompt.className='zk-ford-guide';prompt.type='button';prompt.hidden=true;
  document.getElementById('game-shell').append(prompt);
  let state,field,guide,chosen,frame,pending=false,last=0,muted=false;
  const tell=message=>game.ui?.showToast?.('SCOUT · Amber Ford',message,'info');
  function update(f,action){
    const prior=state?.active;
    state=f;
    const a=f.active;
    if(prior?.id!==a?.id){chosen=null;muted=false;}
    if(a?.mine)chosen=a.mine.route;
    const step=a?.mine?.step??0;
    const target=a?.eligible && !muted && f.routes[chosen]?.[step];
    if(!target||guide?.step!==step||guide?.route!==chosen)prompt.disabled=true;
    guide=target?{x:target[0],z:target[1],label:target[2],step,route:chosen}:null;
    game.amberMarker=a?{kind:'ford',position:guide??{x:-54,z:-17},label:'Amber Ford · '+(guide?.label??'Council dispute')}:null;
    game.amberFord=f;
    if(action){
      pending=false;
      const complete={forest:'Grove restored. Mossreach will carry your support into the vote.',
        desert:'Water delivered. Sunvault will carry your support into the vote.',
        share:'Sluice reconnected. Both councils will review your proposal.'};
      tell(action==='completed'?complete[chosen]:messages[action]);
    }else if(prior&&!a)tell('Council complete. Read the result in Civilizations → Amber Ford.');
    else if(prior&&a?.id!==prior.id&&a?.extension&&a.eligible)tell('Unfinished work carried forward one council. Check the new deadline.');
  }
  async function send(route,step){
    if(pending||!state?.active)return;
    const cmd={id:state.active.id,route,step,clientId:game.multiplayerRoom?.clientId??''};
    pending=true;
    try{
      if(route!=='pass')await game.multiplayerRoom?.sync?.();
      submit(cmd);
    }catch{failed();}
  }
  function choose(route){
    if(route==='hide'){muted=true;update(state);document.getElementById('resume-button')?.click();return;}
    if(route==='pass'){send(route,0);return;}
    if(!state?.active||pending)return;
    chosen=route;muted=false;
    update(state);
    document.getElementById('resume-button')?.click();
    tell('Follow the amber diamonds. Press H at the marker. Use the map to reopen the briefing.');
  }
  function act(){
    if(!guide||pending||prompt.disabled||game.paused||game.bossManager?.active||prompt.hidden)return;
    const p=game.player.group.position;
    if(Math.hypot(guide.x-p.x,guide.z-p.z)>5)return;
    send(guide.route,guide.step);
  }
  function key(e){
    if(e.code!=='KeyH'||e.repeat||e.ctrlKey||e.metaKey||e.altKey||e.target?.closest?.('input, textarea, [contenteditable]'))return;
    if(!prompt.hidden){e.preventDefault();act();}
  }
  prompt.onclick=act;
  window.addEventListener('keydown',key);
  function move(now){
    frame=requestAnimationFrame(move);
    if(now-last<50)return;
    last=now;
    const p=game.player?.group?.position;
    const blocked=!p||game.paused||game.bossManager?.active||game.openingExperience?.isProtected()||game.mode!=='explore';
    prompt.hidden=blocked||!guide;
    if(!p||!state)return;
    if(!field && (state.active||Object.values(state.works).some(Boolean)))field=buildFord(game);
    const waiting=field?.show(state,blocked?null:guide,p,now);
    if(prompt.hidden)return;
    const d=Math.hypot(guide.x-p.x,guide.z-p.z);
    prompt.disabled=pending||d>5||waiting;
    const label='AMBER FORD   /   '+guide.label+'  ·  '+(pending?'Saving…':waiting&&d<=5?'Waiting for cart…':d<=5?'H  ·  ACT':Math.ceil(d)+' m');
    if(prompt.textContent!==label)prompt.textContent=label;
  }
  frame=requestAnimationFrame(move);
  function failed(){pending=false;tell('Confirmation unavailable. Reconnect to check progress before retrying.');}
  return {choose,update,failed,dispose(){
    cancelAnimationFrame(frame);prompt.remove();field?.dispose();
    window.removeEventListener('keydown',key);
    delete game.amberMarker;delete game.amberFord;
  }};
}
