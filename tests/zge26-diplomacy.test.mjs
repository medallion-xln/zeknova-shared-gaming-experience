import assert from 'node:assert/strict';
import test from 'node:test';
import { BossEncounterDirector } from '../src/game/BossEncounterDirector.js';

test('the first-contact choice waits for an active guardian to resolve',()=>{
  const calls=[];
  const showDiplomacy=(...args)=>calls.push(args);
  const game={ui:{showDiplomacy},bossManager:{active:true,startEncounter(){}},missionStats:{}};
  const director=new BossEncounterDirector({game});
  director.install();
  try{
    game.ui.showDiplomacy('watershed');
    director.tick();
    assert.deepEqual(calls,[]);
    game.bossManager.active=false;
    director.tick();
    director.tick();
    assert.deepEqual(calls,[['watershed']]);
  }finally{director.dispose();}
  assert.equal(game.ui.showDiplomacy,showDiplomacy);
});
