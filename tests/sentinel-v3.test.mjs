import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { quoteUtility, placeUtility, regionalNote, regionalProjects, availableServices } from '../src/game/sentinel-v3/UtilityOrders.js';
import { surveyUtilities } from '../src/game/sentinel-v3/Campaign.js';
import { reviewUtilities } from '../src/game/sentinel-v3/Utilities.js';

const position={x:10,z:14};
const building=(type,dx=0,health=100)=>({id:'private-'+type,type,x:10+dx,z:14,health});
const inspect=rows=>reviewUtilities(surveyUtilities(position,rows));
const choices=report=>report.steps.map(s=>s.advice).filter(k=>k!=='hold');

test('the standalone module matches the pinned Sentinel Grid v4 evidence',()=>{
  const bytes=readFileSync(new URL('../src/game/sentinel-v3/nine.js',import.meta.url));
  assert.equal(createHash('sha256').update(bytes).digest('hex'),
    'cd2951b4b5eadfb6f7b3f6e66271d6e750093f04a0504197f0acff1137d8f67a');
});

test('utility survey omits player, campaign and building identities and ignores inactive sources',()=>{
  const buildings=[building('power',30),building('water',0,0),building('communications',103),
    {...building('habitat',1),owner:'private'},building('habitat',39),building('bridge'),null];
  const before=structuredClone(buildings);
  const survey=surveyUtilities({...position,userId:'private'},buildings);
  assert.deepEqual(survey,{records:[{id:'s0',type:'power',x:30,z:0}],sites:[{type:'habitat',x:1,z:0}]});
  assert.deepEqual(surveyUtilities(position,buildings.toReversed()),survey);
  assert.deepEqual(buildings,before);
  assert.equal(surveyUtilities(null,buildings),null);
  assert.equal(surveyUtilities(position,undefined),null);
});

test('three-turn preview has isolated memory and no dispatch rights',()=>{
  const survey=surveyUtilities(position,[]), before=structuredClone(survey);
  const r=reviewUtilities(survey);
  assert.deepEqual(r.missing,['power','water','data']);
  assert.equal(r.tier,'R0');
  assert.equal(r.canDispatch,false);
  assert.equal(r.canMutateLiveWorld,false);
  assert.equal(r.steps[0].advice,'power');
  assert.equal(r.steps[1].reason,'REPAIR_PLAN');
  assert.deepEqual(new Set(r.steps[1].plan),new Set(['water','data']));
  assert.equal(r.steps[1].prime,'hold');
  assert.deepEqual(r.steps.map(t=>t.memory),[0,1,2]);
  assert.deepEqual(r.steps.map(t=>t.oracleActive),[false,false,true]);
  assert.ok(r.steps.every(t=>t.simulations===24));
  assert.deepEqual(r.remaining,[]);
  assert.deepEqual(survey,before);
  assert.deepEqual(reviewUtilities(survey),r);
});

test('coverage uses native power and relay ranges including upstream remote power',()=>{
  const rows=[building('power',60),building('water',32),building('communications',31)];
  assert.deepEqual(choices(inspect(rows)),['power']);
  assert.deepEqual(choices(inspect([building('power',0),building('water',32),building('communications',31)])).sort(),['data','water']);
  assert.deepEqual(choices(inspect([building('power'),building('water'),building('communications')])),[]);
  assert.deepEqual(choices(inspect([building('power'),building('water'),building('communications',36.01)])),['data']);
  assert.deepEqual(choices(inspect([building('power'),building('water',0,0),building('communications')])),['water']);
});

test('affected facilities change priority, reordered snapshots replay exactly',()=>{
  const rows=[building('power'),building('transit',2),building('habitat',3)];
  const r=inspect(rows);
  assert.equal(r.steps[0].advice,'data');
  assert.equal(r.reconnected,2);
  assert.deepEqual(r,inspect(rows.toReversed()));
  assert.equal(inspect([building('power'),building('habitat',34)]).reconnected,0);
});

