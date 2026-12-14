// Offline film set. World units are metres. The bow and disembarkation route face +Z.
import * as T from '../../assets/vendor/three.module.min.js';
import { GLTFLoader } from '../../assets/vendor/GLTFLoader.js';
import { MeshoptDecoder } from '../../assets/vendor/meshopt_decoder.module.js';
import { makeSettler } from './settlers.js';
import { clone } from '../../assets/vendor/SkeletonUtils.js';

const V=(...v)=>new T.Vector3(...v), pi=Math.PI;
let seed=1236;
const rnd=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
const clamp=v=>Math.min(1,Math.max(0,v));
const smooth=(a,b,t)=>{const u=clamp((t-a)/(b-a));return u*u*(3-2*u);};
const set=new T.Scene(), camera=new T.PerspectiveCamera(42,2,.1,1800);
const renderer=new T.WebGLRenderer({antialias:true,preserveDrawingBuffer:true});
renderer.shadowMap.enabled=true;
renderer.shadowMap.type=T.PCFShadowMap;
renderer.outputColorSpace=T.SRGBColorSpace;
document.body.append(renderer.domElement);
const paint=(color,metalness=.18,roughness=.53)=>new T.MeshStandardMaterial({color,metalness,roughness});
const flat=color=>new T.MeshBasicMaterial({color});
const [snow,grey,iron,black,gold,glass,blue,light,amber]=[
  paint(0xf1f2e9),paint(0x8398a4,.32),paint(0x263c52,.44),paint(0x101c2a),
  paint(0xff8725),paint(0x123653,.5,.21),flat(0x68edff),flat(0xfff5cc),flat(0xffae43)];
function add(root,obj,x=0,y=0,z=0){root.add(obj);obj.position.set(x,y,z);return obj;}
const group=(root,...p)=>add(root,new T.Group(),...p);
function mesh(root,geo,mat,...p){
  const o=add(root,new T.Mesh(geo,mat),...p);
  o.receiveShadow=o.castShadow=!!mat.isMeshStandardMaterial;
  return o;
}
function box(root,m,x,y,z,w,h,d){
  return mesh(root,new T.BoxGeometry(w,h,d),m,x,y,z);
}
function tube(root,m,x,y,z,r,h,r2=r,n=32){
  return mesh(root,new T.CylinderGeometry(r,r2,h,n),m,x,y,z);
}
const sphere=(root,m,x,y,z,r)=>mesh(root,new T.SphereGeometry(r,64,40),m,x,y,z);
function texture(w,h,draw){
  const canvas=document.createElement('canvas');canvas.width=w;canvas.height=h;
  draw(canvas.getContext('2d'),w,h);
  const texture=new T.CanvasTexture(canvas);
  texture.colorSpace=T.SRGBColorSpace;
  return texture;
}
const halo=texture(256,256,c=>{
  const g=c.createRadialGradient(128,128,0,128,128,128);
  for(const [p,a] of [[0,1],[.05,.85],[.18,.36],[.48,.08],[1,0]])g.addColorStop(p,'rgba(255,255,255,'+a+')');
  c.fillStyle=g;c.fillRect(0,0,256,256);
});
function glow(root,x,y,z,color,size,opacity=.65){
  const o=add(root,new T.Sprite(new T.SpriteMaterial({color,map:halo,transparent:true,opacity,
    depthWrite:false,blending:T.AdditiveBlending,fog:false})),x,y,z);
  o.scale.setScalar(size);
  return o;
}
const loader=new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
const load=id=>loader.loadAsync('/assets/models/'+id+'.glb');
const orbit=group(set), valley=group(set), ship=group(set);
const key=add(set,new T.DirectionalLight(0xffdfb6,3.15),-28,32,-23);
key.castShadow=true;
key.shadow.mapSize.set(2048,2048);
Object.assign(key.shadow.camera,{left:-38,right:38,bottom:-38,top:38,near:.2,far:112});
key.shadow.normalBias=.027;
const fill=add(set,new T.HemisphereLight(0xb7dcff,0x8c6472,1.75));
add(set,new T.DirectionalLight(0xb7eaff,1.1),14,3,14);

