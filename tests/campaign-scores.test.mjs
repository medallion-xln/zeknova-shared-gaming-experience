import assert from 'node:assert/strict';
import {test} from 'node:test';
import {GAMEPLAY_STATES} from '../src/game/GameplayStates.js';
import {scores,formation,beats} from '../src/game/encounters/CampaignScores.js';
import {chooseRole,seededChoice} from '../src/game/encounters/RegionalPressure.js';

test('every canonical guardian has three distinct phases and finite warning geometry',()=>{
  assert.equal(Object.keys(scores).length,GAMEPLAY_STATES.length);
  for(const mission of GAMEPLAY_STATES){
    const phases=scores[mission.bossId];
    assert.equal(new Set(phases.map(p=>p.name)).size,3);
    assert.equal(new Set(phases.map(p=>p.forms.join(','))).size,3);
    for(const {forms,counter} of phases){
      assert.ok(counter.length);
      for(const form of forms){
        for(let beat=0;beat<beats(form);beat++){
          const shots=formation(form,beat);
          assert.ok(shots.length>=4&&shots.length<=24);
          for(const shot of shots){
            for(const value of Object.values(shot))assert.ok(Number.isFinite(value));
            if(['seek','fan'].includes(form))continue;
            for(let age=0;age<shot.life;age+=.05)
              assert.ok(Math.hypot(6-shot.x-shot.dx*age,shot.z+shot.dz*age)>1.54,form);
          }
        }
      }
    }
  }
});
test('regional selections replay and avoid duplicates, constrained terrain and early elites',()=>{
  const run=()=>{const r=seededChoice(901);return Array.from({length:40},()=>chooseRole('desert',[],[],4,3,r));};
  assert.deepEqual(run(),run());assert.ok(run().includes('juggernaut'));
  assert.equal(chooseRole('desert',['spitter','saboteur'],[],2,8,()=>0),null);
  assert.equal(chooseRole('desert',['spitter','saboteur'],[],4,0,()=>0),null);
  assert.equal(chooseRole('forest',[],['stalker'],2,2,()=>0),'spitter');
});

test('regional pressure observes rest, protects an artillery ally and breaks escort on a hit',async()=>{
  const {regionalPressure}=await import('../src/game/encounters/RegionalPressure.js');
  const {BIOMES}=await import('../src/world/Biomes.js');
  const base=BIOMES.find(b=>b.id==='desert').center.x;
  const point=(x,z)=>({x,y:0,z,set(x,y,z){Object.assign(this,{x,y,z});}});
  const gunner={parent:{},position:point(base,0),userData:{hostile:true,health:50,enemyType:'spitter'}};
  const game={user:{teamCode:'PATROL'},player:{health:100,group:{position:point(base+7,0)}},enemies:[gunner],
    missionStats:{bossDefeats:{}},enemySpawnProfile:()=>({min:10,max:10,chance:1,limit:3,hostile:true}),
    terrain:{isWaterAt:()=>false,isObstacleAt:()=>false,heightAt:()=>0},
    spawnEnemy(hostile,type){const enemy={parent:{},position:point(base+1,3),rotation:{},userData:{hostile,health:50,enemyType:type}};
      this.enemies.push(enemy);return enemy;}};
  const director=regionalPressure(game);director.update(7);
  const escort=game.enemies[1];assert.equal(escort.userData.enemyType,'saboteur');
  assert.equal(director.guard(escort,.25),true);assert.ok(escort.position.z<3);
  escort.userData.health--;assert.equal(director.guard(escort,.25),false);
  game.enemies=[];director.update(.25);assert.equal(director.stage,'recovery');
  for(let i=0;i<8;i++)director.update(1);
  assert.equal(game.enemies.length,0);
  game.player.health=20;director.update(20);assert.equal(game.enemies.length,0);
  game.missionStats.bossEncounterFlow={state:'STAGING'};director.update(.25);assert.equal(director.stage,'suspicion');
  game.bossManager={active:true};director.update(.1);assert.equal(director.stage,'climax');
});
