import { BUILDING_TYPES, EDITOR_CHANNEL, compileGameProject, gameEntity, isGameProject, validateGameProject } from '../../src/authoring/GameProject.js';
import { HUMAN_BUILDINGS } from '../../src/game/Buildings.js';
import { validatePlayableMissions } from '../../src/authoring/MissionProject.js';
import { createMissionEditor } from './mission-editor.js';
import { createTerrain3DTool, createVoxelTools } from './world-tools.js';

export function createZekNovaEditor({state,refresh,open,status,editable,$,onCaptured}) {
  const world=new URLSearchParams(location.search).get('world');
  const endpoint=new URL(world?'../../api/world-library.php':'../../api/editor-project.php',import.meta.url);
  if(world){endpoint.searchParams.set('world',world);endpoint.searchParams.set('edit','1');}
  let source=null,token=null,baseRevision=0,baseline=[],frame=null,bridge=null,ready=false,syncing=false,lastScene='',lastSelection=null;
  let fromServer=false,cleanOnReady=false,acknowledged=null;
  const active=()=>isGameProject(state.engine?.exportProject?.());
  const original=Object.fromEntries(['save','reload','export','add','delete','duplicate','play','focus','view-reset'].map(id=>[id,$('#'+id).onclick]));
  const link=$('header nav a'),originalHref=link.getAttribute('href');
  const labels={world:$('#world-label').textContent,render:$('#render-label').textContent,help:$('.viewport-help').textContent};
  const palette=document.createElement('select');palette.id='zeknova-add-type';palette.setAttribute('aria-label','ZekNova object to add');
  for(const type of BUILDING_TYPES){const option=new Option(HUMAN_BUILDINGS[type]?.label||type.replaceAll('_',' '),'building:'+type);palette.add(option);}
  for(const resource of ['minerals','biomass','water','iron','credits'])palette.add(new Option(resource+' deposit','resource:'+resource));
  palette.add(new Option('World prop','prop:box'));$('#add').before(palette);palette.hidden=true;
  const send=(type,payload)=>{if(frame&&ready)frame.contentWindow.postMessage({channel:EDITOR_CHANNEL,token:bridge,type,payload},location.origin);};
  const voxels = createVoxelTools({ state, refresh, editable, send, status, anchor: $('.view-tools') });
  const terrainTool = createTerrain3DTool({ ready: () => ready && active(), project, open, status, anchor: $('#save') });
  const missions=createMissionEditor({state,refresh,status,editable,$,send});
  function project(){const value=state.engine.exportProject();value.worlds.main=state.scene.serialize();value.metadata.game.revision=baseRevision;return compileGameProject(value,baseline);}
  function draft(value){
    const prefix='zeknova.studio.preview.',now=Date.now(),entries=[];
    for(let i=0;i<localStorage.length;i++){const key=localStorage.key(i);if(key?.startsWith(prefix)){let createdAt=0;try{createdAt=JSON.parse(localStorage.getItem(key)).createdAt||0;}catch{}entries.push({key,createdAt});}}
    entries.sort((a,b)=>b.createdAt-a.createdAt).forEach((entry,index)=>{if(index>=7||now-entry.createdAt>86400000)localStorage.removeItem(entry.key);});
    const id=crypto.randomUUID();localStorage.setItem(prefix+id,JSON.stringify({createdAt:now,project:validateGameProject(value)}));return id;
  }
  function previewURL(value,mode){const url=new URL('../../',import.meta.url);url.searchParams.set('game','zeknova');if(world)url.searchParams.set('world',world);url.searchParams.set('studio',mode);url.searchParams.set('draft',draft(value));if(new URLSearchParams(location.search).get('renderer')==='webgl')url.searchParams.set('webgl','1');if(mode==='edit')url.searchParams.set('bridge',bridge);return url;}
  function play(){try{editable();const url=previewURL(validatePlayableMissions(project()),'play');window.open(url.href,'_blank','noopener');status('Playing your edited ZekNova world in a separate playtest. Team saves are isolated.');}catch(error){status(error.message,true);}}
  link.addEventListener('click',event=>{if(active()){event.preventDefault();play();}});
  $('#save').onclick=async event=>{
    if(!active())return original.save?.(event);
    try{
      editable();if(world&&!ready)throw Error('Wait for the live world viewport before saving.');const next=project();const response=await fetch(endpoint,{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({token,baseRevision,project:next})});
      const result=await response.json();if(!response.ok)throw Error(result.error||'Project save failed');
      baseRevision=result.revision;source=result.project;
      localStorage.setItem('zge11-project:'+(world||'zeknova'),JSON.stringify(result.project));
      localStorage.removeItem('zge11-draft:'+(world||'zeknova'));
      onCaptured();acknowledged=world?JSON.stringify(project()):null;
      $('#revision').textContent=`Game project r${baseRevision} · Saved to source`;
      if(world)status(`Saved ${source.name} draft r${baseRevision}.`);else status(`Saved ZekNova project r${baseRevision} to games/zeknova/project.json. New game launches use these edits.`);
    }catch(error){status(error.message,true);}
  };
  const library=document.createElement('a');library.textContent='World Library';library.href=new URL('../../#worlds',import.meta.url);$('header nav').append(library);
  if(world){
    const edit=document.createElement('button'),publish=document.createElement('button');edit.textContent='Landscape';publish.textContent='Publish saved draft';edit.id='world-design';publish.id='world-publish';$('#save').after(edit,publish);
    edit.onclick=()=>{
      if(!active()||!ready)return status('Wait for the live world viewport.',true);
      const value=project(),dialog=document.createElement('dialog'),area=document.createElement('textarea'),title=document.createElement('h2'),apply=document.createElement('button'),cancel=document.createElement('button'),error=document.createElement('p');
      title.textContent='Edit landscape and placements';area.setAttribute('aria-label','World design');area.style.cssText='display:block;width:min(75vw,52rem);height:52vh;font:13px monospace';
      area.value=JSON.stringify({landscape:value.metadata.game.landscape??null,entities:value.worlds.main.entities},null,2);
      apply.textContent='Apply design';cancel.textContent='Cancel';cancel.onclick=()=>dialog.close();
      apply.onclick=async()=>{try{const design=JSON.parse(area.value);value.metadata.game.landscape=design.landscape;value.worlds.main.entities=design.entities;await open(validateGameProject(value));dialog.close();}catch(e){error.textContent=e.message;}};
      dialog.append(title,area,error,apply,cancel);document.body.append(dialog);dialog.onclose=()=>dialog.remove();dialog.showModal();
    };
    publish.onclick=async()=>{try{if(!ready||!active())throw Error('Wait for the world viewport.');if(acknowledged!==JSON.stringify(project()))throw Error('Save your current edits before publishing.');const runtime=frame.contentWindow.ZGE.engine.world.getResource('game.project');runtime.drawEditor();const src=runtime.game.renderer.domElement,thumb=document.createElement('canvas');thumb.width=720;thumb.height=Math.round(720*src.height/src.width);thumb.getContext('2d').drawImage(src,0,0,thumb.width,thumb.height);const cover=thumb.toDataURL('image/jpeg',.84).split(',')[1];const response=await fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({token,action:'publish',baseRevision,cover})});const data=await response.json();if(!response.ok)throw Error(data.error);status('Published '+source.name+' r'+baseRevision);}catch(e){status(e.message,true);}};
  }
  $('#reload').onclick=async event=>{if(!active())return original.reload?.(event);try{await open(await load());}catch(error){status(error.message,true);}};
  $('#export').onclick=event=>{if(!active())return original.export?.(event);try{const blob=new Blob([JSON.stringify(project(),null,2)],{type:'application/json'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='zeknova.project.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);status('Exported the editable ZekNova game project.');}catch(error){status(error.message,true);}};
  $('#add').onclick=event=>{
    if(!active())return original.add?.(event);
    try{editable();const [kind,type]=palette.value.split(':'),spawn=state.scene.findEntity('spawn')?.components.transform.position??[0,0,6];
      const e=gameEntity({id:'entity-'+state.scene.serialize().nextId,name:kind==='building'?(HUMAN_BUILDINGS[type]?.label||type):kind==='resource'?type+' deposit':'World prop',kind,type,position:[spawn[0]+5,kind==='resource'?1:0,spawn[2]+5],color:kind==='resource'?'#72d6e8':'#c2b07c'});
      state.selection=state.scene.createEntity({name:e.name,components:e.components}).id;state.selections=new Set([state.selection]);refresh();status('Placed a ZekNova object. Drag its gizmo or edit its transform.');
    }catch(error){status(error.message,true);}
  };
  $('#duplicate').onclick=event=>{if(!active())return original.duplicate?.(event);try{editable();const e=state.scene.findEntity(state.selection),kind=e?.components.zeknova?.kind;if(!['building','resource','prop'].includes(kind))throw Error('Duplicate buildings, resource deposits or props. Move existing trees and rocks with their transforms.');const c=structuredClone(e.components);c.zeknova.sourceId='';c.transform.position[0]+=3;state.selection=state.scene.createEntity({name:e.name+' copy',components:c}).id;state.selections=new Set([state.selection]);refresh();}catch(error){status(error.message,true);}};
  $('#delete').onclick=event=>{if(active()&&['mission','objective'].includes(state.scene.findEntity(state.selection)?.components.zeknova.kind)){try{editable();missions.deleteEntity(state.selection);}catch(error){status(error.message,true);}return;}return original.delete?.(event);};
  $('#play').onclick=event=>active()?play():original.play?.(event);
  $('#focus').onclick=event=>active()?send('focus',{}):original.focus?.(event);
  $('#view-reset').onclick=event=>active()?send('resetView',{}):original['view-reset']?.(event);
  const sendTool=()=>send('tool',{mode:$('#tool-mode').value,space:$('#tool-space').value,snap:$('#snap').checked,increment:$('#snap-increment').valueAsNumber});
  for(const id of ['tool-mode','tool-space','snap','snap-increment'])$('#'+id).addEventListener('change',()=>{if(active())sendTool();});
  const onMessage=event=>{
    const data=event.data;if(!frame||event.source!==frame.contentWindow||event.origin!==location.origin||data?.channel!==EDITOR_CHANNEL||data.token!==bridge)return;
    try{
      if(data.type==='ready'){
        const captured=validateGameProject(data.payload.project),authored=new Set(source.worlds.main.entities.map(e=>e.id));
        baseline=captured.worlds.main.entities.filter(e=>!authored.has(e.id));
        syncing=true;state.scene.restore(captured.worlds.main);ready=true;lastScene=JSON.stringify(state.scene.serialize());syncing=false;
        onCaptured();if(world&&cleanOnReady)acknowledged=JSON.stringify(project());sendTool();voxels.sync();status(`Editing the actual ZekNova world · ${captured.worlds.main.entities.length} objects · project r${baseRevision}`);
      }else if(data.type==='voxel-edit'){
        voxels.apply(data.payload);
      }else if(data.type==='voxel-mode-reset'){
        voxels.reset();
      }else if(data.type==='select'){
        state.selection=data.payload.id;state.selections=new Set([state.selection]);refresh();
      }else if(data.type==='transform'){
        state.scene.updateTransform(data.payload.id,data.payload.transform);status('ZekNova transform updated · save to retain it');
      }else if(data.type==='command'&&['undo','redo','delete','focus'].includes(data.payload.action)){
        $('#'+data.payload.action).click();
      }else if(data.type==='view'){
        status(data.payload.message);
      }else if(data.type==='error')status(data.payload.message,true);
    }catch(error){syncing=false;status(error.message,true);}
  };
  window.addEventListener('message',onMessage);
  const onShortcut=event=>{if(active()&&!['INPUT','SELECT','TEXTAREA'].includes(event.target.tagName)&&event.code==='KeyF'){event.preventDefault();event.stopImmediatePropagation();send('focus',{});}};
  window.addEventListener('keydown',onShortcut,true);
  async function load(){const response=await fetch(endpoint,{credentials:'same-origin',cache:'no-store'});const result=await response.json();if(!response.ok)throw Error(result.error||'Game project unavailable');token=result.token;source=validateGameProject(result.project);baseRevision=source.metadata.game.revision;fromServer=true;return source;}
  return {
    active,load,play,
    opened(value){
      cleanOnReady=fromServer;fromServer=false;acknowledged=null;ready=false;baseline=[];lastSelection=null;frame?.remove();frame=null;
      const enabled=isGameProject(value);document.body.classList.toggle('zeknova-project',enabled);palette.hidden=!enabled;$('#add').textContent=enabled?'＋ Add to game':'＋ Primitive';
      missions.opened(enabled);voxels.open(enabled);terrainTool.hidden=!enabled;
      $('canvas').hidden=enabled;
      for(const id of ['asset-import','asset-place','make-prefab','prefab'])$('#'+id).disabled=enabled;
      for(const id of ['grid','projection']){$('#'+id).disabled=enabled;$('#'+id).title=enabled?'The live ZekNova viewport uses the game camera and terrain.':'';}
      link.textContent=enabled?'Play ZekNova ↗':'Play ↗';link.setAttribute('href',enabled?new URL('../../?game=zeknova',import.meta.url).href:originalHref);
      if(!enabled){$('#world-label').textContent=labels.world;$('#render-label').textContent=labels.render;$('.viewport-help').textContent=labels.help;return;}
      source=structuredClone(value);baseRevision=value.metadata.game.revision;bridge=crypto.randomUUID();
      frame=document.createElement('iframe');frame.className='zeknova-game-frame';frame.title='ZekNova live game editor';frame.src=previewURL(value,'edit').href;
      $('.viewport').append(frame);$('#world-label').textContent=world?value.name+' · r'+baseRevision:'ZekNova · live game world';$('#render-label').textContent='Starting ZekNova…';
      $('.viewport-help').textContent='Click an object to select · drag its gizmo · right drag to orbit · wheel to zoom · Y is height above terrain';
      status('Opening ZekNova inside Studio. Your team saves are separate from this editor.');
    },
    refresh(){
      if(!active()||!ready||syncing)return;
      missions.refresh();
      const json=JSON.stringify(state.scene.serialize());
      if(json!==lastScene){try{const next=project();send('apply',{project:next});lastScene=json;}catch(error){status(error.message,true);}}
      if(state.selection!==lastSelection){lastSelection=state.selection;send('select',{id:state.selection});}
      const kind=state.scene.findEntity(state.selection)?.components.zeknova?.kind;
      if(['spawn','settings'].includes(kind))$('#delete').disabled=true;
      if(!['building','resource','prop'].includes(kind))$('#duplicate').disabled=true;
      for(const id of ['asset-import','asset-place','make-prefab','prefab'])$('#'+id).disabled=true;
      $('#render-label').textContent='ZekNova runtime · authoring paused';
      $('#assets').textContent='Game-native models · add buildings and resources from the toolbar';
    },
    dispose(){frame?.remove();window.removeEventListener('message',onMessage);window.removeEventListener('keydown',onShortcut,true);},
  };
}