// Lofted armoured hull, mirrored outriggers, running lights, radiators and landing gear.
function hull(root,mat,sections){
  const pos=[],idx=[];
  sections.forEach(([z,x,y,w,h],s)=>{
    const contour=[[-.72,-1],[.72,-1],[1,-.45],[1,.55],[.64,1],[-.64,1],[-1,.55],[-1,-.45]];
    for(const [dx,dy] of contour)pos.push(x+w*dx,y+h*dy,z);
    if(s)for(let i=0;i<8;i++){
      const a=8*(s-1)+i,b=8*(s-1)+(i+1)%8;
      idx.push(a,b,a+8,b,b+8,a+8);
    }
  });
  const end=sections.length*8-8;
  for(let i=1;i<7;i++)idx.push(0,i+1,i,end,end+i,end+i+1);
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(pos,3));g.setIndex(idx);g.computeVertexNormals();
  const mat2=mat.clone();mat2.flatShading=true;
  return mesh(root,g,mat2);
}
const windows=(root,x,y,z,n,space,sign=1)=>{
  for(let i=0;i<n;i++)box(root,i%5===1?blue:light,x,y,z+sign*i*space,.05,.17,.34);
};
hull(ship,iron,[[-15,0,5,3.8,2.5],[-11,0,5.1,4.7,3.2],[7,0,5.1,4.65,3.15],[11,0,5,3.8,2.9]]);
hull(ship,snow,[[-13,0,7.2,3.6,1.6],[-8,0,7.52,4.4,2],[6,0,7.45,4.6,2.4],[11,0,7.2,3.95,1.7],[13,0,6.8,3.45,1.2]]);
hull(ship,glass,[[8,0,8.6,4,.8],[11.6,0,8,3.8,.7],[13.15,0,7.18,3.21,.64]]);
for(let i=-3;i<=3;i++)box(ship,iron,i*.86,7.24,13.15,.09,1.1,.09);
box(ship,blue,0,6.28,13.05,5,.07,.09);
box(ship,iron,0,9.6,0,2.7,.66,12);
for(let i=0;i<8;i++) box(ship,grey,0,10,4-i*1.3,2.5,.17,.74);
const jets=[],doors=[];
const insignia=texture(1024,192,(c,w,h)=>{
  c.fillStyle='#152943';c.font='bold 138px Arial';c.textAlign='center';c.fillText('HORIZON   01',w/2,144);
});
for(const side of [-1,1]){
  const out=group(ship);
  out.scale.x=side;
  hull(out,grey,[[-12,7.9,5,4.9,.48],[-6,8.8,5.5,6,.8],[5,6.5,5.4,3.5,.54],[9,4.3,5.2,.5,.25]]);
  hull(out,snow,[[-13,10,5.3,2.1,2.2],[-8,10,5.4,2.4,2.7],[.3,10,5.3,2.4,2.65],[5,10,5.2,2.15,2.15],[7,10,5.1,1.65,1.63]]);
  for(const z of [-10,-.6,1.5])hull(out,z<0?iron:gold,[[z,10,5.35,2.48,2.74],[z+.88,10,5.35,2.48,2.74]]);
  for(let i=0;i<9;i++)box(out,iron,12.41,5.4,-8+i*.63,.12,1.4,.36).rotation.x=-.25;
  for(const [x,z,r] of [[10,-13,2.04],[2.05,-15,1.8]]){
    for(const [i,m] of [black,grey,iron,black,blue,light].entries())
      tube(out,m,x,5.15,z-i*.42,r*(1-i*.068),.55).rotation.x=pi/2;
    jets.push(glow(out,x,5.15,z-2.65,0x52dfff,14,.96));
  }
  hull(out,iron,[[-13,9.2,9.1,.23,3.15],[-11,9.2,9.1,.27,3.25],[-4,9.2,7.1,.2,.39]]);
  box(out,gold,9.2,11.9,-11.9,.6,.6,2.4);
  for(const z of [-8,4.3]){
    tube(out,black,10,3.05,z,1.6,.55);
    tube(out,blue,10,2.74,z,1.37,.12);
    jets.push(glow(out,10,2.44,z,0x50eaff,8));
    const gear=group(out,6,0,z);
    box(gear,iron,0,.22,0,2.45,.44,3.15);
    box(gear,gold,0,.54,0,1.95,.26,2.27);
    tube(gear,grey,0,2.6,0,.54,4.1);
    tube(gear,iron,0,3.2,0,.8,2.65);
    box(gear,iron,-.62,2.4,0,.4,4,.45).rotation.z=.38;
  }
  for(let i=0;i<6;i++){
    const z=-9.6+i*3.06;
    box(out,i===1?gold:snow,4.6,6.7,z,.46,3.14,2.9);
    box(out,black,4.86,7.15,z,.1,.46,2.88);
    windows(out,4.93,7.15,z-1.1,4,.7);
    box(out,grey,4.86,5.75,z,.1,.42,2.31);
  }
  box(out,snow,3.54,3.94,11.55,1.9,4.45,2.9);
  box(out,gold,3.66,3.82,13.04,.58,4.1,.14);
  box(out,iron,2.76,3.85,13.05,.28,4.41,.14);
  box(out,light,2.79,3.86,13.15,.11,3.67,.12);
  const hatch=group(ship,0,0,0);
  doors.push({side,hatch});
  box(hatch,grey,0,3.99,12.65,2.6,4,.22);
  box(hatch,iron,0,3.99,12.78,2.25,3.71,.1);
  for(let y=0;y<5;y++)box(hatch,grey,0,2.55+y*.69,12.87,2.13,.55,.1);
  box(hatch,amber,-1.18*side,4,12.93,.08,3.67,.11);
  box(out,iron,10,5.04,7.02,2.56,2.27,.3);
  for(let i=0;i<5;i++)box(out,grey,10,4.25+i*.4,7.19,2.33,.12,.17);
  glow(out,10,6.66,7,0x58ffff,2);
}
box(ship,snow,0,5.94,13.12,5.6,.92,.14);
mesh(ship,new T.PlaneGeometry(4.75,.87),new T.MeshBasicMaterial({map:insignia,transparent:true}),0,5.94,13.206);
box(ship,iron,0,1.89,11.25,5.34,.25,3.85);
box(ship,black,0,4,11.1,5.2,4,.18);
for(let i=-2;i<=2;i++)box(ship,light,i*.85,5.22,11.22,.61,.12,.09);
const ramp=group(ship,0,1.96,13.08);
box(ramp,iron,0,-.13,3.8,5.15,.26,7.6);
for(let i=0;i<25;i++)box(ramp,grey,0,0,.15+i*.3,4.68,.04,.26);
for(const side of [-1,1]){
  box(ramp,gold,side*2.43,.04,3.8,.19,.09,7.6);
  for(let i=0;i<7;i++)box(ramp,light,side*2.42,.1,.47+i*1.09,.105,.05,.45);
}

