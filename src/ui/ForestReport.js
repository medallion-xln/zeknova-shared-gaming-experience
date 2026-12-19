import { mountFordReport } from './AmberFordReport.js';
import { strategyMarkup, renderStrategy } from './StrategyReport.js';
import { civilizations } from '../world/Civilizations.js';

const pad=n=>String(n).padStart(2,'0');
function stamp(tick,step) {
  const minutes=Math.floor(tick*step/60);
  return 'Day '+(1+Math.floor(minutes/1440))+' · '+pad(Math.floor(minutes/60)%24)+':'+pad(minutes%60);
}

// Two ridgelines, with silhouettes fixed between report updates.
function forestRidge(){
  const ridge=(y,seed)=>Array.from({length:36},(_,i)=>{
    const x=i*15-8,h=18+Math.abs(Math.sin(i*24+seed))*31;
    const foot=y+Math.sin(i*.37+seed)*10;
    return '<path transform="translate('+x+' '+foot+') scale(1 '+h/50+')" d="M0 0L7 -19H3L9 -34H6L11 -50L17 -34H14L21 -19H16L23 0Z"/>';
  }).join('');
  return `<svg aria-hidden="true" viewBox="0 0 510 110" preserveAspectRatio="none">
    <circle cx="371" cy="51" r="34" fill="#dfedbe"/>
    <path d="M0 93L192 61 245 70 333 47 404 69 466 45 510 51V110H0Z" fill="#699989"/>
    <g fill="#326b61">${ridge(90,6)}<path d="M0 74Q94 67 177 86T365 78L510 66V110H0Z"/></g>
    <g fill="#123e39">${ridge(105,1)}<path d="M0 92Q120 74 230 89T510 83V110H0Z"/></g>
  </svg>`;
}

// Regional silhouettes share a 510 × 110 view box. No textures or extra scene cameras.
const landscapes={
  desert:`<circle cx="373" cy="45" r="33" fill="#fff1be"/><circle cx="436" cy="26" r="12" fill="#ffe3a0"/>
    <path fill="#bc5d39" d="M0 89L188 64 240 66 287 43 323 66 364 72 480 45 510 52V110H0Z"/>
    <path fill="#e5904e" d="M0 110Q171 56 288 83T501 54L510 57V110Z"/>
    <path fill="#743528" d="M0 111L214 84Q300 67 352 89T510 76V110Z"/>
    <path fill="#522623" d="M249 83V57L266 49V81H276V33H283V60Q303 30 325 59V82H338V70L359 61V94Z"/>
    <path fill="#ffd474" d="M294 82V68Q300 55 306 68V82Z M254 66h5v5h-5Z M315 65h4v7h-4Z"/>`,
  highlands:`<path fill="#d5ccfb" d="M0 79L254 35 316 66 416 21 510 58V110H0Z"/>
    <path fill="#736ab5" d="M180 88L270 39 345 85 460 43 510 86V110H180Z"/>
    <path fill="#423e7f" d="M40 109L145 73 275 86 359 57 413 75 510 47V110Z"/>
    <path fill="#232446" d="M53 110L233 67 318 93 394 74 459 91 510 70V110Z"/>
    <g stroke="#252446" stroke-width="3" fill="none"><path d="M341 70L355 15 369 70M347 44H363L341 68H369L347 44M445 94L454 49 463 94"/></g>
    <g fill="none" stroke="#fff0d4" stroke-width="1.4"><circle cx="355" cy="15" r="3" fill="#fff0d4"/>
    <path d="M347 6Q340 15 347 24M363 6Q370 15 363 24M338 0Q327 15 338 30M372 0Q383 15 372 30"/></g>`,
  arctic:`<path fill="#b4ffe4" opacity=".55" d="M80 20Q241 68 340 21T520 9V37Q454 -8 346 43T80 20Z"/>
    <path fill="#c9f5fa" d="M133 99L250 65 295 77 369 25 430 77 484 47 510 71V110H133Z"/>
    <path fill="#629cba" d="M369 25L350 67 367 61 332 101 416 78Z M484 47L468 86 508 74Z"/>
    <path fill="#345d85" d="M60 110L241 73 344 91 452 60 510 84V110Z"/>
    <path fill="#163958" d="M262 98V75Q299 27 334 75V100Z M0 92Q197 85 332 92T510 83V110H0Z"/>
    <path d="M264 76H332M399 99H470M346 102H393" fill="none" stroke="#90e2f9" stroke-width="3"/>
    <path fill="#ffe3a6" d="M292 91V81H305V91Z"/>`,
  wetlands:`<circle cx="372" cy="54" r="30" fill="#f4efb2"/>
    <path fill="#338080" d="M0 110L0 47 287 70 399 58 510 41V110Z"/>
    <path fill="#68b9aa" d="M0 71H510V110H0Z"/>
    <path fill="none" stroke="#e7eea6" stroke-width="2" d="M354 75H396M361 80H389M344 85H400M362 90H389M376 95H405"/>
    <path fill="#174149" d="M238 46L284 21 329 46H318V65H252V46Z M406 54L439 33 476 54H468V68H416V54Z"/>
    <g stroke="#164049" stroke-width="5"><path d="M262 64V90M302 63V84M427 67V90M459 66V85"/></g>
    <path stroke="#183d42" stroke-width="2" fill="none" d="M305 60Q373 83 429 60"/>
    <path fill="#fff1b6" d="M266 48h9v10h-9Z M290 48h9v10h-9Z M432 55h8v7h-8Z"/>
    <path fill="#113b42" d="M0 110V91Q237 72 318 110M401 110Q465 83 510 91V110Z"/>`,
};

