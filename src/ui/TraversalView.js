import { DoubleSide, Mesh, MeshBasicMaterial, RingGeometry } from '../../assets/vendor/three.module.min.js';
import { TRAVERSAL_REWARDS } from '../game/Traversal.js';

const rewards=new Map(TRAVERSAL_REWARDS.map(r=>[r.id,r]));

export function traversalView(game) {
  const panel=document.createElement('section');
  panel.className='zk-traversal';
  panel.setAttribute('aria-label','Traversal abilities');
  panel.innerHTML=`
    <header><div><small>MARINE + SCOUT</small><h2>Traversal</h2></div><output></output></header>
    <p>Tap Space to jump. Each Guardian victory unlocks a shared move for this campaign.</p>
    <ol></ol>
    <button type="button">Resume game</button>`;
  const cards=TRAVERSAL_REWARDS.map(r=>{
    const item=document.createElement('li');
    item.innerHTML=`<small>${String(r.number).padStart(2,'0')} · ${r.bossName}</small><span></span>
      <b>${r.name}</b><kbd>${r.control}</kbd><p>${r.description}</p>`;
    panel.querySelector('ol').append(item);
    return item;
  });
  function paint() {
    let unlocked=0;
    for(const [i,r] of TRAVERSAL_REWARDS.entries()){
      const ready=game.traversal.has(r.id);
      if(ready)unlocked++;
      cards[i].dataset.ready=String(ready);
      cards[i].querySelector('span').textContent=ready?'UNLOCKED':'LOCKED';
    }
    panel.querySelector('output').textContent=unlocked+' / 12';
  }
  const tab=e=>{
    if(e.detail.id==='traversal'){game.traversal.sync();paint();}
  };
  window.addEventListener('zeknova:hud-tab',tab);
  panel.querySelector('button').onclick=()=>document.getElementById('resume-button')?.click();
  document.getElementById('pause-overlay')?.append(panel);

  const status=document.createElement('aside');
  status.className='zk-travel-status';
  status.hidden=true;
  status.setAttribute('aria-label','SCOUT traversal status');
  status.innerHTML='<b></b><span></span>';
  document.body.append(status);
  const reward=document.createElement('aside');
  reward.className='zk-move-reward';
  reward.setAttribute('role','status');
  reward.hidden=true;
  reward.innerHTML='<small></small><strong></strong><kbd></kbd><span></span>';
  const [defeated,ability,control,description]=reward.children;
  document.body.append(reward);
  let rewardUntil=0;
  const ring=(color,inner)=>{
    const mesh=new Mesh(new RingGeometry(inner,1,40),new MeshBasicMaterial({
      color,side:DoubleSide,depthWrite:false,transparent:true,opacity:.7,toneMapped:false,
    }));
    mesh.rotation.x=-Math.PI/2;
    mesh.visible=false;
    mesh.raycast=()=>{};
    mesh.userData.zkVisualOnly=true;
    game.scene.add(mesh);
    return mesh;
  };
  const anchor=ring(0x61ffdb,.85),pulse=ring(0x82ebff,.89);
  // The support pulse follows the current robot model at every officer rank.
  const link=ring(0x61ffdb,.82);
  const name=status.firstElementChild, info=status.lastElementChild;
  function update(t,state){
    if(!reward.hidden && (performance.now()>=rewardUntil||game.bossManager?.active||
        game.player.health<=0||game.mode!=='explore'))reward.hidden=true;
    const p=game.player.group.position;
    anchor.visible=!!t.beacon;
    if(t.beacon){
      const {x,z}=t.beacon;
      anchor.position.set(x,game.terrain.walkHeightAt(x,z,true)+.14,z);
      anchor.material.opacity=Math.min(.9,t.beacon.left*2);
      anchor.scale.setScalar(.58);
    }
    link.visible=!!(t.support && game.player.machine?.visible);
    if(link.visible){
      game.player.machine.getWorldPosition(link.position);
      link.scale.setScalar(.28+.18*(1-t.pulse/.28));
      link.material.opacity=.8*t.pulse/.28;
    }
    pulse.visible=!!t.support;
    if(t.support){
      pulse.position.set(p.x,p.y+.16,p.z);
      pulse.scale.setScalar(.48+(1-t.pulse/.28)*.55);
      pulse.material.opacity=.8*t.pulse/.28;
    }
    const visible=!!t.mask&&game.mode==='explore'&&game.player.health>0&&!game.player.isFlying();
    if(status.hidden===visible)status.hidden=!visible;
    if(!visible)return;
    const title=rewards.get(t.support)?.name??(t.rebound?'Space · Rebound':'SCOUT');
    const cues=[];
    if(t.has('dash'))cues.push('T · '+(t.charges?'Dash ×'+t.charges:t.recharge[0].toFixed(1)+'s'));
    else cues.push('Hold Space · Boost');
    if(t.beacon)cues.push('B · Recall '+t.beacon.left.toFixed(1)+'s');
    if(state.phase!=='grounded'&&!t.diving){
      if(t.has('double')&&!t.jumpedTwice)cues.push('Space ×1');
      if(t.has('dive'))cues.push('N · Dive');
    }
    const text=cues.join('   ');
    if(name.textContent!==title)name.textContent=title;
    if(info.textContent!==text)info.textContent=text;
  }
  return {
    update,
    unlock(added){
      const r=added.at(-1);
      if(added.length===1 && !game.paused && game.mode==='explore'){
        defeated.textContent=r.bossName+' defeated';
        ability.textContent=r.name+' unlocked';
        control.textContent=r.control;
        description.textContent=r.description;
        reward.hidden=false;
        rewardUntil=performance.now()+4500;
      }else{
        game.ui?.showToast?.(added.length>1?'SCOUT · '+added.length+' abilities unlocked':r.name+' unlocked',
          added.length>1?'Open Pause → Traversal to review your moves.':r.control+' · '+r.description,'success');
      }
      game.sound?.play?.('ui.confirm',{gain:.5});
    },
    locked(action){
      const r=rewards.get(action);
      if(r)game.ui?.showToast?.(r.name+' locked','Defeat '+r.bossName+' to unlock this move.','warning');
    },
    dispose(){
      for(const mesh of [anchor,pulse,link]){
        mesh.removeFromParent();mesh.material.dispose();mesh.geometry.dispose();
      }
      window.removeEventListener('zeknova:hud-tab',tab);
      status.remove();reward.remove();panel.remove();
    },
  };
}