const shader=(body,uniforms={})=>new T.ShaderMaterial({
  uniforms,side:T.DoubleSide,depthWrite:false,
  vertexShader:`varying vec3 p;varying vec3 n;void main(){
    p=position;n=normalize(normalMatrix*normal);
    gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
  fragmentShader:`varying vec3 p;varying vec3 n;
  float hash(vec3 p){p=fract(p*.1031);p+=dot(p,p.yzx+33.33);return fract((p.x+p.y)*p.z);}
  float noise(vec3 p){vec3 u=fract(p);u=u*u*(3.-2.*u);vec3 i=floor(p);
    return mix(mix(mix(hash(i),hash(i+vec3(1,0,0)),u.x),mix(hash(i+vec3(0,1,0)),hash(i+vec3(1,1,0)),u.x),u.y),
    mix(mix(hash(i+vec3(0,0,1)),hash(i+vec3(1,0,1)),u.x),mix(hash(i+vec3(0,1,1)),hash(i+1.),u.x),u.y),u.z);}
  float fbm(vec3 v){float a=.52,r=0.;for(int i=0;i<7;i++){r+=a*noise(v);v=v.yzx*2.04+4.13;a*=.51;}return r;}
  void main(){vec3 d=normalize(p);vec3 c;${body}gl_FragColor=vec4(c,1.);}`
});
const sky=sphere(valley,shader(`
  float y=clamp(d.y,0.,1.);
  c=mix(vec3(1.,.675,.46),vec3(.42,.56,.73),smoothstep(-.03,.22,y));
  c=mix(c,vec3(.045,.105,.235),smoothstep(.12,.67,y));
  vec3 sun=normalize(vec3(-.42,.19,-1.));float e=length(d-sun);
  float cloud=fbm(d*vec3(4.,18.,4.)+vec3(0.,21.,5.));
  c=mix(c,mix(vec3(1.,.8,.62),vec3(.47,.45,.65),y),smoothstep(.47,.73,cloud)*.77);
  c+=vec3(1.,.55,.18)*(.085/(.04+e)+1.-smoothstep(.042,.045,e));`),0,0,0,780);
sky.renderOrder=-10;
const stars=[];
for(let i=0;i<7000;i++)stars.push((rnd()-.5)*980,(rnd()-.5)*720,270+rnd()*400);
add(orbit,new T.Points(new T.BufferGeometry().setAttribute('position',new T.Float32BufferAttribute(stars,3)),new T.PointsMaterial({color:0xcddffa,size:.7,transparent:true,opacity:.88})));
const planet=sphere(orbit,shader(`
  float land=fbm(d*11.), cloud=fbm(d*34.+land*2.);
  c=mix(vec3(.025,.145,.33),vec3(.03,.51,.64),smoothstep(.39,.54,land));
  c=mix(c,mix(vec3(.14,.41,.32),vec3(.72,.57,.32),smoothstep(.54,.68,land)),smoothstep(.521,.53,land));
  c=mix(c,vec3(.94,.98,1.),smoothstep(.51,.69,cloud));
  float l=dot(d,normalize(vec3(.97,.32,-.24)));
  c*=.16+smoothstep(-.2,.56,l)*.98;
  float rim=1.-abs(dot(d,normalize(vec3(0.,.77,-.79)-d*.86)));
  c+=vec3(.22,.67,1.)*(pow(rim,3.)*.66+pow(rim,19.));`),0,-337,322,398);
planet.material.side=T.FrontSide;planet.material.depthWrite=true;
glow(orbit,214,99,243,0xffcb82,215,1);
glow(orbit,214,99,243,0xffefbd,40,1);
const moon=group(valley,165,108,-410);
moon.rotation.z=-.33;
const globe=sphere(moon,shader(`float b=fbm(vec3(d.x*1.2,d.y*23.,d.z*1.2));
  c=mix(vec3(.34,.39,.58),vec3(.97,.8,.69),b)*(.48+.57*smoothstep(-.3,.72,d.z*.7-d.x));
  c+=vec3(.11,.12,.2);`),0,0,0,63);
globe.material.depthWrite=true;globe.material.side=T.FrontSide;
globe.renderOrder=-8;
for(const [r,w] of [[80,13],[94,2],[98,4],[104,.7]]){
  const ring=mesh(moon,new T.RingGeometry(r,r+w,140),new T.MeshBasicMaterial({side:T.DoubleSide,color:0xffd9ae,transparent:true,opacity:.42,fog:false}));
  ring.rotation.x=1.4;
}
for(let layer=0;layer<3;layer++){
  const rock=paint([0x60577b,0x46436a,0x274259][layer],0,1);
  for(let i=0;i<85;i++){
    const a=i/85*pi*2,r=230-layer*60+rnd()*23;
    const h=22+(2-layer)*13+rnd()*r*.19;
    const hill=tube(valley,rock,r*Math.cos(a),h*.31-12,r*Math.sin(a),1+rnd()*8,h,28+rnd()*50,7);
    hill.rotation.z=(rnd()-.5)*.72;hill.castShadow=false;
  }
}
const floor=paint(0x203e46,.05,.94);
box(valley,floor,0,-.48,0,650,.65,650);
const pad=tube(valley,paint(0x405068,.4,.6),0,-.37,0,40,.73,40,96);
for(const [r,w] of [[16,.19],[16.6,.08],[19,.12],[32,.26],[33,.05]]){
  mesh(valley,new T.RingGeometry(r,r+w,128),r>20?gold:grey,0,.016,0).rotation.x=-pi/2;
}
for(let j=0;j<72;j++){
  const a=j/36*pi, strip=group(valley,0,0,0);
  strip.rotation.y=a;
  box(strip,iron,0,.014,27,.042,.009,22);
  box(strip,j%6?grey:gold,0,.031,18,.32,.01,j%6?.45:1.75);
  if(j%2===0){
    box(strip,blue,0,.08,32,1.43,.1,.23);
    glow(strip,0,.18,32,0x42faff,2.8);
  }
}
for(const side of [-1,1])for(let i=0;i<12;i++){
  box(valley,light,side*4,.045,15+i*2,.23,.04,1.16);
  if(i%2===0)glow(valley,side*4,.13,15+i*2,0xffb956,1.5);
}
const forest=group(valley);
for(let i=0;i<265;i++){
  const a=rnd()*2*pi,r=52+rnd()*80,h=4+rnd()*10;
  const tree=group(forest,Math.sin(a)*r,0,Math.cos(a)*r);
  for(let j=0;j<3;j++){
    const f=tube(tree,j===2?paint(0x32817c):floor,0,h*(.39+.22*j),0,.08,h*.63,h*(.29-j*.04),6);
    f.castShadow=false;
  }
}
const city=group(valley);
const settlers=[],dust=[],beacons=[],greeters=[];
const cityNames=['habitat','communications','corporate_hq','planetary_capitol','transit','university'];
function fit(scene,h) {
  scene.updateMatrixWorld(true);
  const bounds=new T.Box3().setFromObject(scene,true);
  const s=h/(bounds.max.y-bounds.min.y);
  const center=bounds.getCenter(V());center.y=bounds.min.y;
  scene.scale.multiplyScalar(s);
  scene.position.sub(center.multiplyScalar(s));
  return scene;
}
export async function prepare(){
  const [crew,engineer,...blocks]=await Promise.all(['lieutenant-astronaut','captain-engineer-walk',...cityNames.map(n=>'buildings/'+n)].map(load));
  for(const [i,model] of blocks.entries()){
    fit(model.scene,[9,25,32,30,12,17][i]);
  }
  for(let i=0;i<34;i++){
    const a=pi*2*(i+.33)/34,r=46+rnd()*27;
    const district=group(city,r*Math.sin(a),0,r*Math.cos(a));
    const k=i===0?3:Math.floor(rnd()*6);
    if(i===0||i===33)district.position.z+=46;
    district.rotation.y=a+pi;
    district.scale.setScalar(.68+rnd()*.55);
    district.add(blocks[k].scene.clone());
    if(k===2||k===1)beacons.push(glow(district,0,k===2?32:25,0,0xff9747,3.9));
  }
  for(let i=0;i<12;i++) settlers.push(makeSettler(valley,i));
  for(const [i,gltf] of [crew,engineer].entries()){
    const sign=i?1:-1;
    const actor=group(valley,sign*3.24,.015,31);
    actor.rotation.y=pi+sign*.42;
    const body=clone(gltf.scene);
    const mixer=new T.AnimationMixer(body);
    mixer.clipAction(gltf.animations[0]).play();mixer.setTime(.09);
    fit(body,1.72);
    body.traverse(o=>{if(o.isMesh)o.castShadow=true;});
    actor.add(body);
    greeters.push({actor,body,sign});
  }
  // Arrival concourse and illuminated windows.
  box(valley,iron,0,-.065,65,11,.13,53);
  const gate=group(valley,0,0,40);
  for(const side of [-1,1]){
    box(gate,iron,side*6,3.8,0,1.3,7.7,1.3);
    box(gate,blue,side*5.6,3.8,-.7,.09,7.6,.12);
    box(gate,gold,side*6.35,3.8,-.7,.55,7.6,.1);
    for(let i=0;i<4;i++){
      const tower=group(valley,side*(10+i*7),0,44+i%2*4);
      const h=8+rnd()*12;
      box(tower,iron,0,h/2,0,6,h,7);
      for(let j=1;j<h-1;j+=1.08){
        box(tower,grey,0,j,0,6.3,.25,7.3);
        for(let k=0;k<5;k++)box(tower,rnd()<.45?light:glass,2.3-k*1.15,j+.43,-3.52,.89,.48,.06);
      }
      box(tower,blue,0,h,0,6.3,.14,7.3);
    }
  }
  box(gate,iron,0,7,0,14,2.1,1.8);
  const welcome=texture(1536,256,(c,w,h)=>{
    c.fillStyle='#fff4c6';c.font='bold 139px Arial';c.textAlign='center';c.fillText('WELCOME  HOME',w/2,174);
  });
  const sign=mesh(gate,new T.PlaneGeometry(11.5,1.89),new T.MeshBasicMaterial({map:welcome,transparent:true}),0,7,-.91);
  sign.rotation.y=pi;
  for(let i=0;i<140;i++){
    const a=rnd()*pi*2;
    const o=glow(valley,0,0,0,0xffcc91,4+rnd()*12);
    o.material.blending=T.NormalBlending;
    dust.push({o,a,r:rnd(),speed:1+rnd()});
  }
}

export function frame(t,width=1600){
  const space=t<5, drop=t<11, opening=t<16.5;
  set.background=new T.Color(0x040a1a);
  set.fog=space?null:new T.FogExp2(0xefad91,.0078);
  orbit.visible=space;valley.visible=!space;
  key.castShadow=!space;fill.intensity=space?.85:1.94;
  key.position.set(-32,space?32:24,-27);
  const h=space?0:20*(1-smooth(4,9.7,t))+.07*Math.sin((t-9.7)*13)*Math.exp(-Math.abs(t-9.7)*5);
  ship.position.set(0,h,space?0:-12*(1-smooth(4,9,t)));
  ship.rotation.z=space?.23-.045*t:.036*Math.sin(t*1.8)*(1-smooth(5,9,t));
  jets.forEach((o,i)=>o.material.opacity=(space?1:.95*(1-smooth(9.35,11,t)))*(.89+.09*Math.sin(t*42+i)));
  for(const {hatch,side} of doors){const u=smooth(11.1,12.95,t);hatch.position.x=side*(1.3+1.38*u);hatch.scale.x=1-u*.99;}
  ramp.visible=t>11.15;
  ramp.rotation.x=.261;
  ramp.scale.z=Math.max(.01,smooth(11.15,13.65,t));
  beacons.forEach((o,i)=>o.material.opacity=.54+.45*Math.sin(t*3+i));
  for(const {o,a,r,speed} of dust){
    const d=6+((r+(t-5)*.15*speed)%1+1)%1*20;
    o.position.set(d*Math.sin(a),.15+r*2,d*Math.cos(a));
    o.material.opacity=smooth(6.9,9.6,t)*(1-smooth(9.6,12.4,t))*.56;
  }
  settlers.forEach(move=>move(t));
  for(const {actor,sign} of greeters) actor.rotation.y=pi+sign*(.4+.14*Math.sin(t*1.55));
  function shot(x,y,z,tx,ty,tz,fov){
    camera.position.set(x,y,z);camera.lookAt(tx,ty,tz);camera.fov=fov;
  }
  if(space){
    shot(21-t*3,15+t*1.55,-26-t*10,2,-1-t*1.85,5,46);
  }else if(drop){
    const u=(t-5)/6;
    shot(35-16*u,5+4*u,39+6*u,0,h*.78+6.2,0,43);
  }else if(opening){
    const u=(t-11)/5.5;
    shot(4-6*u,2.05-.6*u,29-6*u,0,3.78-u*.85,14+2*u,34);
  }else if(t<20){
    const u=(t-16.5)/3.5;
    shot(-3.9-u,1.05+.32*u,20.3+5.6*u,0,1.87-u*.79,16.9+u*5.25,35);
  }else{
    const u=(t-20)/4;
    shot(-3.9+3.7*u,1.85+4.45*u,17.2-1.5*u,0,2.34+1.33*u,26+u*5,49);
  }
  const height=Math.round(width*.46/2)*2;
  if(renderer.domElement.width!==width)renderer.setSize(width,height);
  camera.aspect=width/height;camera.updateProjectionMatrix();
  renderer.render(set,camera);
  return renderer.domElement.toDataURL('image/jpeg',.96).split(',')[1];
}
