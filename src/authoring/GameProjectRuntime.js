import { Raycaster, Vector2, Vector3, BoxGeometry, SphereGeometry, MeshStandardMaterial, Mesh, BoxHelper } from '../../assets/vendor/three.module.min.js';
import { EDITOR_CHANNEL, gameEntity, validateGameProject, RESOURCE_TYPES, isVoxel } from './GameProject.js';
import { isScriptedConfrontationActor } from '../game/GameMode.js';
import { createObjectiveMarker, updateObjectiveMarker, MissionRuntime } from './MissionRuntime.js';
import { missionSequence } from './MissionProject.js';
import { OFFICER_RADIUS } from '../game/OfficerScale.js';
import { installVoxelTerrain, voxelBrushPosition } from './VoxelTerrain.js';
import { applyTerrain3DHeightmap, decodeTerrain3DHeightmap } from './Terrain3DHeightmap.js';
import { buildingCollisionRadius } from '../world/Collision.js';

const sourceKey = (kind,id) => kind + ':' + id;
export class GameProjectRuntime {
  constructor({game,session}) { this.game=game;this.session=session;this.bindings=new Map();this.sources=new Map();this.created=new Set();this.privateMaterials=new Map(); }
  index() {
    const g=this.game,p=this.session.project;
    this.bindings.clear();this.sources.clear();
    const add=(entity,object,record=null)=>{const binding={entity,object,record,baseEntity:structuredClone(entity)};this.bindings.set(entity.id,binding);if(entity.components.zeknova.sourceId)this.sources.set(sourceKey(entity.components.zeknova.kind,entity.components.zeknova.sourceId),binding);};
    const pose=(object)=>({position:[object.position.x,object.position.y-g.terrain.heightAt(object.position.x,object.position.z),object.position.z],rotation:[object.rotation.x,object.rotation.y,object.rotation.z],scale:object.scale.toArray(),...(object.material?.color?{color:'#'+object.material.color.getHexString()}: {})});
    for(const e of p.worlds.main.entities)if(['settings','spawn'].includes(e.components.zeknova.kind))add(structuredClone(e),e.components.zeknova.kind==='spawn'?g.player.group:null);
    for(const record of g.buildings.records){const object=g.buildings.group.children.find(o=>o.userData.buildingId===record.id);if(object)add(gameEntity({id:'world-building-'+record.id,name:record.type,kind:'building',type:record.type,sourceId:record.id,...pose(object)}),object,record);}
    for(const [kind,list,key] of [['tree',g.terrain.harvestableTrees,'treeId'],['rock',g.terrain.mineableRocks,'rockId'],['resource',g.terrain.resourceNodes,'resourceId']]){
      (list??[]).forEach((object,i)=>{const id=String(object.userData[key]??`${kind}-${i}`);add(gameEntity({id:`world-${kind}-${i}`,name:object.userData.studioName||`${kind==='resource'?(object.userData.resource||'Resource'):kind} ${i+1}`,kind,type:kind==='resource'?(object.userData.resource||'minerals'):'',sourceId:id,amount:Number(object.userData.amount??10),enabled:object.visible!==false,...pose(object)}),object);});
    }
  }
  transform(object,entity) {
    const t=entity.components.transform,z=entity.components.zeknova;
    object.position.set(t.position[0],t.position[1]+(z.grounded?this.game.terrain.heightAt(t.position[0],t.position[2]):0),t.position[2]);
    object.rotation.set(...t.rotation);object.scale.set(...t.scale);object.visible=z.enabled&&!entity.components.editor?.hidden;
    object.userData.studioEntityId=entity.id;object.userData.studioName=entity.name;
    if(z.kind==='tree')this.game.terrain.updateTreeInstance?.(object);
    if(!z.type.startsWith('kit:')&&['prop','resource'].includes(z.kind)&&object.material?.color&&'#'+object.material.color.getHexString()!==z.color.toLowerCase()){
      if(!this.created.has(object)&&!this.privateMaterials.has(object)){this.privateMaterials.set(object,object.material);object.material=object.material.clone();}
      object.material.color.set(z.color);
    }
    if(z.kind==='resource'){object.userData.resource=z.type;object.userData.amount=z.amount;object.userData.baseY=object.position.y;}
    if(z.kind==='objective')updateObjectiveMarker(object,entity);
  }
  add(entity) {
    const g=this.game,z=entity.components.zeknova,t=entity.components.transform;
    let object,record=null;
    if(z.kind==='building'){
      const id='studio-'+entity.id;
      record=g.buildings.records.find(r=>r.id===id);
      if(!record){record={id,type:z.type,x:t.position[0],y:g.terrain.heightAt(t.position[0],t.position[2])+t.position[1],z:t.position[2],rotation:t.rotation[1],level:1,health:1000,maxHealth:1000,healthUpdatedAt:0};g.buildings.addRecord(record);}
      object=g.buildings.group.children.find(o=>o.userData.buildingId===id);
    } else if(z.kind==='objective'&&this.session.preview){
      object=createObjectiveMarker(entity);g.scene.add(object);this.created.add(object);
    } else if(z.kind==='prop'&&z.type.startsWith('kit:')&&this.landscape){
      object=this.landscape.create(z.type);if(object){object.name=entity.name;g.scene.add(object);this.created.add(object);}
    } else if(['resource','prop'].includes(z.kind)) {
      const geometry=z.kind==='resource'?new SphereGeometry(.65,12,8):new BoxGeometry(1,1,1);
      object=new Mesh(geometry,new MeshStandardMaterial({color:z.color,roughness:.65,metalness:.15}));
      object.name=entity.name;g.scene.add(object);this.created.add(object);
      if(z.kind==='resource'){g.terrain.resourceNodes.push(object);object.userData.resourceId='studio-'+entity.id;}
    }
    if(!object)return null;
    const binding={entity:structuredClone(entity),object,record};this.bindings.set(entity.id,binding);return binding;
  }
  updateBinding(binding,entity) {
    const g=this.game,z=entity.components.zeknova;
    if(binding.record&&binding.record.type!==z.type){
      binding.object.removeFromParent();binding.record.type=z.type;
      const index=g.buildings.records.indexOf(binding.record);if(index>=0)g.buildings.records.splice(index,1);
      g.buildings.addRecord(binding.record);
      binding.object=g.buildings.group.children.find(o=>o.userData.buildingId===binding.record.id);
    }
    binding.entity=structuredClone(entity);this.transform(binding.object,entity);
    if(binding.record){Object.assign(binding.record,{x:binding.object.position.x,y:binding.object.position.y,z:binding.object.position.z,rotation:binding.object.rotation.y});const records=g.buildings.records,index=records.indexOf(binding.record);if(!binding.object.visible&&index>=0)records.splice(index,1);else if(binding.object.visible&&index<0)records.push(binding.record);}
  }
  apply(project,{initial=false}={}) {
    project=validateGameProject(project);const previousIds=new Set((this.project?.worlds.main.entities??[]).map(e=>e.id));this.project=project;const currentIds=new Set(project.worlds.main.entities.map(e=>e.id));
    const g=this.game,seen=new Set();
    for(const entity of project.worlds.main.entities){
      const z=entity.components.zeknova;
      if(z.kind==='settings'){
        const settings=entity.components.zeknovaSettings;g.authoredSettings=settings;
        if(initial&&settings.applyStartingResources&&!this.session.hasSavedGame)for(const key of RESOURCE_TYPES)g.simulation.resources[key]=settings[key];
        if(!settings.training||this.session.mode==='edit')g.openingExperience?.teardown();
        continue;
      }
      if(z.kind==='mission')continue;
      if(z.kind==='spawn'&&initial&&(g.qaGameplayState || (this.session.hasSavedGame&&!this.session.preview)))continue;
      let binding=this.bindings.get(entity.id)||this.sources.get(sourceKey(z.kind,z.sourceId));
      if(!binding)binding=this.add(entity);
      if(!binding)continue;
      // Campaign damage and destruction stay owned by the saved game.
      if(initial&&!this.session.preview&&binding.record&&Number(binding.record.health??1000)<=0)continue;
      this.bindings.set(entity.id,binding);seen.add(binding);this.updateBinding(binding,entity);
    }
    for(const binding of new Set(this.bindings.values()))if(binding.object&&previousIds.has(binding.entity.id)&&!currentIds.has(binding.entity.id)&&!['settings','spawn'].includes(binding.entity.components.zeknova.kind)){
      if (binding.baseEntity) this.updateBinding(binding, binding.baseEntity);
      else if (isVoxel(binding.entity)) {
        this.bindings.delete(binding.entity.id);
        this.created.delete(binding.object);
        binding.object.removeFromParent();
        binding.object.geometry.dispose();
        binding.object.material.dispose();
      } else {
        binding.object.visible = false;
        const index = g.buildings.records.indexOf(binding.record);
        if (index >= 0) g.buildings.records.splice(index, 1);
      }
    }
    this.landscape?.collisions(this.bindings);
    this.voxelTerrain?.update(this.bindings);
    g.terrain.rebuildSpatialIndex?.();g.terrain.rebuildWorldObstacleIndexes?.(true);
    if(initial&&this.session.mode!=='edit'&&g.terrain.findSafeSpawn&&!g.qaGameplayState){
      const spawn=project.worlds.main.entities.find(e=>e.components.zeknova.kind==='spawn');
      const position=g.player.group.position;
      const obstructed=(x,z)=>g.terrain.isObstacleAt?.(x,z,OFFICER_RADIUS)
        || (g.terrain.isWaterAt?.(x,z,OFFICER_RADIUS)&&!g.resolveWaterTraversal?.(x,z));
      if((this.session.hasSavedGame||spawn?.components.zeknova.grounded)&&obstructed(position.x,position.z)){
        const safe=g.terrain.findSafeSpawn(position.x,position.z);
        if(safe&&!obstructed(safe.x,safe.z)){
          g.spawnRecovery={requested:position.toArray(),landed:safe.toArray()};
          position.copy(safe);
          g.player.setMoveTarget?.(null);
          g.alignExploreCameraToPlayer?.();
        }
      }
    }
    // Utility links also cache coordinates; moving a structure keeps the count unchanged.
    delete g.buildings.zkUtilityIndexedCount;
    for(const mesh of Object.values(g.terrain.treeInstanceMeshes??{})){mesh.computeBoundingBox?.();mesh.computeBoundingSphere?.();}
    g.updateHud?.(true);
    return this.capture();
  }
  capture() {
    const project=structuredClone(this.project??this.session.project),entities=[],objects=new Set();
    const authoredIds=new Set(project.worlds.main.entities.map(e=>e.id));
    entities.push(...project.worlds.main.entities.filter(e=>['settings','mission'].includes(e.components.zeknova.kind)).map(e=>structuredClone(e)));
    if(!this.session.preview)entities.push(...project.worlds.main.entities.filter(e=>e.components.zeknova.kind==='objective').map(e=>structuredClone(e)));
    for(const binding of this.bindings.values()){
      if(!binding.baseEntity&&!authoredIds.has(binding.entity.id))continue;
      if(!binding.object||objects.has(binding.object))continue;objects.add(binding.object);
      const e=structuredClone(binding.entity),o=binding.object,z=e.components.zeknova;
      // Studio already receives resource transforms from the editor. The live
      // pickup pose includes hover and spin animation during viewport startup.
      const editorResource = this.session.mode === 'edit' && z.kind === 'resource';
      if(z.kind!=='spawn' && !editorResource)e.components.transform={position:[o.position.x,o.position.y-(z.grounded?this.game.terrain.heightAt(o.position.x,o.position.z):0),o.position.z],rotation:[o.rotation.x,o.rotation.y,o.rotation.z],scale:o.scale.toArray()};
      if(z.kind!=='objective')e.components.zeknova.enabled=o.visible!==false;entities.push(e);
    }
    project.worlds.main={schema:'zge.sdk.scene.v1',id:'main',revision:0,nextId:Math.max(project.worlds.main.nextId??1,1,...entities.map(e=>Number(/^entity-(\d+)$/.exec(e.id)?.[1]??0)+1)),entities};return project;
  }
  async install() {
    if(!this.session)return this;
    const game = this.game;
    const authoredLandscape = this.session.project.metadata.game.landscape;
    const wasPaused = game.paused;
    game.paused = true;
    try {
      if (authoredLandscape) {
        game.usesAuthoredEnvironment = true;
        this.landscape = await (await import('./WorldLandscape.js')).installLandscape(game, this.session.project);
      } else {
        if (this.session.mode === 'edit') {
          // Studio captures the native objects for editing, including streamed replacements.
          await game.environmentReady;
        }
        const map = this.session.project.metadata.game.terrain3d;
        if (map) {
          const terrain = game.terrain;
          const anchors = new Set([
            ...terrain.harvestableTrees, ...terrain.mineableRocks, ...terrain.resourceNodes,
            ...game.buildings.group.children, ...(terrain.powerUpNodes ?? []), ...(terrain.localSettlementFallbacks ?? []).flat(),
            game.player.group,
          ]);
          const offsets = new Map(Array.from(anchors, object => [
            object, object.position.y - terrain.heightAt(object.position.x, object.position.z),
          ]));
          applyTerrain3DHeightmap(terrain, decodeTerrain3DHeightmap(map));
          for (const [object, offset] of offsets) {
            object.position.y = terrain.heightAt(object.position.x, object.position.z) + offset;
            if (object.userData.treeId) terrain.updateTreeInstance?.(object);
            if (object.userData.resource) object.userData.baseY = object.position.y;
            const record = game.buildings.records.find(item => item.id === object.userData.buildingId);
            if (record) record.y = object.position.y;
          }
        }
      }
      this.index();
      this.voxelTerrain = installVoxelTerrain(game.terrain);
      this.apply(this.session.project, { initial: true });
    } finally {
      game.paused = wasPaused;
    }
    if (this.session.mode !== 'edit' && typeof game.buildings.isValidSite === 'function') {
      const original = this.siteOriginal = game.buildings.isValidSite;
      this.siteClearance = function(type, x, z, terrain) {
        if (!original.call(this, type, x, z, terrain)) return false;
        if (type === 'bridge' || type === 'boat') return true;
        const position = game.player.group.position;
        return Math.hypot(x - position.x, z - position.z) >= buildingCollisionRadius(type) + OFFICER_RADIUS;
      };
      game.buildings.isValidSite = this.siteClearance;
    }
    const original=this.game.processEnemySpawning;
    if(typeof original==='function'){this.spawnOriginal=original;const runtime=this;this.spawnGate=function(...args){if(runtime.game.authoredSettings?.ambientThreats===false)return;return original.apply(this,args);};this.game.processEnemySpawning=this.spawnGate;}
    this.threatGates=[];
    for(const name of ['updateEnemies','updateEnemyUnit','updateEnemyProjectiles'])if(typeof this.game[name]==='function'){
      const original=this.game[name],runtime=this;
      const wrapper=function(...args){if(runtime.game.authoredSettings?.ambientThreats===false){if(name==='updateEnemyUnit'&&!isScriptedConfrontationActor(args[0]))return;if(name!=='updateEnemyUnit'&&!(runtime.game.enemies??[]).some(isScriptedConfrontationActor))return;}return original.apply(this,args);};
      this.threatGates.push({name,original,wrapper});this.game[name]=wrapper;
    }
    if(this.session.mode==='edit')await this.installEditor();
    if(this.session.preview&&this.session.mode==='play'&&missionSequence(this.session.project).some(m=>m.objectives.length))this.missions=new MissionRuntime({game:this.game,session:this.session,bindings:this.bindings}).install();
    if(!this.session.preview&&!this.session.campaign){const host=document.querySelector('.pause-card');if(host){const link=document.createElement('a');link.className='studio-edit-link';link.href=new URL('../../examples/studio/',import.meta.url).href;link.target='_blank';link.rel='noopener';link.textContent='Edit ZekNova in Studio ↗';host.append(link);this.editLink=link;}}
    if(this.session.preview){const badge=document.createElement('div');badge.className='studio-preview-badge';badge.textContent=this.session.mode==='edit'?'ZEKNOVA STUDIO · EDITING':'STUDIO PLAYTEST · SEPARATE FROM TEAM SAVES';document.body.append(badge);this.badge=badge;}
    if(this.landscape&&this.session.preview&&this.session.mode!=='edit'){
      const select=document.createElement('select');select.setAttribute('aria-label','World survey');
      select.add(new Option('Explore on foot',''));
      if(this.landscape.surveyEnabled)for(const key of Object.keys(this.landscape.views))select.add(new Option('Survey · '+key,key));
      for(const key of Object.keys(this.landscape.views).filter(k=>k!=='overview'))select.add(new Option('Travel · '+key,'visit/'+key));
      for(const encounter of this.landscape.land.encounters??[])select.add(new Option('Travel · '+encounter.biome+' patrol','visit/'+encounter.id));
      if(this.landscape.land.trail)select.add(new Option('Trace · '+this.landscape.land.trail.name,'trail'));
      for(const g of this.landscape.guardians)select.add(new Option('Rehearse · '+g.bossName,'boss/'+g.number));
      select.onchange=()=>{const [mode,key]=select.value.split('/');if(mode==='trail'){this.landscape.trace();select.value='';}else if(mode==='visit'){this.landscape.visit(key);select.value='';}else if(mode==='boss'){this.landscape.rehearse(Number(key)-1);select.value='';}else this.landscape.view(mode);};
      this.badge.replaceChildren(document.createTextNode(this.session.project.name+' · Solo exploration '),select);
      this.badge.style.pointerEvents='auto';
    }
    if(this.session.mode!=='edit'){
      const host=this.badge??document.querySelector('.pause-card');
      if(host){const library=document.createElement('a');library.href=new URL('../../#worlds',import.meta.url);library.className='studio-edit-link';library.textContent='World Library';host.append(library);this.libraryLink=library;}
    }
    document.documentElement.dataset.gameProjectRevision=String(this.session.project.metadata.game.revision);
    return this;
  }
  async installEditor() {
    const [{TransformControls},{OrbitControls}]=await Promise.all([import('../../node_modules/three/examples/jsm/controls/TransformControls.js'),import('../../node_modules/three/examples/jsm/controls/OrbitControls.js')]);
    const g=this.game,canvas=g.renderer.domElement;
    document.documentElement.dataset.studioMode='edit';canvas.removeEventListener('pointerdown',g.onPointerDown);g.paused=true;g.mode='command';g.player.clearControls?.();g.player.setMoveTarget?.(null);g.controls.enabled=false;
    this.legacyControlsUpdate=g.controls.update;g.controls.update=()=>true;
    // Keep the editor camera independent of delayed gameplay camera resets.
    // Clone the native camera so the existing renderer retains its own types.
    const camera=g.camera.clone();this.editorCamera=camera;
    camera.position.set(65,100,95);camera.lookAt(new Vector3(0,0,0));
    const render=g.renderer.render,runtime=this;this.legacyRender=render;
    this.editorRender=function(scene,view,...args){if(view===g.camera){if(!runtime.forceEditorRender)return;if(camera.aspect!==view.aspect){camera.aspect=view.aspect;camera.updateProjectionMatrix();}view=camera;}return render.call(this,scene,view,...args);};
    g.renderer.render=this.editorRender;
    this.orbit=new OrbitControls(camera,canvas);this.orbit.enableDamping=false;this.orbit.maxDistance=180;this.orbit.minDistance=3;
    this.drawEditor=()=>{if(this.disposed)return;g.scene.updateMatrixWorld(true);camera.updateMatrixWorld(true);this.forceEditorRender=true;try{g.renderer.render(g.scene,g.camera);}finally{this.forceEditorRender=false;}};
    this.orbit.addEventListener('change',this.drawEditor);
    this.gizmo=new TransformControls(camera,canvas);g.scene.add(this.gizmo.getHelper());
    this.gizmo.addEventListener('change',this.drawEditor);
    this.highlight=new BoxHelper(undefined,0xa7e486);this.highlight.visible=false;g.scene.add(this.highlight);
    const token=new URLSearchParams(location.search).get('bridge');this.token=token;
    this.send=(type,payload={})=>parent.postMessage({channel:EDITOR_CHANNEL,token,type,payload},location.origin);
    const ray=new Raycaster(),pointer=new Vector2();let down=null,dragging=false;
    const useVoxelTool = () => {
      const editable = [...new Set(this.bindings.values())].filter(binding => binding.object?.visible && isVoxel(binding.entity));
      const terrainHit = ray.intersectObject(g.terrain.mesh, false)[0];
      let voxelHit = ray.intersectObjects(editable.map(binding => binding.object), false)[0];
      if (voxelHit && terrainHit && terrainHit.distance < voxelHit.distance) voxelHit = null;
      if (this.voxelTool === 'add' && (voxelHit || terrainHit)) {
        this.send('voxel-edit', { action: 'add', position: voxelBrushPosition(terrainHit, voxelHit, g.terrain) });
      } else if (voxelHit && ['paint', 'erase'].includes(this.voxelTool)) {
        const target = editable.find(binding => binding.object === voxelHit.object);
        this.send('voxel-edit', { action: this.voxelTool, id: target.entity.id });
      }
    };
    const pick=event=>{if(event.button!==0||dragging)return;const r=canvas.getBoundingClientRect();pointer.set((event.clientX-r.left)/r.width*2-1,-(event.clientY-r.top)/r.height*2+1);ray.setFromCamera(pointer,camera);
      if(this.pendingPlacement){const binding=this.bindings.get(this.pendingPlacement),hit=ray.intersectObject(g.terrain.mesh,false)[0];if(binding&&hit){const id=this.pendingPlacement;this.pendingPlacement=null;const transform=structuredClone(binding.entity.components.transform);transform.position=[hit.point.x,transform.position[1],hit.point.z];this.send('transform',{id,transform});}return;}
      if (this.voxelTool) { useVoxelTool(); return; }
      if(this.gizmo.axis)return;const bindings=[...new Set(this.bindings.values())].filter(b=>b.object?.visible),instances=Object.values(g.terrain.treeInstanceMeshes??{});const hit=ray.intersectObjects([...bindings.map(b=>b.object),...instances],true)[0];if(!hit)return;const binding=bindings.find(b=>{if(instances.includes(hit.object)&&b.entity.components.zeknova.kind==='tree')return b.object.userData.treeIndex===hit.instanceId;for(let o=hit.object;o;o=o.parent)if(o===b.object)return true;return false;});if(binding){this.select(binding.entity.id);this.send('select',{id:binding.entity.id});}};
    this.pointerDown=event=>{down={x:event.clientX,y:event.clientY};};
    this.pointerUp=event=>{if(down&&Math.hypot(event.clientX-down.x,event.clientY-down.y)<4)pick(event);down=null;};
    canvas.addEventListener('pointerdown',this.pointerDown);canvas.addEventListener('pointerup',this.pointerUp);
    this.blockGameInput=event=>{
      const action=(event.ctrlKey||event.metaKey)&&event.code==='KeyZ'?(event.shiftKey?'redo':'undo'):event.code==='Delete'?'delete':event.code==='KeyF'?'focus':null;
      if(event.code==='Escape'&&this.pendingPlacement){this.pendingPlacement=null;this.select(this.selected);this.drawEditor();this.send('view',{message:'Marker placement cancelled.'});}
      if(event.code==='Escape'&&this.voxelTool)this.send('voxel-mode-reset');
      if(action)this.send('command',{action});
      if(action||['KeyW','KeyA','KeyS','KeyD','KeyE','Space','Tab','KeyP','Escape'].includes(event.code)){event.preventDefault();event.stopImmediatePropagation();}
    };
    window.addEventListener('keydown',this.blockGameInput,true);
    this.onDrag=event=>{dragging=event.value;this.orbit.enabled=!event.value;if(!event.value&&this.selected){const binding=this.bindings.get(this.selected),o=binding?.object;if(!o)return;const z=binding.entity.components.zeknova;this.send('transform',{id:this.selected,transform:{position:[o.position.x,o.position.y-(z.grounded?g.terrain.heightAt(o.position.x,o.position.z):0),o.position.z],rotation:[o.rotation.x,o.rotation.y,o.rotation.z],scale:o.scale.toArray()}});}};
    this.gizmo.addEventListener('dragging-changed',this.onDrag);
    this.onObjectChange=()=>{const binding=this.bindings.get(this.selected);if(binding?.entity.components.zeknova.kind==='tree')g.terrain.updateTreeInstance?.(binding.object);if(binding?.object)this.highlight.setFromObject(binding.object);this.drawEditor();};
    this.gizmo.addEventListener('objectChange',this.onObjectChange);
    this.onMessage=event=>{
      const data=event.data;if(event.source!==parent||event.origin!==location.origin||data?.channel!==EDITOR_CHANNEL||data.token!==token)return;
      try{
        if(data.type==='apply'){this.apply(data.payload.project);if(this.selected)this.select(this.selected);}
        else if(data.type==='select')this.select(data.payload.id);
        else if (data.type === 'voxel-tool') {
          this.voxelTool = ['add','paint','erase'].includes(data.payload.mode) ? data.payload.mode : null;
          if (this.voxelTool) this.pendingPlacement = null;
          canvas.style.cursor = this.voxelTool ? 'crosshair' : '';
          this.select(this.selected);
        }
        else if(data.type==='placeObjective'){this.voxelTool=null;canvas.style.cursor='';this.send('voxel-mode-reset');if(this.bindings.get(data.payload.id)?.entity.components.zeknova.kind!=='objective')throw Error('Select an objective marker first.');this.pendingPlacement=data.payload.id;this.gizmo.detach();}
        else if(data.type==='tool'){if(!['translate','rotate','scale'].includes(data.payload.mode))throw Error('Unknown transform tool');this.gizmo.setMode(data.payload.mode);this.gizmo.setSpace(data.payload.space==='local'?'local':'world');const snap=Number(data.payload.increment),enabled=data.payload.snap&&snap>0;this.gizmo.setTranslationSnap(enabled?snap:null);this.gizmo.setRotationSnap(enabled?snap*Math.PI/180:null);this.gizmo.setScaleSnap(enabled?snap:null);}
        else if(data.type==='resetView'){this.orbit.target.set(0,0,0);camera.position.set(65,100,95);this.orbit.update();this.send('view',{message:'Editor camera reset to the world overview.'});}
        else if(data.type==='focus'){const b=this.bindings.get(this.selected),o=b?.object;if(o){const target=o.getWorldPosition(new Vector3());this.orbit.target.copy(target);camera.position.copy(target).add(new Vector3(10,18,14));this.orbit.update();this.send('view',{message:'Focused '+b.entity.name});}}
        else if(data.type==='capture')this.send('ready',{project:this.capture()});
        this.drawEditor();
      }catch(error){this.send('error',{message:error.message});}
    };
    window.addEventListener('message',this.onMessage);
    // Paused authoring redraws on interaction rather than running a full game
    // render loop forever. Brief warm-up frames show asynchronously streamed art.
    this.streamFrames=setInterval(()=>{if(!document.hidden)this.drawEditor();},500);
    const settled=()=>{clearInterval(this.streamFrames);this.drawEditor();};
    this.streamTimeout=setTimeout(settled,60000);
    Promise.allSettled([g.aoEnvironment?.ready,g.player.hqReady].filter(p=>p?.then)).then(settled);
    this.editorResize=new ResizeObserver(this.drawEditor);this.editorResize.observe(canvas.parentElement);
    this.onEditorVisibility=()=>{if(!document.hidden)this.drawEditor();};document.addEventListener('visibilitychange',this.onEditorVisibility);
    this.orbit.update();this.drawEditor();
    this.send('ready',{project:this.capture()});
  }
  select(id) {
    if(id!==this.selected)this.pendingPlacement=null;
    this.selected=id;const object=this.bindings.get(id)?.object;
    const entity=this.bindings.get(id)?.entity;if(object&&entity?.components.zeknova.kind==='spawn')this.transform(object,entity);
    if(object&&object.visible&&!this.voxelTool){this.gizmo.attach(object);this.highlight.setFromObject(object);this.highlight.visible=true;}else{this.gizmo.detach();this.highlight.visible=false;}
  }
  dispose() {
    this.disposed=true;clearInterval(this.streamFrames);clearTimeout(this.streamTimeout);this.editorResize?.disconnect();
    if(typeof document!=='undefined')document.removeEventListener('visibilitychange',this.onEditorVisibility);
    this.missions?.dispose();
    if(this.siteClearance&&this.game.buildings.isValidSite===this.siteClearance)this.game.buildings.isValidSite=this.siteOriginal;
    if(this.game.processEnemySpawning===this.spawnGate)this.game.processEnemySpawning=this.spawnOriginal;
    for(const {name,original,wrapper} of this.threatGates??[])if(this.game[name]===wrapper)this.game[name]=original;
    if(this.legacyControlsUpdate)this.game.controls.update=this.legacyControlsUpdate;
    if(this.game.renderer?.render===this.editorRender)this.game.renderer.render=this.legacyRender;
    window.removeEventListener('message',this.onMessage);window.removeEventListener('keydown',this.blockGameInput,true);
    this.game.renderer?.domElement.removeEventListener('pointerdown',this.pointerDown);this.game.renderer?.domElement.removeEventListener('pointerup',this.pointerUp);
    this.gizmo?.getHelper().removeFromParent();this.gizmo?.dispose();this.orbit?.dispose();this.highlight?.removeFromParent();this.highlight?.geometry.dispose();this.highlight?.material.dispose();this.badge?.remove();this.editLink?.remove();this.libraryLink?.remove();
    for(const [object,original] of this.privateMaterials){object.material.dispose();object.material=original;}this.privateMaterials.clear();
    const geometries=new Set(),materials=new Set();
    for(const object of this.created){
      object.removeFromParent();object.traverse(child=>{if(child.userData.worldKit)return;if(child.geometry)geometries.add(child.geometry);for(const material of Array.isArray(child.material)?child.material:child.material?[child.material]:[])materials.add(material);});
      const index=this.game.terrain.resourceNodes.indexOf(object);if(index>=0)this.game.terrain.resourceNodes.splice(index,1);
    }
    for(const geometry of geometries)geometry.dispose();for(const material of materials)material.dispose();
    this.voxelTerrain?.dispose();this.landscape?.dispose();this.created.clear();this.bindings.clear();this.sources.clear();
  }
}
