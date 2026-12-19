import * as T from '../../assets/vendor/three.module.min.js';
import { createUnderstory } from './Understory.js';
import { REGIONS, LANDMARKS, COURTS, regionMix, roadDistance } from './PlanetLayout.js';

const clamp=T.MathUtils.clamp;
function seeded(seed){
  let state=seed>>>0;
  return ()=>{state=(Math.imul(1664525,state)+1013904223)>>>0;return state/4294967296;};
}
function choosePlot(terrain,x,z,radius){
  // Static logical anchors are seeded and shared by every campaign client.
  const anchors=[...terrain.harvestableTrees,...terrain.mineableRocks,...terrain.resourceNodes].map(n=>n.position).filter(Boolean);
  let best={x,z},bestScore=Infinity;
  for(const dx of [0,-3,3,-6,6,-9,9])for(const dz of [0,3,-3,6,-6,9,-9,12,-12]){
    const xx=x+dx,zz=z+dz;if(Math.abs(xx)>78||Math.abs(zz)>77)continue;
    let score=.025*(Math.abs(dx)+Math.abs(dz));
    for(const p of anchors)score+=2.6*Math.max(0,radius+1.5-Math.hypot(xx-p.x,zz-p.z));
    const h=terrain.heightAt(xx,zz);
    for(const [u,v] of [[1,0],[-1,0],[0,1],[0,-1]])score+=1.5*Math.abs(terrain.heightAt(xx+u*radius,zz+v*radius)-h);
    if(score<bestScore){best={x:xx,z:zz};bestScore=score;}
  }
  return best;
}
const houseParts={
  Orphanage:[[-3.8,-1.1,2.05],[1.45,-3,1.95],[4.28,-.23,1.55],[-6,-2.14,.74]],
  Stronghold:[[-6.3,2.7,1.6],[6.3,2.7,1.6],[-5.1,-3.9,1.6],[5.1,-3.9,1.6],[1.4,-3.57,1.42],[-2.7,-2.1,1.05]],
};
export class PlanetEcology{
  constructor(game,group,scene,textures){
    this.game=game;this.group=group;this.catalog=new Map();this.batches=new Map();this.records=[];this.discs=[];this.visibility=new Map();
    this.transform=new T.Object3D();this.matrix=new T.Matrix4();this.sites=new Map();this.court=[];this.emissions=new Map();
    this.grain=textures['masonry-grain'].clone();this.grain.repeat.set(1,1);this.grain.needsUpdate=true;
    this.micro=textures['weathered-normal'].clone();this.micro.repeat.set(1,1);this.micro.needsUpdate=true;
    scene.updateMatrixWorld(true);
    for(const model of scene.children){
      const match=/^(.+)_L([0-3])$/.exec(model.name);if(!match)continue;
      const parts=[];model.traverse(m=>{if(m.isMesh){m.material.side=T.DoubleSide;
        if(!m.material.emissive.getHex()){m.material.map=this.grain;m.material.normalMap=this.micro;m.material.normalScale.setScalar(.18);m.material.needsUpdate=true;}
        parts.push({geometry:m.geometry,material:m.material,matrix:m.matrixWorld.clone()});if(m.material.emissiveIntensity>0&&m.material.emissive.getHex())this.emissions.set(m.material,m.material.emissiveIntensity);}});
      this.catalog.set(model.name,parts);
    }
    if(!this.catalog.has('MotherTree_L0'))throw Error('ZEK_WORLD library missing MotherTree');
    this.populate();
    this.understory=createUnderstory(group,game.terrain,seeded);
    const terrain=game.terrain,prior=terrain.isObstacleAt;
    this.nativeObstacle=prior;terrain.planetObstacles=this.discs;
    // Only permanent walls and occupied houses receive proxies. All visual projections pass through.
    this.obstacle=function(x,z,r=.65,motion){return prior.call(this,x,z,r,motion)||ecology.discs.some(d=>!d.site.suppressed&&Math.abs(x-d.x)<d.r+r&&Math.hypot(x-d.x,z-d.z)<d.r+r);};
    const ecology=this;terrain.isObstacleAt=this.obstacle;
  }
  add(type,x,z,s=1,yaw=0,opts={}){
    const t=this.game.terrain;
    const record={type,x,z,s,yaw,y:t.heightAt(clamp(x,-90,90),clamp(z,-90,90)),...opts};
    this.records.push(record);return record;
  }
  populate(){
    const t=this.game.terrain,rand=seeded(t.seed+619);
    for(const [label,type,xx,zz,s] of LANDMARKS){
      const {x,z}=houseParts[type]?choosePlot(t,xx,zz,type==='Stronghold'?8.4:7.5):{x:xx,z:zz};
      const site=this.add(type,x,z,s,0,{hero:true,label});this.sites.set(type,site);
      for(const [dx,dz,r] of houseParts[type]??[])this.discs.push({x:x+dx*s,z:z+dz*s,r:r*s,site});
      if(type==='Stronghold'){
        for(const side of [-1,1]){
          for(let j=0;j<6;j++)this.discs.push({x:x+side*(6.2-j*.15)*s,z:z+(2.2-j*.98)*s,r:.62*s,site});
          for(let j=0;j<4;j++)this.discs.push({x:x+side*(3.0+j*.73)*s,z:z+2.71*s,r:.53*s,site});
        }
        for(let j=-5;j<=5;j++)this.discs.push({x:x+j*s,z:z-3.98*s,r:.63*s,site});
      }
    }
    for(const tree of t.harvestableTrees){
      const {x,z}=tree.position,[a,b,mix]=regionMix(x,z);const region=REGIONS[rand()<mix?b:a];
      const size=tree.userData.heightScale??1;
      this.add(region.tree,x,z,size*(.84+.27*rand()),tree.rotation.y,{tree,foliage:true});
    }
    // Legacy tree batches are display proxies. The original anchors keep their timber,
    // interaction, fall animation, collision, and network IDs.
    for(const mesh of Object.values(t.treeInstanceMeshes??{})){this.visibility.set(mesh,mesh.visible);mesh.visible=false;}
    const inSite=(x,z)=>[...this.sites.values()].some(p=>Math.hypot(x-p.x,z-p.z)<9);
    for(let i=0;i<640;i++){
      const x=rand()*170-85,z=rand()*168-84,[a,b,mix]=regionMix(x,z),region=REGIONS[rand()<mix?b:a];
      if(roadDistance(x,z,t)<2.4||Math.abs(z)<12||inSite(x,z)||t.localTerritories.some(p=>Math.hypot(p.x-x,p.z-z)<12))continue;
      const water=t.isWaterAt(x,z,.2);
      if(water)continue;
      this.add(region.plant,x,z,.32+rand()*.71,rand()*6.28,{small:true});
    }
    for(let i=0;i<86;i++){
      const x=54+rand()*32,z=t.riverCenterAt(x)+(rand()-.5)*6;
      if(t.isWaterAt(x,z,.12))this.add('TidalLily',x,z,.43+rand()*.55,rand()*6.28,{y:t.water.position.y+.034,small:true});
    }
    // Reuse the original settlement footprints, including their native protected areas.
    for(const [i,center] of t.localTerritories.entries()){
      const region=REGIONS[Math.max(0,Math.min(4,Math.round((center.x+72)/36)))];
      const houses=(t.localSettlementFallbacks?.[i]??[]).filter(o=>o.isGroup&&o.children.length===3&&o.children[0].isMesh);
      for(const [j,h] of houses.entries()){
        const {x,z}=h.position;
        this.add(region.house,x,z,.84,h.rotation.y,{host:h,settlement:true});
        this.visibility.set(h,h.visible);
        // Preserve the group so that the existing Arctic HQ swap still controls the footprint.
        for(const c of h.children){this.visibility.set(c,c.visible);c.visible=false;}
        if(j===0)this.add('Bunting',(x+center.x)/2,(z+center.z)/2,.52,0,{host:h});
      }
    }
    for(const [i,r] of REGIONS.entries()){
      const z=i%2?85:-85,side=Math.sign(z);
      for(const [dx,dz,yaw,scale] of [[-10,1,.63,1.02],[-5,3,.21,.88],[3,4,-.24,1.05],[10,1,-.60,.91]]){
        this.add(r.house,r.x+dx,z+side*dz,scale,side<0?yaw:Math.PI-yaw,{hero:true});
      }
      this.add('Bunting',r.x-1,z+side*.7,.69,0,{hero:true});
      this.add('TideGauge',r.x+7,z+side*3,.42,.3,{hero:true});
      // Prairie and shore gradients continue beyond the walkable rim into the horizon.
      for(let j=0;j<16;j++){
        const x=r.x-15+rand()*30,zz=(j%2?1:-1)*(89+rand()*8);
        this.add(r.tree,x,zz,.93+rand()*1.17,rand()*6.28,{foliage:true});
      }
    }
    // Grow along the rim opposite each original settlement. Stagger
    // houses around the central landmarks and leave player plots alone.
    this.districts=[];
    this.borderMarkers=[];
    const emblems=['Bunting','SolarDial','RelayMast','IceFans','TideGauge'];
    // Two possible emblems per crossing. Claim changes only swap scenery.
    for(let i=0;i<REGIONS.length-1;i++){
      const x=(REGIONS[i].x+REGIONS[i+1].x)/2;
      const z=[-39,-32,39,33].find(z=>!t.isWaterAt(x,z,.5)&&!inSite(x,z));
      if(z===undefined)continue;
      for(const index of [i,i+1]){
        this.borderMarkers.push(this.add(emblems[index],x,z,index===0?.78:.48,.25,{
          left:REGIONS[i].id,biome:REGIONS[index].id,small:true,
        }));
      }
    }
    for(const [index,r] of REGIONS.entries()){
      const side=index%2 ? -1 : 1;
      const marker=emblems[index];
      for(let i=0;i<6;i++){
        const district=i+1;
        const x=r.x+(index===0?-13+5*i:[-14,14,-10,10,-6,6][i]),z=side*(85+(i%3===1?3:0));
        const props={biome:r.id,district};
        this.districts.push(this.add(r.house,x,z,.89,(side>0?Math.PI:0)+.28*Math.sin(i),{...props,hero:true}));
        const trailZ=i*22-55,trailX=r.x+2.2*Math.sin(trailZ*.073)+3;
        if(t.isWaterAt(trailX,trailZ,.5)||inSite(trailX,trailZ))continue;
        this.districts.push(this.add(marker,trailX,trailZ,index===0?.48:.23,.25,{...props,small:true}));
        for(let j=0;j<7;j++){
          const x=trailX+1.4*Math.cos(j*2.4);
          const z=index===4?t.riverCenterAt(x)+2*Math.sin(j*2.4):trailZ+2*Math.sin(j*2.4);
          const water=t.isWaterAt(x,z,.2);
          if(Boolean(water)!==(index===4))continue;
          this.districts.push(this.add(r.plant,x,z,.45+.04*j,j,{...props,small:true,cover:j*14,
            ...(water?{y:t.water.position.y+.034}:{})}));
        }
      }
    }
    this.forestPlots=this.districts.filter(p=>p.biome==='forest');
    // Built environments beyond the construction limit frame the routes from the river.
    this.add('SignalLab',-9,-83.9,1.05,.31,{hero:true});
    this.add('SignalLab',9,-86.4,.91,-.24,{hero:true});
    this.add('StoneGallery',30,83.9,1.15,.31,{hero:true});
    for(let x=-82;x<=84;x+=8){
      const z=t.riverCenterAt(x)+20+2.3*Math.sin(x*.088);
      if(!t.isWaterAt(x,z,.1)&&!inSite(x,z))this.add('TrailMarker',x,z,.55,-.27,{small:true});
    }
    const weirX=80,weirZ=t.riverCenterAt(weirX);
    this.add('FloodSpillway',weirX,weirZ,1.02,Math.PI*.52,{hero:true,y:t.water.position.y-.08});
    this.refreshSuppression();
  }
  refreshSuppression(){
    const buildings=this.game.buildings?.records??[];
    const regions=this.game.civilizations,active=this.game.bossManager?.active;
    const density={forest:regions?.forest.canopy,desert:regions?.desert.water,
      highlands:regions?.highlands.coverage,arctic:regions?.arctic.heat,wetlands:regions?.wetlands.fish};
    const passes=Object.values(this.game.diplomacy?.passes??{});
    for(const p of this.borderMarkers){
      const pass=passes.find(pass=>pass.neighbors[0]===p.left);
      p.suppressed=pass?.owner!==p.biome || !!active || buildings.some(b=>{
        const q=b.position??b;return Math.abs(q.x-p.x)<4 && Math.abs(q.z-p.z)<4;
      });
    }
    for(const p of this.districts){
      const city=regions?.[p.biome];
      p.suppressed=!city || p.district>city.territory || p.cover>density[p.biome] ||
        (!p.hero && (active || buildings.some(b=>{
          const q=b.position??b;return Math.abs(q.x-p.x)<3 && Math.abs(q.z-p.z)<3;
        })));
    }
    for(const p of this.sites.values())if(houseParts[p.type])p.suppressed=buildings.some(b=>{
      const q=b.position??b;return Math.hypot(q.x-p.x,q.z-p.z)<10;
    });
  }
  setCourt(manager){
    const id=manager?.active?manager.encounterId:null;
    if(id===this.encounter)return;
    this.encounter=id;this.records=this.records.filter(p=>!p.court);this.court=[];
    if(!id)return;
    const m=manager.config.missionId,recipe=COURTS[m];if(!recipe)return;
    const {x,z}=manager.center,simulation=m==='advanced-research';
    const decorate=(type,dx,dz,s,h,yaw=0)=>{
      const item=this.add(type,x+dx,z+dz,s,yaw,{y:this.game.terrain.heightAt(x+dx,z+dz)+h,court:true,hero:true,simulation,hover:h>5});
      this.court.push(item);
    };
    decorate(recipe[0],0,-26,simulation?1.7:.95,simulation?4:0);
    decorate(recipe[2],-18,-18,.65,simulation?8:0,.32);
    for(const sign of [-1,1]){
      decorate(recipe[1],sign*17,-10,.95,simulation?6:0);
      decorate(recipe[1],sign*19,11,.75,simulation?9:0);
    }
    if(simulation){
      for(const [j,r] of REGIONS.entries()){const a=-.90+j*.46;decorate(r.plant,Math.sin(a)*25,-Math.cos(a)*24,1.8,8+j%2*2,a);}
      for(let j=0;j<8;j++){const a=2.399*j;decorate('SimFragment',23*Math.cos(a),23*Math.sin(a),.7+j%3*.21,5+(j%4)*2,a);}
    }
  }
  bucket(type,lod,capacity){
    const key=type+'_L'+lod;let batch=this.batches.get(key);
    if(batch)return batch;
    const parts=this.catalog.get(key);if(!parts)return null;
    const meshes=parts.map(part=>{
      const mesh=new T.InstancedMesh(part.geometry,part.material,capacity);
      mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);mesh.count=0;mesh.name=key;mesh.frustumCulled=false;mesh.receiveShadow=true;mesh.castShadow=lod===0&&!['TidalLily','ChoirFlower','TrailMarker'].includes(type);this.group.add(mesh);return mesh;
    });
    batch={parts,meshes,count:0};this.batches.set(key,batch);return batch;
  }
  updateLods(camera){
    const player=this.game.player.group.position,target=this.introFocus??player;
    const dx=target.x-camera.x,dz=target.z-camera.z,segment=dx*dx+dz*dz;
    this.understory.update(player);
    const populations=new Map();for(const p of this.records)populations.set(p.type,(populations.get(p.type)??0)+1);
    for(const b of this.batches.values())b.count=0;
    this.moving??=[];this.moving.length=0;
    const cam=this.game.camera;cam.updateMatrixWorld();
    this.frustum??=new T.Frustum();this.clipMatrix??=new T.Matrix4();this.sphere??=new T.Sphere();
    this.frustum.setFromProjectionMatrix(this.clipMatrix.multiplyMatrices(cam.projectionMatrix,cam.matrixWorldInverse),cam.coordinateSystem);
    for(const p of this.records){
      if(p.suppressed||(p.host&&!p.host.visible)||p.tree&&(!p.tree.visible||p.tree.userData.highDetailAttached))continue;
      const distance=Math.hypot(camera.x-p.x,camera.z-p.z,camera.y-p.y);
      if(distance>(p.small?38:p.hero?205:112))continue;
      this.sphere.center.set(p.x,p.y+2*p.s,p.z);this.sphere.radius=(p.hero?15:6)*p.s+5;
      if(!this.frustum.intersectsSphere(this.sphere))continue;
      const foot=Math.hypot(p.x-player.x,p.z-player.z);
      if(p.court&&!p.simulation&&foot<4*p.s)continue;
      const rel=segment?clamp(((p.x-camera.x)*dx+(p.z-camera.z)*dz)/segment,0,1):0;
      // Same line-of-sight rule as the native canopy fade, for the shared instance batch.
      if(p.foliage&&this.game.mode!=='command'){
        const offset=Math.hypot(camera.x+rel*dx-p.x,camera.z+rel*dz-p.z);
        if(this.introFocus ? offset<3*p.s+1.8 : distance<19&&offset<1.5*p.s&&camera.y+rel*(player.y+1.3-camera.y)<p.y+5*p.s)continue;
      }
      const lod=distance<(p.hero?32:12)?0:distance<(p.hero?64:27)?1:distance<(p.hero?110:52)?2:3;
      const b=this.bucket(p.type,lod,(populations.get(p.type)??1)+32);if(!b)continue;
      const index=b.count++;
      if(p.hover||p.foliage&&lod<2)this.moving.push({p,b,index});
      this.place(p,b,index,this.time??0,this.wind??0);
    }
    for(const b of this.batches.values())for(const mesh of b.meshes){mesh.count=b.count;mesh.visible=b.count>0;if(b.count)mesh.instanceMatrix.needsUpdate=true;}
  }
  place(p,b,index,time,wind){
    const o=this.transform;
    o.scale.setScalar(p.s);o.position.set(p.x,p.y,p.z);o.rotation.set(0,p.yaw,0);
    if(p.tree){o.rotation.copy(p.tree.rotation);o.position.copy(p.tree.position);}
    if(p.hover&&wind){
      o.position.y+=.32*Math.sin(time*.93+p.x);
      o.rotation.y+=.24*Math.sin(time*.44+p.z);
    }
    if(p.foliage&&wind){
      const phase=time*2.25-p.x*.69-p.z*.31;
      o.rotation.z-=wind*.036*(.55+Math.sin(phase));
      o.rotation.x+=wind*.013*Math.cos(phase*.6);
    }
    o.updateMatrix();
    for(let i=0;i<b.meshes.length;i++){
      this.matrix.multiplyMatrices(o.matrix,b.parts[i].matrix);
      b.meshes[i].setMatrixAt(index,this.matrix);
    }
  }
  animate(player,time,wind){
    if(!this.moving||!wind&&!this.wind)return;
    this.time=time;this.wind=wind;
    this.understory.animate(player,time,wind);
    for(const {p,b,index} of this.moving){
      this.place(p,b,index,time,wind);
      if(b.frame===time)continue;
      for(const mesh of b.meshes)mesh.instanceMatrix.needsUpdate=true;
      b.frame=time;
    }
  }
  dispose(){
    if(this.game.terrain.isObstacleAt===this.obstacle)this.game.terrain.isObstacleAt=this.nativeObstacle;
    if(this.game.terrain.planetObstacles===this.discs)delete this.game.terrain.planetObstacles;
    for(const [o,visible] of this.visibility)o.visible=visible;
    for(const b of this.batches.values())for(const m of b.meshes)m.dispose();
    this.understory.dispose();
    this.micro.dispose();this.grain.dispose();
  }
}
