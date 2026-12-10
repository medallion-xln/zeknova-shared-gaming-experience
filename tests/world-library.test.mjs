import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {authorityServer,authorityHttpClient} from './helpers/authority-server.mjs';

test('world library retains immutable releases, rejects invalid drafts, and recovers after restart',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'zeknova-worlds-'));
 const original=process.env.ZEKNOVA_WORLD_DIR;
 process.env.ZEKNOVA_WORLD_DIR=dir;
 let server;
 const id='zeknova-regression-planet',api='api/world-library.php?world='+id;
 try{
  server=await authorityServer();let client=authorityHttpClient(server.base);
  const get=(path)=>client.request(path,undefined,{method:'GET'});
  const registry=await get('api/world-library.php'),token=registry.body.token;
  const command=(body,path=api)=>client.request(path,{token,...body});
  assert.equal(registry.body.worlds.length,1);
  const created=await command({action:'create',name:'Test planet',description:'Isolated acceptance world'});assert.equal(created.status,200);
  assert.equal((await command({action:'create',name:'Test planet'})).status,409);
  assert.equal((await get(api)).status,404);
  assert.equal((await command({action:'publish',baseRevision:1})).status,422);
  const template=JSON.parse((await readFile('games/zeknova/worlds/zeknova-verdant-reclamation.world.php','utf8')).split('\n').slice(1).join('\n'));
  const project=structuredClone(template.versions[template.published].project);
  project.metadata.game.worldId=id;
  const malformed=structuredClone(project);malformed.metadata.game.landscape.arenas[10]=[72,10];
  assert.equal((await command({project:malformed,baseRevision:1})).status,422);
  const missing=structuredClone(project);missing.worlds.main.entities.find(e=>e.id==='settlement').components.zeknova.type='kit:Nonexistent';
  assert.equal((await command({project:missing,baseRevision:1})).status,422);
  assert.equal((await command({project,baseRevision:1,token:'unrecognized'})).status,403);
  const saves=await Promise.all([command({project,baseRevision:1}),command({project,baseRevision:1})]);
  assert.deepEqual(saves.map(v=>v.status).sort(),[200,409]);
  assert.equal((await command({action:'publish',baseRevision:2})).status,200);
  const published=(await get(api)).body;
  const updated=structuredClone(project);updated.worlds.main.entities.find(e=>e.id==='settlement').name='Changed settlement';
  assert.equal((await command({project:updated,baseRevision:2})).body.revision,3);
  assert.deepEqual((await get(api)).body.project,published.project);
  assert.equal((await get(api+'&rev=3')).status,404);
  assert.equal((await command({action:'restore',revision:2,baseRevision:3})).body.revision,4);
  assert.equal((await command({action:'restore',revision:900,baseRevision:4})).status,404);
  const copy=await command({action:'duplicate',source:id,name:'Copy',description:'independent history'},'api/world-library.php?world=zeknova-copy');assert.equal(copy.body.revision,1);
  assert.equal(copy.body.project.metadata.game.worldId,'zeknova-copy');
  assert.equal((await command({project:copy.body.project,baseRevision:4})).status,422);
  assert.equal((await command({project,baseRevision:0},'api/editor-project.php')).status,422);
  assert.equal((await command({project,baseRevision:4},'api/world-library.php?world=zeknova')).status,422);
  // A process interrupted before the atomic rename can leave an incomplete
  // pending file. Discovery only considers committed world files.
  await writeFile(join(dir,'.pending-interrupted.php'),'<?php exit; ?>\n{"id":');
  await server.close();server=await authorityServer();client=authorityHttpClient(server.base);
  assert.deepEqual((await get(api+'&rev=2')).body.project,published.project);
  assert.equal((await get('api/world-library.php')).body.worlds.length,3);
  const latest=(await get(api+'&edit=1')).body;assert.equal(latest.world.revision,4);
  assert.equal(latest.project.worlds.main.entities.find(e=>e.id==='settlement').name,published.project.worlds.main.entities.find(e=>e.id==='settlement').name);
  await server.close();server=await authorityServer({environment:'production'});client=authorityHttpClient(server.base);
  const publicList=(await get('api/world-library.php')).body;assert.equal(publicList.token,null);assert.equal(publicList.worlds.length,2);
  assert.equal((await get(api+'&edit=1&rev=3')).status,404);
  assert.equal((await command({action:'publish',baseRevision:4})).status,403);
  const path=join(dir,id+'.world.php'),raw=await readFile(path,'utf8');await writeFile(path,raw.replace('The Mended Table','Corrupt settlement'));
  assert.equal((await get(api)).status,503);
 }finally{await server?.close();if(original===undefined)delete process.env.ZEKNOVA_WORLD_DIR;else process.env.ZEKNOVA_WORLD_DIR=original;await rm(dir,{recursive:true,force:true});}
});
