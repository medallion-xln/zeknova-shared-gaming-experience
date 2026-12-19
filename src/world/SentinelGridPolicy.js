import { BIOMES } from './Biomes.js';
import { createGobanStrategy } from './SentinelGobanIntelligence.js';

// Patrols use the native roster for their region. A response can influence the
// next free role slot, never create a contact or change an authored encounter.
const rosters = {
  forest: ['stalker','burrower','spitter'],
  desert: ['spitter','saboteur','juggernaut'],
  highlands: ['skyray','spitter','juggernaut'],
  arctic: ['stalker','spitter','skyray'],
  wetlands: ['burrower','stalker','saboteur'],
};
const counters = {
  outpost: ['saboteur','burrower','juggernaut','spitter'],
  harvest: ['burrower','stalker','skyray','saboteur'],
  entrenched: ['stalker','skyray','burrower','saboteur'],
  mobile: ['spitter','skyray','stalker'],
  assault: ['juggernaut','burrower','spitter'],
};
const clamp = n => Math.max(0,Math.min(1,Number.isFinite(n) ? n : 0));
const traits = ['outpost','harvest','entrenched','mobile','assault'];

export function regionalMemory(saved={}) {
  return Object.fromEntries(BIOMES.map(({id})=>[id,
    Object.fromEntries(traits.map(key=>[key, clamp(saved?.[id]?.[key])]))]));
}

// One sample per second of unpaused simulation. Never learn from a cursor,
// movement key or rejected action. Observations fade even if you stand still.
export function learnHabits(memory, now, before) {
  const row=memory[now.region];
  for(const key of traits)row[key]*=.91;
  if(!before||now.region!==before.region)return;
  const moved=Math.hypot(now.x-before.x,now.z-before.z);
  if(moved>14)return; // teleport / respawn
  // A hit or respawn can push lastShotAt into the future as a cooldown.
  const fired=now.shot>before.shot && now.shot<=(now.observedAt??Infinity);
  const add=(key,amount)=>{row[key]=clamp(row[key]+amount);};
  if(now.built>before.built)add('outpost',.74);
  if(now.harvest>before.harvest)add('harvest',.51);
  if(moved>3.8)add('mobile',.21);
  if(fired){
    add('assault',.19);
    if(moved<1)add('entrenched',.32);
  }
}

const orders = {
  training:['Training perimeter','Ambient threats are held until you begin patrol.'],
  truce:['Ceasefire observed','Hold fire to keep patrols back.'],
  relief:['Patrols stand down','Recover before the next contact.'],
  peace:['Safe passage','Settlements are keeping their distance.'],
  patrol:['Regional patrol','Scouts are watching the approaches.'],
  outpost:['Utilities under watch','Protect your newest construction or return to open ground.'],
  harvest:['Harvest routes watched','Move to another gathering site to shake the patrol.'],
  entrenched:['Firing position spotted','Relocate between volleys to break the pattern.'],
  mobile:['Movement tracked','Vary your pace and change direction.'],
  assault:['Resistance building','Draw out one contact at a time or use diplomacy.'],
  guardian:['Guardian studying you','Vary your movement and watch the attack cues.'],
};

export function planRegion(observation,memory,previous) {
  const o=observation;
  const board=createGobanStrategy(o.board);
  const strategy=board.strategicPlan;
  const row=memory[o.region];
  const best=traits.reduce((a,b)=>row[b]>row[a]?b:a);
  // Hysteresis keeps close scores from thrashing between two responses.
  const keep=previous?.region===o.region && traits.includes(previous.order) &&
    row[previous.order]>.27 && row[best]<row[previous.order]+.13;
  const habit=keep ? previous.order : row[best]>=.44 ? best : null;
  const peace=o.civilian||!o.hostile;
  const order=o.training ? 'training' : o.boss ? 'guardian' :
    strategy.negotiation==='honor_ceasefire' ? 'truce' :
    o.recovering ? 'relief' : peace ? 'peace' : habit??'patrol';
  const [label,hint]=orders[order];
  const shelter=board.actorPlans.filter(a=>a.intent==='evacuate_to_shelter');
  return Object.freeze({region:o.region,order,label,hint,habit,planId:board.planId,
    shelter, negotiation:strategy.negotiation,infrastructure:strategy.infrastructurePriority,
    weather:order==='harvest' ? .16 : order==='peace'||order==='truce' ? -.13 : 0});
}

export function responseRole(plan,active,recent,progress) {
  const pool=rosters[plan.region]??[];
  const choices=counters[plan.order]??[];
  return choices.find(role=>pool.includes(role) && !active.includes(role) &&
    !recent.includes(role) && (role!=='juggernaut'||progress>=2))??null;
}

// Supply a short waypoint to the normal pathfinder. A turn or stop spoils
// the prediction. The pursuing actor keeps its native speed and reach.
export function patrolApproach(order,start,goal,previous,side) {
  const dx=goal.x-start.x,dz=goal.z-start.z,range=Math.hypot(dx,dz);
  if(range<8||range>24)return null;
  if(order==='entrenched'){
    const offset=(side%2 ? 3.2 : -3.2)/range;
    return {x:goal.x-dz*offset,z:goal.z+dx*offset};
  }
  if(order!=='mobile'||!previous)return null;
  const x=goal.x-previous.x,z=goal.z-previous.z,speed=Math.hypot(x,z);
  if(speed<1||speed>14)return null;
  const lead=Math.min(.8,3.2/speed);
  return {x:goal.x+x*lead,z:goal.z+z*lead};
}

// Exchange two upcoming entries only. Native phase, telegraph, timing,
// damage, pattern quotas and recovery windows remain in the boss manager.
export function readGuardianOrder(order,index,habit) {
  if(!Array.isArray(order)||index<1||index>=order.length-1||index%3!==1)return null;
  const preference=habit==='entrenched' ? /tracking|charge|target|mark|lane|rain|punch|bolt|fastball/ :
    habit==='mobile' ? /ring|wave|wall|fan|sweep|spiral|radial|burst/ : null;
  if(!preference||preference.test(order[index]))return null;
  for(let j=index+1;j<Math.min(index+3,order.length);j++){
    if(!preference.test(order[j]))continue;
    const next=order.slice();
    [next[index],next[j]]=[next[j],next[index]];
    if([index,j].some(i=>next[i]===next[i-1]||next[i]===next[i+1]))continue;
    return next;
  }
  return null;
}
