import * as T from '../../assets/vendor/three.module.min.js';

// Articulated, individually dressed human passengers. Solve each leg against
// the deck and ramp so the boot in stance stays at its planted world position.
export function makeSettler(root,i){
  const actor=new T.Group();
  root.add(actor);
  const group=(parent,x,y,z)=>{
    const g=new T.Group();parent.add(g);g.position.set(x,y,z);return g;
  };
  const color=c=>new T.MeshStandardMaterial({color:c,roughness:.58});
  const skin=color([0x985338,0xe9ad85,0xbb7141,0xffcc9e,0x6d3d2b,0xd69062][i%6]);
  const hair=color([0x261c21,0x552c1f,0x22191d,0xac5129,0x140e13,0xd3c1ae][i%6]);
  const suit=color([0xffad3d,0x57bcbf,0xec6945,0x91adce,0x68b98a][i%5]);
  const shell=color(0xf2ebdb), liner=color(0x203449), rubber=color(0x121f2e);
  const signal=new T.MeshBasicMaterial({color:0x78ffff});
  function shape(p,m,x,y,z,w,h,d,cube=false){
    const geo=cube?new T.BoxGeometry(w,h,d):new T.SphereGeometry(.5,20,16).scale(w,h,d);
    const obj=new T.Mesh(geo,m);
    obj.position.set(x,y,z);obj.castShadow=obj.receiveShadow=true;p.add(obj);
    return obj;
  }
  const hip=group(actor,0,0,0), chest=group(hip,0,.02,0), head=group(chest,0,.56,.025);
  shape(hip,liner,0,.015,0,.42,.25,.31);
  shape(chest,suit,0,.24,0,.49,.6,.33);
  shape(chest,shell,0,.365,.01,.508,.28,.35);
  shape(chest,liner,0,.475,0,.35,.12,.315);
  shape(chest,liner,0,.11,0,.46,.09,.34);
  shape(chest,color(0x87a2ad),0,.1,.174,.094,.07,.019,true);
  shape(chest,liner,0,.28,-.192,.39,.43,.18,true);
  shape(chest,shell,0,.28,-.27,.34,.39,.1,true);
  shape(chest,suit,0,.28,-.327,.1,.39,.02,true);
  shape(chest,liner,.098,.36,.176,.123,.082,.025,true);
  shape(chest,signal,.098,.362,.191,.08,.02,.01,true);
  shape(head,skin,0,.02,0,.156,.19,.158);
  shape(head,skin,0,.162,0,.329,.401,.328);
  shape(head,skin,0,.102,.067,.268,.261,.22);
  shape(head,skin,0,.113,.177,.046,.051,.045);
  shape(head,hair,0,.224,-.031,.351,.327,.349);
  shape(head,hair,0,.309,.073,.311,.134,.194).rotation.z=i%2?.16:-.15;
  if(i%3===0)shape(head,hair,0,.344,-.15,.212,.208,.212);
  if(i%3===1)shape(head,hair,0,.12,-.1,.366,.431,.234);
  if(i%3===2)for(let k=0;k<12;k++)shape(head,hair,.13*Math.sin(k),.31+.02*Math.cos(k*3),.124*Math.cos(k),.14,.14,.14);
  const smile=new T.CatmullRomCurve3([new T.Vector3(-.043,.068,.17),new T.Vector3(0,.057,.176),new T.Vector3(.043,.068,.17)]);
  head.add(new T.Mesh(new T.TubeGeometry(smile,10,.005,6,false),color(0x6a3228)));
  const limbs=[];
  for(const s of [-1,1]){
    shape(head,skin,s*.159,.125,0,.061,.102,.057);
    shape(head,hair,s*.155,.22,.041,.04,.127,.062);
    shape(head,shell,s*.069,.16,.146,.075,.047,.041);
    shape(head,rubber,s*.069,.16,.165,.036,.046,.021);
    shape(head,shell,s*.073,.17,.175,.009,.009,.007);
    shape(head,hair,s*.07,.207,.148,.083,.015,.017).rotation.z=-s*.095;
    const arm=group(chest,s*.262,.398,0);
    arm.rotation.z=s*.12;
    shape(arm,suit,0,-.112,0,.174,.34,.188);
    shape(arm,shell,0,-.015,0,.196,.189,.208);
    const elbow=group(arm,0,-.264,0);
    shape(elbow,liner,0,0,0,.152,.144,.15);
    shape(elbow,shell,0,-.123,0,.167,.282,.166);
    shape(elbow,suit,0,-.207,0,.162,.076,.166);
    shape(elbow,liner,0,-.288,.015,.129,.167,.134);
    const thigh=group(hip,s*.116,.01,0);
    shape(thigh,liner,0,-.2,0,.207,.489,.237);
    shape(thigh,suit,s*.073,-.18,.015,.104,.282,.174);
    const knee=group(thigh,0,-.427,0);
    shape(knee,liner,0,0,0,.19,.22,.217);
    shape(knee,shell,0,-.025,.092,.169,.173,.074);
    shape(knee,shell,0,-.221,0,.17,.384,.197);
    shape(knee,suit,0,-.293,0,.169,.081,.197);
    const boot=group(knee,0,-.425,0);
    shape(boot,rubber,0,-.026,.04,.185,.177,.329);
    shape(boot,liner,0,-.091,.043,.174,.051,.302,true);
    limbs.push({s,arm,elbow,thigh,knee,boot});
  }
  function ground(z){return .033+Math.max(0,Math.min(1,(20.43-z)/7.35))*1.955;}
  return t=>{
    const age=t-12.39-Math.floor(i/2)*1.68-(i%2)*.46;
    actor.visible=age>=0;
    if(!actor.visible)return;
    const z=10.54+1.51*age,side=i%2?1:-1,spread=.17+.037*(i%3);
    const phase=age/.885+i*.27;
    const slope=z<20.43 && z>13.08?.26:0;
    actor.position.set(side*(.83+Math.max(0,z-20.43)*spread),ground(z),z);
    actor.rotation.y=z>20.43?side*Math.min(1,z-20.43)*spread:0;
    const stride=Math.cos(phase*Math.PI*2);
    hip.position.y=.866-.027*Math.cos(phase*Math.PI*4)-(slope?.048:0);
    chest.rotation.y=-stride*.125;
    chest.rotation.x=.05;
    head.rotation.y=.28*Math.sin(age*1.45+i*2.1);
    head.rotation.x=-.15+.1*Math.sin(age+i);
    for(const {s,arm,elbow,thigh,knee,boot} of limbs){
      const u=(phase+(s>0?.5:0))%1;
      const swing=Math.max(0,(u-.5)*2);
      const forward=u<.5?(.25-u)*1.336:-.334*Math.cos(swing*Math.PI);
      const up=ground(z+forward)-ground(z)+.115+.117*Math.sin(swing*Math.PI);
      const down=hip.position.y+.01-up;
      const half=Math.acos(Math.min(.999,Math.hypot(forward,down)/.852));
      thigh.rotation.x=-Math.atan2(forward,down)-half;
      knee.rotation.x=half*2;
      boot.rotation.x=-thigh.rotation.x-knee.rotation.x+slope;
      arm.rotation.x=forward*1.29+.14;
      elbow.rotation.x=-.34+.12*s*stride;
    }
  };
}
