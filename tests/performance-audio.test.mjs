import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {GAMEPLAY_STATES} from '../src/game/GameplayStates.js';
import {TRAVERSAL_REWARDS, Traversal} from '../src/game/Traversal.js';
import {workPose} from '../src/game/animation/FieldActions.js';
import {THEMES,AdaptiveScore,combatPressure} from '../src/game/audio/AdaptiveScore.js';
import {PERFORMANCE_CUES as bank} from '../src/game/audio/PerformanceLibrary.js';
import {sendFor} from '../src/game/audio/AcousticSpace.js';
import {readGameState} from '../src/game/MusicDirector.js';

test('all Guardian, traversal, weather, wildlife and companion assets are present and distinct',()=>{
  const digests=new Set();
  for(const cue of Object.values(bank)){
    const bytes=readFileSync(new URL('../assets/audio/v1/'+cue.file,import.meta.url));
    assert(bytes.length>500);
    digests.add(createHash('sha256').update(bytes).digest('hex'));
  }
  assert.equal(digests.size,Object.keys(bank).length);
  assert(readFileSync(new URL('../assets/audio/performance/white-screecher.mp3',import.meta.url)).length>1e6);
  for(const {bossId} of GAMEPLAY_STATES){
    const key='score.'+bossId+'.';
    assert(THEMES[bossId]);
    assert.deepEqual(bank[key+'theme'].regions,bank[key+'drive'].regions);
    assert.equal(bank[key+'win'].bus,'music');
    assert.equal(bank[key+'win'].loop,false);
  }
  for(const {id} of TRAVERSAL_REWARDS)assert.equal(bank['ability.'+id].bus,'effects');
  for(const id of ['ready','assist','cheer','alert','relief','concern','victory']){
    assert.equal(bank['scout.'+id].bus,'voice');
  }
  for(const id of ['arctic','forest','highlands','wetlands','desert']){
    const wildlife=bank['wild.'+id];
    assert.equal(wildlife.regions.length,3);
    assert.equal(bank['climate.'+id].loop,true);
    assert(sendFor(wildlife,14)>sendFor(wildlife,1));
    assert.equal(sendFor(wildlife,null),0);
  }
});

test('work follows one hit per swing with two distinct contact frames',()=>{
  for(const [kind,hit,end] of [['mine',.105,.52],['chop',.145,.38]]){
    assert.equal(workPose(kind,0).weight,0);
    assert.equal(workPose(kind,hit).strike,1);
    assert.equal(workPose(kind,hit).weight,1);
    assert.equal(workPose(kind,hit/2).wind,1);
    assert.equal(workPose(kind,end).weight,0);
    assert.equal(workPose(kind,end).done,true);
  }
});

test('held glide and hover make one call per activation',()=>{
  const played=[];
  const traversal=new Traversal({sound:{traversal:id=>played.push(id)}});
  for(const id of ['hover','glide','hover']){
    for(let i=0;i<120;i++)traversal.assist(id);
  }
  assert.deepEqual(played,['hover','glide','hover']);
});

test('pressure builds with patterns, phase, recent attacks and injury, then releases on counter',()=>{
  const phases=[{id:1},{id:2},{id:3}];
  const manager={active:true,config:{phases},phase:phases[0],boss:{userData:{health:3}}};
  const base=combatPressure(manager,1,0,false);
  manager.phase=phases[2];
  const late=combatPressure(manager,1,0,false);
  manager.pool={active:Array(24)};
  const surge=combatPressure(manager,.45,.52,false);
  assert(base<late&&late<surge&&surge<=1);
  assert(combatPressure(manager,.45,.52,true)<late);
  manager.boss.userData.health=0;
  assert(readGameState({bossManager:manager}).bossDefeated);
});

test('a late decode cannot start music for a previous Guardian',async()=>{
  const queue=[],started=[];
  const engine={assets:bank,slots:new Map(),failures:new Set(),stop(){},preload(){},context:{currentTime:2},
    buffer:()=>new Promise(ok=>queue.push(ok)),play:(key,options)=>{started.push([key,options]);return {};}};
  const s=new AdaptiveScore(engine);
  const first=GAMEPLAY_STATES[0].bossId,second=GAMEPLAY_STATES[1].bossId;
  s.change(first,{});
  const old=s.startPair(first);
  s.change(second,{});
  const current=s.startPair(second);
  for(const ok of queue)ok(true);
  await Promise.all([old,current]);
  assert.deepEqual(started.map(([key])=>key),['score.'+second+'.theme','score.'+second+'.drive']);
  assert.equal(started[0][1].at,started[1][1].at);
});
