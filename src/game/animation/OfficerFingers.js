import * as T from '../../../assets/vendor/three.module.min.js';
import { gloveLandmarks, separateGloveWeights } from './OfficerGloves.js';

const supportCurl={singularity:.7,thunderclaw:.61};
const names=['Index','Middle','Ring','Little','Thumb'];
const lengths=[[5.6,4.5,3.5],[6.2,4.8,3.8],[5.7,4.6,3.6],[4.7,3.7,3],[5.6,4.4,3.8]];
const finishes={
  ensignHighQualityModel:[0x65543c,0xde964e,0xffb656],
  lieutenantHighQualityModel:[0x244d89,0x3587df,0xffcd70],
  captainHighQualityModel:[0x322052,0x6b43c6,0x8cd8f5],
};

// Compress the closed ends of the original gloves in wrist bind space. Keep
// the original wrist seam, animation weights and cached asset intact.
function shapePalms(mesh,hands,centers) {
  const original=mesh.geometry, sk=mesh.skeleton;
  const transforms=hands.map((hand,i)=>{
    const index=sk.bones.indexOf(hand);
    if(index<0)return;
    const local=sk.boneInverses[index].clone().multiply(mesh.bindMatrix);
    return {local,back:local.clone().invert(),center:centers[i]};
  });
  if(!transforms.some(Boolean))return;
  mesh.geometry=original.clone();
  const copy=mesh.geometry;
  separateGloveWeights(mesh);
  const {position,skinIndex,skinWeight}=copy.attributes, p=new T.Vector3();
  const byBone=sk.bones.map(b=>transforms[hands.indexOf(b)]);
  for(let i=0;i<position.count;i++){
    for(let j=0;j<4;j++){
      const wrist=byBone[skinIndex.getComponent(i,j)];
      if(!wrist||skinWeight.getComponent(i,j)<.48)continue;
      const {local,back,center:[x,y,z]}=wrist;
      p.fromBufferAttribute(position,i).applyMatrix4(local);
      const d=p.y-y+5;
      if(d<=0)break;
      p.y=y-5+6.4*(1-Math.exp(-d/6.4));
      const taper=Math.min(.43,d*.032);
      p.x+=(x-p.x)*taper;p.z+=(z-p.z)*taper;
      p.applyMatrix4(back);
      position.setXYZ(i,p.x,p.y,p.z);
      break;
    }
  }
  return ()=>{if(mesh.geometry===copy)mesh.geometry=original;copy.dispose();};
}

function segmentGeometry(){
  const geometry=new T.SphereGeometry(1,10,8);
  const v=geometry.attributes.position;
  for(let i=0;i<v.array.length;i++){
    const x=v.array[i];
    v.array[i]=Math.sign(x)*Math.abs(x)**.64;
  }
  geometry.computeVertexNormals();
  return geometry;
}

