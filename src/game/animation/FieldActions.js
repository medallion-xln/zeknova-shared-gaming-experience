import * as T from '../../../assets/vendor/three.module.min.js';
import { gloveLandmarks } from './OfficerGloves.js';

const smooth=T.MathUtils.smoothstep;
const motion={
  chop:{duration:.38,contact:.145},
  mine:{duration:.52,contact:.105},
};

// One normalized timeline drives the hands, the material burst and the sound.
// The simulation owns all cooldowns, inventory, health and falling geometry.
export function workPose(kind,age){
  const {duration,contact}=motion[kind];
  const wind=smooth(age,0,contact*.5),strike=smooth(age,contact*.5,contact);
  const release=smooth(age,contact+.064,duration);
  return {weight:smooth(age,0,.06)*(1-release),strike,wind:wind*(1-strike),
    follow:smooth(age,contact,contact+.085)*(1-release),done:age>=duration};
}

const chips={
  wood:[0xf6c779,0xc77e39,0xffdf9a],stone:[0xc6d6de,0x8599aa,0xe1e7e4],ore:[0x86fcff,0x55e1de,0xffc36e],
  sand:[0xd79652,0xe4b16d],dirt:[0xba9565,0xbca375],rock:[0xb4a694,0x8e8c7e],grass:[0x80ac56,0xa2c17c],
  water:[0xa3eeff,0xd2fbff],snow:[0xd6f4ff,0xf1fbff],armor:[0xffba53,0xffeba3],
  pulse:[0x7ffaff,0xb5ffff],rifle:[0xc1a4ff,0x8ae3ff],minigun:[0xffb654,0xffde9c],rocket:[0xff8a51,0xffce90],
};

