import { biomeAt } from '../../world/Biomes.js';

const roster = {
  forest:['stalker','burrower','spitter'], desert:['spitter','saboteur','juggernaut'],
  wetlands:['burrower','stalker','saboteur'], arctic:['stalker','spitter','skyray'],
  highlands:['skyray','spitter','juggernaut']
};
export function seededChoice(seed) {
  let state = seed >>> 0;
  return () => ((state = (Math.imul(state,1664525)+1013904223)>>>0) / 4294967296);
}
export function chooseRole(biome, active, history, lanes, progress, random) {
  const pool=(roster[biome]??roster.forest).filter(role=>
    !(role==='juggernaut'&&(progress<2||lanes<3)) &&
    !active.includes(role) && !(lanes<3&&['burrower','skyray'].includes(role)));
  const fresh=pool.filter(role=>!history.slice(-2).includes(role));
  const pick=fresh.length?fresh:pool;
  return pick.length?pick[Math.floor(random()*pick.length)]:null;
}
export function regionalPressure(game) {
  const seed=Array.from(game.user.teamCode).reduce((s,c)=>Math.imul(31,s)+c.charCodeAt(0)|0,22);
  const rand=seededChoice(seed), history=[], escorts=new WeakMap();
  let wait=6, lastCount=0, stage='exploration', accumulated=0;
  return {
    get stage(){return stage;},
    guard(enemy,dt){
      const u=enemy.userData;
      const escort=escorts.get(enemy);
      if(!escort||!u.hostile||u.health<=0||u.guardian||u.isMissionBoss)return false;
      const {ally,until,health}=escort, now=performance.now();
      if(!ally.parent||ally.userData.health<=0||now>until){
        escorts.delete(enemy);return false;
      }
      if(health>u.health){escorts.delete(enemy);return false;}
      escort.health=u.health;
      const p=game.player.group.position,dx=p.x-ally.position.x,dz=p.z-ally.position.z;
      const dist=Math.hypot(dx,dz);
      if(dist<3||dist>22)return false;
      const x=ally.position.x+dx/dist*2.8,z=ally.position.z+dz/dist*2.8;
      const len=Math.hypot(x-enemy.position.x,z-enemy.position.z),step=Math.min(1,dt*3/Math.max(len,.01));
      const xx=enemy.position.x+(x-enemy.position.x)*step,zz=enemy.position.z+(z-enemy.position.z)*step;
      if(game.terrain.isWaterAt(xx,zz,.6)||game.terrain.isObstacleAt(xx,zz,.6))return false;
      enemy.position.set(xx,game.terrain.heightAt(xx,zz),zz);enemy.rotation.y=Math.atan2(dx,dz);
      enemy.userData.hqModels?.update?.(dt,len>.2,false);return true;
    },
    update(dt){
      if(!game.player||game.paused)return;
      if(game.bossManager?.active){stage='climax';wait=12;return;}
      const flow=game.missionStats.bossEncounterFlow?.state;
      if(['BOSS_PENDING','ROUTE_CANONICAL_ARENA','STAGING','PREREQUISITES_COMPLETE'].includes(flow)){
        stage='suspicion';wait=8;return;
      }
      accumulated+=dt;
      if(accumulated<.25)return;
      dt=accumulated;accumulated=0;
      const hostiles=game.enemies.filter(e=>e.userData.hostile&&e.userData.health>0&&!e.userData.worldJuggernautSlot&&!e.userData.commissioningId);
      const count=hostiles.length;
      if(lastCount>0&&!count){wait=16;stage='recovery';}
      lastCount=count;
      if(game.player.health<=35){stage='recovery';wait=Math.max(wait,8);return;}
      wait-=dt;
      if(wait>0){if(stage!=='recovery')stage=count>1?'escalation':count?'contact':wait<4?'suspicion':'exploration';return;}
      const policy=game.enemySpawnProfile();
      wait=policy.min+(policy.max-policy.min)*rand();
      if(count>=Math.min(policy.limit,3)||game.enemies.filter(e=>!e.userData.worldJuggernautSlot&&e.userData.health>0).length>=policy.limit||rand()>policy.chance)return;
      const p=game.player.group.position;
      let lanes=0;
      for(const [x,z] of [[1,0],[-1,0],[0,1],[0,-1]]){
        const xx=p.x+6*x,zz=p.z+6*z;
        if(!game.terrain.isWaterAt(xx,zz,.6)&&!game.terrain.isObstacleAt(xx,zz,.6))lanes++;
      }
      if(lanes<2){stage='recovery';return;}
      const progress=Object.keys(game.missionStats.bossDefeats??{}).length;
      const role=chooseRole(biomeAt(p.x).id,hostiles.map(e=>e.userData.enemyType),history,lanes,progress,rand);
      if(!role)return;
      const spawned=game.spawnEnemy(policy.hostile,role);
      if(spawned){
        const ally=hostiles.find(enemy=>['spitter','skyray'].includes(enemy.userData.enemyType));
        if(role==='saboteur'&&ally&&policy.hostile){
          escorts.set(spawned,{ally,until:performance.now()+4500,health:spawned.userData.health});
        }
        history.push(role);if(history.length>4)history.shift();game.firstVisibleContactSpawned=true;stage=count?'escalation':'contact';}
    }
  };
}