function buildHand(hand,[x,y,z],side,geometry,material,colors){
  const sign=side===0?1:-1;
  const shell=new T.InstancedMesh(geometry,material,31);
  shell.name=hand.name+' articulated glove';
  shell.frustumCulled=false;
  shell.instanceMatrix.setUsage(T.DynamicDrawUsage);
  hand.add(shell);
  const digits=names.map((name,i)=>{
    const thumb=i===4;
    let parent=hand;
    const bones=lengths[i].map((length,j)=>{
      const joint=new T.Bone();
      joint.name=hand.name+name+(j+1);
      if(j)joint.position.y=lengths[i][j-1];
      else if(thumb)joint.position.set(x+sign*3.5,y-5,z-4.4);
      else joint.position.set(x-sign*4.4,y-(i===3?2.5:i===1?0:1),z+(i-1.5)*4.05);
      parent.add(joint);
      parent=joint;
      const slot=i*6+j*2;
      shell.setColorAt(slot,colors[j===2?1:0]);
      shell.setColorAt(slot+1,colors[j===2?2:1]);
      return joint;
    });
    return {bones,curl:0};
  });
  const chain=new T.Matrix4(), local=new T.Matrix4();
  function part(slot,x,y,w,h,d){
    local.makeScale(w,h,d).setPosition(x,y,0);
    shell.setMatrixAt(slot,local.premultiply(chain));
  }
  shell.setColorAt(30,colors[0]);
  shell.setMatrixAt(30,local.makeScale(4.8,4,8).setPosition(x-sign*2,y-2.5,z));
  let first=true;
  return {
    animate(dt,state,held,aim,t){
      for(let i=0;i<digits.length;i++){
        const {bones}=digits[i],thumb=i===4;
        const gripping=held&&(!side||state.weapon in supportCurl);
        let target=gripping ? (side?supportCurl[state.weapon]:.77) : .27;
        if(gripping&&aim)target+=.07;
        if(held&&!side&&i===0)target=state.fire?.85:aim?.45:.35;
        if(side&&state.action==='reload')target=.1+i*.04;
        if(state.harvest==='chop')target=side ? .22 : (thumb ? .9 : .8);
        if(state.harvest==='mine')target=side ? .24 : (i===0 ? .04 : .61);
        if(state.action==='land'||state.action==='hit')target=.98;
        if(state.action==='death')target=.1;
        if(state.equip)target*=T.MathUtils.smoothstep(1-state.equip/.24,i*.07,.69+i*.07);
        if(side)target*=1-.48*state.air;
        target+=.025*Math.sin(t*2.4+i*.9)*(held?.35:1);
        const curl=digits[i].curl+=(target-digits[i].curl)*(first?1:1-Math.exp(-dt*(23-i*2)));
        chain.identity();
        for(let j=0;j<3;j++){
          const joint=bones[j];
          if(thumb){
            joint.rotation.set(j===0?-.62+.5*curl:.28+.45*curl,0,sign*(j===0?-.94+.55*curl:.2+.66*curl));
          }else{
            const bend=j===0?.09+curl*.43:j===1?.1+curl*1.31:.06+curl*.92;
            joint.rotation.set(j===0?(i-1.5)*(.13-.105*curl):0,0,-sign*bend*(.93+.05*i));
          }
          joint.updateMatrix();
          chain.multiply(joint.matrix);
          const slot=i*6+j*2, l=lengths[i][j], r=(thumb?2.4:i===3?1.8:2.06)-j*.12;
          part(slot,0,l*.5,r,l*.5+.76,r*.92);
          // Hard dorsal plates ride on softer, overlapping joint sleeves.
          part(slot,(thumb?sign:-sign)*r*.78,l*.52,r*.61,l*.48,r*.94);
        }
      }
      shell.instanceMatrix.needsUpdate=true;
      first=false;
    },
    dispose(){
      for(const {bones} of digits)bones[0].removeFromParent();
      shell.removeFromParent();shell.dispose();
    },
  };
}

export function createOfficerFingers(root){
  const centers=gloveLandmarks[root?.name];
  if(!centers)return;
  const hands=['RightHand','LeftHand'].map(name=>root.getObjectByName(name));
  if(!hands.every(h=>h?.isBone))return;
  const restores=[];
  root.traverse(mesh=>{
    if(mesh.isSkinnedMesh){
      const restore=shapePalms(mesh,hands,centers);
      if(restore)restores.push(restore);
    }
  });
  const geometry=segmentGeometry(), material=new T.MeshStandardMaterial({roughness:.56,metalness:.06,emissive:0x171622});
  const colors=finishes[root.name].map(c=>new T.Color(c));
  const gloves=hands.map((h,i)=>buildHand(h,centers[i],i,geometry,material,colors));
  let time=0;
  return {
    update(dt,state,held,aim,reduced){
      time+=dt;
      for(const glove of gloves)glove.animate(dt,state,held,aim,reduced?0:time);
    },
    dispose(){
      for(const glove of gloves)glove.dispose();
      for(const restore of restores)restore();
      geometry.dispose();material.dispose();
    },
  };
}
