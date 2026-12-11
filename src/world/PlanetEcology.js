import * as T from '../../assets/vendor/three.module.min.js';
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
    this.materials = new Map();
    this.grain=textures['regolith-grain'].clone();this.grain.repeat.set(1,1);this.grain.needsUpdate=true;
    this.micro=textures['regolith-normal'].clone();this.micro.repeat.set(1,1);this.micro.needsUpdate=true;
    scene.updateMatrixWorld(true);
    for(const model of scene.children){
      const match=/^(.+)_L([0-3])$/.exec(model.name);if(!match)continue;
      const parts=[];
      model.traverse(mesh => {
        if (!mesh.isMesh) return;
        let material = this.materials.get(mesh.material);
        if (!material) {
          material = mesh.material.clone();
          material.side = T.DoubleSide;
          if (!material.emissive.getHex()) {
            material.map = this.grain;
            material.normalMap = this.micro;
            material.normalScale.setScalar(material.metalness > .4 ? .12 : .36);
          } else {
            this.emissions.set(material, material.emissiveIntensity);
          }
          this.materials.set(mesh.material, material);
        }
        parts.push({geometry:mesh.geometry, material, matrix:mesh.matrixWorld.clone()});
      });
      this.catalog.set(model.name,parts);
    }
    if(!this.catalog.has('MotherTree_L0'))throw Error('ZEK_WORLD library missing MotherTree');
    this.surfaceAssignments = [];
    // Keep native targeting, resource markers and depletion animations attached
    // to their original meshes. Only the visible ore and collectible surfaces change.
    this.propMaterials = new Map();
    this.fieldCase = textures['field-case'];
    this.fieldCase.colorSpace = T.SRGBColorSpace;
    this.fieldCase.anisotropy = 4;
    const terrain = game.terrain;
    for (const anchor of [...terrain.mineableRocks, ...terrain.resourceNodes]) this.finishProp(anchor);
    this.finishedDrops = 0;
    this.populate();
    const prior=terrain.isObstacleAt;
    this.nativeObstacle=prior;terrain.planetObstacles=this.discs;
    // Only permanent walls and occupied houses receive proxies. All visual projections pass through.
    this.obstacle=function(x,z,r=.65,motion){return prior.call(this,x,z,r,motion)||ecology.discs.some(d=>!d.site.suppressed&&Math.abs(x-d.x)<d.r+r&&Math.hypot(x-d.x,z-d.z)<d.r+r);};
    const ecology=this;terrain.isObstacleAt=this.obstacle;
  }
  finishProp(anchor){
    anchor.traverse(mesh => {
      if (!mesh.isMesh || Array.isArray(mesh.material)) return;
      const original = mesh.material;
      const ring = mesh.name === 'resourceMarker' || mesh.name === 'powerUpRing' ||
        (anchor.userData.ammoLabel && mesh.geometry.type === 'TorusGeometry');
      if (!ring && !original.isMeshStandardMaterial) return;
      let finish = this.propMaterials.get(original);
      if (!finish) {
        finish = original.clone();
        if (ring) {
          finish.opacity = .29;
          finish.depthWrite = false;
        } else {
          if (mesh.geometry.attributes.uv) {
            finish.map = original.map || this.grain;
            finish.normalMap = original.normalMap || this.micro;
            finish.normalScale.setScalar(.42);
          }
          finish.roughness = anchor.userData.rockId ? .76 : .46;
          finish.emissiveIntensity *= .23;
          if (anchor.userData.ammoLabel) {
            finish.emissiveIntensity *= .30;
            if (mesh.geometry.type === 'BoxGeometry' && mesh.geometry.parameters.height > .3) {
              finish.map = this.fieldCase;
              finish.normalMap = null;
              finish.roughness = .62;
              finish.metalness = .28;
              finish.color.setHex(0xffffff);
            }
          }
        }
        this.propMaterials.set(original, finish);
      }
      this.surfaceAssignments.push([mesh, original, finish]);
      mesh.material = finish;
    });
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
    // Ammunition can stream in after the terrain and common resource nodes.
    const drops = this.game.terrain.powerUpNodes ?? [];
    while (this.finishedDrops < drops.length) this.finishProp(drops[this.finishedDrops++]);
    const buildings=this.game.buildings?.records??[];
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
  /**
   * Create the instance batches (type x LOD) that the current records can use but no camera
   * has asked for yet. Batches are otherwise made on first use, and the command camera's
   * height selects LOD levels the field camera never does, so their programs would compile
   * on the first command-mode frame. Empty batches stay hidden (count 0) and are tagged for
   * CommandViewWarmup. Returns how many were created.
   */
  prepareBatches(){
    const populations=new Map();for(const p of this.records)populations.set(p.type,(populations.get(p.type)??0)+1);
    let created=0;
    for(const [type,count] of populations)for(let lod=0;lod<4;lod++){
      if(this.batches.has(type+'_L'+lod))continue;
      const b=this.bucket(type,lod,count+32);if(!b)continue;created++;
      for(const mesh of b.meshes){mesh.visible=false;mesh.userData.warmWhenHidden=true;}
    }
    return created;
  }
  updateLods(camera){
    const player=this.game.player.group.position,dx=player.x-camera.x,dz=player.z-camera.z,segment=dx*dx+dz*dz;
    const populations=new Map();for(const p of this.records)populations.set(p.type,(populations.get(p.type)??0)+1);
    for(const b of this.batches.values())b.count=0;
    const t=performance.now()*.001;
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
      if(p.foliage&&this.game.mode!=='command'&&distance<19&&Math.hypot(camera.x+rel*dx-p.x,camera.z+rel*dz-p.z)<1.5*p.s&&camera.y+rel*(player.y+1.3-camera.y)<p.y+5*p.s)continue;
      const lod=distance<(p.hero?32:12)?0:distance<(p.hero?64:27)?1:distance<(p.hero?110:52)?2:3;
      const b=this.bucket(p.type,lod,(populations.get(p.type)??1)+32);if(!b)continue;
      const o=this.transform;o.scale.setScalar(p.s);o.position.set(p.x,p.y+(p.hover?.24*Math.sin(t*.75+p.x):0),p.z);o.rotation.set(0,p.yaw,0);
      if(p.tree){o.rotation.copy(p.tree.rotation);o.position.copy(p.tree.position);}
      if(p.foliage&&lod<2)o.rotation.z+=.022*Math.sin(t*1.51+p.z);
      o.updateMatrix();
      b.meshes.forEach((mesh,i)=>{this.matrix.multiplyMatrices(o.matrix,b.parts[i].matrix);mesh.setMatrixAt(b.count,this.matrix);});b.count++;
    }
    for(const b of this.batches.values())for(const mesh of b.meshes){mesh.count=b.count;mesh.visible=b.count>0;if(b.count)mesh.instanceMatrix.needsUpdate=true;}
  }
  dispose(){
    if(this.game.terrain.isObstacleAt===this.obstacle)this.game.terrain.isObstacleAt=this.nativeObstacle;
    if(this.game.terrain.planetObstacles===this.discs)delete this.game.terrain.planetObstacles;
    for(const [o,visible] of this.visibility)o.visible=visible;
    for(const b of this.batches.values())for(const m of b.meshes)m.dispose();
    for (const [mesh,original,finish] of this.surfaceAssignments) {
      if(mesh.material === finish) mesh.material = original;
    }
    for (const material of this.propMaterials.values()) material.dispose();
    for (const material of this.materials.values()) material.dispose();
    this.micro.dispose();this.grain.dispose();
  }
}
