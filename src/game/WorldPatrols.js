import { biomeAt } from '../world/Biomes.js';
import { Vector3 } from '../../assets/vendor/three.module.min.js';

export function installWorldPatrols(game, entries) {
  if (!entries?.length) return;
  const slots = entries.map(entry => ({ ...entry, actor: null, cleared: false }));
  const trace = [];
  let elapsed = 0;
  function transition(slot, state) {
    if (slot.state === state) return;
    slot.state = state;
    trace.push({ id: slot.id, role: slot.role, state, t: performance.now() });
    if (trace.length > 96) trace.shift();
  }
  function open(terrain, x, z, radius = .82) {
    return Math.abs(x)<83 && Math.abs(z)<83 && !terrain.isWaterAt(x,z,.45) && !terrain.isObstacleAt(x,z,radius);
  }
  function route(terrain, a, b) {
    const steps=Math.ceil(Math.hypot(a.x-b.x,a.z-b.z)/2);
    let previous=terrain.heightAt(a.x,a.z);
    for(let i=1;i<=steps;i++){
      const f=i/steps,x=a.x+(b.x-a.x)*f,z=a.z+(b.z-a.z)*f,height=terrain.heightAt(x,z);
      if(!open(terrain,x,z)||Math.abs(height-previous)>1.8)return false;
      previous=height;
    }
    return true;
  }
  function release(slot) {
    const actor=slot.actor;
    actor.userData.hqModel?.dispose?.();
    actor.userData.hqModel=null;
    actor.removeFromParent();
    const index=game.enemies.indexOf(actor);
    if(index!==-1)game.enemies.splice(index,1);
    const geometries=new Set(),materials=new Set();
    actor.traverse(node=>{
      if(!node.isMesh)return;
      geometries.add(node.geometry);
      for(const material of Array.isArray(node.material)?node.material:[node.material]) materials.add(material);
    });
    for(const g of geometries)g?.dispose();
    for(const m of materials)m?.dispose();
    slot.actor=null;
  }
  function deploy(slot, player) {
    const terrain = game.terrain;
    // Start outside melee range and on the player's side of deep terrain cuts.
    for (const radius of [14,12,10,8]) {
      const base = Math.atan2(slot.center[1]-player.z, slot.center[0]-player.x);
      for (let i=0; i<12; i++) {
        const angle=base+(i%2?-1:1)*Math.ceil(i/2)*Math.PI/6;
        const x=player.x+Math.cos(angle)*radius,z=player.z+Math.sin(angle)*radius;
        if (biomeAt(x).id!==slot.biome||Math.hypot(x-slot.center[0],z-slot.center[1])>28||!route(terrain,player,{x,z})) continue;
        const actor=game.spawnEnemy(game.enemySpawnProfile().hostile,slot.role);
        if (!actor) return;
        actor.position.set(x,terrain.heightAt(x,z)+(slot.role==='skyray'?5:0),z);
        actor.userData.authoredPatrol=slot.id;
        actor.userData.perception='patrol';
        slot.actor=actor;slot.origin=actor.position.clone();
        transition(slot,'spawned');return;
      }
    }
    transition(slot,'no reachable approach');
  }
  return {
    trace,
    get stage(){return slots.some(slot=>slot.actor)?'patrol contact':'regional patrols';},
    dispose(){for(const slot of slots)if(slot.actor)release(slot);},
    update(dt) {
      if (game.paused || game.bossManager?.active || game.player.health<=0) return;
      elapsed+=dt;if(elapsed<.35)return;elapsed=0;
      const player=game.player.group.position, biome=biomeAt(player.x).id;
      for (const slot of slots) {
        if (!slot.actor) continue;
        if (slot.actor.userData.health<=0) {
          slot.cleared=true;transition(slot,'defeated');
        }
        if (!slot.actor.parent||!game.enemies.includes(slot.actor)) {
          release(slot);transition(slot,'cleaned');
        }else if(!slot.cleared&&(Math.hypot(player.x-slot.actor.position.x,player.z-slot.actor.position.z)>36||(slot.biome!==biome&&Math.hypot(player.x-slot.actor.position.x,player.z-slot.actor.position.z)>17))){
          release(slot);transition(slot,'out of range');
        }
      }
      if (slots.some(slot=>slot.actor)) return;
      const slot=slots.find(slot=>!slot.cleared&&slot.biome===biome&&Math.hypot(player.x-slot.center[0],player.z-slot.center[1])<22);
      if (slot) deploy(slot,player);
    },
    guard(enemy,dt) {
      const slot=slots.find(slot=>slot.actor===enemy);
      if(!slot||enemy.userData.health<=0||game.bossManager?.active)return false;
      const distance=enemy.position.distanceTo(game.player.group.position);
      const engaged=enemy.userData.perception!=='patrol'||distance<12||enemy.userData.health<enemy.userData.maxHealth;
      if (engaged) {
        if(enemy.userData.perception==='patrol')transition(slot,'detected');
        enemy.userData.perception='engaged';
        return false;
      }
      const a=performance.now()*.0012;
      const destination=new Vector3(slot.origin.x+Math.sin(a)*2,slot.origin.y,slot.origin.z+Math.cos(a)*2);
      const length=Math.hypot(destination.x-enemy.position.x,destination.z-enemy.position.z);
      const move=Math.min(1,dt*1.2/Math.max(length,.01)),x=enemy.position.x+(destination.x-enemy.position.x)*move,z=enemy.position.z+(destination.z-enemy.position.z)*move;
      if(open(game.terrain,x,z)){
        enemy.rotation.y=Math.atan2(x-enemy.position.x,z-enemy.position.z);
        enemy.position.set(x,game.terrain.heightAt(x,z)+(slot.role==='skyray'?5:0),z);
        enemy.userData.hqModel?.update(dt,true,false);
        transition(slot,'patrol');
      }
      return true;
    },
  };
}
