import { plannerId } from './UtilityPlanner.js';
import { quoteUtility, placeUtility, regionalProjects, regionalNote, availableServices } from './UtilityOrders.js';
import { UTILITY_RULES as rules } from '../construction/policy.js';

const sourceTypes = new Set(Object.values(rules.source));
const sites = new Set(['habitat','hospital','university','capitol','commerce','transit','planetary_capitol']);
const radius = Math.max(...Object.values(rules.range));

// Never serialize the game, officer or world. Keep positions relative to the
// survey point and include upstream power for the farthest reachable provider.
export function surveyUtilities(position,buildings) {
  if(!Number.isFinite(position?.x) || !Number.isFinite(position.z) || !Array.isArray(buildings)) return null;
  const records=[], nearby=[];
  for(const b of buildings) {
    if(!b || !(b.health==null || b.health>0) || !Number.isFinite(b.x) || !Number.isFinite(b.z)) continue;
    const {type}=b, x=b.x-position.x, z=b.z-position.z, distance=Math.hypot(x,z);
    if(sourceTypes.has(type) && distance<=radius*2+rules.range.power) records.push({type,x,z});
    if(sites.has(type) && distance<=radius) nearby.push({type,x,z});
  }
  const order=(a,b)=>Math.hypot(a.x,a.z)-Math.hypot(b.x,b.z) || a.x-b.x || a.z-b.z ||
    (a.type===b.type?0:a.type<b.type?-1:1);
  records.sort(order);
  nearby.sort(order);
  return {records:records.map((r,i)=>({...r,id:'s'+i})),sites:nearby};
}

