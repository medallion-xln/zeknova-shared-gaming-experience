import test from 'node:test';
import assert from 'node:assert/strict';
import { localClient, localProjectServer } from './helpers/local-project-server.mjs';
import { StrategicStateClock } from '../src/game/StrategicStateClock.js';
import { PRIME_R1_MANIFEST_SHA256 } from '../src/world/PrimeR1Authority.js';
import { installSentinelGrid, requestGridSession } from '../src/game/SentinelGrid.js';
import { regionalMemory, learnHabits, planRegion, responseRole, readGuardianOrder, patrolApproach } from '../src/world/SentinelGridPolicy.js';

const field={region:'forest',x:-65,z:0,hostile:true,harvest:10,shot:20,built:2,board:{}};

test('only new actions count, and a change in behavior weakens the regional response',()=>{
  const memory=regionalMemory();
  let last=field;
  for(const sample of [field,{...field,shot:21},{...field,shot:22}]){
    learnHabits(memory,sample,last);
    last=sample;
  }
  let plan=planRegion(field,memory);
  assert.equal(plan.order,'entrenched');
  assert.equal(responseRole(plan,[],[],0),'stalker');
  for(let i=1;i<=4;i++){
    const now={...last,z:i*5};
    learnHabits(memory,now,last);
    plan=planRegion(now,memory,plan);
    last=now;
  }
  assert.equal(plan.order,'mobile');
  assert.equal(responseRole(plan,[],[],0),'spitter');
  assert.equal(memory.arctic.mobile,0);
  for(let i=0;i<16;i++){
    learnHabits(memory,last,last);
    plan=planRegion(last,memory,plan);
  }
  assert.equal(plan.order,'patrol');
});

test('loading, biome crossings and teleports cannot fabricate new actions',()=>{
  const memory=regionalMemory({desert:{mobile:Infinity},arctic:{assault:-2},fake:{mobile:1}});
  assert.deepEqual(memory,regionalMemory());
  assert.equal(Object.keys(memory).length,5);
  learnHabits(memory,field,null);
  learnHabits(memory,field,{...field,region:'desert',shot:0});
  learnHabits(memory,field,{...field,z:30,built:0,harvest:0});
  learnHabits(memory,{...field,shot:900,observedAt:200},field);
  assert.deepEqual(memory,regionalMemory());
  learnHabits(memory,{...field,harvest:11},field);
  assert.equal(planRegion(field,memory).order,'harvest');
  learnHabits(memory,{...field,built:3},field);
  assert.equal(planRegion(field,memory).order,'outpost');
});

test('safe states take precedence, and civilians get real shelter destinations',()=>{
  const memory=regionalMemory({forest:{assault:1}});
  for(const [change,order] of [[{training:true},'training'],[{board:{ceasefire:true,tension:99}},'truce'],
    [{recovering:true},'relief'],[{civilian:true},'peace'],[{hostile:false,board:{tension:99}},'peace'],[{boss:true},'guardian']]){
    const plan=planRegion({...field,...change},memory);
    assert.equal(plan.order,order);
    assert.equal(responseRole(plan,[],[],12),null);
  }
  const board={actors:[{id:'resident',position:field}],threats:[{id:'danger',position:field}],
    infrastructure:[{id:'home',type:'shelter',position:{x:-59,z:3}}]};
  const plan=planRegion({...field,board},memory);
  assert.equal(plan.shelter[0].actorId,'resident');
  assert.equal(plan.shelter[0].targetId,'home');
  assert.equal(plan.planId,planRegion({...field,board},memory).planId);
});

test('role changes preserve the native roster and respect active, recent and locked roles',()=>{
  const plan={order:'assault',region:'desert'};
  assert.equal(responseRole(plan,[],[],1),'spitter');
  assert.equal(responseRole(plan,['spitter'],[],1),null);
  assert.equal(responseRole(plan,[],['spitter'],1),null);
  assert.equal(responseRole(plan,[],[],2),'juggernaut');
  assert.equal(responseRole({...plan,region:'wetlands'},[],[],2),'burrower');
});

test('patrol waypoints are bounded, ignore teleportation and leave close encounters alone',()=>{
  const start={x:0,z:0},goal={x:15,z:0};
  const left=patrolApproach('entrenched',start,goal,null,1);
  const right=patrolApproach('entrenched',start,goal,null,2);
  assert.equal(left.z,-right.z);
  assert.equal(left.z,3.2);
  assert.equal(patrolApproach('entrenched',start,{x:6,z:0},null,2),null);
  assert.equal(patrolApproach('mobile',start,goal,{x:-4,z:0},2),null);
  assert.equal(patrolApproach('mobile',start,goal,{x:7,z:0},2).x,18.2);
});