function briefing(info,s,previous,step) {
  if(!previous)return '';
  const minutes=Math.floor((s.tick-previous.tick)*step/60);
  const changes=[];
  const settlers=s.population-previous.population,areas=s.territory-previous.territory;
  const [key,single,plural]=info.link,trade=s[key]-previous[key];
  if(settlers>0)changes.push(settlers+' new '+(settlers===1?'resident':'residents'));
  if(areas>0)changes.push(areas+' new '+(areas===1?'district':'districts'));
  if(trade>0)changes.push(trade+' '+(trade===1?single:plural));
  const canopy=s.canopy-previous.canopy;
  if(canopy)changes.push('canopy '+(canopy>0?'+':'')+canopy+' pts');
  const elapsed=(minutes>=60?Math.floor(minutes/60)+'h ':'')+(minutes%60)+'m';
  return elapsed+' since last contact. '+(changes.length?changes.join(' · ')+'.':'No change in population, territory or exports.');
}

function formatStat(key,value){
  if(['purity','coverage','canopy','integrity','flood'].includes(key))return value+'%';
  if(key==='warning')return value*5+'m';
  return value.toLocaleString();
}

function councilChanges(id,visit){
  const previous=visit?.council;
  if(!previous)return '';
  const arrival=visit.arrivalCouncil,changes=[];
  let deals=0;
  for(const [pair,bond] of Object.entries(arrival.bonds)){
    const peers=pair.split('/');
    if(!peers.includes(id))continue;
    deals+=bond.deals-previous.deals[pair];
    if(previous.allies.includes(pair)!==bond.allied){
      const other=civilizations[peers.find(peer=>peer!==id)].name;
      changes.push((bond.allied?'allied with ':'ended pact with ')+other);
    }
  }
  for(const [name,pass] of Object.entries(arrival.passes)){
    if(pass.owner===previous.owners[name])continue;
    if(pass.owner===id)changes.push('claimed '+name);
    if(previous.owners[name]===id)changes.push('lost '+name);
  }
  return 'Since last contact · '+[deals+(deals===1?' deal':' deals'),...changes].join(' · ');
}

