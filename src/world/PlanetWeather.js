import * as T from '../../assets/vendor/three.module.min.js';

const hues=[0xc3dba0,0xc1a682,0xa8bdde,0xe6f1f4,0x91cbb1];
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
    this.ripple=new T.Mesh(new T.RingGeometry(.85,1,28),new T.MeshBasicMaterial({color:0xb6dbcc,transparent:true,opacity:.27,side:T.DoubleSide,depthWrite:false}));this.ripple.rotation.x=-Math.PI/2;group.add(this.ripple);
    const canvas=document.createElement('canvas');canvas.width=canvas.height=64;
    const ctx=canvas.getContext('2d'),grad=ctx.createRadialGradient(32,32,0,32,32,32);
    grad.addColorStop(0,'rgba(228,238,223,.45)');grad.addColorStop(.46,'rgba(210,229,218,.26)');grad.addColorStop(1,'rgba(200,219,220,0)');
    ctx.fillStyle=grad;ctx.fillRect(0,0,64,64);this.mistMap=new T.CanvasTexture(canvas);
    this.mist=Array.from({length:8},(_,i)=>{const o=new T.Sprite(new T.SpriteMaterial({map:this.mistMap,transparent:true,depthWrite:false,opacity:.15}));o.name='Low mist '+(i+1);o.scale.set(12+i%3*3,2.1+(i%2)*.7,1);group.add(o);return o;});
  }
  update(p,region,time,strength,day){
    const rain=region===2||region===4,wind=[.5,2.3,3.8,1.2,.45][region];
    this.points.material.color.setHex(hues[region]);this.points.material.size=[.086,.077,.049,.11,.075][region];this.points.material.opacity=.18+.38*strength;
    this.rain.visible=rain&&strength>.38;
    const pos=this.points.geometry.attributes.position,lines=this.rain.geometry.attributes.position;
    const mod=(a,m)=>((a%m)+m)%m;
    for(let j=0;j<this.seeds.length;j++){
      const [a,b,c]=this.seeds[j],x=p.x+mod(a+wind*time,38)-19,z=p.z+mod(c+time*.27,38)-19;
      const floor=this.game.terrain.heightAt(x,z),y=floor+mod(b-time*(rain?8:region===3?.8:.21),13);
      pos.setXYZ(j,x,y,z);
      if(this.rain.visible){lines.setXYZ(j*2,x,y,z);lines.setXYZ(j*2+1,x+.115,y-.67,z+.03);}
    }
    pos.needsUpdate=true;if(this.rain.visible)lines.needsUpdate=true;
    const flash=mod(time,21.71);
    const previousFlash=this.lightning.visible;
    this.lightning.visible=region===2&&strength>.63&&flash<.34;
    this.lightning.position.set(p.x+13,7,p.z-32);this.lightning.material.opacity=.52*(1-flash/.34);
    if(this.lightning.visible&&!previousFlash)this.game.sound?.play('weather.thunder',{point:this.lightning.position});
    const t=this.game.terrain,nearWater=t.isWaterAt(p.x,p.z,.16);
    this.ripple.visible=nearWater;if(nearWater){this.ripple.position.set(p.x,t.water.position.y+.09,p.z);const step=mod(time,1);this.ripple.scale.setScalar(.35+1.76*step);this.ripple.material.opacity=.33*(1-step);}
    this.mist.forEach((o,i)=>{
      const x=p.x+Math.cos(i*2.399+time*.015)*(12+i*1.6),z=region===4?this.game.terrain.riverCenterAt(x)+Math.sin(i)*2.2:p.z+Math.sin(i*2.399+time*.015)*(16+i);
      o.visible=region===4||region===0||region===3;
      if(o.visible){o.position.set(x,this.game.terrain.heightAt(x,z)+1.1,z);o.material.opacity=(region===3?.13:.20)*(.65+strength*.55);}
    });
  }
  dispose(){this.mist.forEach(o=>o.material.dispose());this.mistMap.dispose();for(const obj of [this.points,this.rain,this.lightning,this.ripple]){obj.geometry.dispose();obj.material.dispose();}}
}
