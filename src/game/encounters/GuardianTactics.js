// Signature moves run on encounter time. Each step locks its geometry on entry.
// Distances are measured in the horizontal plane, independent of terrain slope.
const step = (kind, seconds, cue, radius=0) => ({kind, seconds, cue, radius});
const escape = (r, seconds=1.8) => step('escape',seconds,'Get outside the red circle',r);
const leap = () => step('jump',2,'Ground pulse · Wait for the jump cue');
const still = () => step('still',1.65,'Stop moving for the last half second',.5);
const lane = (r, seconds) => step('lane',seconds,'Sidestep the red lane',r);
const returnHome = () => step('return',2.45,'Return to the marked circle',1.75);
const move = (distance,seconds) => step('move',seconds,'Move the distance before time runs out',distance);
const tactic = (name,steps,opening) => ({name,steps,opening});

export const guardianTactics = {
  desert_sunscar_colossus: p => tactic('Solar rail',[
    lane(1.65+p*.28,2.15), ...(p===2 ? [lane(1.7,1.45)] : []),
  ],2.8),
  wetlands_mire_siren: p => tactic('Undertow',[
    step('refuge',3.3,'Reach the mint circle and hold it',1.65-p*.16),
  ],3.2),
  highlands_stormback: p => tactic('Thunderstep',[
    leap(), ...(p ? [leap()] : []), ...(p===2 ? [leap()] : []),
  ],3.5),
  forest_ancient_thornwarden: p => tactic('Listening roots',[
    still(), escape(2.1+p*.45),
  ],3.5),
  desert_cinder_scrapper: p => tactic('False retreat',[
    step('bait',1.85,'Stay in the circle until the feint ends',1.55),
    escape(2.35+p*.35,1.75-p*.12),
  ],3.6),
  wetlands_broodwarden: p => tactic('Swarm pursuit',[
    move(4+p,2.8), ...(p===2 ? [still()] : []),
  ],3),
  arctic_archive_shade: p => tactic('Afterimage',[
    step('escape',2,'Leave the circle, then prepare to return',2.2+p*.4), returnHome(),
  ],3.8),
  forest_serephina: p => tactic('Call and response',[
    move(2.4,1.85), still(), ...(p ? [move(2.6+p*.35,1.85),still()] : []),
  ],4.2),
  wetlands_drowned_tremor: p => tactic('Sinkhole',[
    escape(2.4+p*.4), leap(),
  ],3.6),
  forest_max_orphanage: p => tactic('Sanctuary',[
    step('guard',2.8+p*.35,'Stay in the shelter without firing',2.5-p*.35),
  ],3.8),
  highlands_sentinel_prime: p => tactic('Halo overload',[
    step('hits',3.5+p*.5,'Hit the Guardian to break its charge',2+p),
  ],4),
  arctic_white_screecher: p => tactic('Scissor dive',[
    lane(1.75,2.15),step('cross',1.9,'Cross the second dive lane',1.65),
    ...(p===2 ? [leap()] : []),
  ],4),
};

const distance = (a,b) => Math.hypot(a.x-b.x,a.z-b.z);
const point = ({x,z}) => ({x,z});

// Survey a straight route on dry ground, including intermediate footprints.
// A cramped arena gets a stationary alternative instead of an unreachable mark.
export function findRoute(from, direction, length, open) {
  for (let i=0;i<16;i++) {
    const angle = direction + Math.ceil(i/2)*(i%2 ? 1 : -1)*Math.PI/8;
    const dx=Math.cos(angle), dz=Math.sin(angle);
    let clear=true;
    const count=Math.ceil(length/.35);
    for(let j=1;j<=count;j++) {
      const t=length*j/count;
      if(!open(from.x+t*dx,from.z+t*dz,from)) {clear=false;break;}
    }
    if(clear) return {x:from.x+dx*length,z:from.z+dz*length,dx,dz};
  }
  return null;
}

export function startStep(fight, position, boss, now, open, canJump=true) {
  let spec=fight.plan.steps[fight.index];
  const origin=point(position);
  let center=origin, normal=null;
  const angle=Math.atan2(boss.z-position.z,boss.x-position.x);
  const length={escape:spec.radius+.8,refuge:3.8,lane:spec.radius+.9,cross:spec.radius+.9,move:3.6}[spec.kind];
  if (length) {
    const bearing=spec.kind==='cross' && Number.isFinite(fight.lastNormalAngle) ? fight.lastNormalAngle+Math.PI/2 : angle+Math.PI/2;
    const route=findRoute(origin,bearing,length,open)
      ?? findRoute(origin,bearing,length*.72,open);
    if(route && ['escape','lane','cross'].includes(spec.kind))
      spec={...spec,radius:Math.min(spec.radius,distance(route,origin)-.45)};
    if(!route) spec=still();
    else if(spec.kind==='refuge') center=point(route);
    else if(spec.kind==='lane'||spec.kind==='cross') {
      normal={x:route.dx,z:route.dz};
      fight.lastNormalAngle=Math.atan2(route.dz,route.dx);
    }
  }
  if(spec.kind==='return') center=fight.home;
  if(spec.kind==='jump'&&!canJump) spec=still();
  fight.step={...spec,origin,center,normal,start:now,end:now+spec.seconds,previous:origin,
    travel:0,hold:0,hits:0,broken:null,last:now};
  return fight.step;
}

export function sampleStep(s, position, now, height=0) {
  const dt=Math.max(0,now-s.last);
  s.last=now;
  const delta=distance(position,s.previous);
  s.previous=point(position);
  const range=distance(position,s.center);
  const inside=range<=s.radius;
  const left=s.end-now;
  let ready=false, progress='';
  switch(s.kind) {
    case 'lane': case 'cross':
      ready=Math.abs((position.x-s.origin.x)*s.normal.x+(position.z-s.origin.z)*s.normal.z)>s.radius;
      break;
    case 'jump':
      ready=height>=.65;
      if(ready)s.jumped=true;
      if(left<=.68&&left>.1)progress='SPACE NOW';
      break;
    case 'escape': ready=!inside; break;
    case 'return': ready=inside; break;
    case 'refuge':
      s.hold=inside ? s.hold+dt : 0;
      ready=s.hold>=.5;
      progress=inside ? 'Hold' : Math.ceil(range)+' m';
      break;
    case 'still':
      s.hold=delta<=.4*dt ? s.hold+dt : 0;
      ready=s.hold>=.5;
      break;
    case 'move':
      s.travel+=Math.min(delta,dt*7);
      ready=s.travel>=s.radius;
      progress=Math.min(s.radius,s.travel).toFixed(1)+' / '+s.radius+' m';
      break;
    case 'guard': case 'bait':
      if(!inside)s.broken='Left the circle too soon';
      ready=!s.broken;
      break;
    case 'hits':
      ready=s.hits>=s.radius;
      progress=Math.min(s.hits,s.radius)+' / '+s.radius;
      break;
  }
  return {ready,progress,done:left<=0,remaining:Math.max(0,left)};
}

export function missReason(s) {
  if (s.broken) return s.broken;
  return {
    jump:s.jumped?'Jumped too early · Wait for SPACE NOW':'The pulse caught you on the ground',
    lane:'Still in the lane · Move across its edge',
    cross:'Second dive caught you · Change direction',
    escape:'Still inside the circle at impact',
    return:'Return to the first circle sooner',
    refuge:'Hold the mint circle for half a second',
    hits:'Charge complete · Land more hits next time',
    still:'Still moving · Stop a little earlier',
    move:'Too little distance · Try sprinting',
  }[s.kind] ?? 'Counter missed';
}
