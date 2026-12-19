import { GAMEPLAY_STATES } from './GameplayStates.js';
import { OFFICER_GRAVITY, OFFICER_JUMP_SPEED, OFFICER_RADIUS } from './OfficerScale.js';
import { activeOfficerGamepad, readOfficerMovement } from './OfficerMovementInput.js';
import { officerGroundHeight, officerTerrainStep } from './OfficerTerrainMovement.js';

// Keys are permanent mission IDs, so replaying a Guardian or receiving a
// duplicate room update never grants another charge or changes the order.
const rewards = {
  grid: ['boost','Boost Jump','Hold Space','SCOUT adds lift to your first jump. Tap for normal height.'],
  water: ['dash','Dash','T + direction','SCOUT propels you forward or along your movement input. Recharges in 3s.'],
  'tower-one': ['double','Double Jump','Space in air','SCOUT gives you a second push before landing.'],
  habitat: ['air','Air Dash','T in air','Use a dash charge to change course midair and brake a fall.'],
  governance: ['vault','Dash Vault','T then Space','Jump during a ground dash to extend the launch.'],
  population: ['glide','Glide','Hold Space','SCOUT slows your descent for up to 2s. Release to drop.'],
  research: ['recall','Recall','B','Return toward your last dash beacon within 3s. Walls stop the return.'],
  culture: ['echo','Echo Dash','T twice','A second battery lets you chain two dashes. Each recharges separately.'],
  'supply-route': ['dive','Dive','N in air','SCOUT folds in for a rapid descent, cancelling glide.'],
  stronghold: ['spring','Rebound','Space after Dive','Jump within 0.4s of landing a dive for a high rebound.'],
  'advanced-research': ['reset','Counter Charge','Break guard','Breaking a Guardian’s guard instantly restores both dash charges.'],
  'tower-ring': ['hover','Sky Hold','Hold Space','After a double jump, SCOUT holds you aloft for 1.5s before gliding.'],
};

export const TRAVERSAL_REWARDS = Object.freeze(GAMEPLAY_STATES.map(({missionId,bossName,number})=>{
  const [id,name,control,description]=rewards[missionId];
  return Object.freeze({missionId,bossName,number,id,name,control,description,bit:1<<(number-1)});
}));
const bits = Object.fromEntries(TRAVERSAL_REWARDS.map(r=>[r.id,r.bit]));
const gravity=OFFICER_GRAVITY;
const launch=height=>Math.sqrt(2*gravity*height);
const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
export const traversalKeys = {Space:'jump',KeyT:'dash',KeyB:'recall',KeyN:'dive'};