export function installUtilityAdviser({game,campaign,stopped,authority}) {
  const overlay = document.getElementById('pause-overlay');
  if(!overlay) throw Error('Missing campaign overlay');
  const existing = overlay.querySelector('.zk-grid-panel');
  const panel = existing ?? document.createElement('section');
  if(!existing) {
    panel.className='zk-grid-panel';
    panel.setAttribute('aria-label','Sentinel Grid');
    panel.innerHTML='<header><h2>Sentinel Grid</h2><output>R0 · Advisory</output></header>';
    overlay.append(panel);
  }
  const card = document.createElement('article');
  card.dataset.sentinelVersion='nine-experts-v4';
  card.dataset.planner=plannerId;
  card.innerHTML='<small>Sentinel Grid · Nine experts v4 · Planner v8 · Read only</small><strong></strong><p></p>';
  const title=card.querySelector('strong'), detail=card.querySelector('p');
  const heading=card.querySelector('small');
  const build=document.createElement('button');
  build.type='button';
  build.dataset.v3Build='';
  const note=document.createElement('p');
  card.append(note,build);
  let offer=null, completed=0, lastOrder=null;
  const anchor=panel.querySelector('article') ?? panel.querySelector('header');
  anchor.after(card);
  if(!existing) {
    const resume=document.createElement('button');
    resume.textContent='Resume game';
    resume.type='button';
    resume.onclick=()=>document.getElementById('resume-button')?.click();
    panel.append(resume);
  }
  let worker, timer, timeout, request=0, last, review=null, phase='waiting', closed=false;
  function valid() {
    return !stopped() && String(game.user?.id)===campaign.officerId &&
      game.user?.teamCode===campaign.teamCode && game.campaignId===campaign.id;
  }
  function permitted() {
    return !closed && valid() && authority?.allowed()===true;
  }
  function paint() {
    const live=permitted();
    heading.textContent='Sentinel Grid · Nine experts v4 · Planner v8 · '+(live?'R1 · One build per approval':'Read only');
    offer=null;
    build.hidden=true;
    note.hidden=true;
    if(!review) {
      title.textContent=phase==='stopped'?'Utility review stopped':phase==='unavailable'?
        'Utility review unavailable':'Checking utility coverage…';
      detail.textContent=closed?'No further utility orders this session.':'Checking local service connections.';
      return;
    }
    const recommendations=review.steps.filter(s=>s.advice!=='hold').map(s=>s.label);
    title.textContent=recommendations.length ? recommendations.join(' → ') : 'All three utilities are connected';
    const count=review.reconnected;
    detail.textContent=recommendations.length ?
      'Suggested service order near your position.'+(count?' Could reconnect '+count+(count===1?' nearby facility.':' nearby facilities.'):'')+
      ' Check terrain and supplies before building.' :
      'Power, water and communications reach your position.';
    if(game.paused) {
      note.textContent=regionalNote(game,review);
      note.hidden=!note.textContent;
    }
    if(live && game.paused) {
      const {order,reason}=quoteUtility(game,review);
      if(reason) detail.textContent+=' '+reason;
      if(order) {
        offer=order;
        const cost=Object.entries(order.cost).map(([key,n])=>n+' '+key).join(' · ');
        detail.textContent=order.region+' ('+order.x+', '+order.z+') · '+cost;
        build.textContent='Build '+order.label+' & resume';
        build.hidden=false;
      }
    }
  }
  function currentSurvey(checkSites=game.paused) {
    const survey=surveyUtilities(game.player?.group?.position,game.buildings?.records);
    // Only service names cross the worker boundary. Recheck the same filter
    // after resuming for the native one-build transaction.
    if(survey) survey.projects=regionalProjects(game);
    if(survey && checkSites && permitted()) {
      const firstServices=availableServices(game,survey.projects);
      if(firstServices) survey.firstServices=firstServices;
    }
    return survey;
  }
  build.onclick=event=>{
    if(!event.isTrusted || !game.paused || !offer || document.hidden || !permitted()) return;
    const approved=offer;
    offer=null;
    build.hidden=true;
    try {
      if(last!==JSON.stringify(currentSurvey())) { refresh(); return; }
      game.togglePause();
      const placed=placeUtility(game,review,approved,()=>permitted() && !document.hidden &&
        last===JSON.stringify(currentSurvey(true)));
      if(placed) {
        completed++;
        lastOrder={...approved,id:placed.id};
        authority.completed(approved);
        game.save();
        game.updateHud(true);
        game.ui.showToast('Sentinel Grid · '+approved.label,'Built at '+approved.x+', '+approved.z+'.','success');
      } else game.ui.showToast('Construction cancelled','The site or available supplies changed. Review the plan again.','warning');
      refresh();
    } catch(error) {
      stop('unavailable');
      console.warn('Sentinel Grid utility orders stopped.',error);
      game.ui?.showToast?.('Utility orders stopped','Check the site and save status before building again.','warning');
    }
  };
  function stop(reason='stopped') {
    if(closed) return;
    closed=true;
    clearInterval(timer);
    clearTimeout(timeout);
    window.removeEventListener('zeknova:hud-tab',onTab);
    window.removeEventListener('pagehide',onHide);
    panel.removeEventListener('click',onClick);
    worker?.terminate();
    review=null;
    phase=reason;
    paint();
  }
  function onHide(){ stop(); }
  // The existing campaign button calls its own stop function directly.
  function onClick() { if(stopped()) stop(); }
  function refresh() {
    if(closed) return;
    if(!valid()) { stop(); return; }
    try {
      const survey=currentSurvey();
      if(!survey) { last=null; request++; clearTimeout(timeout); review=null; phase='waiting'; paint(); return; }
      const key=JSON.stringify(survey);
      if(last===key) { if(game.paused) paint(); return; }
      if(!worker) {
        worker=new Worker(new URL('./worker.js',import.meta.url),{type:'module',name:'sentinel-v3'});
        worker.onerror=()=>stop('unavailable');
        worker.onmessageerror=()=>stop('unavailable');
        worker.onmessage=({data})=>{
          if(closed || data.request!==request) return;
          clearTimeout(timeout);
          if(!valid()) { stop(); return; }
          if(data.review?.planner!==plannerId || data.review.tier!=='R0' || data.review.canDispatch!==false ||
              data.review.canMutateLiveWorld!==false) { stop('unavailable'); return; }
          try {
            if(game.paused && last!==JSON.stringify(currentSurvey())) { refresh(); return; }
            review=data.review;
            phase='ready';
            paint();
          } catch { stop('unavailable'); }
        };
      }
      last=key;
      phase='reviewing';
      review=null;
      paint();
      worker.postMessage({request:++request,survey});
      clearTimeout(timeout);
      timeout=setTimeout(()=>stop('unavailable'),15000);
    } catch { stop('unavailable'); }
  }
  function onTab(event) { if(event.detail?.id==='sentinel') refresh(); }
  function status() {
    if(!closed && game.campaignId!=null && !valid()) stop();
    const live=permitted();
    return structuredClone({version:'nine-experts-v4',planner:plannerId,tier:live?'R1_LIMITED':'R0',canDispatch:live,
      canMutateLiveWorld:live,phase,review,offer:live && game.paused ? offer : null,completed,lastOrder});
  }
  paint();
  window.addEventListener('zeknova:hud-tab',onTab);
  window.addEventListener('pagehide',onHide);
  panel.addEventListener('click',onClick);
  // Installation precedes campaign hydration. Do not observe a partially loaded world.
  timer=setInterval(()=>{
    if(stopped()) stop();
    else if(game.campaignId!=null && !game.paused && !document.hidden) refresh();
  },5000);
  return {status,stop,dispose(){stop();if(existing)card.remove();else panel.remove();}};
}
