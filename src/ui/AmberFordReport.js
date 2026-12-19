const routes={
  forest:['Mossreach','Restore the grove','Restore 20 points of bank cover and up to 8 canopy. Support the Forest bid.'],
  desert:['Sunvault','Escort a water cart','Refill the cistern by 25 and supply up to 12 kiln water. Support the Desert bid.'],
  share:['Both councils','Broker shared access','Reconnect the sluice. Each council checks reserves and trust before sharing water for three hours.'],
};
const names={forest:'Mossreach',desert:'Sunvault',pass:'Independent',share:'Mediation'};
const text=(tag,value)=>{const el=document.createElement(tag);el.textContent=value;return el;};
const header=`<svg viewBox="0 0 510 110" preserveAspectRatio="none" aria-hidden="true">
  <circle cx="345" cy="56" r="42" fill="#ffdd93"/>
  <path fill="#a25942" d="M0 74L192 30L256 55L292 51L355 67L452 16L510 48V110H0"/>
  <path fill="#224447" d="M0 72L150 52L258 69L329 76L510 60V110H0"/>
  <path fill="#6fb4b3" d="M260 76H430L355 89L492 110H181L333 90Z"/>
  <path fill="#142d33" d="M203 78V28H211V50H233V23H242V79H231V60H213V77ZM400 83V27H407V44H431V32H438V82H429V50H409V84Z"/>
  <path stroke="#172f32" stroke-width="4" fill="none" d="M207 32Q320 81 435 37M207 56Q325 75 432 53"/>
  <path fill="#163835" d="M130 89L164 9L196 88M172 84L190 37L207 85M440 90L470 25L506 90"/>
  <path stroke="#ffdfa3" stroke-width="2" d="M321 81h27M344 87h14M298 99h58M362 104h19"/>
</svg>`;

export function mountFordReport(root,select,act){
  const tab=text('button','Amber Ford');
  tab.type='button';tab.dataset.ford='';tab.style.setProperty('--tint','#ffd789');
  root.querySelector('nav').append(tab);
  const body=document.createElement('div');
  body.className='zk-ford-report';
  body.hidden=true;
  root.querySelector('footer').before(body);
  tab.onclick=select;
  function paint(f,open,stamp,unavailable,remaining){
    tab.setAttribute('aria-pressed',String(open));
    tab.dataset.active=String(!!f?.active);
    body.hidden=!open;
    if(!open || !f)return;
    root.dataset.region='ford';
    for(const [key,color] of Object.entries({tint:'#ffda95',shade:'#302324',sky:'#e48c54'}))root.style.setProperty('--'+key,color);
    root.querySelector('header div').innerHTML=header;
    root.querySelector('header small').textContent='Frontier  /  Forest + Desert';
    root.querySelector('h2').textContent='Amber Ford';
    const a=f.active,p=a?.mine;
    root.querySelector('output').textContent=a?'Council · '+stamp(a.deadline)+'  /  '+remaining+' min left':'River crossing · '+stamp(f.tick);
    body.replaceChildren();
    const brief=document.createElement('article');
    brief.append(text('small',a?'SCOUT   /   Water dispute':'SCOUT   /   River watch'));
    brief.append(text('p',a?
      'A dust storm shut Sunvault’s kilns. The ford’s cistern fell to '+a.water+'% and bank cover to '+a.canopy+'%. Mossreach wants the grove restored. Sunvault needs water for its kilns.':
      'The crossing is quiet. A dust storm can trigger a dispute when the local cistern is at or below 55% and bank cover is at or below 75%.'));
    const status=a?.extension?'The first vote has passed. Unfinished work can count at this final council.':
      !a&&!f.enabled?'New disputes are paused.':!a&&f.tick<f.nextEligible?'Next eligible storm after '+stamp(f.nextEligible)+'.':'';
    brief.append(text('strong','Now · '+f.cistern+'% water  /  '+f.bank+'% bank cover'+(status?'  ·  '+status:'')));
    body.append(brief);
    const box=document.createElement('div');box.className='zk-ford-body';body.append(box);
    if(a && a.eligible){
      const route=p?.route,step=p?.step??0;
      const complete=route && (route==='pass'||step===f.routes[route].length);
      if(complete){
        box.append(text('h3',route==='pass'?'Independent · No trust change':'Fieldwork complete · Council pending'),
          text('p',route==='pass'?'The councils will decide without your support.':names[route]+' · Your contribution is saved. Each supported settlement awarded 6 trust. The council has the final say.'));
      }else{
        const grid=document.createElement('div');grid.className='zk-ford-routes';box.append(grid);
        for(const [key,[faction,title,summary]] of Object.entries(routes)){
          if(route&&route!==key)continue;
          const card=document.createElement('section');
          const button=text('button',route?'Resume route':'Guide me');
          button.dataset.route=key;button.type='button';button.disabled=unavailable;
          button.onclick=()=>act(key);
          card.append(text('small',faction),text('b',title),text('p',summary),button);
          if(route)card.insertBefore(text('strong','Next · '+f.routes[key][step][2]),button);
          grid.append(card);
        }
        box.append(text('p','Use H or tap the field prompt within 5 m. '+(route?'Your route is saved.':'The first field action locks your choice.')+
          ' No personal supplies required. Completion grants +6 trust with each side you help.'));
        const hide=text('button','Hide field guide');
        hide.type='button';hide.onclick=()=>act('hide');box.append(hide);
        if(!route){
          const pass=text('button','Stay independent for this vote');
          pass.type='button';pass.disabled=unavailable;pass.dataset.route='pass';pass.onclick=()=>act('pass');box.append(pass);
        }
      }
      box.append(text('p','Completed · '+a.totals.forest+' grove  /  '+a.totals.desert+' water  /  '+a.totals.share+' mediation. Each delivery or grove adds 2 bid points, up to 4 per side. An existing alliance protects its holder.'));
    }
    for(const result of [f.personal,f.last]){
      if(!result || (result===f.last && f.personal?.id===result.id))continue;
      const title=result.route?'Your vote · '+names[result.route]:'Latest council';
      box.append(text('h3',title+'  /  '+stamp(result.tick)),
        text('b',(result.owner?names[result.owner]+' held the ford':'No holder')+(result.shared?' · Shared access':'')),
        text('p',result.reason));
      if(!result.shared&&result.owner && (result.route==='forest'||result.route==='desert') && !result.partial)
        box.append(text('p',result.owner===result.route?'Your side won the crossing.':'Your fieldwork still improved supplies and trust. Your side lost the crossing.'));
      if(result.partial)box.append(text('p',a?.extension && a.eligible?'Work carried forward. Your earlier vote had no bonus.':'Incomplete fieldwork did not count toward that vote.'));
    }
    if(f.sharedUntil>f.tick)box.append(text('strong','Shared water access until '+stamp(f.sharedUntil)));
  }
  return paint;
}
