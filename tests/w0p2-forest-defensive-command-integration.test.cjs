#!/usr/bin/env node
'use strict';
const assert=require('node:assert/strict'),path=require('node:path');const{pathToFileURL}=require('node:url');
function store(){const d=new Map();return{getItem:k=>d.get(k)??null,setItem:(k,v)=>d.set(k,String(v)),removeItem:k=>d.delete(k)}}
function object(x=0,y=0,z=0){return{position:{x,y,z},userData:{}}}
function gameFixture(){const structure={id:'watch-1',type:'zek_watch',x:4,y:0,z:5,statusBand:'damaged',health:40,userData:{}},infra={id:'transit-1',type:'zek_transit',x:2,y:0,z:3,status:'degraded',userData:{}};const resource=object(-4,0,6);resource.userData.resourceId='bio-1';return{user:{id:'user-1',teamCode:'FOREST ALPHA',officerClass:'ensign'},biomeSeed:5207,player:{group:object(0,0,0)},perceptionQuantum:20,diplomacyTension:50,simulation:{resources:{minerals:100,trust:50},indicators:{}},terrain:{localTerritories:[{x:0,y:0,z:0},{x:45,y:0,z:20}],harvestableTrees:[],powerUpNodes:[],mineableRocks:[],resourceNodes:[resource]},buildings:{records:[structure,infra],addRecord(r){this.records.push(r);return r;}},enemies:[],forestPatrols:[],forestRepairCrews:[],multiplayerRoom:{clientId:'local',remotePlayers:new Map()},spawnEnemy(hostile=true,role='stalker',x=6,z=0){const e=object(x,0,z);Object.assign(e.userData,{health:50,hostile,enemyType:role});this.enemies.push(e);return e;},structure,infra,resource};}
(async()=>{const root=path.join(__dirname,'..');const imp=async p=>import(pathToFileURL(path.join(root,p)).href);const{IdentityIntegration}=await imp('src/game/IdentityIntegration.js'),{PerceptionEventIntegration}=await imp('src/game/PerceptionEventIntegration.js'),{FactionKnowledgeIntegration}=await imp('src/game/FactionKnowledgeIntegration.js'),{FactionObservationIntegration}=await imp('src/game/FactionObservationIntegration.js'),{ForestDefensiveActionIntegration}=await imp('src/game/ForestDefensiveActionIntegration.js'),{ForestDefensiveCommandIntegrationV2}=await imp('src/game/ForestDefensiveCommandIntegrationV2.js');
let checks=0;function test(n,fn){fn();checks++;console.log('  PASS '+n)}function rejects(n,fn,p){test(n,()=>assert.throws(fn,p))}
function setup(){const game=gameFixture(),storage=store(),identity=new IdentityIntegration({game,storage}).install(),perception=new PerceptionEventIntegration({game,identityIntegration:identity,storage,quantumProvider:()=>game.perceptionQuantum}).install(),knowledge=new FactionKnowledgeIntegration({game,identityIntegration:identity,perceptionIntegration:perception,storage,quantumProvider:()=>game.perceptionQuantum}).install(),observation=new FactionObservationIntegration({game,identityIntegration:identity,knowledgeIntegration:knowledge,quantumProvider:()=>game.perceptionQuantum}).install(),forest=new ForestDefensiveActionIntegration({game,identityIntegration:identity,observationIntegration:observation}).install();const relationCalls=[];const relationsPanel={recordDelta({tension,trust,reason}){relationCalls.push({tension,trust,reason});game.diplomacyTension=Math.max(0,game.diplomacyTension+tension);game.simulation.resources.trust=Math.min(100,game.simulation.resources.trust+trust);}};const commands=new ForestDefensiveCommandIntegrationV2({game,identityIntegration:identity,forestActionIntegration:forest,perceptionIntegration:perception,knowledgeIntegration:knowledge,relationsPanel,quantumProvider:()=>game.perceptionQuantum,initialReadiness:100,initialMaterials:100}).install();const patrolObject=object(0,0,0),crewObject=object(0,0,0),patrol=commands.registerPatrol({factionId:identity.humanFactionId,object:patrolObject}),crew=commands.registerRepairCrew({factionId:identity.humanFactionId,object:crewObject});const routeId=globalThis.ZekNovaIdentityContract.routeEntityId({worldId:identity.worldId,routeKey:'central-river-crossing'}),structureId=globalThis.ZekNovaIdentityContract.structureEntityId({worldId:identity.worldId,recordId:'watch-1'}),infraId=globalThis.ZekNovaIdentityContract.structureEntityId({worldId:identity.worldId,recordId:'transit-1'}),resourceId=game.resource.userData.entityId;commands.registerRoute({subjectId:routeId,object:object(1,0,1),position:{x:1,y:0,z:1},status:'damaged'});commands.registerStructure({subjectId:structureId,object:game.structure,position:game.structure,status:'damaged'});commands.registerResource({subjectId:resourceId,object:game.resource,position:game.resource.position,status:'available'});commands.registerInfrastructure({subjectId:infraId,object:game.infra,position:game.infra,status:'degraded'});const enemy=game.spawnEnemy(true,'stalker',8,2);const source=game.player.group.userData.entityId,f=identity.humanFactionId;perception.observeEnemyByProximity({observer:game.player.group,enemy,radius:20,observedAtQuantum:20,hostility:'hostile',movementBand:'fast'});perception.reportCombatAlert({observer:game.player.group,subject:enemy,observedAtQuantum:20,severity:'high',contactRole:'attacker'});perception.reportStructureObserved({observer:game.player.group,structureEntityId:structureId,position:game.structure,structureKind:'zek_watch',observedOwnerFactionId:f,statusBand:'damaged',observedAtQuantum:20,sourceType:'structure_sensor'});perception.reportResourceDiscovered({observer:game.player.group,resource:game.resource,resourceKind:'biomass',abundanceBand:'high',observedAtQuantum:20});perception.append({eventType:'route_observed',observerFactionId:f,sourceFactionId:f,sourceEntityId:source,subjectId:routeId,observedAtQuantum:20,sourceType:'route_sensor',payload:{observedCell:{x:1,y:0,z:1},status:'damaged'}});perception.append({eventType:'infrastructure_status_observed',observerFactionId:f,sourceFactionId:f,sourceEntityId:source,subjectId:infraId,observedAtQuantum:20,sourceType:'infrastructure_sensor',payload:{infrastructureKind:'transit',positionCell:{x:2,y:0,z:3},status:'degraded'}});const context=commands.captureCommandContext(f,{quantum:20});return{game,identity,perception,knowledge,observation,forest,commands,relationsPanel,relationCalls,patrol,crew,patrolObject,crewObject,routeId,structureId,resourceId,infraId,enemy,context,recipient:identity.settlements[0].factionId,dispose(){commands.dispose();forest.dispose();observation.dispose();knowledge.dispose();perception.dispose();identity.dispose();}}}
function issue(env,index,extra={}){const entry=env.context.candidateSet.entries[index],targetId=entry.requiresTarget?entry.targets[0].targetId:null;return globalThis.ZekNovaIncumbentForestCommandController.issue({actionIndex:index,targetId,patrolId:['patrol','patrol-and-repair','reuse-patrol'].includes(globalThis.ZekNovaForestDefensiveCommandContractV2.COMMAND_DEFINITIONS[index].assignmentMode)?env.patrol.patrolId:null,repairCrewId:['repair','patrol-and-repair'].includes(globalThis.ZekNovaForestDefensiveCommandContractV2.COMMAND_DEFINITIONS[index].assignmentMode)?env.crew.repairCrewId:null,recipientFactionId:index===10?env.recipient:null,quantum:20,...extra});}
const base=setup();test('v2 integration global',()=>assert.equal(globalThis.ZekNovaForestDefensiveCommandIntegrationV2,base.commands));test('unified incumbent controller v2',()=>assert.equal(globalThis.ZekNovaIncumbentForestCommandController.id,'zeknova-incumbent-forest-command-controller-v2'));test('all thirteen actions exposed',()=>assert.equal(globalThis.ZekNovaIncumbentForestCommandController.supportedActionIndexes.length,13));test('public adapter v2 read only',()=>assert.equal('issue' in globalThis.ZEK_FOREST_DEFENSIVE_COMMAND_ADAPTER_V2,false));test('adapter exposes no execute',()=>assert.equal('execute' in globalThis.ZEK_FOREST_DEFENSIVE_COMMAND_ADAPTER_V2,false));for(const a of ['sentinel-prime','sentinel-router','shadow-replay','test-projection'])rejects(`runtime rejects ${a}`,()=>base.commands.issueCommand({authoritySource:a,actionIndex:0,quantum:20}),/incumbent/);rejects('spoofed incumbent string rejected',()=>base.commands.issueCommand({authoritySource:'incumbent-scripted-ai',actionIndex:0,quantum:20}),/capability/);base.dispose();
function run(index){const e=setup(),result=issue(e,index);const duration=globalThis.ZekNovaForestDefensiveCommandContractV2.COMMAND_DEFINITIONS[index].executionQuanta;e.commands.advanceToQuantum(20+duration);return{e,result,done:e.commands.getCommand(result.command.commandId)}}
let r=run(0);test('hold completes',()=>assert.equal(r.done.completionSignal,'perimeter_hold_completed'));test('hold recovers readiness',()=>assert.equal(r.e.commands.captureRuntimeSnapshot().runtimeCapacities[0].readiness,100));r.e.dispose();
r=run(2);test('recon completes',()=>assert.equal(r.done.completionSignal,'forest_lane_recon_completed'));test('recon moves patrol home',()=>assert.deepEqual({x:r.e.patrolObject.position.x,z:r.e.patrolObject.position.z},{x:0,z:0}));test('recon records route quantum',()=>assert.equal(r.e.commands.routes.get(r.e.routeId).lastReconQuantum,22));r.e.dispose();
r=run(4);test('screen completes',()=>assert.equal(r.done.completionSignal,'combat_alert_screened'));test('screen patrol reaches alert',()=>assert.deepEqual({x:r.e.patrolObject.position.x,z:r.e.patrolObject.position.z},{x:8,z:2}));r.e.dispose();
r=run(5);test('reinforce completes',()=>assert.equal(r.done.completionSignal,'structure_reinforcement_completed'));test('reinforcement live flag set',()=>assert.equal(r.e.game.structure.userData.reinforcementActive,true));r.e.dispose();
r=run(6);test('repair completes',()=>assert.equal(r.done.completionSignal,'structure_repair_completed'));test('repair status operational',()=>assert.equal(r.e.game.structure.statusBand,'operational'));test('repair health restored',()=>assert.equal(r.e.game.structure.health,100));test('repair materials deducted once',()=>assert.equal(r.e.game.simulation.resources.minerals,88));r.e.dispose();
const {forestStructureHealthAfterRepair}=await imp('src/world/ForestStructureRepair.js');
for (const [before, maximum] of [[25, 1000], [900, 1000], [25, 80]]) {
  const fixture = setup();
  fixture.game.structure.health = before;
  fixture.game.structure.maxHealth = maximum;
  fixture.game.structure.integrity = 100 * before / maximum;
  const { command } = issue(fixture, 6);
  fixture.commands.advanceToQuantum(23);
  test(`detached repair matches projection for ${before}/${maximum} health`, () => {
    assert.equal(fixture.commands.getCommand(command.commandId).status, 'completed');
    assert.equal(fixture.game.structure.health, maximum);
    assert.equal(fixture.game.structure.userData.health, maximum);
    assert.equal(fixture.game.structure.maxHealth, maximum);
    assert.equal(fixture.game.structure.integrity, 100);
    assert.equal(fixture.game.structure.health, forestStructureHealthAfterRepair(before, maximum));
    assert.equal(fixture.game.simulation.resources.minerals, 88);
  });
  fixture.dispose();
}
r=run(7);test('fortify completes',()=>assert.equal(r.done.completionSignal,'route_fortification_completed'));test('route fortified live flag',()=>assert.equal(r.e.commands.routes.get(r.e.routeId).object.userData.fortified,true));test('fortify uses both assignments',()=>assert.equal(r.done.patrolId!==null&&r.done.repairCrewId!==null,true));r.e.dispose();
r=run(8);test('secure resource completes',()=>assert.equal(r.done.completionSignal,'resource_security_established'));test('resource secured by faction',()=>assert.equal(r.e.game.resource.userData.securedByFactionId,r.e.identity.humanFactionId));r.e.dispose();
r=run(9);test('infrastructure completes',()=>assert.equal(r.done.completionSignal,'infrastructure_stabilized'));test('infrastructure status operational',()=>assert.equal(r.e.game.infra.status,'operational'));r.e.dispose();
r=run(10);test('intelligence share completes',()=>assert.equal(r.done.completionSignal,'intelligence_share_delivered'));test('recipient receives shared event',()=>assert.equal(r.e.perception.captureSnapshot().events.some(ev=>ev.eventType==='intelligence_shared'&&ev.observerFactionId===r.e.recipient),true));r.e.dispose();
r=run(11);test('defensive channel completes',()=>assert.equal(r.done.completionSignal,'defensive_channel_opened'));test('defensive channel lowers tension',()=>assert.equal(r.e.game.diplomacyTension,40));test('defensive channel raises trust',()=>assert.equal(r.e.game.simulation.resources.trust,58));test('relations runtime called once',()=>assert.equal(r.e.relationCalls.length,1));r.e.dispose();
// W0-P.1 actions remain parity-compatible in v2.
r=run(1);test('patrol v2 parity completion',()=>assert.equal(r.done.completionSignal,'route_patrol_circuit_completed'));r.e.dispose();r=run(3);test('intercept v2 parity completion',()=>assert.equal(r.done.completionSignal,'patrol_entered_intercept_range'));test('intercept remains non-damaging',()=>assert.equal(r.e.enemy.userData.health,50));r.e.dispose();
// Withdrawal interrupts a new W0-P.2 patrol commitment.
const w=setup();const recon=issue(w,2);w.commands.advanceToQuantum(21);w.game.perceptionQuantum=21;w.context=w.commands.captureCommandContext(w.identity.humanFactionId,{quantum:21});const withdrawTarget=w.context.candidateSet.entries[12].targets[0].targetId;const withdrawal=globalThis.ZekNovaIncumbentForestCommandController.issue({actionIndex:12,targetId:withdrawTarget,patrolId:w.patrol.patrolId,quantum:21});test('withdraw interrupts recon',()=>assert.equal(w.commands.getCommand(recon.command.commandId).status,'interrupted'));w.commands.advanceToQuantum(22);test('withdraw completes from v2 commitment',()=>assert.equal(w.commands.getCommand(withdrawal.command.commandId).completionSignal,'patrol_entered_defensive_return_zone'));test('withdraw releases patrol',()=>assert.equal(w.commands.captureRuntimeSnapshot().runtimeCapacities[0].availablePatrolSlots,1));w.dispose();
const d=setup(),snap1=d.commands.captureRuntimeSnapshot(),snap2=d.commands.captureRuntimeSnapshot();test('runtime snapshot deterministic',()=>assert.deepEqual(snap1,snap2));test('adapter snapshot equals runtime',()=>assert.deepEqual(globalThis.ZEK_FOREST_DEFENSIVE_COMMAND_ADAPTER_V2.captureRuntimeSnapshot(),snap1));const prior=structuredClone(snap1);d.dispose();test('dispose clears v2 global',()=>assert.equal(globalThis.ZekNovaForestDefensiveCommandIntegrationV2,null));test('prior snapshot detached',()=>assert.deepEqual(prior,snap1));

const {createForestIncumbentRecorder}=await imp('src/game/ForestIncumbentRecorder.js');
const {captureForestDecisionMenu}=await imp('src/game/ForestDecisionMenu.js');
const {decideForestDefensiveBaseline}=await imp('src/game/ForestDefensiveBaseline.js');
const {compareForestWithPrime}=await imp('scripts/forest-prime-comparison.mjs');
const instrumented = setup();
instrumented.game.enemyProjectiles = [];
const nativeFire = instrumented.game.fireEnemyProjectile = function (actor) {
  if (actor.enabled) this.enemyProjectiles.push({ actor });
  return actor.enabled;
};
const recorder = createForestIncumbentRecorder(instrumented.commands, instrumented.game);
test('the recorder has only a read surface', () => {
  // R0I-2 Z3 adds a read-only Sentinel-format export beside the snapshot.
  assert.deepEqual(Object.keys(recorder.view), ['snapshot', 'incumbentActionRecords']);
  assert.equal(Object.keys(recorder.view).some((key) => /execute|dispatch|issue|apply|mutate/i.test(key)), false);
  assert.equal(recorder.view.snapshot().provenance, 'INCUMBENT_ACTION_UNAVAILABLE');
  assert.deepEqual(recorder.view.snapshot().authority, { tier: 'R0', canDispatch: false, canMutateLiveWorld: false });
});
test('direct native action evidence requires a projectile and stays outside the command ledger', () => {
  const enemy = instrumented.enemy;
  enemy.enabled = false;
  assert.equal(instrumented.game.fireEnemyProjectile(enemy), false);
  assert.deepEqual(recorder.view.snapshot().scriptedActions, []);
  enemy.enabled = true;
  assert.equal(instrumented.game.fireEnemyProjectile(enemy), true);
  assert.deepEqual(recorder.view.snapshot().scriptedActions, [{
    eventSequence: 1, actorId: enemy.userData.entityId, targetId: instrumented.game.player.group.userData.entityId,
    action: 'fireEnemyProjectile', status: 'projectile-created',
  }]);
  assert.equal(recorder.view.snapshot().provenance, 'INCUMBENT_ACTION_UNAVAILABLE');
});
const preview = captureForestDecisionMenu(instrumented.commands);
test('the V2 menu is deterministic and adds no commands', () => {
  assert.equal(preview.menu.observationId, preview.observation.observationId);
  assert.equal(new Set(preview.menu.actions.map(({ actionType }) => actionType)).size, 13);
  assert.ok(preview.menu.actions.some(({ actionType, legal }) => actionType === 'hold_settlement_perimeter' && legal));
  assert.ok(preview.menu.actions.some(({ actionType, legal }) => actionType === 'repair_known_structure' && legal));
  assert.ok(preview.menu.actions.some(({ actionType, legal }) => actionType === 'withdraw_exposed_patrol' && !legal));
  assert.ok(preview.menu.actions.some(({ actionType, parameters, legal }) =>
    actionType === 'share_direct_intelligence' && legal && parameters.recipientFactionId === instrumented.recipient));
  assert.deepEqual(captureForestDecisionMenu(instrumented.commands), preview);
  assert.deepEqual(recorder.view.snapshot().records, []);
});
test('the baseline holds when other structures need repair', () => {
  const result = decideForestDefensiveBaseline(preview);
  assert.equal(result.actionType, 'hold_settlement_perimeter');
  assert.equal(result.targetId, null);
});
const stocked = setup();
test('planning works above 100 minerals and command costs use the full inventory', () => {
  const faction = stocked.identity.humanFactionId;
  stocked.commands.setMaterials(faction, 145);
  const preview = captureForestDecisionMenu(stocked.commands);
  assert.ok(preview.menu.actions.some(({ actionType, legal }) => actionType === 'repair_known_structure' && legal));
  assert.equal(stocked.game.simulation.resources.minerals, 145);
  stocked.context = stocked.commands.captureCommandContext(faction, { quantum: 20 });
  const { command } = issue(stocked, 6);
  assert.equal(command.beforeCapacities.materials, 145);
  assert.equal(stocked.game.simulation.resources.minerals, 133);
});
stocked.dispose();

const baseline = setup();
function observeHub(recordId, statusBand, quantum) {
  const hub = { id: recordId, type: 'communications', x: 3, y: 0, z: 3 };
  const { entityId } = baseline.identity.registerStructure(hub);
  baseline.game.perceptionQuantum = quantum;
  baseline.perception.reportStructureObserved({
    observer: baseline.game.player.group, structureEntityId: entityId, position: hub,
    observedOwnerFactionId: baseline.identity.humanFactionId,
    structureKind: hub.type, statusBand, observedAtQuantum: quantum,
  });
  return entityId;
}
observeHub('wreck', 'destroyed', 20);
observeHub('older-hub', 'damaged', 20);
const newerHub = observeHub('newer-hub', 'disabled', 21);
const baselinePreview = captureForestDecisionMenu(baseline.commands, { quantum: 21 });
test('the baseline recommends the first legal hub repair in native target order', () => {
  const before = baseline.commands.captureRuntimeSnapshot();
  const choice = decideForestDefensiveBaseline(baselinePreview);
  assert.equal(choice.actionType, 'repair_known_structure');
  assert.equal(choice.subjectId, newerHub);
  assert.ok(baselinePreview.menu.actions.some((action) => action.legal && action.actionKey === choice.selectedActionKey));
  assert.deepEqual(decideForestDefensiveBaseline(JSON.parse(JSON.stringify(baselinePreview))), choice);
  assert.deepEqual(baseline.commands.captureRuntimeSnapshot(), before);
});
test('Prime fixture weighs utility-backed hull against native command costs and preserves the full legal menu', () => {
  const { candidateSet, observation, menu } = baselinePreview;
  const structureIds = candidateSet.entries.find(({ actionKey }) => actionKey === 'repair_known_structure')
    .targets.map(({ subjectId }) => subjectId);
  const repairFixture = {
    observationId: observation.observationId, legalityId: menu.legalityId,
    structures: structureIds.map((subjectId) => subjectId === newerHub
      ? { subjectId, health: 25, maxHealth: 1000, utilitiesOnline: true }
      : { subjectId, health: 72, maxHealth: 80, utilitiesOnline: true }),
  };
  const effects = new Map();
  const recommendFor = (expectedMenu) => ({ adapter, state }) => {
    const actions = adapter.legalActions(state);
    assert.deepEqual(actions.map(({ actionId }) => actionId), expectedMenu.actions.filter(({ legal }) => legal).map(({ actionKey }) => actionKey));
    const ranking = actions.map((action) => {
      const { reward, state: next } = adapter.step(adapter.cloneState(state), action);
      effects.set(action.actionId, adapter.outcome(next).vector);
      return { action, visits: 1, meanValue: reward };
    }).sort((a, b) => b.meanValue - a.meanValue);
    return { recommendationHash: 'test', engineId: 'test', selected: { action: ranking[0].action }, ranking, search: { simulations: actions.length } };
  };
  const recommend = recommendFor(menu);
  const result = compareForestWithPrime(baselinePreview, recommend, { repairFixture });
  const holdEffects = effects.get('hold_settlement_perimeter');
  assert.equal(holdEffects.readinessDelta, 0, 'hold is capped at the fixture’s starting readiness of 100');
  assert.equal(holdEffects.materialsSpent, 0);
  assert.equal(holdEffects.mineralCostPoints, 0);
  assert.equal(holdEffects.executionQuanta, 1);
  for (const repair of result.repairOutcomes) {
    const score = result.prime.ranking.find(({ actionKey }) => actionKey === repair.actionKey).meanValue;
    assert.equal(repair.after, repair.maxHealth);
    const hullGain = repair.subjectId === newerHub ? 97.5 : 10;
    assert.deepEqual(effects.get(repair.actionKey), {
      structureSupport: hullGain, settlementSecurity: 0, readinessDelta: -3, materialsSpent: 12, mineralCostPoints: 3, executionQuanta: 3,
    });
    assert.equal(score, (hullGain - 9) / 200);
  }
  for (const utilitiesOnline of [false, undefined]) {
    const disconnected = { ...repairFixture, structures: repairFixture.structures.map((record) =>
      record.subjectId === newerHub ? { ...record, utilitiesOnline } : record) };
    const comparison = compareForestWithPrime(baselinePreview, recommend, { repairFixture: disconnected });
    const hold = comparison.prime.ranking.find(({ actionKey }) => actionKey === 'hold_settlement_perimeter');
    const repair = comparison.repairOutcomes.find(({ subjectId }) => subjectId === newerHub);
    const connected = comparison.repairOutcomes.find(({ subjectId }) => subjectId !== newerHub);
    const score = (key) => comparison.prime.ranking.find(({ actionKey }) => actionKey === key).meanValue;
    assert.equal(repair.utilitiesOnline, utilitiesOnline ?? null);
    assert.equal(repair.after, repair.maxHealth);
    assert.equal(repair.healthGainPercent, 97.5);
    assert.equal(effects.get(repair.actionKey).structureSupport, 0);
    assert.equal(score(repair.actionKey), -9 / 200);
    assert.ok(hold.meanValue > score(repair.actionKey));
    assert.equal(score(connected.actionKey), (10 - 9) / 200);
  }
  const { factionId } = observation;
  try {
    for (const [minerals, penalty] of [[12, 9], [24, 7], [36, 5], [47, 3 + 1 / 6], [48, 3], [145, 3]]) {
      baseline.commands.setMaterials(factionId, minerals);
      const scarce = captureForestDecisionMenu(baseline.commands, { quantum: 21 });
      const comparison = compareForestWithPrime(scarce, recommendFor(scarce.menu), {
        repairFixture: { ...repairFixture, legalityId: scarce.menu.legalityId },
      });
      const repair = comparison.repairOutcomes.find(({ subjectId }) => subjectId === newerHub);
      const score = comparison.prime.ranking.find(({ actionKey }) => actionKey === repair.actionKey).meanValue;
      assert.equal(effects.get(repair.actionKey).mineralCostPoints, penalty);
      assert.equal(effects.get('hold_settlement_perimeter').mineralCostPoints, 0);
      assert.equal(score, (97.5 - 3 - penalty - 3) / 200);
    }
  } finally {
    baseline.commands.setMaterials(factionId, 100);
  }
  assert.throws(() => compareForestWithPrime(baselinePreview, assert.fail, { repairFixture: { ...repairFixture, structures: [] } }),
    /one health record per legal repair target/);
});
test('the baseline refuses a menu that has been altered after binding', () => {
  const tampered = structuredClone(baselinePreview);
  tampered.menu.actions[0].legal = false;
  assert.throws(() => decideForestDefensiveBaseline(tampered), /bound native decision menu/);
});
test('the baseline holds when a known damaged hub has no available repair crew', () => {
  const crew = baseline.commands.repairCrews.get(baseline.crew.repairCrewId);
  crew.reservedByCommandId = 'fixture-reservation';
  try {
    const evidence = captureForestDecisionMenu(baseline.commands, { quantum: 21 });
    assert.equal(evidence.menu.actions.some(({ actionType, legal }) => actionType === 'repair_known_structure' && legal), false);
    assert.equal(decideForestDefensiveBaseline(evidence).actionType, 'hold_settlement_perimeter');
  } finally {
    crew.reservedByCommandId = null;
  }
});
observeHub('newer-hub', 'destroyed', 22);
observeHub('older-hub', 'destroyed', 22);
test('destroyed hubs fall back to hold with a repair crew available', () => {
  const evidence = captureForestDecisionMenu(baseline.commands, { quantum: 22 });
  assert.equal(decideForestDefensiveBaseline(evidence).actionType, 'hold_settlement_perimeter');
  assert.ok(baseline.commands.availableCrewsFor(baseline.identity.humanFactionId).length);
});
test('the baseline abstains when the native menu has neither baseline action', () => {
  const capture = baseline.commands.captureCommandContext.bind(baseline.commands);
  baseline.commands.captureCommandContext = (factionId, options) => capture(factionId, { ...options, terminal: true });
  const result = decideForestDefensiveBaseline(captureForestDecisionMenu(baseline.commands, { quantum: 22 }));
  assert.equal(result.disposition, 'abstain');
  assert.equal(result.selectedActionKey, null);
});
baseline.dispose();
const issued = issue(instrumented, 0);
instrumented.commands.advanceToQuantum(21);
const after = instrumented.commands.captureRuntimeSnapshot();
test('the recorder preserves actual command lifecycle identity without attributing the caller', () => {
  const snapshot = recorder.view.snapshot();
  assert.equal(snapshot.provenance, 'NATIVE_LEDGER_CALLER_UNVERIFIED');
  assert.deepEqual(snapshot.records.map((entry) => entry.status), ['active', 'completed']);
  assert.ok(snapshot.records.every((entry) => entry.observationId === issued.command.observationId));
  assert.equal(issued.command.observationId, preview.menu.observationId);
  assert.ok(preview.menu.actions.some(({ actionKey, targetId, legal }) =>
    actionKey === issued.command.actionKey && targetId === issued.command.targetId && legal));
  assert.deepEqual(snapshot.records.map((entry) => entry.ledger.snapshotHash), after.ledger.entries.map((entry) => entry.snapshotHash));
  snapshot.records[0].status = 'changed';
  assert.equal(recorder.view.snapshot().records[0].status, 'active');
  assert.deepEqual(instrumented.commands.captureRuntimeSnapshot(), after);
  const control = run(0);
  assert.deepEqual(after, control.e.commands.captureRuntimeSnapshot());
  control.e.dispose();
});
// R0I-2 Z4: sealed native decision-window export for offline Sentinel replay.
{
  const { NativeDecisionWindowExport, digest: windowDigest } = await imp('src/game/NativeDecisionWindowExport.js');
  const exporter = new NativeDecisionWindowExport({ menuSource: { capture: () => captureForestDecisionMenu(instrumented.commands) },
    incumbentRecorder: recorder.view, sessionId: 'zge-r0i2-z4-test', now: () => '2026-12-10T00:00:00.000Z' });
  const runtimeBefore = instrumented.commands.captureRuntimeSnapshot();
  const first = await exporter.capture(), second = await exporter.capture();
  const { integrity, ...payload } = first;
  const sealedDigest = await windowDigest(payload), observationDigest = await windowDigest(captureForestDecisionMenu(instrumented.commands).observation);
  test('Z4 window input is sealed over its canonical payload', () => assert.equal(integrity.inputDigest, sealedDigest));
  test('Z4 window input is R0 and not production eligible', () => {
    assert.equal(first.contract, 'SENTINEL_ZEKNOVA_NATIVE_DECISION_WINDOW_INPUT_V1');
    assert.deepEqual([first.provenance.authority, first.provenance.productionEligible, first.provenance.kind], ['R0', false, 'local-loopback-dry-run']);
  });
  test('Z4 window binds the menu to its observation hash', () => {
    assert.equal(first.menu.observationId, first.observation.observationId);
    assert.equal(first.observation.observationHash, observationDigest);
  });
  test('Z4 sessions are sequenced', () => assert.deepEqual([first.session.sequence, first.session.previousSequence, second.session.sequence, second.session.previousSequence], [1, null, 2, 1]));
  test('Z4 unattested ledger commands stay out of the window', () => assert.deepEqual(first.incumbent, []));
  test('Z4 export carries no acting fields', () => assert.equal(/"(execute|dispatch|mutate|issue|issueCommand|authorityCapability|override|apply)"\s*:/.test(JSON.stringify(first)), false));
  test('Z4 export leaves the Forest runtime unchanged', () => assert.deepEqual(instrumented.commands.captureRuntimeSnapshot(), runtimeBefore));
  if (process.env.ZGE_SENTINEL_ROOT) {
    const { buildWindowRecord, WINDOW_EXT_ID } = await import(pathToFileURL(path.join(process.env.ZGE_SENTINEL_ROOT, 'platform/game-agnostic/stage3h-r0i-observatory-v1/adapters/native-window.mjs')).href);
    const record = buildWindowRecord(JSON.parse(JSON.stringify(first)));
    test('Z4 Sentinel rebuilds the window offline', () => {
      assert.deepEqual(record.extensions[WINDOW_EXT_ID].statuses.slice(0, 3), ['SYNTHETIC_OR_NON_NATIVE_WINDOW', 'PRIME_RECOMMENDATION_MISSING', 'INCUMBENT_ACTION_UNAVAILABLE']);
      assert.equal(buildWindowRecord(JSON.parse(JSON.stringify(first))).recordHash, record.recordHash);
    });
    test('Z4 Sentinel refuses a tampered window', () => {
      const tampered = JSON.parse(JSON.stringify(first)); tampered.session.sequence = 9;
      assert.throws(() => buildWindowRecord(tampered), /WINDOW_INPUT_HASH_MISMATCH/);
    });
  }
}
recorder.dispose();
test('recorder disposal restores the previous fire method', () => assert.equal(instrumented.game.fireEnemyProjectile, nativeFire));
instrumented.dispose();
console.log(`W0-P.2 FOREST DEFENSIVE COMMAND INTEGRATION TESTS PASS (${checks}/${checks})`);
})().catch(e=>{console.error(e.stack||e);process.exit(1)});
