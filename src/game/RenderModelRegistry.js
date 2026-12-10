const familyOf=(object,kind)=>String(object?.userData?.bossId||object?.userData?.enemyType||object?.userData?.residentKind||object?.userData?.buildingType||object?.userData?.biome||kind||'unknown');
const stableHash=value=>{let hash=2166136261;for(const char of JSON.stringify(value))hash=Math.imul(hash^char.charCodeAt(0),16777619);return(hash>>>0).toString(16).padStart(8,'0')};
const meshSignature=root=>{const rows=[];root?.traverse?.(object=>{if(!object?.isMesh)return;const geometry=object.geometry,index=Number(geometry?.index?.count??0),positions=Number(geometry?.attributes?.position?.count??0),materials=(Array.isArray(object.material)?object.material:[object.material]).filter(Boolean);rows.push({role:String(object.name||object.userData?.meshRole||object.type||'mesh'),geometry:String(geometry?.type||'geometry'),vertices:positions,indices:index,triangles:Math.floor((index||positions)/3),skinned:!!object.isSkinnedMesh,materials:materials.map(material=>({type:String(material.type||'material'),transparent:!!material.transparent,map:!!material.map,normalMap:!!material.normalMap,roughnessMap:!!material.roughnessMap,metalnessMap:!!material.metalnessMap})).sort((a,b)=>JSON.stringify(a).localeCompare(JSON.stringify(b)))})});return rows.sort((a,b)=>JSON.stringify(a).localeCompare(JSON.stringify(b)))};
export const MODEL_SHARING_POLICY=Object.freeze({staticEnvironment:'geometry-share-candidate',staticBuildings:'geometry-share-candidate',residentSkinned:'per-instance-rig',enemySkinned:'per-instance-rig',bossSkinned:'per-instance-rig',materials:'clone-before-per-entity-mutation',textures:'share-read-only',unsafe:Object.freeze(['skeletons','animation-mixers','mutable-materials','cross-runtime-objects'])});
export class RenderModelRegistry{
  constructor({game}={}){this.game=game;this.records=new Map;this.pruneAt=64;this.originals=[];this.sequence=0;this.lifecycle=new Map;this.registrationEpoch=0}
  // ZGE-27-SCC.2: records used to hold every enemy, building and resident ever
  // registered (nothing called unregister), keeping despawned actors, their meshes,
  // materials and GPU bindings alive. Entries whose object has left the scene are
  // dropped before new registrations and before any read of the record set.
  attached(object){const scene=this.game?.scene;if(!scene||!object?.isObject3D)return true;for(let node=object;node;node=node.parent)if(node===scene)return true;return false}
  // A despawned enemy is gone for good (defeat, diplomacy and rehearsal paths remove it
  // from the scene and from game.enemies without disposing it). Its procedural body,
  // health bar and ring are built per enemy, and its model instance disposes only what it
  // owns, so releasing both frees the GPU resources renderer bindings were holding.
  release(object,record){
    const data=object?.userData;if(!data||data.zkReleased||data.isMissionBoss||record?.kind!=='enemy'||this.game?.enemies?.includes(object))return false;
    data.zkReleased=true;
    // The model instance owns its subtree (shared GLB geometry stays with the asset cache).
    const owned=new Set;data.hqModel?.root?.traverse?.(node=>owned.add(node));
    try{data.hqModel?.dispose?.()}catch{}
    const geometries=new Set,materials=new Set;
    object.traverse?.(node=>{if(!node.isMesh||owned.has(node))return;geometries.add(node.geometry);for(const material of[node.material].flat())if(material)materials.add(material)});
    for(const geometry of geometries)geometry?.dispose?.();for(const material of materials)material.dispose?.();
    this.released=(this.released??0)+1;return true;
  }
  // ZGE-29 D004: the amortised prune above still let dead enemies accumulate until the record
  // count doubled (and never ran when nothing new registered), so long sessions grew ~1 MB per
  // six-world travel rotation. Reconcile at despawn instead: a Three.js 'removed' event on a
  // registered root schedules a check on the next microtask (re-parenting in the same task is
  // not a despawn), then drops the record and releases what the despawned enemy owned. The
  // prune remains as the backstop for subtrees whose ancestor, not the root, was removed.
  watch(object){
    if(!object?.addEventListener||object.userData?.zkRegistryWatch)return;
    const registry=this,onRemoved=()=>queueMicrotask(()=>registry.reconcile(object));
    Object.defineProperty(object.userData,'zkRegistryWatch',{value:onRemoved,configurable:true,enumerable:false});
    object.addEventListener('removed',onRemoved);
  }
  unwatch(object){
    const onRemoved=object?.userData?.zkRegistryWatch;if(!onRemoved)return;
    object.removeEventListener?.('removed',onRemoved);delete object.userData.zkRegistryWatch;
  }
  reconcile(object){
    if(!this.game||this.attached(object))return false;
    const record=this.records.get(object);if(!record)return this.unwatch(object),false;
    // A live enemy that is only hidden or awaiting re-insertion keeps its record.
    if(record.kind==='enemy'&&this.game.enemies?.includes(object))return false;
    this.records.delete(object);this.unwatch(object);this.release(object,record);this.registrationEpoch++;
    this.reconciled=(this.reconciled??0)+1;return true;
  }
  prune(){if(!this.game?.scene)return 0;let removed=0;for(const[object,record]of this.records)if(!this.attached(object)){this.records.delete(object);this.unwatch(object);this.release(object,record);removed++}if(removed)this.registrationEpoch++;return removed}
  register(kind,object,metadata={}){if(!object)return null;if(this.records.size>=this.pruneAt){this.prune();this.pruneAt=Math.max(64,this.records.size*2)}const existing=this.records.get(object),familyId=metadata.familyId??`${kind}/${familyOf(object,kind)}`;if(existing&&existing.familyId===familyId)return existing;const record=Object.freeze({id:existing?.id??`${kind}:${++this.sequence}`,kind,familyId,owner:kind==='environment'?'environment-runtime':kind==='building'?'compatibility-runtime':'model-runtime',skinned:!!object.getObjectByProperty?.('isSkinnedMesh',true),disposalOwner:metadata.disposalOwner??(object.userData?.hqModel?'model-instance':'compatibility-runtime'),materialMutation:'clone-before-per-entity-mutation',...metadata});this.records.set(object,record);this.watch(object);this.registrationEpoch++;globalThis.dispatchEvent?.(new CustomEvent('zeknova:model-created',{detail:record}));return record}
  deriveRequirements(fixture){const counts=new Map,add=(family,count=1,kind=family.split('/')[0])=>{const current=counts.get(family)??{familyId:family,kind,expected:0};current.expected+=count;counts.set(family,current)};add(`environment/${fixture.biome}`,1,'environment');if(fixture.residentCount)add('resident/production',fixture.residentCount);for(const enemy of fixture.enemies)add(`enemy/${enemy.type}`);for(const building of fixture.buildingState)add(`building/${building.type}`);if(fixture.boss)add(`boss/${fixture.boss.id}`);for(const[owner,count]of Object.entries(fixture.projectileState))if(count)add(`projectile/${owner}`,Number(count));return[...counts.values()].sort((a,b)=>a.familyId.localeCompare(b.familyId))}
  declareRequirements(fixture){this.lifecycle.clear();for(const requirement of this.deriveRequirements(fixture))this.lifecycle.set(requirement.familyId,{...requirement,state:'DECLARED',requested:requirement.expected,created:0,registered:0,ready:0,failed:0,lod:{full:0,suppressed:0}});return this.lifecycle}
  markFamily(familyId,state,amount=1){const row=this.lifecycle.get(familyId);if(!row)return false;row.state=state;if(state==='FAILED')row.failed+=amount;return true}
  refreshResidency({fixture,environmentReady=true}={}){
    const game=this.game;
    for(const row of this.lifecycle.values())Object.assign(row,{created:0,registered:0,ready:0,failed:row.failed??0,lod:{full:0,lightweight:0,procedural:0,suppressed:0}});
    const registerReady=(family,object,{ready=true,lod='full'}={})=>{const row=this.lifecycle.get(family);if(!row||!object)return;row.created++;row.registered++;if(ready)row.ready++;row.lod[lod]=(row.lod[lod]??0)+1;this.register(row.kind,object,{familyId:family,lod})};
    for(const resident of game?.residentNPCs??[]){const suppressed=resident.visible===false,lightweight=!suppressed&&resident.userData?.hqDesired===false;registerReady('resident/production',resident,{ready:suppressed||lightweight||!!resident.userData?.hqModel,lod:suppressed?'suppressed':lightweight?'lightweight':'full'})}
    for(const enemy of game?.enemies??[]){if(enemy.userData?.isMissionBoss)continue;const type=String(enemy.userData?.enemyType??'unknown'),family=`enemy/${type}`,suppressed=enemy.visible===false,procedural=type==='burrower';registerReady(family,enemy,{ready:suppressed||procedural||!!enemy.userData?.hqModel||!!enemy.userData?.skipEnemyHqModel,lod:suppressed?'suppressed':procedural?'procedural':'full'})}
    for(const child of game?.buildings?.group?.children??[])registerReady(`building/${child.userData?.buildingType??game.buildings.records.find(r=>r.id===child.userData?.buildingId)?.type??'unknown'}`,child);
    const boss=game?.bossManager?.active&&game.bossManager.boss;if(boss)registerReady(`boss/${boss.userData?.bossId}`,boss,{ready:!!boss.userData?.bossHqModel});
    for(const projectile of game?.enemyProjectiles??[])if(projectile.fixtureOwner)registerReady(`projectile/${projectile.fixtureOwner}`,projectile.mesh);
    const envFamily=`environment/${fixture?.biome}`;if(environmentReady)registerReady(envFamily,game?.aoEnvironment?.group??game?.terrain?.group??game?.scene,{ready:true});
    for(const row of this.lifecycle.values())row.state=row.failed?'FAILED':row.ready===row.expected&&row.registered===row.expected?'READY':row.registered?'REGISTERED':'REQUESTED';
    return this.readiness()
  }
  readiness(){const families=[...this.lifecycle.values()].map(row=>Object.freeze({...row,lod:Object.freeze({...row.lod})})),missing=families.filter(row=>row.ready<row.expected&&!row.failed).map(row=>row.familyId),failed=families.filter(row=>row.failed).map(row=>row.familyId);return Object.freeze({renderReady:families.length>0&&!missing.length&&!failed.length,requiredFamilies:families.length,readyFamilies:families.filter(row=>row.state==='READY').length,missing:Object.freeze(missing),failed:Object.freeze(failed),registrationEpoch:this.registrationEpoch,families:Object.freeze(families)})}
  residencyDigest(){const families=[];for(const row of this.lifecycle.values())families.push({familyId:row.familyId,expected:row.expected,registered:row.registered,ready:row.ready,lod:row.lod});families.sort((a,b)=>a.familyId.localeCompare(b.familyId));const canonical={families};return Object.freeze({hash:stableHash(canonical),canonical})}
  residencyDigestV2(){this.prune();const families=[];for(const row of this.lifecycle.values()){const records=[...this.records.entries()].filter(([,record])=>record.familyId===row.familyId);families.push({familyId:row.familyId,expected:row.expected,registered:row.registered,ready:row.ready,lod:row.lod,meshes:records.flatMap(([object])=>meshSignature(object))})}families.sort((a,b)=>a.familyId.localeCompare(b.familyId));const canonical={version:'resource-residency-v2',families};return Object.freeze({hash:stableHash(canonical),canonical})}
  wrap(owner,key,kind,resolve=result=>result){if(!owner||typeof owner[key]!=='function')return false;const original=owner[key],registry=this;owner[key]=function(...args){const result=original.apply(this,args);Promise.resolve(result).then(value=>registry.register(kind,resolve(value,args,this))).catch(()=>{});return result};this.originals.push(()=>owner[key]=original);return true}
  install(){const game=this.game;for(const resident of game?.residentNPCs??[])this.register('resident',resident);for(const enemy of game?.enemies??[])this.register(enemy.userData?.isMissionBoss?'boss':'enemy',enemy);for(const child of game?.buildings?.group?.children??[])this.register('building',child);for(const child of game?.environmentGroup?.children??[])this.register('environment',child);this.wrap(game,'spawnEnemy','enemy',(_,__,owner)=>owner.enemies?.at(-1));this.wrap(game?.bossManager,'startEncounter','boss',(_,__,owner)=>owner.boss);this.wrap(game?.buildings,'addRecord','building',(_,args,owner)=>owner.group?.children?.find(child=>child.userData?.buildingId===args[0]?.id));return this}
  snapshot(){this.prune();const families={};for(const record of this.records.values())families[record.familyId]=(families[record.familyId]??0)+1;return Object.freeze({models:this.records.size,families:Object.freeze(families),policy:MODEL_SHARING_POLICY})}
  unregister(object,{dispose=false}={}){const record=this.records.get(object);if(!record)return false;this.records.delete(object);this.unwatch(object);if(dispose&&record.disposalOwner==='model-instance')object.userData?.hqModel?.dispose?.();return true}
  dispose(){for(const restore of this.originals.reverse())restore();this.originals=[];for(const object of this.records.keys())this.unwatch(object);this.records.clear();this.game=null}
}
