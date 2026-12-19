import { MathUtils, Quaternion, Vector3 } from '../../../assets/vendor/three.module.min.js';
import { GAMEPLAY_STATES } from '../GameplayStates.js';

// Lateral arc in radians, starting elevation and distance in actor heights.
// A low rising shot for the giants, descending sweeps for airborne Guardians.
const staging={
  desert_sunscar_colossus: [.39,.09,1.39],
  wetlands_mire_siren: [-.54,.64,1.32],
  highlands_stormback: [.46,.21,1.56],
  forest_ancient_thornwarden: [-.36,.07,1.5],
  desert_cinder_scrapper: [.61,.39,1.27],
  wetlands_broodwarden: [-.55,.24,1.42],
  arctic_archive_shade: [.33,.72,1.21],
  forest_serephina: [-.42,.79,1.45],
  wetlands_drowned_tremor: [.29,.07,1.62],
  forest_max_orphanage: [-.27,.35,1.24],
  highlands_sentinel_prime: [.53,.59,1.38],
  arctic_white_screecher: [-.65,.88,1.69],
};

export function createGuardianIntro(game,signal){
  const card=document.createElement('div');
  card.className='zk-guardian-intro';
  card.hidden=true;
  card.setAttribute('role','status');
  card.innerHTML='<div><small></small><strong></strong><span></span></div>';
  document.body.append(card);
  const [label,name,title]=card.firstElementChild.children;
  const eye=new Vector3(),focus=new Vector3(),sample=new Vector3(),rotation=new Quaternion();
  let actor,skip=false,phase,stage,bearing,ecology,minimumY,previousTime,loadedAt;
  const shoulder=new Vector3(),masks=new Map();
  function omit(node){
    if(!node||masks.has(node))return;
    masks.set(node,node.layers.mask);
    node.layers.disableAll();
  }
  function restore(){
    for(const [node,mask] of masks)node.layers.mask=mask;
    masks.clear();
    if(ecology)ecology.introFocus=null;
    ecology=null;
  }
  function hide(){
    restore();
    if(card.hidden)return;
    card.hidden=true;
    document.documentElement.classList.remove('zk-introducing');
  }
  function dismiss(){
    skip=true;
    hide();
  }
  // A click or key press may be consumed before the next camera frame.
  // Restore the same shoulder view that the controller just solved.
  function interrupt(){
    if(card.hidden)return;
    game.camera.position.copy(shoulder);
    game.camera.quaternion.copy(rotation);
    game.camera.updateMatrixWorld();
    dismiss();
  }
  for(const event of ['keydown','pointerdown','wheel']){
    window.addEventListener(event,interrupt,{capture:true,passive:true,signal});
  }
  function update(camera,height,input,reduced){
    const m=game.bossManager,boss=m?.active?m.boss:null;
    if(actor!==boss){
      hide();
      actor=boss;
      skip=false;
      if(!boss)return;
      const config=m.config,row=GAMEPLAY_STATES.find(s=>s.bossId===config.id);
      stage=staging[config.id];
      if(!stage||!row)return dismiss();
      phase=m.phase;
      bearing=undefined;minimumY=undefined;previousTime=0;loadedAt=undefined;
      label.textContent='Guardian '+String(row.number).padStart(2,'0')+'   /   '+config.biome;
      name.textContent=config.name;
      title.textContent=config.title;
      card.style.setProperty('--sigil','#'+config.color.toString(16).padStart(6,'0'));
    }
    if(!actor||skip||game.paused)return;
    const t=m.elapsed;
    if(t>=1.9||t>=m.nextAttackAt||m.phase!==phase||m.attackIndex>0||m.telegraphs?.length||
       m.pool?.active?.length||game.guardianCounters?.active||game.mode!=='explore'||game.player.health<=0||
       input||game.player.hasMovementInput?.())return dismiss();
    if(card.hidden){
      card.hidden=false;
      document.documentElement.classList.add('zk-introducing');
    }
    const release=reduced?0:MathUtils.smoothstep(t,1.08,1.9);
    // Allow a short lead-in for the high-detail actor to replace its proxy.
    // A slow load never extends the shot or delays the first combat cue.
    if(boss.userData.bossHqModel?.root)loadedAt??=t;
    const shade=1-MathUtils.smoothstep(t,Math.min(.32,loadedAt??.32),Math.min(.32,loadedAt??.32)+.17);
    card.style.backgroundColor='rgba(3,11,17,'+shade+')';
    card.style.opacity=String(1-release);
    const [arc,rise,radius]=stage;
    // Some assets are normalized twice. The calibrated encounter bounds
    // already include that correction, but are still in actor-local units.
    const h=Math.max(2,boss.userData.bossHqBounds?.height*boss.scale.y||height||2.2*boss.scale.y);
    const travel=reduced?.58:MathUtils.smoothstep(t,0,1.72), p=boss.position;
    const from=game.player.group.position;
    if(bearing===undefined){
      const range=Math.hypot(from.x-p.x,from.z-p.z);
      bearing=range>.5?Math.atan2(from.x-p.x,from.z-p.z):boss.rotation.y;
      ecology=game.planetArt?.ecology;
      if(ecology)ecology.introFocus=p;
      // The encounter's targeting markers can be directly over the face.
      // Change only render layers so all simulation objects remain live.
      omit(boss.getObjectByName('bossWeakPoint'));
      const fill=boss.getObjectByName('enemyHealthFill');
      if(fill)for(const child of boss.children){
        if(child.isMesh&&Math.abs(child.position.y-fill.position.y)<.02)omit(child);
      }
      if(range<2)game.player.group.traverse(o=>{if(o.isMesh||o.isSprite)omit(o);});
    }
    if(release>.9)restore();
    // An arena can relocate the officer on its first simulation ticks.
    // Lock the angle only after the two actors have been placed.
    if(Math.hypot(from.x-p.x,from.z-p.z)>1.2){
      const direction=Math.atan2(from.x-p.x,from.z-p.z),delta=direction-bearing;
      // Some Guardians cross the arena during their entrance.
      if(!reduced||t<.32)bearing+=Math.atan2(Math.sin(delta),Math.cos(delta))*
        (t<.32?1:1-Math.exp(-8*(t-previousTime)));
    }
    const angle=bearing+arc*(1-travel);
    const distance=Math.max(4,h*(radius+.04-.13*travel))*Math.max(1,.76/camera.aspect);
    eye.set(p.x+Math.sin(angle)*distance,p.y+h*(rise+(.46-rise)*travel),p.z+Math.cos(angle)*distance);
    eye.lerp(camera.position,release);
    // Sweep from the knees, and crane up enough to see over the highest
    // point on the ridge. Ease the correction off when the ground drops.
    focus.copy(p);focus.y+=h*.21;
    let lift=0;
    for(let i=2;i<=16;i++){
      const ratio=i/16;
      sample.copy(focus).lerp(eye,ratio);
      const floor=game.terrain.heightAt(sample.x,sample.z);
      lift=Math.max(lift,(floor+.55-sample.y)/ratio);
    }
    minimumY=Math.max(eye.y+Math.min(lift,h*1.22),(minimumY??eye.y)-(t-previousTime)*1.8*h);
    previousTime=t;
    eye.y=MathUtils.lerp(eye.y,minimumY,1-release);
    eye.y=Math.max(eye.y,game.terrain.heightAt(eye.x,eye.z)+.54);
    focus.y=p.y+h*(.43+.075*travel);
    if((game.interiorCollision?.clipCamera(focus,eye)??1)<.99)return dismiss();
    // Close-range tree models are separate from the instanced canopy.
    // Suppress only the render layers of trees obstructing this shot.
    if(release<=.9){
      const dx=p.x-eye.x,dz=p.z-eye.z,segment=dx*dx+dz*dz||1;
      for(const tree of game.terrain.harvestableTrees??[]){
        if(!tree.visible||!tree.userData.highDetailAttached)continue;
        const x=tree.position.x-eye.x,z=tree.position.z-eye.z;
        const u=MathUtils.clamp((x*dx+z*dz)/segment,0,1);
        if((x-u*dx)**2+(z-u*dz)**2<22)tree.traverse(o=>{if(o.isMesh)omit(o);});
      }
    }
    shoulder.copy(camera.position);rotation.copy(camera.quaternion);
    camera.position.copy(eye);
    camera.lookAt(focus);
    camera.quaternion.slerp(rotation,release);
    camera.updateMatrixWorld();
  }
  return {update,dismiss,interrupt,dispose(){interrupt();card.remove();}};
}
