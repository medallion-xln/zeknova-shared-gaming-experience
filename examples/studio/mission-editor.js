import { RESOURCE_TYPES, BUILDING_TYPES } from '../../src/authoring/GameProject.js';
import { missionEntity, objectiveEntity, OBJECTIVE_LABELS, commitMissionEdits } from '../../src/authoring/MissionProject.js';
import { HUMAN_BUILDINGS } from '../../src/game/Buildings.js';

export function createMissionEditor({state,refresh,status,editable,$,send}){
  const toggle=document.createElement('button');toggle.id='missions-toggle';toggle.textContent='Missions';toggle.setAttribute('aria-expanded','false');$('#export').after(toggle);
  const panel=document.createElement('section');panel.className='mission-editor';panel.hidden=true;panel.setAttribute('aria-label','Mission authoring');
  panel.innerHTML=`<div class="mission-library"><h2>Missions</h2>
    <select id="mission-select" aria-label="Mission"></select><button id="mission-new">New mission</button>
    <form id="mission-form"><label>Title<input id="mission-title" aria-label="Mission title" maxlength="200" required></label>
    <label>Briefing<textarea id="mission-description" aria-label="Mission briefing" maxlength="500" rows="2"></textarea></label>
    <label class="mission-check"><input id="mission-enabled" type="checkbox"> Enabled in playtests</label><button>Apply mission</button></form>
    <div class="mission-actions"><button id="mission-up">Earlier mission</button><button id="mission-down">Later mission</button><button id="mission-delete">Delete mission</button></div></div>
    <div class="mission-sequence"><h2>Objective sequence</h2><select id="mission-objectives" size="4" aria-label="Objective sequence"></select>
    <select id="mission-new-type" aria-label="New objective type"><option value="reach">Reach a location</option><option value="collect">Collect resources</option><option value="build">Build a structure</option></select>
    <button id="mission-add">Add objective</button><div class="mission-actions"><button id="objective-up">Move up</button><button id="objective-down">Move down</button><button id="objective-delete">Delete objective</button></div>
    <p class="mission-help">Play ZekNova runs enabled missions in this order. Collection and construction count after an objective starts. Team campaigns stay separate.</p></div>
    <form id="objective-form"><h2>Objective details</h2><div class="mission-fields">
    <label>Title<input id="objective-title" aria-label="Objective title" maxlength="200" required></label>
    <label>Requirement<select id="objective-type" aria-label="Objective type"><option value="reach">Reach a location</option><option value="collect">Collect resources</option><option value="build">Build a structure</option></select></label>
    <label class="mission-wide">Instructions<input id="objective-description" aria-label="Objective instructions" maxlength="500"></label>
    <label data-for-type="collect build">Required amount<input id="objective-target" aria-label="Required amount" type="number" min="1" max="999" step="1" required></label>
    <label data-for-type="collect">Collect resource<select id="objective-resource" aria-label="Collect resource"></select></label>
    <label data-for-type="build">Structure<select id="objective-building" aria-label="Structure type"></select></label>
    <label data-for-type="reach build">Radius (m)<input id="objective-radius" aria-label="Marker radius" type="number" min="0.5" max="80" step="0.5" required></label>
    <label>Reward<select id="objective-reward-resource" aria-label="Reward resource"></select></label>
    <label>Reward amount<input id="objective-reward-amount" aria-label="Reward amount" type="number" min="0" max="999" step="1" required></label>
    <div class="mission-wide mission-position">${['X','Y','Z'].map(axis=>`<label>Marker ${axis}<input id="objective-${axis.toLowerCase()}" aria-label="Marker ${axis}" type="number" step="any" min="${axis==='Y'?-100:-120}" max="${axis==='Y'?100:120}" required></label>`).join('')}</div>
    <label class="mission-check"><input id="objective-enabled" type="checkbox"> Objective enabled</label></div>
    <div class="mission-actions"><button>Apply objective</button><button type="button" id="objective-place">Place marker in world</button><button type="button" id="objective-spawn">Use officer spawn</button><button type="button" id="objective-focus">Focus marker</button></div></form>`;
  $('.bottom').append(panel);
  for(const id of ['objective-resource','objective-reward-resource'])for(const resource of RESOURCE_TYPES)$('#'+id).add(new Option(resource,resource));
  for(const type of BUILDING_TYPES)$('#objective-building').add(new Option(HUMAN_BUILDINGS[type]?.label??type.replaceAll('_',' '),type));
  let missionId=null,objectiveId=null,token='',enabled=false;
  const entities=()=>state.scene.entities();
  const missions=()=>entities().filter(e=>e.components.zeknova?.kind==='mission').sort((a,b)=>a.components.zeknovaMission.order-b.components.zeknovaMission.order);
  const objectives=()=>entities().filter(e=>e.components.zeknovaObjective?.missionId===missionId).sort((a,b)=>a.components.zeknovaObjective.order-b.components.zeknovaObjective.order);
  const selected=()=>state.scene.findEntity(objectiveId),mission=()=>state.scene.findEntity(missionId);
  const safe=fn=>event=>{try{event?.preventDefault();editable();fn();}catch(error){status(error.message,true);}};
  const commit=operations=>commitMissionEdits(state.scene,state.engine.exportProject(),operations);
  const update=(id,component,value)=>({type:'UpdateComponent',id,component,value,expectedExists:true});
  function choose(id){state.selection=id;state.selections=new Set([id]);token='';refresh();}
  function arrange(list,id,component,direction){const index=list.findIndex(e=>e.id===id),other=list[index+direction];if(index<0||!other)return;const entity=list[index];commit([update(entity.id,component,{...entity.components[component],order:other.components[component].order}),update(other.id,component,{...other.components[component],order:entity.components[component].order})]);status('Sequence updated · one undo restores the previous order.');}
  function deleteEntity(id){const entity=state.scene.findEntity(id);if(!entity)return;const ids=entity.components.zeknova.kind==='mission'?[id,...entities().filter(e=>e.components.zeknovaObjective?.missionId===id).map(e=>e.id)]:[id];if(ids.length>100)throw Error('Remove an objective before deleting this 100-objective mission.');commit(ids.map(id=>({type:'DeleteEntity',id,expectedExists:true})));status('Removed mission content · Undo restores it.');}
  function fieldsForType(){for(const row of panel.querySelectorAll('[data-for-type]'))row.hidden=!row.dataset.forType.split(' ').includes($('#objective-type').value);}
  toggle.onclick=()=>{const open=!document.body.classList.contains('missions-open');document.body.classList.toggle('missions-open',open);panel.hidden=!open;toggle.setAttribute('aria-expanded',String(open));token='';refresh();};
  $('#mission-new').onclick=safe(()=>{const id='entity-'+state.scene.serialize().nextId,order=Math.max(0,...missions().map(e=>e.components.zeknovaMission.order))+1,entity=missionEntity({id,name:'Mission '+(missions().length+1),order});commit([{type:'CreateEntity',...entity,expectedExists:false}]);missionId=id;objectiveId=null;choose(id);status('Mission created. Add objectives, then place their markers in the world.');});
  $('#mission-select').onchange=()=>{missionId=$('#mission-select').value;objectiveId=null;choose(missionId);};
  $('#mission-objectives').onchange=()=>{objectiveId=$('#mission-objectives').value;choose(objectiveId);};
  $('#mission-form').onsubmit=safe(()=>{const e=mission();if(!e)return;commit([{type:'RenameEntity',id:e.id,name:$('#mission-title').value,expectedExists:true},update(e.id,'zeknovaMission',{...e.components.zeknovaMission,description:$('#mission-description').value}),update(e.id,'zeknova',{...e.components.zeknova,enabled:$('#mission-enabled').checked})]);status('Mission updated.');});
  $('#mission-add').onclick=safe(()=>{if(!mission())throw Error('Create a mission first.');const id='entity-'+state.scene.serialize().nextId,e=objectiveEntity({id,missionId,type:$('#mission-new-type').value,order:Math.max(0,...objectives().map(e=>e.components.zeknovaObjective.order))+1,position:[...(state.scene.findEntity('spawn')?.components.transform.position??[0,0,6])]});commit([{type:'CreateEntity',...e,expectedExists:false}]);objectiveId=id;choose(id);status('Objective marker added. Use Place marker in world or drag its gizmo.');});
  $('#objective-form').onsubmit=safe(()=>{const e=selected();if(!e)return;const o={...e.components.zeknovaObjective,type:$('#objective-type').value,description:$('#objective-description').value,target:$('#objective-target').valueAsNumber,radius:$('#objective-radius').valueAsNumber,resource:$('#objective-resource').value,buildingType:$('#objective-building').value,rewardResource:$('#objective-reward-resource').value,rewardAmount:$('#objective-reward-amount').valueAsNumber};commit([{type:'RenameEntity',id:e.id,name:$('#objective-title').value,expectedExists:true},update(e.id,'zeknovaObjective',o),update(e.id,'zeknova',{...e.components.zeknova,enabled:$('#objective-enabled').checked}),{type:'UpdateTransform',id:e.id,value:{...e.components.transform,position:['x','y','z'].map(axis=>$('#objective-'+axis).valueAsNumber)},expectedExists:true}]);status('Objective requirements, reward and marker saved to the scene.');});
  $('#objective-type').onchange=fieldsForType;
  $('#objective-place').onclick=safe(()=>{if(selected()){choose(objectiveId);send('placeObjective',{id:objectiveId});status('Click the terrain in the game viewport to place this objective marker.');}});
  $('#objective-spawn').onclick=safe(()=>{const e=selected();if(e)commit([{type:'UpdateTransform',id:e.id,value:{...e.components.transform,position:state.scene.findEntity('spawn').components.transform.position},expectedExists:true}]);});
  $('#objective-focus').onclick=safe(()=>{if(selected()){choose(objectiveId);send('focus',{});}});
  $('#objective-up').onclick=safe(()=>arrange(objectives(),objectiveId,'zeknovaObjective',-1));$('#objective-down').onclick=safe(()=>arrange(objectives(),objectiveId,'zeknovaObjective',1));
  $('#mission-up').onclick=safe(()=>arrange(missions(),missionId,'zeknovaMission',-1));$('#mission-down').onclick=safe(()=>arrange(missions(),missionId,'zeknovaMission',1));
  $('#mission-delete').onclick=safe(()=>deleteEntity(missionId));$('#objective-delete').onclick=safe(()=>deleteEntity(objectiveId));
  return{
    deleteEntity,
    opened(active){enabled=active;toggle.hidden=!active;toggle.disabled=true;missionId=null;objectiveId=null;token='';if(!active){document.body.classList.remove('missions-open');panel.hidden=true;toggle.setAttribute('aria-expanded','false');}},
    refresh(){
      if(!enabled)return;
      toggle.disabled=false;
      const selection=state.scene.findEntity(state.selection);
      if(selection?.components.zeknova.kind==='mission')missionId=selection.id;
      if(selection?.components.zeknovaObjective){missionId=selection.components.zeknovaObjective.missionId;objectiveId=selection.id;}
      const ms=missions();if(!ms.some(e=>e.id===missionId))missionId=ms[0]?.id??null;
      const os=objectives();if(!os.some(e=>e.id===objectiveId))objectiveId=os[0]?.id??null;
      const next=[state.scene.revision,state.selection,missionId,objectiveId].join(':');if(next===token)return;token=next;
      $('#mission-select').replaceChildren(...ms.map(e=>new Option(`${e.components.zeknovaMission.order}. ${e.name}${e.components.zeknova.enabled?'':' (disabled)'}`,e.id)));$('#mission-select').value=missionId??'';
      const m=mission();$('#mission-title').value=m?.name??'';$('#mission-description').value=m?.components.zeknovaMission.description??'';$('#mission-enabled').checked=m?.components.zeknova.enabled??false;
      for(const input of $('#mission-form').elements)input.disabled=!m;
      for(const id of ['mission-add','mission-delete','mission-up','mission-down'])$('#'+id).disabled=!m;
      $('#mission-up').disabled||=ms[0]?.id===missionId;$('#mission-down').disabled||=ms.at(-1)?.id===missionId;
      $('#mission-objectives').replaceChildren(...os.map(e=>new Option(`${e.components.zeknovaObjective.order}. ${e.name}${e.components.zeknova.enabled?'':' (disabled)'}`,e.id)));$('#mission-objectives').value=objectiveId??'';
      const e=selected(),o=e?.components.zeknovaObjective;
      for(const input of $('#objective-form').elements)input.disabled=!e;
      $('#objective-title').value=e?.name??'';$('#objective-description').value=o?.description??'';$('#objective-type').value=o?.type??'reach';$('#objective-target').value=o?.target??1;$('#objective-radius').value=o?.radius??6;$('#objective-resource').value=o?.resource??'minerals';$('#objective-building').value=o?.buildingType??'power';$('#objective-reward-resource').value=o?.rewardResource??'credits';$('#objective-reward-amount').value=o?.rewardAmount??5;$('#objective-enabled').checked=e?.components.zeknova.enabled??false;
      for(const [i,axis] of ['x','y','z'].entries())$('#objective-'+axis).value=e?.components.transform.position[i]??0;
      for(const id of ['objective-up','objective-down','objective-delete'])$('#'+id).disabled=!e;
      $('#objective-up').disabled||=os[0]?.id===objectiveId;$('#objective-down').disabled||=os.at(-1)?.id===objectiveId;
      fieldsForType();
    },
  };
}
