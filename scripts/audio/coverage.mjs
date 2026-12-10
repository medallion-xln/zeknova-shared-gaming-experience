import {readFile,writeFile} from 'node:fs/promises';
import {BOSS_CONFIGS} from '../../src/game/BossSystem.js';
const root=new URL('../../',import.meta.url),dir='docs/engine/evidence/zge28/';
const read=async p=>JSON.parse(await readFile(new URL(p,root)));
const {assets}=await read('assets/audio/v1/manifest.json');
const [gl,gpu,scene,officers,room,authority]=await Promise.all(['campaign-webgl','campaign-webgpu','acoustic-scene','officer-audio','room-audio','authority-audio'].map(id=>read(dir+id+'.json')));
const traversal=await read(dir+'traversal-audio.json');
const field=await read(dir+'field-audio.json');
const contact=await read(dir+'contact-audio.json');
for(const run of [gl,gpu,scene,officers,room,authority,traversal,field,contact]){
  if(run.failure||run.errors?.length)throw Error(run.failure??JSON.stringify(run.errors));
}
const evidence=new Map(Object.keys(assets).map(key=>[key,new Set()]));
function surface(key,proof){evidence.get(key)?.add(proof);}
for(const [name,r] of [['webgl',gl],['webgpu',gpu]])for(const exercise of r.exercises){
  for(const key of exercise.audible)surface(key,name+' / '+exercise.name);
}
for(const row of contact.rows)surface(row.key,'stationary actors, collisions and stagger');
for(const row of field.rows)surface(row.key,'field interactions');
for(const [surfaceId,course] of Object.entries(traversal.courses))for(const key of course.keys)surface(key,'traversal / '+surfaceId);
for(const [rank,rows] of Object.entries(officers.ranks))for(const row of rows)surface(row.key,'officer controls / '+rank);
if(officers.empty)surface('weapon.empty','empty magazine');
if(officers.fallbackStatus===200)surface('ui.error','FLAC fallback');
for(const row of Object.values(scene.worlds))surface(row.key,'published world');
for(const row of scene.interior)if(row.peak>.0005)surface(row.key,'interior transition');
for(const [key,row] of Object.entries(scene.plants))if(row?.peak>.0001)surface(key,'operational saved building fixture');
if(room.afterFreshRound?.listener===2)surface('weapon.pulse','campaign room reconnect');
if(authority.accepted?.hit)surface('weapon.confirm','authoritative hit');
const reserved={'impact.terrain':'Ballistic misses have no authoritative terrain contact.','enemy.skyray.stride':'The Skyray flies.','weapon.special':'Supported officers use their rank-specific special.'};
const categories={step:'Officer foot plant or rendered stride',move:'Officer movement or traversal',weapon:'Weapon state, discharge or accepted contact',resource:'Harvest, pickup or transfer',build:'Local placement or change to stored building health',impact:'Contact material or accepted defense',suit:'Health and extraction',ui:'Interface or campaign progression',support:'Deployed companion',resident:'Moving resident',weather:'Visible storm',enemy:'Enemy archetype',boss:'Guardian encounter',env:'Ambience and interior transition',plant:'Nearest operating construction record'};
const catalog=Object.keys(assets).map(key=>({key,system:categories[key.split('.')[0]],status:reserved[key]?'reserved':evidence.get(key).size?'browser PCM measured':'wired; individual output unmeasured',evidence:[...evidence.get(key)],...(reserved[key]?{reason:reserved[key]}:{})}));
const roster=(await read('docs/engine/evidence/zge261/character-matrix.json')).characters;
const buildings=(await read('docs/engine/ZGE_27_SCC_BUILDING_MANIFEST.json')).buildings;
const characterRows=roster.map(({id,name,category})=>{
  let events,scope;
  if(category==='officer'){events='step.*, move.*, suit.*, weapon.'+id+'.special';scope='Ranked loadout measured. Ensign movement and arsenal recorded in the campaign.';}
  if(category==='support'){events='support.'+id.split('-')[0];scope='Deployed companion equipment movement';}
  if(category==='enemy'){events='enemy.'+id+'.*';scope='Hurt and defeat measured by role. Alert, attack and movement depend on native behavior.';}
  if(category==='guardian'){events='boss.'+id+'.*';scope='Phase warnings 1–3, launch, motion and defeat. '+BOSS_CONFIGS[id].name;}
  if(category==='npc'){events=id.replace('-','.');scope='Stride Foley for nearby moving residents';}
  if(category==='network'){events='step.*, weapon.*, move.*';scope='Peer presentation and accepted co-op fire';}
  if(category==='fallback'){events={ 'officer-placeholder':'step.*, move.*, suit.*, weapon.*','enemy-placeholder':'enemy.<role>.*','guardian-placeholder':'boss.<id>.*'}[id];scope='Follows the same logical actor. Officer primitive uses the rendered body-bob trough.';}
  if(category==='alternate'){events='support.lieutenant';scope='Alternate art source for the same companion. No independently spawned actor.';}
  return {id,name,category,events,scope};
});
const weapons=['ensign','lieutenant','captain'].map(rank=>{
  const prefix=rank==='ensign'?'weapon.':'weapon.'+rank+'.';
  return {rank,identity:{ensign:'ballistic',lieutenant:'laser',captain:'missile and heavy'}[rank],
    voidsting:prefix+'pulse',singularity:prefix+'rifle',thunderclaw:{minigun:prefix+'minigun',rocket:'weapon.rocket'},
    special:'weapon.'+rank+'.special',shared:['weapon.reload','weapon.empty','weapon.confirm','weapon.spinup','weapon.rotor','weapon.spindown','weapon.flight','weapon.explosion']};
});
const result={schema:'zge28.audio.coverage.v1',units:'Registry keys are counted once. Decoding, gameplay routing and measured PCM are separate.',counts:{registered:catalog.length,routed:catalog.filter(r=>r.status!=='reserved').length,measured:catalog.filter(r=>r.evidence.length).length,reserved:Object.keys(reserved).length},characters:characterRows,weapons,buildings:buildings.map(({id,label})=>({id,label,event:'plant.'+id,peak:scene.plants['plant.'+id]?.peak})),worlds:['zeknova',...Object.keys(scene.worlds).map(k=>'zeknova-'+k)],catalog};
await writeFile(new URL(dir+'coverage.json',root),JSON.stringify(result,null,2)+'\n');
console.log(result.counts);
