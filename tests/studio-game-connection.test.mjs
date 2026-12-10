import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createGameProject, gameEntity, validateGameProject, compileGameProject } from '../src/authoring/GameProject.js';
import { GameProjectRuntime } from '../src/authoring/GameProjectRuntime.js';
import { createProjectSession } from '../src/authoring/ProjectSession.js';
import { createEngine } from '../packages/sdk/src/index.js';
import { Group, Mesh, BoxGeometry, MeshStandardMaterial } from '../assets/vendor/three.module.min.js';
import { localClient, localProjectServer } from './helpers/local-project-server.mjs';

test('the flagship project is an editable public SDK project with reflected game settings', async () => {
  const project=createGameProject(),engine=await createEngine({project,renderer:'none'});
  try{
    const world=await engine.loadWorld();world.updateTransform('spawn',{position:[12,1,-8]});
    engine.editProperties('settings','zeknovaSettings',{credits:80,applyStartingResources:true});
    const exported=validateGameProject(engine.exportProject());
    assert.deepEqual(exported.worlds.main.entities.find(e=>e.id==='spawn').components.transform.position,[12,1,-8]);
    assert.equal(exported.worlds.main.entities.find(e=>e.id==='settings').components.zeknovaSettings.credits,80);
  }finally{await engine.dispose();}
});

test('compiling changes preserves procedural seed content and emits deletion overrides', () => {
  const project=createGameProject(),tree=gameEntity({id:'world-tree-0',name:'Tree',kind:'tree',sourceId:'tree-0',position:[4,0,4]});
  project.worlds.main.entities.push(structuredClone(tree));
  assert.equal(compileGameProject(project,[tree]).worlds.main.entities.length,2);
  project.worlds.main.entities[2].components.transform.position[0]=9;
  assert.equal(compileGameProject(project,[tree]).worlds.main.entities.length,3);
  project.worlds.main.entities.pop();
  assert.equal(compileGameProject(project,[tree]).worlds.main.entities.find(e=>e.id===tree.id).components.zeknova.enabled,false);
  const bad=createGameProject();bad.worlds.main.entities[1].components.transform.position[0]=999;
  assert.throws(()=>validateGameProject(bad),/world limits/);
});

function fixture(){
  const group=new Group(),trees=[new Mesh(new BoxGeometry(),new MeshStandardMaterial())];trees[0].userData.treeId='tree-0';trees[0].position.set(4,2,4);
  const game={scene:new Group(),player:{group:new Group()},terrain:{heightAt:()=>2,harvestableTrees:trees,mineableRocks:[],resourceNodes:[],treeUpdates:0,indexRebuilds:0,updateTreeInstance(){this.treeUpdates++;},rebuildSpatialIndex(){this.indexRebuilds++;},rebuildWorldObstacleIndexes(){}},simulation:{resources:{}},buildings:{group,records:[],addRecord(record){const mesh=new Group();mesh.userData.buildingId=record.id;mesh.position.set(record.x,record.y,record.z);this.group.add(mesh);this.records.push(record);}},updateHud(){}};
  game.scene.add(group,...trees,game.player.group);return game;
}
test('the real-game adapter applies spawn, structures, collectable resources, settings and reversible generated-object edits', () => {
  const project=createGameProject(),game=fixture(),session={project,preview:true,hasSavedGame:false};
  project.worlds.main.entities[1].components.transform.position=[10,1,12];
  const settings=project.worlds.main.entities[0].components.zeknovaSettings;settings.applyStartingResources=true;settings.credits=60;
  project.worlds.main.entities.push(gameEntity({id:'entity-1',name:'Solar Grid',kind:'building',type:'power',position:[15,0,12]}));
  project.worlds.main.entities.push(gameEntity({id:'deposit',name:'Iron supply',kind:'resource',type:'iron',position:[12,1,12],amount:25}));
  const runtime=new GameProjectRuntime({game,session});runtime.index();runtime.apply(project,{initial:true});
  assert.deepEqual(game.player.group.position.toArray(),[10,3,12]);assert.equal(game.simulation.resources.credits,60);
  assert.equal(game.buildings.records[0].type,'power');assert.equal(game.terrain.resourceNodes[0].userData.amount,25);
  const capture=runtime.capture();assert.equal(capture.worlds.main.nextId,2);assert.ok(capture.worlds.main.entities.some(e=>e.components.zeknova.kind==='tree'));
  const edit=structuredClone(project);edit.worlds.main.entities.push(gameEntity({id:'world-tree-0',name:'Moved tree',kind:'tree',sourceId:'tree-0',position:[20,0,20]}));
  runtime.apply(edit);assert.equal(game.terrain.harvestableTrees[0].position.x,20);
  assert.ok(game.terrain.treeUpdates>0,'instanced tree visuals follow edits');assert.ok(game.terrain.indexRebuilds>0,'collection and collision queries follow edited coordinates');
  runtime.apply(project);assert.equal(game.terrain.harvestableTrees[0].position.x,4,'undo restores generated-object baseline');
  const removed=structuredClone(project);removed.worlds.main.entities=removed.worlds.main.entities.filter(e=>e.id!=='entity-1');runtime.apply(removed);assert.equal(game.buildings.records.length,0);
});

