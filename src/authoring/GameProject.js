import { decodeTerrain3DHeightmap } from './Terrain3DHeightmap.js';

export const VOXEL_TYPE = 'voxel:solid';
export const VOXEL_SIZE = 2;
export const VOXEL_LIMIT = 512;
export const isVoxel = entity => entity.components.zeknova.kind === 'prop' && entity.components.zeknova.type === VOXEL_TYPE;

export const GAME_PROJECT_SCHEMA = 'zeknova.authoring.v1';
export const EDITOR_CHANNEL = 'zeknova.studio.v1';
export const RESOURCE_TYPES = ['energy','water','minerals','iron','biomass','timber','data','credits','trust'];
export const BUILDING_TYPES = ['power','water','communications','habitat','defense','bridge','boat','capitol','hospital','university','transit','commerce','planetary_capitol','war_economy','defense_contractor','corporate_hq','stock_exchange','zek_clinic','zek_watershed','zek_beacon','zek_grove','zek_habitat','zek_archive','zek_market','zek_watch','zek_transit'];
const field = (type,label,extra={}) => ({type,label,...extra});
export const GAME_COMPONENTS = {
  zeknova: {schema:'zge.component.v1',label:'ZekNova world object',additionalProperties:false,fields:{
    kind:field('enum','Object kind',{readOnly:true,values:['settings','spawn','building','resource','tree','rock','prop','mission','objective']}),
    type:field('string','Building / resource type',{maxLength:80}),sourceId:field('string','Generated world ID',{maxLength:160,readOnly:true}),
    enabled:field('boolean','Enabled'),grounded:field('boolean','Follow terrain (Y = height offset)'),
    amount:field('number','Resource amount',{min:0,max:999}),color:field('string','Prop / resource color',{maxLength:7}),
  }},
  zeknovaSettings:{schema:'zge.component.v1',label:'Game settings',additionalProperties:false,fields:{
    applyStartingResources:field('boolean','Use custom starting supplies'),ambientThreats:field('boolean','Ambient threats'),training:field('boolean','Field training'),
    startingRank:field('enum','Preview officer rank',{values:['ensign','lieutenant','captain']}),
    ...Object.fromEntries(RESOURCE_TYPES.map(key=>[key,field('number',`Starting ${key}`,{min:0,max:999})])),
  }},
  zeknovaMission:{schema:'zge.component.v1',label:'Authored mission',additionalProperties:false,fields:{
    description:field('string','Briefing',{maxLength:500}),order:field('number','Mission sequence',{min:1,max:100,readOnly:true}),
  }},
  zeknovaObjective:{schema:'zge.component.v1',label:'Mission objective',additionalProperties:false,fields:{
    missionId:field('string','Mission ID',{maxLength:100,readOnly:true}),
    type:field('enum','Requirement',{values:['reach','collect','build']}),
    order:field('number','Objective sequence',{min:1,max:100,readOnly:true}),description:field('string','Instructions',{maxLength:500}),
    radius:field('number','Marker radius (m)',{min:.5,max:80}),target:field('number','Required amount',{min:1,max:999}),
    resource:field('enum','Collect resource',{values:RESOURCE_TYPES}),buildingType:field('enum','Build structure',{values:BUILDING_TYPES}),
    rewardResource:field('enum','Reward resource',{values:RESOURCE_TYPES}),rewardAmount:field('number','Reward amount',{min:0,max:999}),
  }},
};
export function gameEntity({id,name,kind='prop',type='',sourceId='',position=[0,0,0],rotation=[0,0,0],scale=[1,1,1],enabled=true,grounded=true,amount=10,color='#a7e486'}) {
  return {id,name,components:{transform:{position,rotation,scale},zeknova:{kind,type,sourceId,enabled,grounded,amount,color}}};
}
export function createGameProject() {
  const settings=gameEntity({id:'settings',name:'Game settings',kind:'settings'});
  settings.components.zeknovaSettings={applyStartingResources:false,ambientThreats:true,training:true,startingRank:'ensign',energy:42,water:38,minerals:95,iron:0,biomass:48,timber:0,data:18,credits:0,trust:52};
  return {schema:'zge.sdk.project.v2',sdkCompatibility:{major:0,minimumPreview:13},id:'zeknova',name:'ZekNova: Prepare the Planet',entryWorld:'main',components:structuredClone(GAME_COMPONENTS),assets:[],plugins:[],prefabs:{},metadata:{game:{id:'zeknova',schema:GAME_PROJECT_SCHEMA,revision:0}},provenance:[],worlds:{main:{schema:'zge.sdk.scene.v1',id:'main',revision:0,nextId:1,entities:[settings,gameEntity({id:'spawn',name:'Officer spawn',kind:'spawn',position:[0,0,6]})]}}};
}
export const isGameProject = project => project?.metadata?.game?.schema === GAME_PROJECT_SCHEMA && project?.id === 'zeknova';
export function validateGameProject(project) {
  const fail=message=>{throw new Error('ZekNova project: '+message);};
  if(!isGameProject(project)||project.schema!=='zge.sdk.project.v2'||project.entryWorld!=='main')fail('unsupported project');
  if (project.metadata.game.terrain3d != null) decodeTerrain3DHeightmap(project.metadata.game.terrain3d);
  if(project.assets?.length||project.plugins?.length||project.rules?.length)fail('external assets and executable plugins are not supported by this bridge');
  const entries=project.worlds?.main?.entities;
  if(!Array.isArray(entries)||entries.length>2500||JSON.stringify(project).length>2*1024*1024)fail('world exceeds authoring limits');
  const ids=new Set(),missions=new Map(),objectives=[],missionOrders=new Set();let spawn=0,settings=0,voxels=0;
  for(const entity of entries){
    if(!entity||typeof entity.id!=='string'||!/^[a-zA-Z0-9_.:-]{1,100}$/.test(entity.id)||ids.has(entity.id)||typeof entity.name!=='string'||entity.name.length>200)fail('invalid or duplicate entity');
    ids.add(entity.id);const c=entity.components,z=c?.zeknova,t=c?.transform;
    if(!z||!t||!GAME_COMPONENTS.zeknova.fields.kind.values.includes(z.kind)||typeof z.type!=='string'||z.type.length>80||typeof z.sourceId!=='string'||z.sourceId.length>160||typeof z.enabled!=='boolean'||typeof z.grounded!=='boolean'||!Number.isFinite(z.amount)||z.amount<0||z.amount>999||!/^#[a-f0-9]{6}$/i.test(z.color))fail('invalid world object '+entity.id);
    for(const key of ['position','rotation','scale'])if(!Array.isArray(t[key])||t[key].length!==3||t[key].some(n=>!Number.isFinite(n)))fail('invalid transform');
    if(Math.abs(t.position[0])>120||Math.abs(t.position[2])>120||Math.abs(t.position[1])>100||t.scale.some(n=>n<.05||n>20)||t.rotation.some(n=>Math.abs(n)>Math.PI*20))fail('transform outside world limits');
    if (isVoxel(entity) && ++voxels > VOXEL_LIMIT) fail('voxel limit exceeded');
    if(z.kind==='building'&&!BUILDING_TYPES.includes(z.type))fail('unknown building type');
    if(z.kind==='resource'&&!RESOURCE_TYPES.includes(z.type))fail('unknown resource type');
    if(z.kind==='spawn'){spawn++;if(!z.enabled)fail('officer spawn must stay enabled');}
    if(z.kind==='settings'){
      settings++;const s=c.zeknovaSettings;
      if(!s||!['ensign','lieutenant','captain'].includes(s.startingRank)||['applyStartingResources','ambientThreats','training'].some(key=>typeof s[key]!=='boolean')||RESOURCE_TYPES.some(key=>!Number.isFinite(s[key])||s[key]<0||s[key]>999))fail('invalid game settings');
    }
    if(['tree','rock'].includes(z.kind)&&!z.sourceId)fail('trees and rocks must reference a generated object');
    if(z.kind==='mission'){
      const m=c.zeknovaMission;
      if(!m||typeof m.description!=='string'||m.description.length>500||!Number.isInteger(m.order)||m.order<1||m.order>100||missionOrders.has(m.order))fail('invalid or duplicate mission sequence');
      missionOrders.add(m.order);missions.set(entity.id,new Set());
    }
    if(z.kind==='objective'){
      const o=c.zeknovaObjective;
      if(!o||typeof o.missionId!=='string'||!['reach','collect','build'].includes(o.type)||!Number.isInteger(o.order)||o.order<1||o.order>100||typeof o.description!=='string'||o.description.length>500||!Number.isFinite(o.radius)||o.radius<.5||o.radius>80||!Number.isInteger(o.target)||o.target<1||o.target>999||!RESOURCE_TYPES.includes(o.resource)||!BUILDING_TYPES.includes(o.buildingType)||!RESOURCE_TYPES.includes(o.rewardResource)||!Number.isInteger(o.rewardAmount)||o.rewardAmount<0||o.rewardAmount>999)fail('invalid mission objective '+entity.id);
      objectives.push(o);
    }
  }
  for(const o of objectives){const orders=missions.get(o.missionId);if(!orders)fail('objective references a missing mission');if(orders.has(o.order))fail('duplicate objective sequence');orders.add(o.order);}
  if(spawn!==1||settings!==1)fail('keep exactly one officer spawn and one game settings entity');
  const result=structuredClone(project);
  // Older world projects gain the new reflected fields without changing their content.
  result.components={...result.components,...structuredClone(GAME_COMPONENTS)};
  return result;
}
/** Save only authored changes; untouched procedural content keeps its team seed. */
export function compileGameProject(project, baseline = []) {
  const result=structuredClone(project), originals=new Map(baseline.map(entity=>[entity.id,entity]));
  const entities=project.worlds.main.entities, current=new Map(entities.map(entity=>[entity.id,entity]));
  const signature=entity=>JSON.stringify({name:entity.name,transform:entity.components.transform,zeknova:entity.components.zeknova,settings:entity.components.zeknovaSettings,mission:entity.components.zeknovaMission,objective:entity.components.zeknovaObjective,hidden:entity.components.editor?.hidden??false});
  result.worlds.main.entities=entities.filter(entity=>!originals.has(entity.id)||signature(entity)!==signature(originals.get(entity.id))||['settings','spawn'].includes(entity.components.zeknova?.kind)).map(entity=>{
    const copy=structuredClone(entity);if(copy.components.editor?.hidden)copy.components.zeknova.enabled=false;return copy;
  });
  for(const [id,entity] of originals)if(!current.has(id)&&!['settings','spawn'].includes(entity.components.zeknova.kind)){
    const removed=structuredClone(entity);removed.components.zeknova.enabled=false;result.worlds.main.entities.push(removed);
  }
  return validateGameProject(result);
}