function councilReport(find,current,world,step,visit){
  const agent=world.agents[current],choice=agent.last;
  const name=id=>civilizations[id].name;
  const market=choice?.context??'calm';
  const context=market==='strain'?'Under pressure':'Normal conditions';
  const memory=Object.entries(agent[market]).sort((a,b)=>b[1].value-a[1].value);
  const [best,score]=memory[0];
  const bond=id=>world.bonds[[id,current].sort().join('/')];
  const next=12-(world.tick-world.started)%12;
  find('.zk-council-note').textContent=choice?
    context+' · '+'Last offer to '+name(choice.partner)+(choice.reward?' accepted':' declined')+
    (score.value?' · Best return so far from '+name(best):'') :
    'Waiting for a local surplus to make the first offer. Councils meet every hour.';
  find('.zk-council-changes').textContent=councilChanges(current,visit);
  find('.zk-council-clock').textContent='Next council in '+next*step/60+'m';
  find('.zk-council-peers').replaceChildren(...memory.map(([id,sample])=>{
    const row=document.createElement('li'),title=document.createElement('b'),detail=document.createElement('span');
    const link=bond(id);
    title.textContent=name(id);
    title.style.color=civilizations[id].color;
    const tag=document.createElement('em');
    tag.textContent=link.allied?'Ally':link.trust<35?'Rival':'Independent';
    detail.textContent='Trust '+link.trust+' · '+sample.wins+'/'+sample.trials+' accepted · Value '+(sample.trials?sample.value:'—');
    row.append(title,tag,detail);
    return row;
  }));
  find('.zk-council-passes').replaceChildren(...Object.entries(world.passes).map(([place,pass])=>{
    const row=document.createElement('li'),owner=document.createElement('b');
    const shared=pass.owner && world.bonds[[...pass.neighbors].sort().join('/')].allied;
    owner.textContent=pass.owner?name(pass.owner)+(shared?' · Shared':''):'Unclaimed';
    if(pass.owner)owner.style.color=civilizations[pass.owner].color;
    row.dataset.local=String(pass.neighbors.includes(current));
    row.append(place,owner);
    return row;
  }));
  const events=world.events.filter(e=>e.parties.includes(current)).reverse();
  const log=find('.zk-council-log');
  log.replaceChildren(...events.map(event=>{
    const row=document.createElement('li'),time=document.createElement('time');
    time.textContent=stamp(event.tick,step);
    row.dataset.kind=event.kind;
    row.append(time,event.text);
    return row;
  }));
  if(!events.length)log.textContent='No negotiations or border changes yet.';
}

