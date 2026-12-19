import { biomeAt } from '../../world/Biomes.js';
import { UTILITY_RULES as rules } from '../construction/policy.js';
import { utilityStatus } from '../../../packages/gameplay-construction/src/UtilityGraph.js';

// A service can cross a border while the campaign checklist counts local buildings.
export function regionalProjects(game) {
  const region=biomeAt(game.player.group.position.x);
  return Object.keys(rules.source).filter(service=>!game.buildings.records.some(b=>
    b?.type===rules.source[service] && (b.health??1)>0 && Number.isFinite(b.x) && biomeAt(b.x).id===region.id));
}

export function regionalNote(game,review) {
  const local=biomeAt(game.player.group.position.x);
  const external=regionalProjects(game).filter(k=>!review.missing.includes(k));
  if(!external.length) return '';
  return external.map(k=>rules.labels[k]).join(' · ')+' coverage comes from outside '+local.name+
    '. The campaign still needs a local installation.';
}

// The worker proposes a service, never coordinates, a price or an executable command.
// Plan one real placement within the officer's biome. Never cross protected land.
export function quoteUtility(game, review) {
  const service=review?.steps?.[0]?.advice;
  if(service==='hold') return {};
  if(!['power','water','data'].includes(service) || !(review?.missing?.includes(service) || review?.projects?.includes(service))) return {reason:'No valid service order.'};
  if(game.openingExperience?.isProtected() || game.trainingDiplomacyPending) return {reason:'Finish field training to authorize construction.'};
  if(game.disposed || game.qaGameplayState || game.bossManager?.active || game.diplomacyIncidentActive ||
     !['explore','command'].includes(game.mode) || !(game.player?.health>0)) return {reason:'Return to the field to authorize construction.'};
  const {buildings:b,terrain,simulation}=game, p=game.player.group.position;
  const type=rules.source[service], label=rules.labels[service], cost=b.effectiveCost(type);
  const entries=Object.entries(cost);
  if(!entries.length || entries.some(([,n])=>!Number.isFinite(n)||n<0)) return {reason:'Construction price unavailable.'};
  const short=entries.filter(([k,n])=>!(simulation.resources[k]>=n));
  if(short.length) return {reason:'Gather more '+short.map(([k])=>k).join(' and ')+' to build '+label+'.'};
  const missing=utilityStatus(b.records,'habitat',p.x,p.z,rules).missing;
  if(!missing.includes(service) && !(review.projects?.includes(service) && regionalProjects(game).includes(service))) return {reason:'Coverage changed. Reopen the review.'};
  const region=biomeAt(p.x);
  const prior=b.lastConnectionRequirement;
  try {
    for(const radius of [6,9,12,15]) for(let i=0;i<24;i++) {
      const x=Math.round(p.x+radius*Math.cos(i*Math.PI/12)),z=Math.round(p.z+radius*Math.sin(i*Math.PI/12));
      if(biomeAt(x).id!==region.id || terrain.protectedTerritoryAt(x,z) ||
         !b.isValidSite(type,x,z,terrain) || !utilityStatus(b.records,type,x,z,rules).ok) continue;
      return {order:{service,type,label,x,z,region:region.name,cost}};
    }
  } finally { b.lastConnectionRequirement=prior; }
  return {reason:'No open, connected site nearby. Move to clear ground'+(type==='water'?' near the river':'')+' and try again.'};
}

// When power is already on, water and data can compete for the next turn.
// Filter only when one option is actually available. If neither is available,
// retain the advisory forecast and let the normal quote explain the blocker.
export function availableServices(game, projects=[]) {
  const p=game.player.group.position;
  const missing=utilityStatus(game.buildings.records,'habitat',p.x,p.z,rules).missing;
  const needs=[...new Set([...projects,...missing])];
  if(missing.includes('power') || needs.length<2) return null;
  const feasible=needs.filter(advice=>quoteUtility(game,{missing,projects,steps:[{advice}]}).order);
  // Follow the planetary ladder when possible. A blocked project must not
  // hide a different affordable, powered service.
  const first=projects.find(k=>feasible.includes(k));
  return first ? [first] : feasible.length===1 ? feasible : null;
}

// Synchronous check and commit. An approval is for one exact offer only.
export function placeUtility(game, review, approved, permitted) {
  if(!approved || game.paused || !permitted()) return null;
  const {order}=quoteUtility(game,review);
  if(!order || JSON.stringify(order)!==JSON.stringify(approved)) return null;
  const b=game.buildings, previous=b.selectedType;
  try {
    b.selectedType=order.type;
    return b.place({x:order.x,z:order.z},game.simulation.resources,game.terrain);
  } finally { b.selectedType=previous; }
}