function colony() {
  return {
    mode:'explore',player:{health:100,group:{position:{x:17,z:0}}},
    simulation:{resources:{credits:30}},terrain:{protectedTerritoryAt:()=>false},
    buildings:{
      selectedType:'habitat', records:[], lastConnectionRequirement:'old',
      effectiveCost:()=>({credits:12}),
      isValidSite(){this.lastConnectionRequirement='changed';return true;},
      place(point,funds){
        funds.credits-=this.effectiveCost(this.selectedType).credits;
        const record={id:'native',type:this.selectedType,...point};
        this.records.push(record);
        return record;
      },
    },
  };
}

test('one approved service uses the native placement, preserves the preview and cannot be replayed',()=>{
  const g=colony(), review=inspect([]), {order}=quoteUtility(g,review);
  assert.equal(order.type,'power');
  assert.ok(order.x<18,'does not cross the biome boundary');
  assert.equal(g.buildings.lastConnectionRequirement,'old');
  assert.equal(placeUtility(g,review,order,()=>true).type,'power');
  assert.equal(g.buildings.selectedType,'habitat');
  assert.equal(placeUtility(g,review,order,()=>true),null);
  assert.equal(g.buildings.records.length,1);
  assert.equal(g.simulation.resources.credits,18);
});

test('revocation, changed terms, illegal sites and unsafe states stop an approved order before spending',()=>{
  const review=inspect([]);
  for(const change of [
    g=>{g.paused=true;},g=>{g.disposed=true;},g=>{g.player.health=0;},
    g=>{g.openingExperience={isProtected:()=>true};},g=>{g.bossManager={active:true};},
    g=>{g.diplomacyIncidentActive=true;},g=>{g.player.group.position.z+=3;},
    g=>{g.buildings.isValidSite=()=>false;},g=>{g.terrain.protectedTerritoryAt=()=>true;},
    g=>{g.buildings.effectiveCost=()=>({credits:13});},g=>{g.simulation.resources.credits=3;},
  ]){
    const g=colony(), {order}=quoteUtility(g,review);
    assert.equal(placeUtility(g,review,order,()=>false),null);
    change(g);
    const credits=g.simulation.resources.credits;
    assert.equal(placeUtility(g,review,order,()=>true),null);
    assert.equal(g.buildings.records.length,0);
    assert.equal(g.simulation.resources.credits,credits);
  }
});

test('hold, arbitrary actions and unpowered sites never generate a build order',()=>{
  const g=colony();
  for(const advice of ['hold','corporate_hq','__proto__','water','data']) {
    assert.equal(quoteUtility(g,{steps:[{advice}],missing:[advice]}).order,undefined);
  }
  g.buildings.records.push({id:'grid',type:'power',x:10,z:0});
  assert.equal(quoteUtility(g,{steps:[{advice:'data'}],missing:['data']}).order.type,'communications');
});

test('a neighboring grid can serve the site while a regional project is outstanding',()=>{
  const g=colony();
  g.buildings.records.push({id:'remote',type:'power',x:19,z:0});
  const r=reviewUtilities(surveyUtilities(g.player.group.position,g.buildings.records));
  assert.match(regionalNote(g,r),/Solar Grid coverage comes from outside HIGHLANDS AO/);
  g.buildings.records.push({id:'local',type:'power',x:8,z:0});
  assert.equal(regionalNote(g,r),'');
});

test('v8 resolves equal forecasts by expert vote and preserves the raw Prime selection',()=>{
  const r=inspect([building('power')]);
  assert.equal(r.planner,'zeknova-utilities-v8');
  assert.equal(r.steps[0].prime,'hold');
  assert.equal(r.steps[0].basis,'expert-tiebreak');
  assert.equal(r.steps[0].advice,r.steps[0].proposal);
  assert.deepEqual(choices(r).sort(),['data','water']);
  for(const step of r.steps){
    const chosen=step.choices.find(c=>c.id===step.advice);
    assert.equal(chosen.net,Math.max(...step.choices.map(c=>c.net)));
  }
  assert.equal(inspect([building('power'),building('transit')]).steps[0].basis,'lookahead');
});

