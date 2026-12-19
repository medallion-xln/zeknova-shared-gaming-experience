import { DoubleSide, Mesh, MeshBasicMaterial, PlaneGeometry, RingGeometry, Vector3 } from '../../../assets/vendor/three.module.min.js';

export function counterView(game) {
  const panel=document.createElement('aside');
  panel.className='guardian-counter';
  panel.hidden=true;
  panel.setAttribute('aria-label','Guardian counter');
  panel.innerHTML='<b></b><span></span><strong aria-live="polite"></strong><output></output><i></i>';
  const [title,counter,cue,readout,meter]=panel.children;
  document.body.append(panel);
  const meshes=[], direction=new Vector3();
  function clearMarks() {
    for(const mesh of meshes.splice(0)){
      mesh.removeFromParent();
      mesh.geometry.dispose();
      mesh.material.dispose();
    }
  }
  function mark(s,geometry,color,opacity) {
    const pos=geometry.attributes.position;
    // Drape both edges over the actual arena instead of cutting through hills.
    for(let i=0;i<pos.count;i++) {
      const u=pos.getX(i),v=pos.getY(i),axis=s.normal??{x:1,z:0};
      const x=s.center.x+axis.x*u-axis.z*v,z=s.center.z+axis.z*u+axis.x*v;
      pos.setXYZ(i,x,game.terrain.walkHeightAt(x,z,true)+.12,z);
    }
    const material=new MeshBasicMaterial({color,transparent:true,opacity,side:DoubleSide,
      depthWrite:false,depthTest:false,toneMapped:false});
    const mesh=new Mesh(geometry,material);
    mesh.renderOrder=800+meshes.length;
    mesh.userData.zkVisualOnly=true;
    mesh.raycast=()=>{};
    game.scene.add(mesh);
    meshes.push(mesh);
  }
  function begin(fight) {
    clearMarks();
    const s=fight.step;
    const danger=['lane','cross','escape','jump'].includes(s.kind);
    panel.hidden=false;
    readout.textContent=s.seconds.toFixed(1)+'s';
    meter.style.transform='scaleX(1)';
    panel.dataset.ready='false';
    panel.dataset.state=danger?'danger':'hold';
    document.documentElement.classList.add('zk-guardian-counter');
    title.textContent=fight.plan.name;
    counter.textContent=fight.plan.steps.length>1 ? (fight.index+1)+' / '+fight.plan.steps.length : 'COUNTER';
    cue.textContent=s.cue;
    const color=danger ? 0xff5440 : 0x46ffcd;
    if(s.normal) {
      mark(s,new PlaneGeometry(s.radius*2,36,4,48),color,.19);
      for(const side of [-1,1])mark(s,new PlaneGeometry(.14,36,1,48).translate(side*s.radius,0,0),color,.9);
    } else if(['guard','refuge','bait','escape','return','jump'].includes(s.kind)) {
      const r=s.kind==='jump'?3:s.radius;
      mark(s,new RingGeometry(0,r,48,5),color,.13);
      mark(s,new RingGeometry(r-.12,r,48),color,.88);
    }
  }
  function update(s,result) {
    let label=result.progress;
    if(s.kind==='return'||s.kind==='refuge'){
      const p=game.player.group.position;
      game.camera.getWorldDirection(direction);
      const x=s.center.x-p.x,z=s.center.z-p.z;
      const angle=Math.atan2(direction.x*z-direction.z*x,direction.x*x+direction.z*z);
      if(Math.hypot(x,z)>s.radius)label='↑↗→↘↓↙←↖'[(Math.round(angle*4/Math.PI)+8)%8]+' '+label;
    }
    const fraction=Math.max(0,Math.min(1,result.remaining/s.seconds));
    if(meshes.length){
      meshes[0].material.opacity=.08+.22*(1-fraction);
      if(s.kind==='jump' && result.progress && !s.signaled){
        s.signaled=true;
        cue.textContent='Press SPACE NOW';
        meshes[1].material.color.setHex(0xffe682);
        game.sound?.play?.('ui.confirm',{gain:.45});
      }
    }
    if(s.kind==='jump')label='';
    if(s.broken)label='Broken';
    else if(result.ready)label=s.kind==='jump'&&result.remaining>.68?'Too early':'Ready';
    if(s.kind==='jump' && s.signaled && result.ready && cue.textContent!=='Clear the pulse')
      cue.textContent='Clear the pulse';
    panel.dataset.ready=String(result.ready && label!=='Too early');
    const text=(label?label+' · ':'')+result.remaining.toFixed(1)+'s';
    if(readout.textContent!==text)readout.textContent=text;
    meter.style.transform='scaleX('+fraction+')';
  }
  function resolve(won,seconds,reason) {
    clearMarks();
    panel.dataset.state=won?'hold':'danger';
    panel.dataset.ready=String(won);
    counter.textContent=won?'OPEN':'MISSED';
    cue.textContent=won?'Guard broken · Double damage':reason;
    readout.textContent=won?seconds.toFixed(1)+'s':'';
  }
  function cooldown(left,duration,won) {
    if(won)readout.textContent=left.toFixed(1)+'s';
    meter.style.transform='scaleX('+left/duration+')';
  }
  function hide() {
    clearMarks();
    panel.hidden=true;
    document.documentElement.classList.remove('zk-guardian-counter');
  }
  return {begin,update,resolve,cooldown,hide,dispose(){hide();panel.remove();}};
}
