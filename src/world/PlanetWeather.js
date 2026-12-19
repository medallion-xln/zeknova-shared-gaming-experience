import * as T from '../../assets/vendor/three.module.min.js';
import { REGIONS } from './PlanetLayout.js';

const hues=[0xc3dba0,0xc1a682,0xa8bdde,0xe6f1f4,0x91cbb1];

// A narrow crest breaks into glints. Both edges fade out so a wake never
// looks like a solid gameplay ring on top of the water.
function waveCrest(){
  const geometry=new T.RingGeometry(.954,1,64,2);
  const v=geometry.attributes.position,colors=[];
  for(let i=0;i<v.count;i++){
    const a=Math.atan2(v.getY(i),v.getX(i));
    const r=1+.014*Math.sin(a*7)+.009*Math.sin(a*13);
    v.setXY(i,v.getX(i)*r,v.getY(i)*r);
    const glint=Math.floor(i/65)===1 ? .64+.25*Math.cos(9*a)+.11*Math.sin(17*a) : 0;
    colors.push(glint,glint,glint);
  }
  geometry.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  return geometry;
}

export class PlanetWeather {
  constructor(game,group){
    this.game=game;this.group=group;
    const count=128,p=new Float32Array(count*3);this.seeds=Array.from({length:count},(_,i)=>[Math.sin(7.6+i*93.17)*134.17,Math.sin(1.4+i*8.41)*135.17,Math.sin(i*28.13+.51)*110.31]);
    const geom=new T.BufferGeometry();geom.setAttribute('position',new T.BufferAttribute(p,3).setUsage(T.DynamicDrawUsage));
    this.points=new T.Points(geom,new T.PointsMaterial({size:.075,transparent:true,depthWrite:false,color:0xffffff}));
    this.points.name='Local pollen, diamond dust and rain';this.points.frustumCulled=false;group.add(this.points);
    const lineGeom=new T.BufferGeometry();lineGeom.setAttribute('position',new T.Float32BufferAttribute(new Float32Array(count*6),3).setUsage(T.DynamicDrawUsage));
    this.rain=new T.LineSegments(lineGeom,new T.LineBasicMaterial({transparent:true,opacity:.28,color:0xa8c3d2,depthWrite:false}));this.rain.frustumCulled=false;this.rain.name='Wind-driven precipitation';group.add(this.rain);
    const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute([0,28,0,-1.2,22,0,.7,21,0,-2.1,14,0,-.7,15,0,-3.9,7,0],3));this.lightning=new T.Line(g,new T.LineBasicMaterial({color:0xc7dbf3,transparent:true,depthWrite:false}));group.add(this.lightning);
    this.ripple=new T.InstancedMesh(waveCrest(),new T.MeshBasicMaterial({
      color:0xc9effc,vertexColors:true,transparent:true,opacity:.39,side:T.DoubleSide,depthWrite:false,blending:T.AdditiveBlending,
    }),24);
    this.ripple.name='Rain impacts and wake';
    this.ripple.instanceMatrix.setUsage(T.DynamicDrawUsage);
    this.ripple.frustumCulled=false;this.ripple.count=0;group.add(this.ripple);
    this.rings=Array.from({length:24},()=>({age:Infinity}));
    this.ringPose=new T.Object3D();this.ringPose.rotation.x=-Math.PI/2;
    this.wakeAt=0;this.frame=0;this.tint=new T.Color();this.lastX=0;this.lastZ=0;
    this.floor=new Float32Array(count);
    for(const mesh of [this.points,this.rain,this.lightning])mesh.visible=false;
    const canvas=document.createElement('canvas');canvas.width=canvas.height=64;
    const ctx=canvas.getContext('2d'),grad=ctx.createRadialGradient(32,32,0,32,32,32);
    grad.addColorStop(0,'rgba(228,238,223,.45)');grad.addColorStop(.46,'rgba(210,229,218,.26)');grad.addColorStop(1,'rgba(200,219,220,0)');
    ctx.fillStyle=grad;ctx.fillRect(0,0,64,64);this.mistMap=new T.CanvasTexture(canvas);
    this.mist=Array.from({length:8},(_,i)=>{const o=new T.Sprite(new T.SpriteMaterial({map:this.mistMap,transparent:true,depthWrite:false,opacity:.15}));o.name='Low mist '+(i+1);o.scale.set(12+i%3*3,2.1+(i%2)*.7,1);group.add(o);return o;});
  }
  splash(x,z,wake){
    // Keep a few slots free for the player's wake even in a downpour.
    const start=wake?0:6,end=wake?6:this.rings.length;
    for(let i=start;i<end;i++){
      const ring=this.rings[i];
      if(ring.age<1)continue;
      ring.x=x;ring.z=z;ring.age=0;ring.wake=wake;break;
    }
  }
  animateRings(p,time,dt){
    const terrain=this.game.terrain,level=terrain.water.position.y;
    if(time>=this.wakeAt&&Math.abs(p.y-level)<.65&&terrain.isWaterAt(p.x,p.z,.16)){
      const moving=Math.hypot(p.x-this.lastX,p.z-this.lastZ)>.28;
      this.splash(p.x,p.z,true);
      this.lastX=p.x;this.lastZ=p.z;this.wakeAt=time+(moving?.23:.78);
    }
    const o=this.ringPose;
    this.ripple.count=0;
    for(const ring of this.rings){
      if(ring.age>=1)continue;
      ring.age+=dt/(ring.wake?1.34:.64);
      const radius=(ring.wake?1.55:.46)*(.08+1-(1-ring.age)**2);
      o.scale.set(radius,radius*(ring.wake?.93:1),1);
      o.position.set(ring.x,level+.036,ring.z);o.updateMatrix();
      this.ripple.setMatrixAt(this.ripple.count,o.matrix);
      this.ripple.setColorAt(this.ripple.count++,this.tint.setScalar(Math.max(0,1-ring.age)));
    }
    this.ripple.visible=this.ripple.count>0;
    if(this.ripple.visible){
      this.ripple.instanceMatrix.needsUpdate=true;
      this.ripple.instanceColor.needsUpdate=true;
    }
  }
  update(p,region,time,strength,dt,reduced){
    const terrain=this.game.terrain,level=terrain.water.position.y;
    const climate=this.game.civilizations?.[REGIONS[region].id]?.weather;
    const rain=climate ? ['Rain','Thunderstorm','Downpour'].includes(climate) : region===2||region===4;
    const wind=[.5,2.3,3.8,1.2,.45][region]*(.82+.26*Math.sin(time*.74));
    this.points.visible=!reduced;
    this.points.material.color.setHex(hues[region]);this.points.material.size=[.086,.077,.049,.11,.075][region];this.points.material.opacity=.18+.38*strength;
    this.rain.visible=!reduced&&rain&&strength>.38;
    const pos=this.points.geometry.attributes.position,lines=this.rain.geometry.attributes.position;
    const mod=T.MathUtils.euclideanModulo;
    const speed=this.rain.visible?9:climate==='Whiteout'?2.1:region===3?.8:.21;
    // Integrate in world space. Only recycle particles leaving the volume,
    // so moving the camera doesn't drag the entire storm along with it.
    if(!reduced)for(let j=0;j<this.seeds.length;j++){
      const [a,b,c]=this.seeds[j];
      let x=pos.getX(j)+wind*dt,z=pos.getZ(j)+dt*(.27+(rain?0:Math.sin(time+a)*.47)),y=pos.getY(j)-dt*speed;
      const wrap=!this.started||Math.abs(x-p.x)>19||Math.abs(z-p.z)>19;
      if(wrap){
        x=p.x+mod((this.started?x:a)-p.x+19,38)-19;
        z=p.z+mod((this.started?z:c)-p.z+19,38)-19;
      }
      if(wrap||(j+this.frame)%8===0||y<=this.floor[j]){
        this.floor[j]=Math.max(level,terrain.heightAt(x,z));
      }
      if(wrap)y=this.floor[j]+mod(b,13);
      if(y<=this.floor[j]){
        if(this.rain.visible&&this.floor[j]===level)this.splash(x,z,false);
        y=this.floor[j]+12+mod(b,2);
      }
      pos.setXYZ(j,x,y,z);
      if(this.rain.visible){lines.setXYZ(j*2,x,y,z);lines.setXYZ(j*2+1,x-wind*.067,y+.61,z-.018);}
    }
    this.started=!reduced;this.frame=(this.frame+1)%8;
    if(!reduced)pos.needsUpdate=true;
    if(this.rain.visible)lines.needsUpdate=true;
    const flash=mod(time+12,21.71),previousFlash=this.lightning.visible;
    this.lightning.visible=!reduced&&region===2&&(!climate||climate==='Thunderstorm')&&strength>.63&&flash<.34;
    if(this.lightning.visible&&!previousFlash){
      this.lightning.position.set(p.x+13,7,p.z-32);
      this.game.sound?.play('weather.thunder',{point:this.lightning.position});
    }
    this.lightning.material.opacity=.52*(1-flash/.34);
    if(reduced)this.ripple.visible=false;
    else this.animateRings(p,time,dt);
    this.mist.forEach((o,i)=>{
      o.visible=region===4||region===0||region===3;
      if(!o.visible)return;
      const t=reduced?0:time;
      const dx=mod(i*19.41+t*.58-p.x+26,52)-26,x=p.x+dx;
      const dz=mod(i*12.83+t*.17-p.z+27,54)-27;
      const z=region===4?terrain.riverCenterAt(x)+Math.sin(i+t*.21)*2.2:p.z+dz;
      const range=Math.max(Math.abs(dx),Math.abs(z-p.z));
      const fade=T.MathUtils.smoothstep(range,3,9)*(1-T.MathUtils.smoothstep(range,19,26));
      o.position.set(x,Math.max(level,terrain.heightAt(x,z))+1.1+.16*Math.sin(t*.45+i),z);
      o.material.opacity=fade*(region===3?.13:.20)*(.65+strength*.55);
    });
  }
  dispose(){this.ripple.dispose();this.mist.forEach(o=>o.material.dispose());this.mistMap.dispose();for(const obj of [this.points,this.rain,this.lightning,this.ripple]){obj.geometry.dispose();obj.material.dispose();}}
}