export class Traversal {
  constructor(game,onUnlock=()=>{}) {
    this.game=game;
    this.onUnlock=onUnlock;
    this.requests=new Set();
    this.sync(false);
    this.reset();
  }
  has(id){return Boolean(this.mask & bits[id]);}
  get charges(){return this.has('dash') ? (this.has('echo')?2:1)-this.recharge.length : 0;}
  sync(announce=true){
    const defeats=this.game.missionStats?.bossDefeats;
    let mask=0;
    for(const r of TRAVERSAL_REWARDS)if(defeats?.[r.missionId])mask|=r.bit;
    if(this.mask===mask)return;
    const added=mask & ~this.mask;
    const lost=this.mask & ~mask;
    this.mask=mask;
    if(lost)this.reset();
    if(announce && added) this.onUnlock(TRAVERSAL_REWARDS.filter(r=>added&r.bit));
  }
  release(){this.held=false;this.requests.clear();}
  reset(){
    this.release();
    this.recharge=[];
    this.burst=null;
    this.beacon=null;
    this.rebound=0;
    this.support=null;
    this.pulse=0;
    this.grounded();
  }
  grounded(){
    this.jumpedTwice=false;
    this.boostAt=0;
    this.diving=false;
    this.glide=2;
    this.hover=1.5;
  }
  assist(id){
    if(this.support!==id || (id!=='hover'&&id!=='glide'))this.game.sound?.traversal?.(id);
    this.support=id;
    this.pulse=.28;
  }
  onCounter(){
    if(this.has('reset')){
      this.recharge.length=0;
      this.assist('reset');
    }
  }
  press(action){
    if(action==='jump')this.held=true;
    this.requests.add(action);
  }
  launch(state,id,speed){
    state.phase='ascent';
    state.vertical=speed;
    state.landing=0;
    if(id)this.assist(id);
  }
  dash(player,state,forward){
    const air=state.phase!=='grounded';
    if(!this.charges || (air&&!this.has('air')) || this.diving)return;
    const input=readOfficerMovement(player.controls,activeOfficerGamepad());
    let x=forward.x,z=forward.z;
    const length=Math.hypot(x,z);
    if(length<.001){x=0;z=-1;}else{x/=length;z/=length;}
    const along=input.forward||(!input.right?1:0);
    const dx=x*along-z*input.right,dz=z*along+x*input.right;
    const norm=Math.hypot(dx,dz);
    const p=player.group.position;
    if(this.has('recall'))this.beacon={x:p.x,z:p.z,left:3};
    player.setMoveTarget?.(null);
    const impulse={x:dx/norm,z:dz/norm,left:3.6,air};
    // A fast second tap queues the next direction without discarding distance.
    if(this.burst&&!this.burst.returning)this.burst.next=impulse;
    else this.burst=impulse;
    if(air)state.vertical=Math.max(0,state.vertical);
    if(this.burst===impulse)this.assist(air?'air':this.recharge.length?'echo':'dash');
    this.recharge.push(3);
  }
  beforeMove(dt,player,state,forward,enabled,terrain){
    this.sync();
    this.pulse=Math.max(0,this.pulse-dt);
    if(!this.pulse)this.support=null;
    if(player.health<=0){this.reset();return;}
    if(player.isFlying()){
      this.release();
      this.grounded();
      this.burst=this.beacon=null;
      this.rebound=0;
      return;
    }
    this.rebound=Math.max(0,this.rebound-dt);
    if(this.beacon && (this.beacon.left-=dt)<=0)this.beacon=null;
    for(let i=this.recharge.length-1;i>=0;i--)if((this.recharge[i]-=dt)<=0)this.recharge.splice(i,1);
    if(!enabled){this.release();this.burst=null;this.boostAt=0;return;}
    const p=player.group.position;
    const ground=state.phase==='grounded';
    const dry=!terrain.isWaterAt(p.x,p.z,.1);
    if(this.requests.has('recall') && this.beacon){
      const d=distance(p,this.beacon);
      if(d>.1&&d<=10){
        this.burst={x:(this.beacon.x-p.x)/d,z:(this.beacon.z-p.z)/d,left:d,returning:true};
        player.setMoveTarget?.(null);
        this.assist('recall');
      }
      this.beacon=null;
    }else if(this.requests.has('dash') && (!ground||dry))this.dash(player,state,forward);
    if(this.requests.has('dive') && this.has('dive') && !ground){
      this.diving=true;
      this.burst=null;
      state.vertical=-13;
      this.assist('dive');
    }else if(this.requests.has('jump') && !this.diving){
      if(ground&&dry){
        if(this.rebound>0){
          this.launch(state,'spring',launch(3.1));
          this.rebound=0;
        }else if(this.burst && !this.burst.returning && this.has('vault')){
          this.burst.left+=1.8;
          this.launch(state,'vault',launch(2.5));
        }else{
          this.launch(state,null,OFFICER_JUMP_SPEED);
          if(this.has('boost'))this.boostAt=.14;
        }
      }else if(!ground && this.has('double') && !this.jumpedTwice){
        this.boostAt=0;
        this.jumpedTwice=true;
        this.launch(state,'double',OFFICER_JUMP_SPEED);
      }
    }
    this.requests.clear();
    if(!this.held || state.vertical<=0 || this.diving)this.boostAt=0;
    if(this.boostAt>0 && (this.boostAt-=dt)<=0){
      state.vertical=Math.sqrt(state.vertical**2+2*gravity*.75);
      this.assist('boost');
    }
  }
  // Sweep short steps through the same terrain policy as walking. The caller
  // then clips the combined walk and burst against the interior capsule.
  travel(dt,player,terrain,traverse,movement){
    const burst=this.burst;
    if(!burst)return;
    const p=player.group.position, m=this.game.bossManager;
    let budget=Math.min(burst.left,dt*(burst.returning?23:17));
    while(budget>1e-6){
      const stride=Math.min(budget,.16);
      const x=p.x+stride*burst.x,z=p.z+stride*burst.z;
      if(Math.abs(x)>84 || Math.abs(z)>84 ||
          (m?.active && distance({x,z},m.center)>Math.max(m.radius,distance(p,m.center)))){
        this.burst=null;break;
      }
      const step=officerTerrainStep(terrain,p,x,z,OFFICER_RADIUS,traverse);
      if(step.blockedByWater || step.blockedByObstacle || step.x!==x || step.z!==z){
        movement.blockedByWater=step.blockedByWater;
        movement.blockedByObstacle=!step.blockedByWater;
        this.burst=null;break;
      }
      movement.moving=true;
      movement.traversalMode=step.traversalMode;
      p.set(x,officerGroundHeight(terrain,x,z,step.traversalMode),z);
      burst.left-=stride;
      budget-=stride;
    }
    if(burst.left<=1e-6){
      this.burst=burst.next??null;
      if(this.burst){
        this.assist('echo');
        if(this.has('recall'))this.beacon={x:p.x,z:p.z,left:3};
      }
    }
  }
  descent(dt,state){
    if(this.diving || !this.held || state.vertical>0)return gravity;
    if(this.has('hover') && this.jumpedTwice && this.hover>0){
      this.hover-=dt;
      state.vertical=0;
      this.assist('hover');
      return 0;
    }
    if(this.has('glide')&&this.glide>0){
      this.glide-=dt;
      state.vertical=Math.max(-1.6,state.vertical);
      this.assist('glide');
      return 3;
    }
    return gravity;
  }
  land(){
    if(this.diving&&this.has('spring'))this.rebound=.4;
    this.grounded();
  }
}