export function mountForestReport(onRoute){
  const root=document.createElement('section');
  root.className='zk-forest';
  root.setAttribute('aria-label','Civilizations');
  root.innerHTML=`<nav aria-label="Biome"></nav>
    <header><div></div><small>SENTINEL GRID</small><h2>Civilizations</h2><output>Contacting settlements…</output>
      <section class="zk-world-views" aria-label="Report" hidden>
        <button type="button" data-view="settlement">Settlement</button>
        <button type="button" data-view="council">Diplomacy</button>
        <button type="button" data-view="strategy">Strategy</button>
      </section></header>
    <article><small>SCOUT &nbsp; / &nbsp; FIELD REPORT</small><p></p><strong aria-live="polite"></strong></article>
    <div class="zk-forest-details" hidden>
      <div class="zk-forest-stats"></div>
      <div class="zk-forest-columns">
        <section><h3>Territory</h3><ol class="zk-forest-sites"></ol><p class="zk-forest-goal"></p><p class="zk-forest-support"></p></section>
        <section><h3>Settlement history</h3><ol class="zk-forest-history" tabindex="0"></ol></section>
      </div>
    </div>
    <div class="zk-council" hidden>
      <article><small>SCOUT &nbsp; / &nbsp; TRADE INTELLIGENCE</small><span class="zk-council-clock"></span>
        <p class="zk-council-note"></p><strong class="zk-council-changes"></strong></article>
      <div class="zk-forest-columns">
        <section><h3>Trading partners</h3><ol class="zk-council-peers"></ol>
          <p>Value scores reflect supplies gained and prices paid, out of 100. Each city learns separately during shortages and calm periods.</p></section>
        <section><h3>Frontier control</h3><ol class="zk-council-passes"></ol>
          <p>Neighbors bid every three hours. Allies share the yield.</p>
          <h3>Diplomatic history</h3><ol class="zk-forest-history zk-council-log" tabindex="0"></ol></section>
      </div>
    </div>
    ${strategyMarkup}
    <footer><span></span><button type="button">Resume game</button></footer>`;
  const find=selector=>root.querySelector(selector);
  find('footer button').onclick=()=>document.getElementById('resume-button')?.click();
  document.getElementById('pause-overlay')?.append(root);
  let current='forest',last,offlineMessage,view='settlement';
  const views=[...root.querySelectorAll('[data-view]')];
  for(const button of views)button.onclick=()=>{
    view=button.dataset.view;
    render(...last);
    find('.zk-council-log').scrollTop=0;
  };
  let atFord=false;
  const buttons=Object.entries(civilizations).map(([id,info])=>{
    const button=document.createElement('button');
    button.type='button';button.dataset.biome=id;
    button.style.setProperty('--tint',info.color);
    button.textContent=info.label;
    button.onclick=()=>{
      atFord=false;current=id;
      if(last)render(...last);
      find('.zk-forest-history').scrollTop=0;
      find('.zk-council-log').scrollTop=0;
    };
    find('nav').append(button);
    return button;
  });
  const fordReport=mountFordReport(root,()=>{atFord=true;if(last)render(...last);},onRoute);
  function render(regions,{stepSeconds:step,nextTickAt,serverTime,diplomacy,strategy,ford},visit){
    const info=civilizations[current],s=regions[current];
    for(const button of buttons)button.setAttribute('aria-pressed',String(!atFord&&button.dataset.biome===current));
    find('footer span').textContent=offlineMessage??(nextTickAt<=serverTime?'Catching up with server time…':'Shared world  ·  Advances every '+step/60+' minutes, even when everyone is away');
    const remaining=ford.active?Math.ceil(((ford.active.deadline-ford.tick-1)*step+nextTickAt-serverTime)/60):0;
    fordReport(ford,atFord,t=>stamp(t,step),!!offlineMessage||nextTickAt<=serverTime,remaining);
    if(atFord){
      for(const node of root.querySelectorAll(':scope > article,.zk-forest-details,.zk-council,.zk-strategy,.zk-world-views'))node.hidden=true;
      return;
    }
    if(root.dataset.region!==current){
      root.dataset.region=current;
      root.style.setProperty('--tint',info.color);
      root.style.setProperty('--shade',info.shade);
      root.style.setProperty('--sky',info.sky);
      find('header div').innerHTML=current==='forest'?forestRidge():
        '<svg aria-hidden="true" viewBox="0 0 510 110" preserveAspectRatio="none">'+landscapes[current]+'</svg>';
      find('h2').textContent=info.name;
      find('header small').textContent='Sentinel Grid  /  '+info.culture;
      find('article p').textContent=info.story;
    }
    find('output').textContent=offlineMessage?'Report offline':stamp(s.tick,step)+'  ·  '+s.weather;
    find('article strong').textContent=briefing(info,visit?.arrival[current]??s,visit?.previous[current],step);
    find('.zk-world-views').hidden=false;
    for(const tab of views)tab.setAttribute('aria-pressed',String(tab.dataset.view===view));
    find('article').hidden=view!=='settlement';
    find('.zk-forest-details').hidden=view!=='settlement';
    find('.zk-council').hidden=view!=='council';
    find('.zk-strategy').hidden=view!=='strategy';
    if(view==='council')councilReport(find,current,diplomacy,step,visit);
    if(view==='strategy')renderStrategy(find,current,strategy,step,stamp);
    find('.zk-forest-stats').replaceChildren(...Object.entries({population:'Residents',...info.stats}).map(([key,name])=>{
      const cell=document.createElement('div'),label=document.createElement('small'),number=document.createElement('strong');
      label.textContent=name;number.textContent=formatStat(key,s[key]);cell.append(label,number);return cell;
    }));
    find('.zk-forest-sites').replaceChildren(...info.sites.map((name,i)=>{
      const item=document.createElement('li');
      item.dataset.open=String(i<s.territory);
      item.textContent=name;
      if(i===s.territory)item.append(' · Next');
      return item;
    }));
    const active=Object.keys(info.services).filter(key=>s.support[key]).map(key=>info.services[key][0]);
    const missing=Object.keys(info.services).find(key=>!s.support[key]);
    find('.zk-forest-goal').textContent='Goal · '+s.goal;
    find('.zk-forest-support').textContent=(active.length?'Team support · '+active.join(' / ')+'. ':'')+
      (missing?info.services[missing][1]:'');
    find('.zk-forest-history').replaceChildren(...s.events.slice().reverse().map(event=>{
      const row=document.createElement('li'),time=document.createElement('time');
      time.textContent=stamp(event.tick,step);
      row.append(time,event.text);return row;
    }));

  }
  function offline(message){
    offlineMessage=message;
    find('footer span').textContent=message;
    find('output').textContent='Report offline';
    for(const button of root.querySelectorAll('[data-route]'))button.disabled=true;
  }
  return {paint(...args){last=args;offlineMessage=null;render(...args);},offline,dispose:()=>root.remove()};
}
