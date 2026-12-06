import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createGameProject, validateGameProject, compileGameProject } from '../src/authoring/GameProject.js';
import { missionEntity, objectiveEntity, MissionRun, missionSequence, validatePlayableMissions, commitMissionEdits } from '../src/authoring/MissionProject.js';
import { GameProjectRuntime } from '../src/authoring/GameProjectRuntime.js';
import { createObjectiveMarker, MissionRuntime } from '../src/authoring/MissionRuntime.js';
import { createEngine } from '../packages/sdk/src/index.js';
import { Group, Mesh, SphereGeometry, MeshBasicMaterial } from '../assets/vendor/three.module.min.js';
import { localProjectServer, localClient } from './helpers/local-project-server.mjs';

function projectWithMission(){
  const project=createGameProject();
  project.worlds.main.entities.push(missionEntity({id:'mission-1',name:'Establish the outpost'}));
  for(const [index,type] of ['reach','collect','build'].entries())project.worlds.main.entities.push(objectiveEntity({id:'objective-'+type,missionId:'mission-1',type,order:index+1,position:[12,0,12]}));
  project.worlds.main.entities.find(e=>e.id==='objective-collect').components.zeknovaObjective.target=10;
  return project;
}
test('mission editing, atomic sequencing and cascading deletion round-trip through SDK undo, export and source compilation',async()=>{
  const project=projectWithMission(),engine=await createEngine({project,renderer:'none'});
  try{
    const scene=await engine.loadWorld(),reach=scene.findEntity('objective-reach'),collect=scene.findEntity('objective-collect');
    const update=(e,order)=>({type:'UpdateComponent',id:e.id,component:'zeknovaObjective',value:{...e.components.zeknovaObjective,order},expectedExists:true});
    commitMissionEdits(scene,engine.exportProject(),[update(reach,2),update(collect,1)]);
    assert.equal(missionSequence(engine.exportProject())[0].objectives[0].type,'collect');
    scene.undo();assert.equal(missionSequence(engine.exportProject())[0].objectives[0].type,'reach');
    assert.throws(()=>commitMissionEdits(scene,engine.exportProject(),[update(reach,2)]),/duplicate objective/);
    assert.equal(scene.findEntity(reach.id).components.zeknovaObjective.order,1,'rejected edits cannot mutate the authoring scene');
    scene.updateTransform('objective-reach',{position:[20,1,9]});engine.editProperties('objective-collect','zeknovaObjective',{target:15,rewardAmount:18});
    const portable=compileGameProject(engine.exportProject());assert.equal(portable.worlds.main.entities.find(e=>e.id==='objective-collect').components.zeknovaObjective.rewardAmount,18);
    const imported=await createEngine({project:portable,renderer:'none'});try{await imported.loadWorld();assert.deepEqual(missionSequence(imported.exportProject()),missionSequence(portable));}finally{await imported.dispose();}
    commitMissionEdits(scene,engine.exportProject(),['mission-1','objective-reach','objective-collect','objective-build'].map(id=>({type:'DeleteEntity',id,expectedExists:true})));
    assert.equal(missionSequence(engine.exportProject()).length,0);scene.undo();assert.equal(missionSequence(engine.exportProject())[0].objectives.length,3);
  }finally{await engine.dispose();}
});

test('objectives enforce active-step collection, real construction, marker area and one-time rewards',()=>{
  const project=projectWithMission(),earned={},events=[],existing={id:'existing-power',type:'power',x:12,z:12};
  const run=new MissionRun({project,onReward:(key,amount)=>earned[key]=(earned[key]??0)+amount,onEvent:event=>events.push(event.type)});
  run.collect('minerals',20);assert.equal(run.progress,0,'collection before mission start is ignored');
  run.start([existing]);run.tick({position:{x:30,z:30},buildings:[existing]});assert.equal(run.index,0,'outside marker');
  run.tick({position:{x:12,z:12},buildings:[existing]});assert.equal(run.index,1);assert.equal(earned.credits,5);
  run.collect('water',30);assert.equal(run.progress,0);
  run.collect('minerals',4);run.tick({position:{x:12,z:12},buildings:[existing]});assert.equal(run.index,1);assert.equal(run.progress,4);
  // Inventory production and mission reward balances are not consulted at all.
  run.tick({position:{x:12,z:12},buildings:[existing],resources:{minerals:999}});assert.equal(run.progress,4);
  run.collect('minerals',6);run.tick({position:{x:12,z:12},buildings:[existing]});assert.equal(run.index,2);
  const outside={id:'outside',type:'power',x:50,z:50},wrong={id:'wrong',type:'water',x:12,z:12};
  run.tick({position:{x:12,z:12},buildings:[existing,outside,wrong]});assert.equal(run.progress,0,'pre-existing, wrong type and distant structures are excluded');
  const built={id:'new-power',type:'power',x:14,z:14,health:1000};run.tick({position:{x:12,z:12},buildings:[existing,built,built]});
  assert.equal(run.snapshot().complete,true);assert.equal(earned.credits,15);assert.equal(events.filter(e=>e==='mission-complete').length,1);
  for(let i=0;i<10;i++){run.collect('minerals',100);run.tick({position:{x:12,z:12},buildings:[built]});run.start([]);}
  assert.equal(earned.credits,15,'completed objectives cannot pay twice');
});

