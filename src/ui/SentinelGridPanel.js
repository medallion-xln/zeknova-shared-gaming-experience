import { BIOMES } from '../world/Biomes.js';

const labels={outpost:'Construction',harvest:'Gathering',entrenched:'Stationary fire',mobile:'Running',assault:'Sustained fire'};
const names=Object.fromEntries(BIOMES.map(b=>[b.id,b.name.replace(' AO','')]));

export function mountGridPanel(status,stop) {
  const root=document.createElement('section');
  root.className='zk-grid-panel';
  root.setAttribute('aria-label','Sentinel Grid');
  root.innerHTML=`
    <header><h2>Sentinel Grid</h2><output></output></header>
    <article><small></small><strong></strong><p></p></article>
    <h3>What the settlements remember</h3>
    <div class="zk-grid-regions"></div>
    <p>Each region remembers your recent habits. Changing tactics gradually weakens the pattern.</p>
    <h3>Recent activity</h3><ol></ol>
    <footer><button type="button">Use scripted AI for this session</button><button type="button">Resume game</button></footer>`;
  const [off,resume]=root.querySelectorAll('button');
  const [region,label,hint]=root.querySelector('article').children;
  const cards=BIOMES.map(({id})=>{
    const card=document.createElement('div');
    card.innerHTML='<small></small><strong></strong><meter min="0" max="1"></meter>';
    const [name,habit,meter]=card.children;
    name.textContent=names[id];
    meter.setAttribute('aria-label',names[id]+' pattern strength');
    root.querySelector('.zk-grid-regions').append(card);
    return {card,id,habit,meter};
  });
  function paint(){
    const {enabled,grid}=status();
    root.querySelector('output').textContent=enabled?'R1 · Adaptive':'R0 · Scripted';
    region.textContent=names[grid.region]??'CAMPAIGN';
    label.textContent=enabled?grid.label??'Observing the world':'Scripted patrols restored';
    hint.textContent=enabled?grid.hint??'Waiting for the first field report.':'Sentinel has stopped issuing orders for this session.';
    off.hidden=!enabled;
    for(const {card,id,habit,meter} of cards){
      const [trait,strength]=Object.entries(grid.memory[id]).sort((a,b)=>b[1]-a[1])[0];
      card.dataset.current=String(id===grid.region);
      habit.textContent=strength>.12?labels[trait]:'No pattern';
      meter.value=strength;
    }
    const rows=grid.records.slice(0,5).map(entry=>{
      const row=document.createElement('li');
      const time=document.createElement('time');
      time.textContent=Math.floor(entry.at/60)+':'+String(entry.at%60).padStart(2,'0');
      const area=document.createElement('small');
      area.textContent=names[entry.region];
      row.append(time,area,entry.message);
      return row;
    });
    root.querySelector('ol').replaceChildren(...rows);
  }
  off.onclick=()=>stop();
  resume.onclick=()=>document.getElementById('resume-button')?.click();
  const onTab=e=>{if(e.detail.id==='sentinel')paint();};
  window.addEventListener('zeknova:hud-tab',onTab);
  document.getElementById('pause-overlay')?.append(root);
  return {paint,dispose(){window.removeEventListener('zeknova:hud-tab',onTab);root.remove();}};
}
