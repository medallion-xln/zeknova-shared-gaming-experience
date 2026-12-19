import test from 'node:test';
import assert from 'node:assert/strict';
import { Vector3 } from '../assets/vendor/three.module.min.js';
import { Traversal, TRAVERSAL_REWARDS as rewards } from '../src/game/Traversal.js';
import { OFFICER_JUMP_SPEED } from '../src/game/OfficerScale.js';

function fixture(count){
  const defeats=Object.fromEntries(rewards.slice(0,count).map(r=>[r.missionId,{missionId:r.missionId}]));
  const p=new Vector3(),forward=new Vector3(0,0,-1);
  const terrain={isWaterAt:()=>false,isObstacleAt:()=>false,walkHeightAt:()=>0};
  const player={health:100,isFlying:()=>false,group:{position:p},
    controls:{left:false,right:false,forward:false,backward:false}};
  const game={missionStats:{bossDefeats:defeats},player};
  const unlocks=[],t=new Traversal(game,added=>unlocks.push(...added));
  const state={phase:'grounded',vertical:0};
  const step=(dt=.02,enabled=true)=>{
    t.beforeMove(dt,player,state,forward,enabled,terrain);
    t.travel(dt,player,terrain,()=>null,{});
  };
  const run=(seconds)=>{for(let i=0;i<Math.round(seconds/.02);i++)step();};
  return {game,player,p,t,step,run,state,terrain,unlocks};
}

test('the 12 rewards follow permanent campaign defeats, ignoring replay and duplicates',()=>{
  const {game,t,step,unlocks}=fixture(0);
  assert.equal(new Set(rewards.map(r=>r.id)).size,12);
  assert.deepEqual(rewards.slice(0,3).map(r=>r.name),['Boost Jump','Dash','Double Jump']);
  game.qaGameplayProgress={bossDefeats:{grid:true}};
  step();assert.equal(t.mask,0);
  for(const r of rewards){
    game.missionStats.bossDefeats[r.missionId]={missionId:r.missionId};
    step();step();
    assert.equal(t.has(r.id),true);
    assert.equal(unlocks.length,r.number);
    assert.equal(new Traversal(game).mask,t.mask);
  }
  game.missionStats.bossDefeats={};
  step();assert.equal(t.mask,0);assert.equal(t.charges,0);
});

test('tap jump remains available, holding adds lift, double jump resets only on landing',()=>{
  const {t,state,step,run,game}=fixture(1);
  t.press('jump');t.held=false;step();run(.2);
  assert.equal(state.vertical,OFFICER_JUMP_SPEED);
  state.phase='grounded';
  t.press('jump');run(.18);
  assert.ok(state.vertical>OFFICER_JUMP_SPEED);
  state.vertical=-1;
  t.press('jump');step();assert.equal(state.vertical,-1);
  game.missionStats.bossDefeats['tower-one']=true;
  t.press('jump');step();assert.equal(state.vertical,OFFICER_JUMP_SPEED);
  state.vertical=-2;t.press('jump');step();assert.equal(state.vertical,-2);
  t.land();assert.equal(t.jumpedTwice,false);
});

test('dashes stop at solids, water and arena boundaries even on a slow frame',()=>{
  for(const barrier of ['isObstacleAt','isWaterAt','arena']){
    const {t,terrain,p,game,step}=fixture(2);
    if(barrier==='arena')game.bossManager={active:true,center:new Vector3(),radius:1.4};
    else terrain[barrier]=(x,z)=>z<=-1.4;
    t.press('dash');step(.4);
    assert.ok(p.z>=-1.4&&p.z<=-1.2,barrier);
    assert.equal(t.burst,null);
  }
});

test('air dash brakes a fall, ground dash vault adds lift and range',()=>{
  const {t,state,p,run,game,player}=fixture(3);
  state.phase='fall';state.vertical=-5;
  t.press('dash');run(.3);assert.equal(p.z,0);
  game.missionStats.bossDefeats.habitat=true;
  t.press('dash');run(.3);
  assert.equal(state.vertical,0);assert.ok(Math.abs(p.z+3.6)<.001);
  game.missionStats.bossDefeats.governance=true;
  t.land();state.phase='grounded';run(3);
  player.controls.right=true;
  t.press('dash');run(.08);t.press('jump');run(.4);
  assert.ok(state.vertical>OFFICER_JUMP_SPEED);
  assert.ok(Math.abs(p.x-5.4)<.001);
});

test('dash batteries, recall and a successful counter share one cooldown state',()=>{
  const {t,p,run,step}=fixture(11);
  t.press('dash');step();t.press('dash');run(.5);
  assert.ok(Math.abs(p.z+7.2)<.001);assert.equal(t.charges,0);
  t.press('recall');run(.25);
  assert.ok(Math.abs(p.z+3.6)<.001);assert.equal(t.beacon,null);
  t.onCounter();assert.equal(t.charges,2);
  t.press('dash');run(1);t.press('dash');run(2.1);
  assert.equal(t.charges,1);run(1);assert.equal(t.charges,2);
  assert.equal(t.beacon,null);
});

test('glide, hover, dive and rebound have bounded windows',()=>{
  const {t,state,step,run}=fixture(12);
  state.phase='fall';state.vertical=-5;t.held=true;
  assert.equal(t.descent(.05,state),3);assert.equal(state.vertical,-1.6);
  t.jumpedTwice=true;
  assert.equal(t.descent(.05,state),0);assert.equal(state.vertical,0);
  for(let i=0;i<30;i++)t.descent(.05,state);
  assert.equal(t.descent(.05,state),3);
  t.press('dive');step();assert.equal(state.vertical,-13);
  assert.equal(t.descent(.05,state),17);
  t.land();state.phase='grounded';t.press('jump');step();
  assert.equal(t.support,'spring');assert.ok(state.vertical>OFFICER_JUMP_SPEED);
  t.diving=true;t.land();state.phase='grounded';run(.5);
  t.press('jump');step();assert.equal(state.vertical,OFFICER_JUMP_SPEED);
});

test('focus loss, flight and respawn cancel buffered movement',()=>{
  const {t,player,p,run,step}=fixture(12);
  t.press('dash');step(.05,false);run(.3);assert.equal(p.z,0);
  t.press('dash');step();player.isFlying=()=>true;step();
  assert.equal(t.burst,null);assert.equal(t.beacon,null);
  player.health=0;step();assert.equal(t.charges,2);assert.ok(t.has('hover'));
});
