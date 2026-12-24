// R0 only. This module accepts a detached utility survey, never a game instance.
import { planUtility, plannerId } from './UtilityPlanner.js';
import { recommend } from './nine.js';
import { HUMAN_BUILDINGS } from '../Buildings.js';
import { UTILITY_RULES as rules } from '../construction/policy.js';
import { utilityStatus } from '../../../packages/gameplay-construction/src/UtilityGraph.js';

const gameId = 'zeknova-utility-review-v3', observerId = 'planner';
const schemaId = gameId + '/services';
const services = rules.requirements.habitat;
const unit = 1_000_000;
const hold = 'hold';
const cost = key => HUMAN_BUILDINGS[rules.source[key]].cost.credits * 1000;
// Power works on its own. Other links earn value when they complete a site.
const standalone = key => key==='power' ? 200000 : 0;
const ready = (records, site) => utilityStatus(records,site.type,site.x,site.z,rules);
const focus = {type:'habitat',x:0,z:0};

// Existing sites can have independent sources. Recompute their real utility
// connections after each hypothetical service addition, including remote power.
function describe(records,sites,projects) {
  const coverageGaps = ready(records,focus).missing;
  const missing = services.filter(k=>coverageGaps.includes(k) || projects.includes(k));
  const gaps = {};
  let connected = 0;
  for(const site of sites) {
    const needs = ready(records,site).missing;
    if(!needs.length) { connected++; continue; }
    if(needs.some(k=>Math.hypot(site.x,site.z)>rules.range[k])) continue;
    const key=needs.join('+');
    gaps[key]=(gaps[key]??0)+1;
  }
  // Score a local project once, separately from actual network coverage.
  const value = (coverageGaps.includes('power') ? 0 : standalone('power')) +
    (coverageGaps.length ? 0 : unit) + connected*unit - projects.length*unit;
  return {missing,coverageGaps,projects,connected,value,gaps};
}

function project(s) {
  const {missing} = s;
  const entity = (entityId,available,objectiveValue,restorationCost=0)=>({
    entityId,objectiveRelevant:true,availability:available ? unit : 0,objectiveValue,restorationCost,
    baseCapacity:unit,demand:unit,risk:0,protectionNeed:0,
  });
  const entities = services.map(k=>entity(k,!missing.includes(k),standalone(k),cost(k)));
  entities.push(entity('site',true,unit));
  const relations = [];
  function depends(from,to) {
    relations.push({relationId:'r'+relations.length,from,to,kind:'depends',weight:0,replaces:null});
  }
  for(const [needs,count] of Object.entries(s.gaps)) {
    const id='nearby-'+needs;
    // The expert input schema caps objective values at ten units.
    entities.push(entity(id,true,Math.min(count,10)*unit));
    for(const key of needs.split('+')) depends(key,id);
  }
  const legalActions = [{actionId:hold,kind:'HOLD',targetEntityId:null,reinforceAmount:0}];
  for(const key of services) {
    depends(key,'site');
    if(!missing.includes(key)) continue;
    if(s.turn===0 && s.firstServices && !s.firstServices.includes(key)) continue;
    const source = rules.source[key];
    for(const need of rules.requirements[source]??[]) depends(need,key);
    if(utilityStatus(s.records,source,0,0,rules).ok)
      legalActions.push({actionId:key,kind:'RESTORE',targetEntityId:key,reinforceAmount:0});
  }
  return {world:{entities,relations},legalActions};
}
function initialState({records,sites,firstServices,projects=[]}) {
  return {records,sites,firstServices,...describe(records,sites,services.filter(k=>projects.includes(k))),turn:0,total:0,last:0};
}
function advance(s,id) {
  if(s.turn>=3 || !project(s).legalActions.some(a=>a.actionId===id)) throw Error('Invalid utility step');
  const records = id===hold ? s.records :
    [...s.records,{id:'plan-'+id,type:rules.source[id],x:0,z:0}];
  const next = describe(records,s.sites,s.projects.filter(k=>k!==id));
  const last = next.value-s.value-(id===hold ? 0 : cost(id));
  return {...s,...next,records,turn:s.turn+1,total:s.total+last,last};
}
const adapter = Object.freeze({
  manifest:()=>({contractVersion:1,gameId,adapterId:gameId+'-adapter',adapterVersion:'1',
    observationSchemas:[{schemaId,schemaVersion:1,variableSize:true}],
    capabilities:{imperfectInformation:false,stochasticTransitions:false,simultaneousActions:false,variableObservationSize:true},
    deterministic:true,authority:{tier:'R0',executionInterface:false}}),
  initialState:()=>initialState({records:[],sites:[]}),
  cloneState:s=>structuredClone(s),
  observe(s,actor) {
    if(actor!==observerId) throw Error('Invalid utility observer');
    return {contractVersion:1,gameId,schemaId,schemaVersion:1,observerId,sequence:s.turn,
      features:[s.turn,s.total,s.connected],metadata:{...project(s),sources:s.records,sites:s.sites}};
  },
  legalActions:s=>s.turn===3 ? [] : project(s).legalActions.map(a=>({
    actorId:observerId,actionId:a.actionId,target:a.targetEntityId,parameters:{kind:a.kind,reinforceAmount:0},
  })),
  step(s,action,{observerId:actor}) {
    if(actor!==observerId) throw Error('Invalid utility observer');
    const state=advance(s,action.actionId);
    return {state,reward:state.last/unit,terminal:state.turn===3,events:[],info:{}};
  },
  isTerminal:s=>s.turn===3,
  outcome:s=>({terminal:s.turn===3,scalar:s.last/unit,vector:{netUtility:s.total},metadata:{}}),
});

export function reviewUtilities(survey) {
  const initial=initialState(survey), history=[], steps=[];
  let state=initial;
  while(!adapter.isTerminal(state)) {
    const r=recommend({adapter,state,project,observerId,simulations:24,seed:7001n+BigInt(state.turn)},history);
    const {prime,nine,decision,portable,selectedAction}=r;
    if(prime.authority.tier!=='R0' || prime.authority.canDispatch || prime.authority.canMutateLiveWorld ||
        decision.delegated || nine.delegated || !portable.forge.orderStable || portable.forge.replayExact===false ||
        selectedAction.actionId!==prime.selected.action.actionId) throw Error('Invalid Sentinel review');
    const {advice,proposal,choices,basis}=planUtility(state,adapter,nine,observerId);
    steps.push({prime:selectedAction.actionId,advice,proposal,choices,basis,label:advice===hold ? 'Hold' : rules.labels[advice],
      reason:nine.status,plan:nine.plan?.actions??[],observation:decision.observationId,review:decision.recommendationHash,
      memory:portable.alexandria.neighbors.length,oracleActive:!!nine.oracle.signals.sufficientHistory,
      simulations:prime.ranking.reduce((n,a)=>n+a.visits,0)});
    history.push(nine.memory);
    // Only this private preview follows the advice. It has no placement API.
    state=advance(state,advice);
  }
  return {version:'nine-experts-v4',planner:plannerId,tier:'R0',canDispatch:false,canMutateLiveWorld:false,
    missing:initial.coverageGaps,projects:initial.projects,remaining:state.missing,reconnected:state.connected-initial.connected,steps};
}