test('building type edits recreate the native model, preserve its identity and undo correctly',()=>{
  const project=createGameProject(),game=fixture();
  game.buildings.addRecord({id:'existing',type:'power',x:4,y:2,z:8,rotation:0,health:1000});
  const runtime=new GameProjectRuntime({game,session:{project,preview:true}});runtime.index();runtime.apply(project);
  const edit=structuredClone(project),entity=runtime.capture().worlds.main.entities.find(e=>e.components.zeknova.kind==='building'),old=game.buildings.group.children[0];
  entity.components.zeknova.type='water';edit.worlds.main.entities.push(entity);runtime.apply(edit);
  assert.equal(old.parent,null);assert.equal(game.buildings.records.length,1);assert.equal(game.buildings.records[0].id,'existing');assert.equal(game.buildings.records[0].type,'water');
  runtime.apply(project);assert.equal(game.buildings.records[0].type,'power');assert.equal(game.buildings.group.children.length,1);
});

test('editing one resource color does not recolor deposits sharing its game material',()=>{
  const project=createGameProject(),game=fixture(),material=new MeshStandardMaterial({color:'#123456'});
  const nodes=[new Mesh(new BoxGeometry(),material),new Mesh(new BoxGeometry(),material)];
  for(const node of nodes){node.userData.resource='iron';node.userData.amount=5;game.scene.add(node);}game.terrain.resourceNodes=nodes;
  const runtime=new GameProjectRuntime({game,session:{project,preview:true}});runtime.index();runtime.apply(project);
  const edit=structuredClone(project),entity=runtime.capture().worlds.main.entities.find(e=>e.id==='world-resource-0');
  entity.components.zeknova.color='#abcdef';edit.worlds.main.entities.push(entity);runtime.apply(edit);
  assert.equal(nodes[0].material.color.getHexString(),'abcdef');assert.equal(nodes[1].material.color.getHexString(),'123456');
  runtime.apply(project);assert.equal(nodes[0].material.color.getHexString(),'123456');
});

test('Studio captures the authored resource pose while its pickup mesh animates', () => {
  const project = createGameProject(), game = fixture();
  const deposit = gameEntity({ id:'deposit', name:'Iron supply', kind:'resource', type:'iron', position:[12,1,12] });
  project.worlds.main.entities.push(deposit);
  const runtime = new GameProjectRuntime({ game, session:{ project, mode:'edit', preview:true } });
  runtime.index();
  runtime.apply(project);

  const readPose = () => runtime.capture().worlds.main.entities.find(entity => entity.id === deposit.id).components.transform;
  const object = runtime.bindings.get(deposit.id).object;
  object.position.y += .12;
  object.rotation.y += .23;
  assert.deepEqual(readPose(), deposit.components.transform);

  deposit.components.transform.position = [18,1.4,8];
  runtime.apply(project);
  assert.deepEqual(readPose(), deposit.components.transform);
  assert.deepEqual(object.position.toArray(), [18,3.4,8]);
});

test('existing campaign position and supplies survive source-project application',()=>{
  const project=createGameProject(),game=fixture();game.player.group.position.set(30,2,30);game.simulation.resources.credits=9;
  project.worlds.main.entities[0].components.zeknovaSettings.applyStartingResources=true;
  const runtime=new GameProjectRuntime({game,session:{project,preview:false,hasSavedGame:true}});runtime.index();runtime.apply(project,{initial:true});
  assert.deepEqual(game.player.group.position.toArray(),[30,2,30]);assert.equal(game.simulation.resources.credits,9);
});

test('campaign startup recovers blocked positions while keeping Studio and safe saves in place',()=>{
  const project=createGameProject(),spawn=project.worlds.main.entities.find(e=>e.id==='spawn');
  spawn.components.transform.position=[0,0,6];
  for(const [mode,saved,start,expected] of [[null,false,[0,0,0],[2,2,12]],['edit',false,[0,0,0],[0,2,6]],[null,true,[18,2,19],[18,2,19]],[null,true,[4,2,4],[2,2,12]]]){
    const game=fixture();
    game.player.group.position.set(...start);
    game.terrain.isWaterAt=(x,z)=>x===0&&z===6;
    game.terrain.isObstacleAt=(x,z)=>x===4&&z===4;
    game.terrain.findSafeSpawn=()=>game.player.group.position.clone().set(2,2,12);
    const runtime=new GameProjectRuntime({game,session:{project,mode,preview:mode==='edit',hasSavedGame:saved}});
    runtime.index();runtime.apply(project,{initial:true});
    assert.deepEqual(game.player.group.position.toArray(),expected);
    assert.equal(Boolean(game.spawnRecovery),expected[0]===2);
    assert.deepEqual(spawn.components.transform.position,[0,0,6]);
  }
});