export function fieldActions(game,reduced){
  const count=64,parts=Array.from({length:count},()=>({life:0,p:new T.Vector3(),v:new T.Vector3()}));
  const scene=game.scene,bit=new T.Object3D(),color=new T.Color(),palm=new T.Vector3();
  const batch=new T.InstancedMesh(new T.BoxGeometry(),new T.MeshBasicMaterial({toneMapped:false}),count);
  batch.name='Field contact fragments';batch.instanceMatrix.setUsage(T.DynamicDrawUsage);
  batch.frustumCulled=false;batch.visible=false;scene.add(batch);
  const ring=new T.Mesh(new T.RingGeometry(.92,1,32),new T.MeshBasicMaterial({
    color:0x7efffa,side:T.DoubleSide,transparent:true,depthWrite:false,blending:T.AdditiveBlending,
  }));
  ring.name='Mineral scan';ring.visible=false;scene.add(ring);
  const direction=new T.Vector3(),side=new T.Vector3(),goal=new T.Vector3(),aim=new T.Vector3();
  let next=0,work,tool,toolOwner,tilt=0,roll=0,injury=0,hitPower=0,lean=0,run=0,bank=0;
  const hidden=new Map();
  function restore(){
    for(const [o,mask] of hidden)o.layers.mask=mask;
    hidden.clear();
    if(tool)tool.visible=false;
    ring.visible=false;
  }
  function scatter(key,point,n,force=1,streak=false){
    const palette=chips[key];
    if(!point||!palette||reduced.matches)return;
    for(let i=0;i<n;i++){
      const f=parts[next++%count],a=Math.random()*6.28,r=(.24+Math.random())*force;
      f.p.copy(point);
      f.v.set(Math.sin(a)*r,(.5+Math.random()*1.45)*force,Math.cos(a)*r);
      f.life=f.total=(streak?.055:.16)+Math.random()*(streak?.045:.20);
      f.width=(.009+Math.random()*.02)*Math.min(1.4,force);
      f.length=f.width*(key==='wood'||streak?3:1.3);
      f.color=palette[i%palette.length];f.spin=a;
    }
  }
  function particles(dt){
    let index=0;
    for(const f of parts){
      if(f.life<=0)continue;
      f.life-=dt;
      if(f.life<=0||reduced.matches){f.life=0;continue;}
      f.v.y-=dt*8.6;
      f.p.addScaledVector(f.v,dt);
      bit.position.copy(f.p);
      const size=Math.min(1,3*f.life/f.total);
      bit.scale.set(f.width*size,f.length*size,f.width*.75*size);
      bit.rotation.set(f.spin+f.life*12,f.life*18,f.spin);
      bit.updateMatrix();batch.setMatrixAt(index,bit.matrix);
      batch.setColorAt(index++,color.setHex(f.color));
    }
    batch.count=index;batch.visible=index>0;
    if(index){batch.instanceMatrix.needsUpdate=true;batch.instanceColor.needsUpdate=true;}
  }
  function contact(){
    if(!work||work.hit)return;
    work.hit=true;
    work.sound();
    scatter(work.material,work.point,work.final?19:10,work.final?1.48:1);
  }
  function begin(kind,object,material,final,assisted,sound){
    if(work)contact();
    const point=object.position.clone();
    const height=kind==='chop'?1.15:Math.min(3,Number(object.userData.collisionRadius??1));
    point.y+=height;
    const player=game.player;
    const reach=direction.subVectors(player.group.position,point);reach.y=0;
    point.addScaledVector(reach.normalize(),kind==='chop'?.26:height*.55);
    work={kind,point,material,final,assisted,sound,player,age:0,hit:false};
  }
  function damage(event){
    const result=event.combatResult;
    if(!event.confirmed||event.target!=='player'||!(event.damage>0)||
        (result&&(!result.connected||!result.damageApplied)))return;
    injury=.32;hitPower=Math.min(1,.34+event.damage/32);
    tilt=event.direction==='back'?1:-1;
    roll=event.direction==='left'?1:event.direction==='right'?-1:0;
    const body=game.player.group;
    const azimuth=body.rotation.y+({left:-Math.PI/2,right:Math.PI/2,back:Math.PI}[event.direction]??0);
    goal.set(.31*Math.sin(azimuth),1.25,.31*Math.cos(azimuth)).add(body.position);
    scatter('armor',goal,6,1.25,true);
  }
  function update(dt,state,enabled,interrupt){
    restore();
    particles(dt);
    injury=Math.max(0,injury-dt);
    if(!work)return false;
    if(work.player!==game.player||state.recovery||game.player.health<=0){work=null;return false;}
    work.age+=dt;
    if(work.age>=motion[work.kind].contact)contact();
    if(work.age>=motion[work.kind].duration){work=null;return false;}
    if(work.kind==='mine'&&!reduced.matches){
      ring.position.copy(work.point);
      ring.lookAt(game.camera.position);
      ring.scale.setScalar(.09+work.age*1.08);
      ring.material.opacity=.78*(1-work.age/.52);
      ring.visible=true;
    }
    if(interrupt||state.fire||state.phase!=='grounded'||!enabled)work.assisted=true;
    return !work.assisted;
  }
  function locomotion(pose,state,dt,forwardSpeed,turnRate,active,sprint){
    const moving=active&&state.moving;
    const ease=1-Math.exp(-dt*12);
    run+=((moving&&sprint?1:0)-run)*ease;
    lean+=((moving?T.MathUtils.clamp(forwardSpeed/5,-1,1):0)-lean)*ease;
    bank+=((moving?T.MathUtils.clamp(turnRate/3,-1,1):0)-bank)*ease;
    const amount=reduced.matches?.38:1;
    if(Math.abs(lean)+Math.abs(bank)+run>.003){
      pose.rotate('Spine',amount*lean*(.044+run*.105),-.05*bank,-amount*bank*(.05+run*.08));
      pose.rotate('neck',-amount*.065*run,0,.05*bank);
      if(sprint)pose.rotate('LeftForeArm',-.13*run);
    }
    if(injury>0){
      const w=hitPower*amount*smooth(.32-injury,0,.045)*smooth(injury,0,.275);
      pose.rotate('Spine',tilt*.21*w,roll*.22*w,roll*.17*w);
      pose.rotate('Head',-.13*tilt*w,0,-roll*.19*w);
      pose.rotate('LeftArm',.18*w);pose.rotate('RightArm',.13*w);
    }else if(state.hit)pose.rotate('Spine',-amount*.16*state.hit/.29);
  }
  function gesture(root,pose,rig){
    if(!work||!rig)return;
    const {kind,age,point,player}=work,cut=kind==='chop';
    const {weight,wind,strike,follow}=workPose(kind,age);
    const yaw=player.group.rotation.y,position=player.group.position;
    const delta=Math.atan2(point.x-position.x,point.z-position.z)-yaw;
    const turn=T.MathUtils.clamp(Math.atan2(Math.sin(delta),Math.cos(delta)),-1.13,1.13);
    const a=yaw+turn*.8;
    direction.set(Math.sin(a),0,Math.cos(a));
    side.set(-direction.z,0,direction.x);
    pose.rotate('Spine',weight*(cut?.17*strike-.08*wind:.09),weight*(turn*.53+(cut?.21*wind-.14*strike:0)),weight*.04);
    pose.rotate('Head',weight*(cut?.05:.17),turn*weight*.2);
    const right=root.getObjectByName('RightHand');
    if(!right)return;
    const prop=root.getObjectByName('weapon-'+game.weaponState?.equipped);
    prop?.traverse(o=>{if(o.isMesh){hidden.set(o,o.layers.mask);o.layers.disableAll();}});
    goal.copy(position).addScaledVector(direction,cut?.34+.34*strike:.52).addScaledVector(side,cut?.42-.29*strike:.19);
    goal.y+=cut?1.36+.45*wind-.14*strike-.16*follow:1.28+.055*Math.sin(age*16);
    rig.reach(goal,side,weight);
    if(!cut||!player.axe||weight<.04)return;
    if(toolOwner!==player.axe){
      tool?.removeFromParent();toolOwner=player.axe;tool=toolOwner.clone();
      tool.name='Harvest tool';scene.add(tool);
    }
    // The fallback model owns the original prop. Its clone follows the
    // imported glove, including wrist blending, without reparenting it.
    const landmark=gloveLandmarks[root.name]?.[0];
    if(!landmark)return;
    right.localToWorld(palm.fromArray(landmark));
    tool.visible=true;
    aim.copy(direction);aim.y=.26+wind*1.7-strike*.34-follow*.35;aim.normalize();
    tool.quaternion.setFromUnitVectors(unitX,aim);
    tool.position.copy(palm).addScaledVector(aim,.21);
    tool.scale.setScalar(.65*weight);
  }
  function reset(){
    restore();work=null;lean=run=bank=injury=0;
    for(const f of parts)f.life=0;
    batch.visible=false;
  }
  return {
    begin,damage,update,gesture,locomotion,reset,
    get kind(){return work?.kind??null;},
    step(point,surface,sprint){scatter(surface,point,sprint?5:2,sprint?.63:.36);},
    land(point,surface,speed){scatter(surface,point,10,Math.min(1.3,Math.abs(speed)*.09));},
    fire(style,point){if(work)work.assisted=true;restore();scatter(style,point,style==='minigun'?2:5,1.28,true);},
    dispose(){
      reset();tool?.removeFromParent();
      for(const o of [batch,ring]){o.removeFromParent();o.geometry.dispose();o.material.dispose();}
      batch.dispose();
    },
  };
}
const unitX=new T.Vector3(1,0,0);