test('mission sequence follows explicit orders, skips disabled content and resets collection/build baselines between steps',()=>{
  const project=projectWithMission(),second=missionEntity({id:'mission-2',name:'Second operation',order:2});
  project.worlds.main.entities.push(second,objectiveEntity({id:'second-reach',missionId:second.id,order:1}));
  project.worlds.main.entities.find(e=>e.id==='objective-collect').components.zeknova.enabled=false;
  const run=new MissionRun({project});run.start([]);
  run.tick({position:{x:12,z:12},buildings:[{id:'early',type:'power',x:12,z:12}]});assert.equal(run.active.objective.type,'build');
  run.tick({position:{x:12,z:12},buildings:[{id:'early',type:'power',x:12,z:12}]});assert.equal(run.index,1,'builds from an earlier step are excluded');
  run.tick({position:{x:12,z:12},buildings:[{id:'late',type:'power',x:12,z:12}]});assert.equal(run.active.mission.id,'mission-2');
  const secondRun=new MissionRun({project});assert.equal(secondRun.snapshot().started,false,'each playtest begins fresh');
});

test('mission schema rejects dangling references, duplicate sequence slots, invalid rewards and unplayable empty enabled missions',()=>{
  for(const mutate of [p=>p.worlds.main.entities.find(e=>e.id==='objective-collect').components.zeknovaObjective.missionId='missing',p=>p.worlds.main.entities.find(e=>e.id==='objective-collect').components.zeknovaObjective.order=1,p=>p.worlds.main.entities.find(e=>e.id==='objective-reach').components.zeknovaObjective.rewardAmount=-1,p=>p.worlds.main.entities.find(e=>e.id==='objective-reach').components.zeknovaObjective.radius=Infinity]){
    const p=projectWithMission();mutate(p);assert.throws(()=>validateGameProject(p),/ZekNova project/);
  }
  const empty=createGameProject();empty.worlds.main.entities.push(missionEntity({id:'empty'}));validateGameProject(empty);assert.throws(()=>validatePlayableMissions(empty),/enabled objective/);empty.worlds.main.entities.at(-1).components.zeknova.enabled=false;validatePlayableMissions(empty);
});

function runtimeFixture(){return{scene:new Group(),player:{group:new Group()},terrain:{heightAt:()=>2,harvestableTrees:[],mineableRocks:[],resourceNodes:[]},buildings:{group:new Group(),records:[]},simulation:{resources:{}},updateHud(){}};}
test('objective markers edit and capture the real world; authored missions do not replace or mutate a normal campaign',()=>{
  const project=projectWithMission(),game=runtimeFixture(),campaign={completed:['grid'],current:'water'};game.campaign=campaign;
  const runtime=new GameProjectRuntime({game,session:{project,preview:true,mode:'edit'}});runtime.index();runtime.apply(project);
  assert.equal(runtime.bindings.get('objective-reach').object.position.y,2);
  assert.equal(runtime.bindings.get('objective-reach').object.getObjectByName('objectiveRadius').scale.x,6);
  const moved=structuredClone(project);moved.worlds.main.entities.find(e=>e.id==='objective-reach').components.transform.position=[30,1,30];runtime.apply(moved);
  const capture=runtime.capture();assert.equal(capture.worlds.main.entities.filter(e=>e.components.zeknova.kind==='mission').length,1);assert.deepEqual(capture.worlds.main.entities.find(e=>e.id==='objective-reach').components.transform.position,[30,1,30]);
  const normalGame=runtimeFixture(),normal=new GameProjectRuntime({game:normalGame,session:{project,preview:false,hasSavedGame:true}});normalGame.campaign=campaign;normal.index();normal.apply(project,{initial:true});
  assert.equal(normalGame.scene.children.length,0,'normal campaigns do not acquire authored objective markers');assert.deepEqual(normalGame.campaign,{completed:['grid'],current:'water'});assert.equal(normal.missions,undefined);assert.equal(missionSequence(normal.capture())[0].objectives.length,3);
  const marker=createObjectiveMarker(project.worlds.main.entities.find(e=>e.id==='objective-build'));assert.equal(marker.children.length,3);
  const removed=createGameProject();removed.worlds.main.nextId=25;runtime.apply(removed);const withoutMission=runtime.capture();validateGameProject(withoutMission);
  assert.equal(missionSequence(withoutMission).length,0,'capturing cannot resurrect deleted markers as orphaned objectives');assert.equal(withoutMission.worlds.main.nextId,25,'source-generated IDs do not get recycled after deleting objectives');
  runtime.apply(project);assert.equal(missionSequence(runtime.capture())[0].objectives.length,3,'undo can restore the same live markers');
});