test('one blocked service does not prevent a feasible first step and the next step is replanned',()=>{
  const g=colony();
  g.buildings.records.push({id:'grid',type:'power',x:17,z:0});
  const snapshot=()=>surveyUtilities(g.player.group.position,g.buildings.records);
  assert.equal(availableServices(g),null);
  g.buildings.isValidSite=type=>type!=='water';
  const firstServices=availableServices(g);
  assert.deepEqual(firstServices,['data']);
  const r=reviewUtilities({...snapshot(),firstServices});
  assert.deepEqual(choices(r),['data','water']);
  assert.deepEqual(r.steps[0].choices.map(c=>c.id).sort(),['data','hold']);
  assert.deepEqual(r.remaining,[]);
  const {order}=quoteUtility(g,r);
  assert.equal(order.type,'communications');
  assert.equal(g.simulation.resources.credits,30);
  g.buildings.isValidSite=type=>type!=='communications';
  assert.deepEqual(availableServices(g),['water']);
  assert.equal(placeUtility(g,r,order,()=>true),null);
  assert.equal(g.simulation.resources.credits,30);
  assert.equal(g.buildings.records.length,1);
});

test('only service names are needed for resource-aware planning and blocked orders stay advisory',()=>{
  const g=colony();
  g.buildings.records.push({id:'grid',type:'power',x:17,z:0});
  g.buildings.effectiveCost=type=>({credits:type==='water'?12:40});
  assert.deepEqual(availableServices(g),['water']);
  const r=reviewUtilities({...surveyUtilities(g.player.group.position,g.buildings.records),
    firstServices:availableServices(g)});
  assert.equal(r.steps[0].advice,'water');
  assert.equal(r.steps[0].proposal,'hold');
  assert.deepEqual(choices(r),['water','data']);
  g.simulation.resources.credits=0;
  assert.equal(availableServices(g),null);
  assert.equal(quoteUtility(g,r).order,undefined);
});

function campaignReview(g) {
  const projects=regionalProjects(g);
  return reviewUtilities({...surveyUtilities(g.player.group.position,g.buildings.records),
    projects,firstServices:availableServices(g,projects)});
}

test('external service stays connected while R1 commissions each local project exactly once',()=>{
  const g=colony();
  g.simulation.resources.credits=60;
  for (const type of ['power','water','communications']) {
    g.buildings.records.push({id:type,type,x:19,z:0});
  }
  for (const service of ['power','water','data']) {
    const review=campaignReview(g);
    assert.deepEqual(review.missing,[]);
    assert.equal(review.projects[0],service);
    assert.equal(review.steps[0].advice,service);
    const {order}=quoteUtility(g,review);
    assert.equal(order.region,'HIGHLANDS AO');
    assert.ok(placeUtility(g,review,order,()=>true));
    assert.equal(placeUtility(g,review,order,()=>true),null);
  }
  assert.equal(g.simulation.resources.credits,24);
  const complete=campaignReview(g);
  assert.deepEqual(choices(complete),[]);
  assert.deepEqual(complete.projects,[]);
  assert.equal(quoteUtility(g,complete).order,undefined);
});

test('a teammate rebuilding a destroyed local grid invalidates the outstanding quote',()=>{
  const g=colony();
  g.buildings.records.push({id:'remote',type:'power',x:19,z:0},{id:'local',type:'power',x:16,z:0,health:0});
  const review=campaignReview(g), {order}=quoteUtility(g,review);
  assert.equal(order.type,'power');
  assert.ok(!review.missing.includes('power'));
  g.buildings.records[1].health=100;
  assert.equal(placeUtility(g,review,order,()=>true),null);
  assert.equal(g.simulation.resources.credits,30);
  assert.ok(!campaignReview(g).projects.includes('power'));
});
