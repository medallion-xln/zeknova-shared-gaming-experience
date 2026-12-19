import test from 'node:test';
import assert from 'node:assert/strict';
import { installCampaignRegions, mergeRegions, restoreRegions } from '../src/game/CampaignRegions.js';
import { localClient, localProjectServer } from './helpers/local-project-server.mjs';

test('legacy recovery respects known thresholds, pickup totals and authoritative saves', () => {
  const stats={claimedBossRewards:['grid:5','water:6','tower-one:7'],resourcesCollected:10};
  const recovered=restoreRegions(stats);
  assert.deepEqual(recovered.aoResourceCollected,{forest:2,desert:2,highlands:2,arctic:2,wetlands:2});
  assert.deepEqual(restoreRegions({...stats,resourcesCollected:1}).aoResourceCollected,{});
  const current={...stats,aoResourceCollected:{arctic:1},completedAOs:['arctic']};
  assert.deepEqual(restoreRegions(current,{collected:{arctic:10}}),{aoResourceCollected:{arctic:1},completedAOs:['arctic']});
  assert.deepEqual(mergeRegions(current,current,{aoResourceCollected:{forest:-1,desert:1.5,extra:99},completedAOs:{}}),
    {aoResourceCollected:{arctic:1},completedAOs:['arctic']});
});

test('old team cache migrates only for the same officer and campaign, once', t=>{
  const prior=Object.getOwnPropertyDescriptor(globalThis,'localStorage');
  t.after(()=>{if(prior)Object.defineProperty(globalThis,'localStorage',prior);else delete globalThis.localStorage;});
  const data=new Map();
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{
    getItem:k=>data.get(k), setItem:(k,v)=>data.set(k,v),
  }});
  const team='NOVA', officer='pilot';
  data.set('zeknova.save.v1.NOVA',JSON.stringify({user:{id:officer,teamCode:team}}));
  data.set('zeknova.lastRun.NOVA.pilot','run1');
  for (const [id,run,expected] of [[officer,'run1',1],['partner','run1',0],[officer,'run2',0]]) {
    data.set('zeknova.ao.v1.NOVA',JSON.stringify({collected:{forest:1},completed:['desert']}));
    const session={},game={};
    installCampaignRegions(session,team,id,run);
    session.loadRegions({missionStats:{}});
    session.restoreRegions(game);
    assert.equal(game.aoResourceCollected.forest??0,expected);
    assert.equal(game.completedAOs.size,expected);
    const snapshot={missionStats:{treesChopped:3}};
    game.aoResourceCollected.wetlands=2;
    session.captureRegions(snapshot,game);
    game.aoResourceCollected.wetlands=0;
    assert.equal(snapshot.missionStats.aoResourceCollected.wetlands,2);
    assert.equal(snapshot.missionStats.treesChopped,3);
  }
});

test('regional progress survives another browser and older clients but not a team reset',async t=>{
  const server=await localProjectServer();
  t.after(server.close);
  const teamCode='BIOME-43';
  const login=async (client,name)=>(await client('api/session.php',{body:{
    displayName:name,email:name+'@example.invalid',teamName:'Crew',teamCode,
  }})).body.user;
  const a=localClient(server.base), b=localClient(server.base), other=localClient(server.base);
  const user=await login(a,'Pilot');
  const buildings=['power','water','communications','defense'].flatMap(type=>
    [-72,-36,0,36,72].map(x=>({type,id:type+String(x),x,y:1,z:0,health:1000})));
  const write=(client,baseRevision,missionStats)=>client('api/save.php',{body:{
    version:4,user,buildings,missionStats,persistence:{baseRevision,operationId:(client===a?'a-':'b-')+baseRevision},
  }});
  const original={aoResourceCollected:{forest:2,wetlands:1},completedAOs:['forest']};
  assert.equal((await write(a,0,original)).status,200);
  assert.equal((await login(b,'Pilot')).officerClass,'lieutenant');
  const read=async client=>(await client('api/save.php')).body.save?.missionStats;
  assert.deepEqual(await read(b),original);
  assert.equal((await write(b,1,{aoResourceCollected:{wetlands:2,forest:1,other:5},completedAOs:['wetlands']})).status,200);
  assert.equal((await write(a,1,original)).status,409);
  assert.equal((await write(b,2,{})).status,200);
  assert.deepEqual(await read(a),{aoResourceCollected:{forest:2,wetlands:2},completedAOs:['forest','wetlands']});
  await login(other,'Other');
  assert.equal((await read(other))?.aoResourceCollected,undefined);
  assert.equal((await other('api/reset.php',{body:{}})).status,200);
  assert.equal((await read(a))?.aoResourceCollected,undefined);
  assert.equal((await a('api/session.php')).body.user.officerClass,'ensign');
});
