import test from 'node:test';
import assert from 'node:assert/strict';
import { localClient, localProjectServer } from './helpers/local-project-server.mjs';
import { SaveTransport } from '../packages/persistence/src/SaveTransport.js';
import { resetGameToInitialState } from '../src/game/GameReset.js';
import { placementGuide } from '../src/game/PlacementGuide.js';

test('an offline officer cannot resurrect a completed run through a save, heartbeat, profile or second reset', async t => {
  const server = await localProjectServer();
  t.after(server.close);
  const a = localClient(server.base), b = localClient(server.base);
  const teamCode = 'JOURNEY-12';
  const join = async (client,name) => (await client('api/session.php',{body:{
    displayName:name,email:name+'@example.invalid',teamName:'Journey',teamCode,
  }})).body.user;
  const leader = await join(a,'Leader'), partner = await join(b,'Partner');
  const world = {buildings:[{id:'solar',type:'power',x:12,y:1,z:24,health:1000}]};
  const snapshot = {version:4,user:partner,...world,civilizationScore:400,
    missionStats:{bossDefeats:{grid:{grade:'A'}}},worldProgress:{minedRockIds:['iron']},
    persistence:{operationId:'deposit',baseRevision:0}};
  assert.equal((await b('api/save.php',{body:snapshot})).status,200);
  const heartbeat = {teamCode,clientId:'pilot',world:{}};
  const first = await a('api/multiplayer.php',{body:heartbeat});
  assert.equal(first.body.world.buildings[0].id,'solar','builder left before first heartbeat');
  const before = (await b('api/save.php')).body.save;
  assert.equal((await a('api/reset.php',{body:{campaignTeam:'OTHER',officerId:leader.id}})).status,403);
  const reset = await a('api/reset.php',{body:{}});
  assert.equal(reset.status,200);
  const campaignId = reset.body.gameId;
  for (const [endpoint,body] of [['save',snapshot],['multiplayer',{...heartbeat,world}],['progression',{teamCompleted:12}],['reset',{}]]) {
    const response = await b('api/'+endpoint+'.php',{body});
    assert.equal(response.status,409);
    assert.equal(response.body.error,'campaign-changed');
  }
  const current = (await b('api/save.php')).body;
  assert.equal(current.campaignId,campaignId);
  assert.deepEqual(current.save.buildings,[]);
  assert.deepEqual(current.save.worldProgress.minedRockIds,[]);
  assert.equal(current.save.missionStats.bossDefeats,undefined);
  const scores = (await a('api/leaderboard.php')).body.leaderboard;
  assert.equal(scores.find(row=>row.archived).score,400);
  assert.equal(scores.find(row=>!row.archived).score,0);
  assert.deepEqual((await a('api/multiplayer.php',{body:{...heartbeat,campaignId}})).body.world.buildings,[]);
  assert.equal((await b('api/save.php',{body:{...before,campaignId,officerId:leader.id}})).status,403);
  const fresh = {version:4,user:partner,campaignId,buildings:[],persistence:{baseRevision:0,operationId:'new'}};
  assert.equal((await b('api/save.php',{body:fresh})).status,200);
  assert.equal((await b('api/save.php',{body:fresh})).body.duplicate,true);
  const next = {...fresh,persistence:{baseRevision:0,operationId:'after-offline',predecessor:'new'}};
  assert.equal((await b('api/save.php',{body:next})).body.revision,2,'lost acknowledgement of preceding save');
  assert.equal((await b('api/save.php',{body:{...next,persistence:{...next.persistence,operationId:'old'}}})).status,409);
  assert.equal((await b('api/save.php',{body:{...fresh,persistence:{baseRevision:0,operationId:'another-tab'}}})).status,409);
});

test('offline cache survives reload only for the same campaign and revision', async () => {
  const data = new Map();
  const pendingStore = {getItem:k=>data.get(k),setItem:(k,v)=>data.set(k,v),removeItem:k=>data.delete(k)};
  const checkpoint = {campaignId:'current',officerId:'a',save:{persistence:{revision:3}}};
  const options = {checkpoint,teamCode:'TEAM',userId:'a',pendingStore,fetchImpl:async()=>Response.json({error:'save-changed'},{status:409})};
  const t = new SaveTransport(options);
  const body = {user:{teamCode:'TEAM'},version:4,buildings:[],resources:{iron:18}};
  assert.equal((await t.submit(body)).ok,false);
  assert.equal(t.state,'conflict');
  assert.equal(t.flushBeacon(),false);
  t.dispose();
  const same = new SaveTransport(options);
  assert.equal(same.pendingSnapshot().resources.iron,18);
  same.dispose();
  const changed = new SaveTransport({...options,checkpoint:{...checkpoint,campaignId:'new'}});
  assert.equal(changed.pendingSnapshot(),null);
  assert.equal(changed.recoveredConflict,true);
  assert.equal(JSON.parse(data.get(changed.pendingKey+'.conflict')).body.resources.iron,18);
  changed.dispose();
});

test('server reset failure leaves the live crew and world untouched', async () => {
  const game = {campaignId:'initial', buildings:{records:[{id:'solar'}]}};
  await assert.rejects(resetGameToInitialState({game, confirmFn:()=>true, fetchFn:async()=>({ok:false,status:503})}));
  assert.equal(game.buildings.records.length,1);
});

test('construction feedback reflects the active terrain, utility and supply checks', () => {
  const manager = {selectedType:'power',preview:{visible:true,position:{x:1,z:2}},isValidSite:()=>false};
  const game = {buildings:manager, terrain:{isObstacleAt:()=>true}};
  assert.match(placementGuide(game).text,/Rock/);
  manager.lastConnectionRequirement='a direct power connection within 30m';
  assert.match(placementGuide(game).text,/30m/);
  manager.isValidSite=()=>true;
  manager.effectiveCost=()=>({iron:8});
  assert.match(placementGuide(game).text,/iron/);
  game.simulation={resources:{iron:8}};
  assert.ok(placementGuide(game).ready);
});