test('local Studio saves a revisioned source project that new game launches can read',async()=>{
  const server=await localProjectServer({project:createGameProject()});
  try{
    const request=localClient(server.base),initial=await request('api/editor-project.php');assert.equal(initial.body.writable,true);assert.deepEqual(initial.body.project.prefabs,{});
    const project=initial.body.project;project.worlds.main.entities[1].components.transform.position=[18,0,14];
    assert.equal((await request('api/editor-project.php',{body:{project,baseRevision:0,token:'wrong'}})).status,403);
    assert.equal((await request('api/editor-project.php',{body:{project,baseRevision:0,token:initial.body.token},headers:{Origin:'https://other.example'}})).status,403);
    const saved=await request('api/editor-project.php',{body:{project,baseRevision:0,token:initial.body.token}});assert.equal(saved.status,200);assert.equal(saved.body.revision,1);
    assert.equal((await request('api/editor-project.php',{body:{project,baseRevision:0,token:initial.body.token}})).status,409);
    const persisted=JSON.parse(await readFile(server.projectPath,'utf8'));assert.deepEqual(persisted.worlds.main.entities[1].components.transform.position,[18,0,14]);
    const read=(await request('api/editor-project.php')).body.project;assert.deepEqual(read,persisted);
    const invalid=structuredClone(read);invalid.worlds.main.entities[1].components.transform.position[2]=999;
    assert.equal((await request('api/editor-project.php',{body:{project:invalid,baseRevision:1,token:initial.body.token}})).status,422);
    const invalidSupplies=structuredClone(read);invalidSupplies.worlds.main.entities[0].components.zeknovaSettings.credits='90';
    assert.equal((await request('api/editor-project.php',{body:{project:invalidSupplies,baseRevision:1,token:initial.body.token}})).status,422);
  }finally{await server.close();}
});

test('production cannot write the repository game project',async()=>{
  const server=await localProjectServer({project:createGameProject(),environment:'production'});
  try{const request=localClient(server.base),result=await request('api/editor-project.php');assert.equal(result.body.writable,false);assert.equal(result.body.token,null);assert.equal((await request('api/editor-project.php',{body:{project:createGameProject(),baseRevision:0,token:'anything'}})).status,403);}finally{await server.close();}
});

test('Studio playtests isolate server writes and browser fallback saves',async()=>{
  const descriptors=new Map(['localStorage','fetch','location','navigator'].map(key=>[key,Object.getOwnPropertyDescriptor(globalThis,key)]));
  const storage=new Map(),calls=[],beacons=[];const project=createGameProject();storage.set('zeknova.studio.preview.test',JSON.stringify({createdAt:Date.now(),project}));
  try{
    Object.defineProperty(globalThis,'location',{configurable:true,value:{href:'http://localhost/?studio=play&draft=test',origin:'http://localhost'}});
    Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem:key=>storage.get(key)??null}});
    Object.defineProperty(globalThis,'navigator',{configurable:true,value:{sendBeacon:(...args)=>{beacons.push(args);return true;}}});
    const fetchImpl=async(input)=>{calls.push(String(input));return new Response('{}');};
    const session=await createProjectSession({params:new URLSearchParams('studio=play&draft=test'),fetchImpl,storage:globalThis.localStorage});
    assert.equal(session.preview,true);
    await globalThis.fetch('/api/save.php',{method:'POST',body:JSON.stringify({resources:{credits:999}})});
    await globalThis.fetch('/api/multiplayer.php',{method:'POST',body:'{}'});
    const profile=await(await globalThis.fetch('/api/progression.php',{method:'POST',body:JSON.stringify({personalObjectives:['resource-minerals']})})).json();
    assert.equal(profile.deployed,true,'preview progression must not repeatedly redeploy the officer away from the authored spawn');assert.deepEqual(profile.personalObjectives,['resource-minerals']);
    assert.equal(globalThis.navigator.sendBeacon('/api/save.php',new Blob(['{}'])),true);
    assert.equal(globalThis.navigator.sendBeacon('/api/multiplayer.php',new Blob(['{}'])),true);
    assert.deepEqual(beacons,[],'unload beacons cannot bypass isolated preview fetch');
    globalThis.localStorage.setItem('zeknova-user','preview');
    assert.equal(storage.has('zeknova-user'),false);assert.deepEqual(calls,[]);
  }finally{for(const [key,descriptor] of descriptors)if(descriptor)Object.defineProperty(globalThis,key,descriptor);else delete globalThis[key];}
});
