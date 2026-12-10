import { applicationPath } from './paths.js';
const el=(tag,text)=>Object.assign(document.createElement(tag),{textContent:text??''});
const link=(text,path)=>Object.assign(el('a',text),{className:'btn',href:applicationPath(path)});
function button(label,fn){const b=el('button',label);b.className='btn';b.onclick=async()=>{try{await fn();}catch(e){alert(e.message);}};return b;}
export async function worldLibrary(root){
  const api=applicationPath('api/world-library.php');
  const request=async(url,options)=>{const res=await fetch(url,{cache:'no-store',...options});const data=await res.json();if(!res.ok)throw Error(data.error||'World library unavailable');return data;};
  const data=await request(api);
  function command(id,body){return request(api+'?world='+encodeURIComponent(id),{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...body,token:data.token})});}
  function make(source){
    const dialog=el('dialog'),form=el('form'),title=el('h2',source?'Duplicate world':'Create a world');
    const fields=['Name','World ID','Description'].map(label=>{const input=el('input');input.placeholder=label;input.setAttribute('aria-label',label);input.required=true;form.append(input);return input;});
    fields[0].oninput=()=>{fields[1].value='zeknova-'+fields[0].value.toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/-$/,'');};
    const save=el('button','Create draft'),error=el('p');form.append(save);
    form.onsubmit=async ev=>{ev.preventDefault();try{await command(fields[1].value,{action:source?'duplicate':'create',source,name:fields[0].value,description:fields[2].value});location.href=applicationPath('examples/studio/?world='+encodeURIComponent(fields[1].value));}catch(e){error.textContent=e.message;}};
    dialog.append(title,form,error,button('Cancel',()=>dialog.close()));root.append(dialog);dialog.onclose=()=>dialog.remove();dialog.showModal();
  }
  async function expedition(world){
    const canonical=world.id==='zeknova';
    const releases=canonical?[{revision:world.published}]:(await request(api+'?world='+encodeURIComponent(world.id))).history;
    const dialog=el('dialog'),form=el('form');
    const revision=el('select');revision.setAttribute('aria-label','Published revision');
    for(const release of releases.toReversed())revision.append(new Option('Revision '+release.revision, release.revision));
    revision.value=String(world.published);
    const run=el('input');run.setAttribute('aria-label','Shared run name');run.value='forest';run.pattern='[a-z0-9][a-z0-9\\-]{0,31}';run.required=true;
    const releaseLabel=el('label','Published release '),runLabel=el('label','Shared run name ');
    releaseLabel.append(revision);runLabel.append(run);
    form.append(el('p','Use the same team, run name and published revision as your crew.'),releaseLabel,runLabel,el('button','Open Forest expedition'));
    form.onsubmit=event=>{
      event.preventDefault();
      const query=new URLSearchParams({game:'zeknova',authority:'1',encounter:'forest',run:run.value,rev:revision.value});
      if(!canonical)query.set('world',world.id);
      location.href=applicationPath('?'+query);
    };
    dialog.append(el('h2',world.name+' cooperative Forest expedition'),form,button('Cancel',()=>dialog.close()));
    root.append(dialog);dialog.onclose=()=>dialog.remove();dialog.showModal();
  }
  root.replaceChildren();
  const head=el('header');head.className='library-head';const heading=el('div');heading.append(el('h1','World Library'),el('p','Explore published planets or open a draft in Studio. Variation play is isolated from team campaigns.'));head.append(heading);
  if(data.writable)head.append(button('Create world',()=>make(null)));root.append(head);
  if(data.unavailable?.length)root.append(el('p','World records needing recovery: '+data.unavailable.join(', ')));
  const grid=el('div');grid.className='world-grid';root.append(grid);
  for(const w of data.worlds){
    const canonical=w.id==='zeknova',card=el('article');card.className='world-card';card.dataset.world=w.id;
    const img=el('img');img.alt=w.name+' landscape';img.src=applicationPath(canonical?'docs/engine/evidence/zge22/campaign-forest-phase3.png':w.cover?'api/world-library.php?world='+w.id+'&rev='+w.published+'&cover=1':'docs/engine/evidence/zge23/'+w.id+'/overview.jpg');
    if(!canonical&&!w.cover&&!w.published){img.removeAttribute('src');img.hidden=true;}
    img.onerror=()=>{img.hidden=true;};
    const body=el('div'),actions=el('div');actions.className='world-actions';
    const label=el('small',w.status+' · r'+w.revision);body.append(label,el('h2',w.name),el('p',w.description),el('p',w.biomes.join(' · ')),el('small',w.id+' · '+new Date(w.saved).toLocaleString()));
    const url='?game=zeknova'+(canonical?'':'&world='+w.id+'&rev='+w.published);
    if(w.published||canonical)actions.append(link(canonical?'Play campaign':'Explore / Play',url));
    if(data.persistentCoop&&(w.published||canonical))actions.append(button('Co-op Forest expedition',()=>expedition(w)));
    if(data.writable){actions.append(link('Open in Studio','examples/studio/'+(canonical?'':'?world='+w.id)),button('Duplicate',()=>make(w.id)));}
    if(!canonical)actions.append(button('Revisions',async()=>{
      const r=await request(api+'?world='+w.id+(data.writable?'&edit=1':'')),d=el('dialog');d.append(el('h2',w.name+' revisions'));
      for(const v of r.history.slice().reverse()){
        const row=el('p','r'+v.revision+' · '+(v.published?'Published':'Draft')+' · '+v.saved+' ');
        if(v.published)row.append(link('Play','?game=zeknova&world='+w.id+'&rev='+v.revision));
        if(data.writable&&v.revision!==w.revision)row.append(button('Restore as draft',async()=>{await command(w.id,{action:'restore',baseRevision:w.revision,revision:v.revision});d.close();await worldLibrary(root);}));d.append(row);
      }
      d.append(button('Close',()=>d.close()));root.append(d);d.onclose=()=>d.remove();d.showModal();
    }));
    body.append(actions);card.append(img,body);grid.append(card);
  }
}