test('Guardian responses only exchange future patterns and never introduce a repeat',()=>{
  const order=Object.freeze(['sunscar_fastball','sunscar_shockwave','sunscar_focused_charge','sunscar_fastball']);
  const response=readGuardianOrder(order,1,'entrenched');
  assert.deepEqual(response,[order[0],order[2],order[1],order[3]]);
  assert.deepEqual(readGuardianOrder(response,1,'mobile'),order);
  assert.equal(readGuardianOrder(order,0,'mobile'),null);
  assert.equal(readGuardianOrder(order,2,'mobile'),null);
  assert.equal(readGuardianOrder(order,1,'outpost'),null);
  assert.equal(readGuardianOrder(['a','ring','b','charge','ring'],1,'entrenched'),null);
});

test('fallback clock advances only on simulated play and never overrides native ticks',()=>{
  const game={getAdvisorTelemetry:()=>({tick:game.tick??0})};
  const clock=new StrategicStateClock({game});
  clock.useCampaignTime(42);
  game.paused=true;
  for(let i=0;i<50;i++)clock.advanceCampaignTime(.05);
  assert.equal(clock.currentQuantum(),42);
  game.paused=false;
  for(let i=0;i<21;i++)clock.advanceCampaignTime(.05);
  assert.equal(clock.currentQuantum(),43);
  game.tick=12;
  const native=new StrategicStateClock({game});
  native.useCampaignTime(42);
  assert.equal(native.currentQuantum(),12);
  game.tick=8;
  assert.throws(()=>native.currentQuantum(),/regressed/);
});

test('campaign permits require authentication, release pins and current campaign identity',async t=>{
  const server=await localProjectServer();
  t.after(server.close);
  const client=localClient(server.base), path='api/sentinel-grid.php';
  assert.equal((await client(path)).status,401);
  const teamCode='R1-TEST';
  const {body:{user}}=await client('api/session.php',{body:{
    displayName:'Orion',email:'orion@example.invalid',teamName:'Orion',teamCode,
  }});
  assert.equal((await client(path,{body:{}})).status,405);
  const {body:grant}=await client(path);
  assert.equal(grant.tier,'R1_LIMITED');
  assert.equal(grant.v3Scope,'utility-build-once-v1');
  assert.equal(grant.manifestHash,PRIME_R1_MANIFEST_SHA256);
  assert.equal(grant.officerId,String(user.id));
  assert.equal(grant.teamCode,teamCode);
  assert.notEqual(grant.sessionId,(await client(path)).body.sessionId);
  const reset=await client('api/reset.php',{body:{}});
  assert.equal((await client(path)).body.campaignId,reset.body.gameId);
  assert.notEqual(grant.campaignId,reset.body.gameId);
  t.mock.method(globalThis,'fetch',async()=>Response.json(grant));
  assert.equal(await requestGridSession(user,reset.body.gameId),null);
  assert.equal(await requestGridSession({...user,id:'other'},grant.campaignId),null);
  assert.equal(await requestGridSession({...user,teamCode:'other'},grant.campaignId),null);
  const valid=await requestGridSession(user,grant.campaignId);
  assert.ok(valid && Object.isFrozen(valid));
  assert.throws(()=>installSentinelGrid({grant,game:{user},clock:{},commands:{installed:true},shadow:{installed:true}}),/matching campaign/);
});

test('the server can disable R1 for authenticated campaigns',async t=>{
  const previous=process.env.ZEKNOVA_SENTINEL_R1;
  let server;
  try{
    process.env.ZEKNOVA_SENTINEL_R1='0';
    server=await localProjectServer();
  }finally{
    if(previous==null)delete process.env.ZEKNOVA_SENTINEL_R1;
    else process.env.ZEKNOVA_SENTINEL_R1=previous;
  }
  t.after(server.close);
  const client=localClient(server.base);
  await client('api/session.php',{body:{
    displayName:'Orion',email:'orion@example.invalid',teamName:'Orion',teamCode:'R0-TEST',
  }});
  assert.deepEqual((await client('api/sentinel-grid.php')).body,{tier:'R0',reason:'server-disabled'});
});
