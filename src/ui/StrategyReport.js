import { civilizations } from '../world/Civilizations.js';

const missions={
  forest:['Build a coalition around protected groves','55% canopy','Water Works or a research lab'],
  desert:['Control the solar glass trade','12 glass','a Solar Grid or Water Works'],
  highlands:['Connect the frontier through ridge relays','70% relay integrity','a communications or defense tower'],
  arctic:['Unite the regions around the climate archive','45 heat','a habitat or research lab'],
  wetlands:['Control the freshwater supply','75% purity','Water Works or a transit station'],
};
const actions={fieldwork:'Amber Ford',priority:'Priority project',build:'Construction',aid:'Reconciliation',harvest:'Sacred tree felled',conflict:'Escalation'};
const expectations={build:'more construction',aid:'more cooperation',harvest:'more logging',conflict:'further conflict'};
const policies={frontier:'Invest more in contested crossings',coalition:'Build trust faster through trade',commerce:'Prioritize deals with the target'};
const name=id=>civilizations[id].name;
const line=(tag,text)=>{
  const e=document.createElement(tag);
  e.textContent=text;
  return e;
};

export const strategyMarkup=`
  <div class="zk-strategy" hidden>
    <article><small>SCOUT &nbsp; / &nbsp; YOUR STANDING</small><b class="zk-standing"></b>
      <p class="zk-prediction"></p><strong class="zk-benefit"></strong></article>
    <div class="zk-forest-columns">
      <section><h3>Your record</h3><ol class="zk-player-log"></ol>
        <p class="zk-repair"></p><h3>Planetary influence</h3><b class="zk-majority"></b>
        <p>Leading a region improves local trade terms. Three regions secure a majority.</p>
      </section>
      <section><h3>Long-term ambition</h3><b class="zk-ambition"></b>
        <p class="zk-plan"></p><p class="zk-specialty"></p>
        <ol class="zk-influence"></ol>
        <p class="zk-review"></p>
        <details><summary>Previous decisions</summary><ol class="zk-reviews"></ol></details>
      </section>
    </div>
  </div>`;

export function renderStrategy(find,current,world,step,stamp){
  const m=world.contacts[current],plan=world.plans[current];
  const [mission,requirement,project]=missions[current];
  const status=find('.zk-standing');
  status.dataset.standing=m.standing;
  status.textContent={ally:'Ally',neutral:'Neutral',rival:'Rival'}[m.standing]+'  ·  '+m.trust+'/100 trust';
  find('.zk-prediction').textContent=m.prediction?
    name(current)+' expects '+expectations[m.prediction]+' based on your '+m.count+' local actions. Recent actions count more.':
    'Two local actions are needed before '+name(current)+' can predict your behavior.';
  find('.zk-benefit').textContent=m.standing==='ally'?
    'Allied forecast · '+m.forecast.map(f=>stamp(f.tick,step).split(' · ')[1]+' '+f.weather).join('  /  '):
    m.standing==='rival'?'Rivalry · The settlement is reinforcing its frontier bids. Rebuild trust above 40 to reconcile.':
    'Reach 70 trust to form an alliance and receive three hourly forecasts.';
  const log=find('.zk-player-log');
  log.replaceChildren(...m.recent.slice().reverse().map(event=>{
    const item=line('li',actions[event.kind]);
    item.append(line('b',event.trust+' trust'));
    item.prepend(line('time',stamp(event.tick,step)));
    return item;
  }));
  if(!m.count)log.textContent='No local actions recorded yet.';
  find('.zk-repair').textContent='Build '+project+' here for +16 trust, or complete a local Relations action for +12. Logging costs 2 and escalation costs 12.';
  const leaders=Object.values(world.leaders);
  const majority=Object.keys(civilizations).find(id=>leaders.filter(x=>x===id).length>=3);
  find('.zk-majority').textContent=majority?name(majority)+' leads '+leaders.filter(x=>x===majority).length+' of 5 regions':'No majority · Power is divided';
  find('.zk-ambition').textContent=mission;
  find('.zk-plan').textContent='Target · '+civilizations[plan.target].label+'  /  '+policies[plan.policy]+'.';
  find('.zk-specialty').textContent=(plan.advantage?'Influence bonus active':'Influence bonus requires '+requirement)+
    '  ·  '+plan.allies+(plan.allies===1?' allied officer':' allied officers')+'  ·  '+plan.rivals+(plan.rivals===1?' rival':' rivals');
  find('.zk-influence').replaceChildren(...Object.entries(plan.influence).map(([id,value])=>{
    const leader=world.leaders[id],row=line('li','');
    const bar=document.createElement('meter');
    bar.min=0;bar.max=100;bar.value=value;
    bar.setAttribute('aria-label',name(current)+' influence in '+civilizations[id].label);
    const owner=line('b',name(leader));
    owner.style.color=civilizations[leader].color;
    row.append(line('span',civilizations[id].label),bar,line('span',value),owner);
    return row;
  }));
  find('.zk-review').textContent='Bars show '+name(current)+'’s influence. Names show regional leaders. Next review on '+stamp(plan.review,step)+'.';
  const reviews=find('.zk-reviews');
  reviews.replaceChildren(...plan.history.slice().reverse().map(h=>
    line('li',stamp(h.tick,step)+' · '+civilizations[h.target].label+' · '+h.policy+' · '+(h.gain>0?'+':'')+h.gain+' influence · '+(h.won?'Led region':'Fell short'))));
  if(!plan.history.length)reviews.textContent='The council reviews its first objective after 24 hours.';
}