test('real PHP saves/reloads mission content and rejects corrupt mission graphs without changing the source revision',async()=>{
  const server=await localProjectServer({project:createGameProject()});
  try{
    const request=localClient(server.base),initial=(await request('api/editor-project.php')).body,project=projectWithMission();
    const saved=await request('api/editor-project.php',{body:{project,baseRevision:0,token:initial.token}});assert.equal(saved.status,200);assert.equal(saved.body.revision,1);
    const disk=JSON.parse(await readFile(server.projectPath,'utf8')),loaded=(await request('api/editor-project.php')).body.project;assert.deepEqual(loaded,disk);assert.deepEqual(missionSequence(loaded),missionSequence(project));
    for(const mutate of [p=>p.worlds.main.entities.find(e=>e.id==='objective-collect').components.zeknovaObjective.order=1,p=>p.worlds.main.entities.find(e=>e.id==='objective-collect').components.zeknovaObjective.missionId='missing',p=>p.worlds.main.entities.find(e=>e.id==='objective-collect').components.zeknovaObjective.rewardAmount='12']){
      const invalid=structuredClone(loaded);mutate(invalid);assert.equal((await request('api/editor-project.php',{body:{project:invalid,baseRevision:1,token:initial.token}})).status,422);
    }
    assert.equal((await request('api/editor-project.php')).body.project.metadata.game.revision,1);
  }finally{await server.close();}
});

test('native collection yields drive playtest missions, rewards do not count as collection, and hooks restore on disposal',()=>{
  const previous=Object.getOwnPropertyDescriptor(globalThis,'document');
  class Element{constructor(){this.dataset={};this.children=[];this.classList={add(){}};}setAttribute(){}append(...nodes){this.children.push(...nodes);}replaceChildren(...nodes){this.children=nodes;}remove(){this.removed=true;}}
  const document={documentElement:{dataset:{}},body:new Element(),createElement:()=>new Element(),getElementById:()=>null};
  Object.defineProperty(globalThis,'document',{configurable:true,value:document});
  const project=projectWithMission(),game=runtimeFixture();project.worlds.main.entities.find(e=>e.id==='spawn').components.transform.position=[12,0,12];
  const reach=project.worlds.main.entities.find(e=>e.id==='objective-reach');reach.components.zeknovaObjective.rewardResource='minerals';reach.components.zeknovaObjective.rewardAmount=50;
  game.player.group.position.set(0,2,24);game.paused=false;game.simulation.resources={minerals:0,credits:0};
  const collect=function(resource,amount){this.resources[resource]=(this.resources[resource]??0)+amount*1.25;return 'native-result';};game.simulation.collect=collect;
  const showDiplomacy=()=>{throw Error('campaign prompt must not interrupt an authored playtest');};game.ui={showDiplomacy,showToast(){}};
  const runtime=new MissionRuntime({game,session:{project,preview:true,mode:'play'},bindings:new Map()});
  try{
    runtime.install();assert.notEqual(game.ui.showDiplomacy,showDiplomacy);game.ui.showDiplomacy();
    runtime.startButton.onclick();assert.deepEqual(game.player.group.position.toArray(),[12,2,12],'mission start uses the authored spawn despite delayed native deployment');
    assert.equal(runtime.run.active.objective.type,'collect');assert.equal(game.simulation.resources.minerals,50);assert.equal(runtime.run.progress,0,'a mineral reward is not a collection event');
    game.simulation.resources.minerals+=100;runtime.tick();assert.equal(runtime.run.progress,0,'production cannot satisfy collection');
    const deposit=new Mesh(new SphereGeometry(),new MeshBasicMaterial());deposit.position.set(30,2,30);deposit.userData={resource:'minerals',amount:4};game.terrain.resourceNodes.push(deposit);
    let collections=0;game.collectResource=node=>{collections++;game.simulation.collect(node.userData.resource,node.userData.amount);node.visible=false;};
    runtime.actionButton.onclick();assert.equal(collections,0,'the mission action cannot collect a deposit outside native harvest range');
    deposit.position.set(13,2,12);runtime.actionButton.onclick();assert.equal(collections,1);assert.equal(runtime.run.progress,5,'count actual credited yield including native class multiplier');
    game.simulation.collect('minerals',4);assert.equal(runtime.run.active.objective.type,'build');
    game.buildings.records.push({id:'placed',type:'power',x:13,z:13,health:1000});runtime.tick();assert.equal(runtime.run.snapshot().complete,true);
    const balance=game.simulation.resources.credits;runtime.tick();assert.equal(game.simulation.resources.credits,balance);
  }finally{runtime.dispose();if(previous)Object.defineProperty(globalThis,'document',previous);else delete globalThis.document;}
  assert.equal(game.simulation.collect,collect);assert.equal(game.ui.showDiplomacy,showDiplomacy);
  const normal=new MissionRuntime({game,session:{project,preview:false,mode:null},bindings:new Map()});normal.install();assert.equal(game.simulation.collect,collect);assert.equal(game.ui.showDiplomacy,showDiplomacy);
});
