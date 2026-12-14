import assert from 'node:assert/strict';
import test from 'node:test';
import { GAMEPLAY_STATES } from '../src/game/GameplayStates.js';
import { OFFICER_GRAVITY, OFFICER_JUMP_SPEED } from '../src/game/OfficerScale.js';
import { guardianTactics, startStep, sampleStep } from '../src/game/encounters/GuardianTactics.js';
import { installGuardianCounters } from '../src/game/encounters/GuardianCounters.js';

const here={x:0,z:0}, boss={x:0,z:8}, open=()=>true;
test('all campaign Guardians have individual counters with three playable stages',()=>{
  const signatures=new Set();
  for(const {bossId} of GAMEPLAY_STATES){
    const stages=[];
    for(let phase=0;phase<3;phase++){
      const plan=guardianTactics[bossId](phase);
      stages.push(plan.steps.map(s=>s.kind).join('/'));
      const fight={plan,home:here};
      let p=here;
      for(fight.index=0;fight.index<plan.steps.length;fight.index++){
        const s=startStep(fight,p,boss,0,open);
        const dest={...p};
        if(s.normal){dest.x+=s.normal.x*3;dest.z+=s.normal.z*3;}
        if(s.kind==='escape')dest.x+=s.radius+.3;
        if(s.kind==='refuge'||s.kind==='return')Object.assign(dest,s.center);
        if(s.kind==='move')dest.z+=s.radius+.25;
        if(s.kind==='hits')s.hits=s.radius;
        const steps=Math.ceil(s.seconds*60);
        let result;
        for(let i=1;i<=steps;i++){
          const t=i/steps, fraction=Math.min(1,t*1.5);
          const pt={x:p.x+(dest.x-p.x)*fraction,z:p.z+(dest.z-p.z)*fraction};
          const flight=Math.max(0,(t-1)*s.seconds+.42);
          result=sampleStep(s,pt,t*s.seconds,flight*OFFICER_JUMP_SPEED-OFFICER_GRAVITY*flight**2/2);
        }
        assert.ok(result.ready&&result.done,bossId+' '+phase+' '+s.kind);
        p=dest;
      }
    }
    signatures.add(stages.join(','));
  }
  assert.equal(signatures.size,12);
});

test('blocked routes and water never require reaching an inaccessible point or jumping',()=>{
  for(const build of Object.values(guardianTactics)){
    const fight={plan:build(2),home:here};
    for(fight.index=0;fight.index<fight.plan.steps.length;fight.index++){
      const s=startStep(fight,here,boss,0,()=>false,false);
      assert.ok(['still','guard','bait','hits','return'].includes(s.kind));
      assert.deepEqual(s.center,here);
    }
  }
});

test('a failed feint cannot be rescued by stepping back before the deadline',()=>{
  const fight={plan:guardianTactics.desert_cinder_scrapper(1),index:0};
  const s=startStep(fight,here,boss,0,open);
  sampleStep(s,boss,.6);
  assert.equal(sampleStep(s,here,s.end).ready,false);
});

function fixture(id) {
  const phase={id:'phase_1'}, boss={position:{x:0,z:6},userData:{health:1000}};
  const m={active:true,boss,config:{id,phases:[phase]},phase,attackIndex:0,nextAttackAt:0,
    elapsed:0,transitionUntil:0,center:here,radius:15,pool:{active:[]},telegraphs:[],hits:0,
    damagePlayer(){this.hits++;},resolveDefense(damage){return damage/2;},
    cleanup(){this.active=false;},
    update(dt){
      this.elapsed+=dt;
      if(this.elapsed>=this.nextAttackAt){this.attackIndex++;this.nextAttackAt=this.elapsed+1;}
    }};
  const game={mode:'explore',bossManager:m,player:{group:{position:{...here,y:0}},health:100},
    terrain:{isObstacleAt:()=>false,isWaterAt:()=>false,walkHeightAt:()=>0},
    damageWeaponTarget(target,amount){target.userData.health-=m.resolveDefense(amount);return true;}};
  const view={begin(){},update(){},hide(){},resolve(){},cooldown(){},dispose(){}};
  installGuardianCounters(game,()=>view);
  function run(n){for(let i=0;i<n;i++)m.update(.05);}
  return {game,m,run,boss};
}

test('Stormback takes double damage only during a successful opening and normal patterns resume',()=>{
  const {game,m,run,boss}=fixture('highlands_stormback');
  run(36);
  game.player.group.position.y=1;
  run(6);
  assert.ok(game.guardianCounters.exposed);
  game.damageWeaponTarget(boss,10);
  assert.equal(boss.userData.health,980);
  run(75);
  assert.equal(m.attackIndex,1);
  game.damageWeaponTarget(boss,10);
  assert.equal(boss.userData.health,975);
  run(42);
  assert.equal(m.attackIndex,2);
  assert.equal(game.guardianCounters.active.step.kind,'jump');
  m.cleanup();
  assert.equal(game.guardianCounters.active,null);
  game.dispose();
  assert.equal(game.guardianCounters,undefined);
});

test('one missed sequence deals only one impact and cannot carry into the next phase',()=>{
  const {game,m,run}=fixture('forest_max_orphanage');
  run(5);game.lastShotAt=1;run(60);
  assert.equal(game.guardianCounters.active.won,false);
  assert.equal(m.hits,1);
  m.phase={id:'phase_2'};
  run(1);
  assert.equal(game.guardianCounters.active,null);
});

test('the companion cannot complete Sentinel Prime for the player',()=>{
  const {game,run,boss}=fixture('highlands_sentinel_prime');
  run(2);
  for(let i=0;i<3;i++)game.damageWeaponTarget(boss,5,0,'companion-cannon');
  assert.equal(game.guardianCounters.active.step.hits,0);
  game.damageWeaponTarget(boss,5);
  game.damageWeaponTarget(boss,5);
  run(70);
  assert.equal(game.guardianCounters.exposed,true);
});

test('practice opens with the existing pattern and waits for outstanding hazards',()=>{
  const {game,m,run}=fixture('wetlands_mire_siren');
  game.combatPractice={};
  run(1);
  assert.equal(m.attackIndex,1);
  m.pool.active.push({});
  run(32);
  assert.equal(game.guardianCounters.active,null);
  m.pool.active.length=0;
  run(7);
  assert.equal(game.guardianCounters.active.step.kind,'refuge');
});

test('the officer reaches a 1.6 meter apex and lands within one second',()=>{
  const t=OFFICER_JUMP_SPEED/OFFICER_GRAVITY;
  assert.ok(Math.abs(OFFICER_JUMP_SPEED*t-OFFICER_GRAVITY*t*t/2-1.6)<1e-6);
  assert.ok(2*t<1);
});
