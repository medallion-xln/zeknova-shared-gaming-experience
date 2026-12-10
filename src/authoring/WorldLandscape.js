import * as T from '../../assets/vendor/three.module.min.js';
import { getThreeAssetService } from '../../packages/assets/src/threeAssetService.js';
import { loadSurfaces, PlanetSurfaces } from '../world/PlanetSurfaces.js';
import { GAMEPLAY_STATES } from '../game/GameplayStates.js';
import { REGIONS, COURTS } from '../world/PlanetLayout.js';
import { createInteriorCollision } from '../game/InteriorCollision.js';
import { decodeTerrain3DHeightmap } from './Terrain3DHeightmap.js';
import { worldKitSolids } from './WorldKitCollision.js';

const clamp=T.MathUtils.clamp, mix=T.MathUtils.lerp;
function smooth(a,b,x){const v=clamp((x-a)/(b-a),0,1);return v*v*(3-2*v);}
function riverAt(points,x){
  const i=points.findIndex(p=>p[0]>=x);
  if(i<=0)return i===0?points[0]:points.at(-1);
  const a=points[i-1],b=points[i],f=smooth(a[0],b[0],x);
  return [x,mix(a[1],b[1],f),mix(a[2],b[2],f)];
}
function baseHeight(l,x,z,water){
  const channel=riverAt(l.river,x);
  let h=water+4+.65*Math.sin(x*.095+z*.045)+.55*Math.cos(z*.17);
  for(const [cx,cz,rx,rz,amplitude] of l.ridges){
    const d=((x-cx)/rx)**2+((z-cz)/rz)**2;
    const shoulder=l.weather==='dust'?1-smooth(.18,1.18,d):l.weather==='embers'?Math.round(Math.exp(-1.7*d)*8)/8:Math.exp(-d*1.5);
    h+=amplitude*shoulder;
  }
  h=mix(water-1.9,h,smooth(.68,1.62,Math.abs(z-channel[1])/channel[2]));
  for(const [cx,cz,rx,rz] of l.lakes)h=mix(water-1.25,h,smooth(.68,1.25,Math.hypot((x-cx)/rx,(z-cz)/rz)));
  return h;
}
const terrainPlans=new WeakMap(),sitePlans=new WeakMap();
function plan(l,water){
  if(terrainPlans.has(l))return terrainPlans.get(l);
  const level=p=>clamp(baseHeight(l,...p,water),water+2.2,17);
  const pads=[...l.arenas,...l.plots].map(point=>({point,y:level(point),radius:8}));
  for(const point of sitePlans.get(l)??[])pads.push({point,y:level(point),radius:2.5});
  const paths=l.road.slice(1).map((b,i)=>[l.road[i],b,level(l.road[i]),level(b)]);
  for(const {point,y} of pads){
    const stop=l.road.reduce((a,b)=>Math.hypot(point[0]-a[0],point[1]-a[1])<Math.hypot(point[0]-b[0],point[1]-b[1])?a:b);
    paths.push([point,stop,y,level(stop)]);
  }
  const result={pads,paths};terrainPlans.set(l,result);return result;
}
export function landscapeSample(l,x,z,water){
  let h=baseHeight(l,x,z,water),road=Infinity,target=h;
  const {pads,paths}=plan(l,water);
  for(const [a,b,ha,hb] of paths){
    const dx=b[0]-a[0],dz=b[1]-a[1],frac=clamp(((x-a[0])*dx+(z-a[1])*dz)/(dx*dx+dz*dz||1),0,1);
    const d=Math.hypot(x-a[0]-frac*dx,z-a[1]-frac*dz);
    if(d<road){road=d;target=mix(ha,hb,frac);}
  }
  h=mix(target,h,smooth(1.9,5.8,road));
  for(const {point:[cx,cz],y,radius} of pads){
    const d=Math.hypot(x-cx,z-cz);
    if(d<radius+6)h=mix(y,h,smooth(radius,radius+6,d));
  }
  return {h:clamp(h,water-2.5,21.7),road};
}
export function landscapeRefinementWeight(sample, x, z, water, halfSize = 90) {
  return smooth(water + .8, water + 2.8, sample.h)
    * smooth(4.4, 11, sample.road)
    * smooth(0, 8, halfSize - Math.max(Math.abs(x), Math.abs(z)));
}
// Bake the kit's small material islands into vertex colours once per prefab.
// Studio instances share geometry, while each retains a selectable transform.
function bake(model){
  model.updateMatrixWorld(true);
  const coords=[],normals=[],colors=[],uv=[],v=new T.Vector3(),n=new T.Vector3(),nm=new T.Matrix3(),c=new T.Color();
  model.traverse(o=>{
    if(!o.isMesh)return;
    const g=o.geometry,idx=g.index,p=g.attributes.position,no=g.attributes.normal,vc=g.attributes.color;
    nm.getNormalMatrix(o.matrixWorld);
    for(let j=0;j<(idx?.count??p.count);j++){
      const i=idx?idx.getX(j):j;
      v.fromBufferAttribute(p,i).applyMatrix4(o.matrixWorld);coords.push(v.x,v.y,v.z);
      if(no)n.fromBufferAttribute(no,i).applyMatrix3(nm).normalize();else n.set(0,1,0);
      normals.push(n.x,n.y,n.z);c.copy(o.material.color??new T.Color(0xffffff));if(vc)c.multiply(new T.Color().fromBufferAttribute(vc,i));
      if(o.material.emissive)c.add(o.material.emissive);
      colors.push(c.r,c.g,c.b);
      const texcoord=g.attributes.uv;
      uv.push(texcoord?.getX(i) ?? v.x, texcoord?.getY(i) ?? v.z);
    }
  });
  const geom=new T.BufferGeometry();
  for(const [key,data] of [['position',coords],['normal',normals],['color',colors]])geom.setAttribute(key,new T.Float32BufferAttribute(data,3));
  geom.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  geom.computeBoundingSphere();return geom;
}
export function prepareLandscapeSampling(project) {
  const land = project.metadata.game.landscape;
  const sites = project.worlds.main.entities.filter(entity =>
    entity.components.zeknova.kind === 'resource' || ['settlement','exchange','landmark'].includes(entity.id));
  sitePlans.set(land, sites.map(entity => {
    const [x, , z] = entity.components.transform.position;
    return [x, z];
  }));
  terrainPlans.delete(land);
}
export async function installLandscape(game,project){
  const land=project.metadata.game.landscape,t=game.terrain,water=t.water.position.y;
  prepareLandscapeSampling(project);
  const [lease,textures]=await Promise.all([getThreeAssetService().service.acquire('assets/models/environment/zek-world/planet-kit.glb',{type:'gltf',owner:'world-library'}),loadSurfaces()]);
  const catalog=new Map(),material=new T.MeshStandardMaterial({vertexColors:true,roughness:.83,side:T.DoubleSide});
  for(const e of project.worlds.main.entities){
    const z=e.components.zeknova;
    if(z.kind!=='prop'||!z.type.startsWith('kit:')||catalog.has(z.type))continue;
    const model=lease.value.scene.getObjectByName(z.type.slice(4)+'_L1');if(!model)throw Error('Missing landscape prefab '+z.type);
    catalog.set(z.type,bake(model));
  }
  // The canonical decoration streamer owns a different layout and collision
  // map. Retire those decorations when the selected project supplies its own.
  game.aoEnvironmentLoadToken=(game.aoEnvironmentLoadToken??0)+1;
  game.aoEnvironment?.dispose();game.aoEnvironment=null;
  t.worldVillageObstacles=[];t.worldEnvironmentObstacles=[];
  const fallback=(t.localSettlementFallbacks??[]).flat();
  const actors=[...new Set([...t.harvestableTrees,...t.mineableRocks,...t.resourceNodes,...game.buildings.group.children,...fallback])];
  const offsets=actors.map(o=>o.position.y-t.heightAt(o.position.x,o.position.z));
  const size = t.heightGridSize, heightmap = project.metadata.game.terrain3d;
  const refinedHeight = heightmap ? decodeTerrain3DHeightmap(heightmap) : (_x, _z, height) => height;
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
    const x = i * t.heightGridStep - t.worldSize / 2, z = j * t.heightGridStep - t.worldSize / 2;
    const base = landscapeSample(land, x, z, water);
    const weight = heightmap ? landscapeRefinementWeight(base, x, z, water, t.worldSize / 2) : 0;
    t.heightGrid[j * size + i] = mix(base.h, refinedHeight(x, z, base.h), weight);
  }
  t.navigationRevision = (t.navigationRevision ?? 0) + 1;
  t.riverCenterAt=x=>riverAt(land.river,x)[1];
  const horizon=new T.Group();game.scene.add(horizon);
  const surfaces=new PlanetSurfaces(game,horizon,textures);
  const surfaceGrain = textures['regolith-grain'].clone();
  const surfaceNormal = textures['regolith-normal'].clone();
  for (const texture of [surfaceGrain, surfaceNormal]) {
    texture.repeat.setScalar(1);
    texture.needsUpdate = true;
  }
  material.map = surfaceGrain;
  material.normalMap = surfaceNormal;
  material.normalScale.setScalar(.28);
  const daylight=({pollen:.41,dust:.36,embers:.31,motes:.37,aurora:.20})[land.weather];
  surfaces.update({x:0,z:0},daylight,.18,0);
  surfaces.skies[0].material.color.set(land.sky).lerp(new T.Color('#ffffff'),.69);
  const g=t.mesh.geometry,p=g.attributes.position,col=g.attributes.color,c=new T.Color(),road=new T.Color(land.roadColor);
  const palette=REGIONS.map(r=>r.ground.map(v=>new T.Color(v)));
  for(let i=0;i<p.count;i++){
    const x=p.getX(i),z=p.getZ(i),h=t.heightAt(x,z),s=landscapeSample(land,x,z,water);
    p.setY(i,h);
    const shore=riverAt(land.river,x)[1];
    const edgeX=x+3.2*Math.sin((z-shore)*.065)+2.6*Math.sin(z*.12+land.road[0][1]*.1);
    const nearest=land.regions.map(([cx,cz],k)=>({k,d:Math.abs(edgeX-cx)+Math.abs(z-cz)*.065})).sort((a,b)=>a.d-b.d);
    const [a,b]=nearest,grain=(1+Math.sin(x*.25+z*.14)*Math.cos(z*.37))/2;
    c.copy(palette[a.k][0]).lerp(palette[a.k][1],.25+.55*grain).lerp(palette[b.k][0],.48*(1-smooth(0,18,b.d-a.d))).lerp(road,.85*(1-smooth(1.2,2.6,s.road)));
    col.setXYZ(i,c.r,c.g,c.b);
  }
  p.needsUpdate=col.needsUpdate=true;g.computeVertexNormals();g.computeBoundingBox();g.computeBoundingSphere();
  // Keep harvest collisions and the visible tree on the same dry bank. Reserve
  // a clear fighting floor and a building pad before rebuilding native indexes.
  const reserve=[...land.arenas.map(p=>[...p,9]),...land.plots.map(p=>[...p,5])];
  for(const e of project.worlds.main.entities.filter(e=>['settlement','landmark'].includes(e.id))){const [x,,z]=e.components.transform.position;reserve.push([x,z,6]);}
  const forbidden=(x,z)=>t.isWaterAt(x,z,.25)||reserve.some(([cx,cz,r])=>Math.hypot(cx-x,cz-z)<r);
  actors.forEach((o,i)=>{
    if((o.userData.rockId||o.userData.treeId)&&forbidden(o.position.x,o.position.z)){
      for(let k=1;k<=100;k++){
        const r=2.2*Math.sqrt(k),a=k*2.39996+i,x=o.position.x+r*Math.cos(a),z=o.position.z+r*Math.sin(a);
        if(Math.abs(x)<86&&Math.abs(z)<86&&!forbidden(x,z)){o.position.x=x;o.position.z=z;break;}
      }
    }
    o.position.y=t.heightAt(o.position.x,o.position.z)+offsets[i];if(o.userData.treeId)t.updateTreeInstance?.(o);if(o.userData.resource)o.userData.baseY=o.position.y;});
  const forests=[];
  for(const r of REGIONS){
    const type=r.tree,geometry=catalog.get('kit:'+type)??bake(lease.value.scene.getObjectByName(type+'_L2'));
    catalog.set('kit:'+type,geometry);
    const trees=t.harvestableTrees.filter(o=>REGIONS[clamp(Math.floor((o.position.x+90)/36),0,4)].id===r.id);
    if(!trees.length)continue;
    const batch=new T.InstancedMesh(geometry,material,trees.length),dummy=new T.Object3D();
    const sync=()=>{trees.forEach((o,i)=>{dummy.position.copy(o.position);dummy.rotation.y=o.rotation.y;dummy.scale.setScalar(o.visible?(o.userData.heightScale??1)*.89:0);dummy.updateMatrix();batch.setMatrixAt(i,dummy.matrix);});batch.instanceMatrix.needsUpdate=true;batch.computeBoundingSphere();};
    sync();horizon.add(batch);forests.push({batch,sync,trees});
  }
  for(const mesh of Object.values(t.treeInstanceMeshes??{}))mesh.visible=false;
  const updateTree=t.updateTreeInstance;
  if(updateTree)t.updateTreeInstance=function(o,...args){const v=updateTree.call(this,o,...args);const group=forests.find(k=>k.trees.includes(o));group?.sync();return v;};
  for(const [i,npc] of (game.residentNPCs??[]).entries()){
    if(npc.userData.residentKind==='traveler')continue;
    const region=REGIONS.findIndex(r=>r.id===npc.userData.biome);
    const [x,z]=region>=0?land.regions[region]:land.plots[0];
    const village=project.worlds.main.entities.find(e=>e.id==='settlement').components.transform.position;
    const isVillage=region===clamp(Math.floor((village[0]+90)/36),0,4);
    const px=isVillage?village[0]:x+5,pz=isVillage?village[2]:z-8;
    const safe=t.findSafeSpawn(px+4*Math.cos(i),pz+4*Math.sin(i));
    npc.position.copy(safe);
    for(const k of ['home','roamCenter','target','shelterTarget'])npc.userData[k]?.copy?.(safe);
  }
  for(const b of game.buildings.records)b.y=t.heightAt(b.x,b.z);
  game.aoEnvironment?.setCampaignSurfaceActive?.(true);
  t.water.material.color.set(land.water);
  const nativeRockIndex=t.zkWasmRocksReady;t.zkWasmRocksReady=false;
  const sky=new T.Color(land.sky),mist=new T.Color(land.mist),clock=new T.Clock();
  const haze=new T.PointsMaterial({color:({pollen:'#ffdf81',dust:'#cba58c',embers:'#ffa16f',motes:'#a6dcea',aurora:'#83ffdb'})[land.weather],size:.14,transparent:true,opacity:.74,depthWrite:false});
  const specks=new T.BufferGeometry(),xyz=[];
  for(let i=0;i<520;i++)xyz.push(83*Math.sin(17.3*i),4+11*Math.abs(Math.cos(i*7.1)),84*Math.sin(i*8.03));
  specks.setAttribute('position',new T.Float32BufferAttribute(xyz,3));const air=new T.Points(specks,haze);game.scene.add(air);
  const manager=game.bossManager,originalFind=manager?.findArena;
  const missionIds=Object.keys(COURTS);
  const originalStart=manager?.startEncounter,originalFinish=manager?.finish,originalCleanup=manager?.cleanup;
  let rehearsing=false;
  function approach(config){
    const point=land.arenas[missionIds.indexOf(config.missionId)];
    if(!point)return null;
    const [x,z]=point;
    for(const direction of [1,-1]){
      const fromZ=z+6*direction;
      if(!t.isWaterAt(x,fromZ,.5)&&!t.isObstacleAt(x,fromZ,.75))return new T.Vector3(x,t.walkHeightAt(x,fromZ),fromZ);
    }
    return t.findSafeSpawn(x,z);
  }
  if(manager)manager.startEncounter=function(options){const ok=originalStart.call(this,options);if(ok){const a=this.findArena(this.config);this.center.copy(a);this.boss?.position.copy(a);}return ok;};
  if(manager)manager.findArena=function(config){const pt=land.arenas[missionIds.indexOf(config.missionId)];return pt?new T.Vector3(pt[0],t.heightAt(...pt),pt[1]):originalFind.call(this,config);};
  if(manager){
    manager.finish=function(...args){
      if(!rehearsing)return originalFinish.apply(this,args);
      this.cleanup(true);
      game.ui.showToast('Rehearsal complete','Campaign progress and rewards are earned through missions.','success');
    };
    manager.cleanup=function(...args){rehearsing=false;return originalCleanup.apply(this,args);};
  }
  const originalRender=game.renderer.render,scene=game.scene,surveyCamera=game.camera.clone();
  const surveyEnabled=new URLSearchParams(location.search).get('survey')==='1';
  let survey=null;
  game.renderer.render=function(s,cam,...args){
    if(s===scene){if(scene.background?.isColor)scene.background.copy(sky);if(scene.fog)scene.fog.color.copy(mist);if(scene.fog?.isFogExp2)scene.fog.density=.0038;air.position.y=Math.sin(clock.getElapsedTime()*.32)*.65;
      if(survey&&cam===game.camera){surveyCamera.aspect=cam.aspect;surveyCamera.updateProjectionMatrix();cam=surveyCamera;}
    }
    return originalRender.call(this,s,cam,...args);
  };
  const entries=project.worlds.main.entities,position=id=>{const p=entries.find(e=>e.id===id).components.transform.position;return [p[0],p[2]];};
  const views={overview:[0,0],...Object.fromEntries(REGIONS.map((r,i)=>[r.id,land.regions[i]])),settlement:position(land.settlement),landmark:position(land.landmark),arena:land.arenas[7]};
  function view(key){
    survey=surveyEnabled&&views[key]?key:null;if(!survey)return;
    const [x,z]=views[key],h=t.heightAt(x,z),wide=key==='overview',close=['landmark','settlement','arena'].includes(key);
    const focus=new T.Vector3(x,h+2,z);
    if(key==='settlement'||key==='landmark'){const node=game.scene.getObjectByProperty('name',entries.find(e=>e.id===land[key]).name);if(node){const box=new T.Box3().setFromObject(node);box.getCenter(focus);}}
    if(wide){focus.set(0,3,-8);surveyCamera.position.set(13,127,119);}
    else{
      const length=close?22:29;
      let best=Infinity;
      for(const angle of [.65,-.65,1.55,-1.55,2.5,-2.5,0,Math.PI]){
        const dx=length*Math.sin(angle),dz=length*Math.cos(angle);
        let rise=close?9:12,score=Math.abs(angle)*.08;
        for(let j=1;j<=10;j++){const f=j/10,px=focus.x+f*dx,pz=focus.z+f*dz;rise=Math.max(rise,(t.heightAt(px,pz)+1.7-focus.y)/f);}
        for(const tree of t.harvestableTrees){const v=tree.position,f=clamp(((v.x-focus.x)*dx+(v.z-focus.z)*dz)/(length*length),0,1);if(f>.13&&v.y+5>focus.y+f*rise&&Math.hypot(v.x-focus.x-f*dx,v.z-focus.z-f*dz)<2.6)score+=5;}
        score+=rise*.5;
        if(score<best){best=score;surveyCamera.position.set(focus.x+dx,focus.y+rise,focus.z+dz);}
      }
    }
    surveyCamera.lookAt(focus);surveyCamera.updateMatrixWorld();
  }
  const discoveries=entries.filter(e=>['landmark','settlement','exchange','court-culture','court-stronghold','court-advanced-research'].includes(e.id));
  const discovered=new Set();
  const trail=land.trail;
  let trailStep=-1;
  function trace(){
    if(!trail)return;
    if(trailStep<0)trailStep=0;
    game.ui.showToast(trail.name,trail.steps[trailStep]?.hint??'The three instruments are aligned.','success');
  }
  const checkDiscovery=()=>{
    if(game.paused||manager?.active)return;
    const officer=game.player.group.position;
    const step=trail?.steps[trailStep];
    if(step){
      const e=entries.find(e=>e.id===step.entity),[x,,z]=e.components.transform.position;
      if(Math.hypot(officer.x-x,officer.z-z)<6){trailStep++;trace();}
    }
    for(const e of discoveries){if(discovered.has(e.id))continue;const [x,,z]=e.components.transform.position;if(Math.hypot(officer.x-x,officer.z-z)<8){discovered.add(e.id);game.ui?.showToast?.(project.name,e.name,'success');}}
  };
  const discoveryTimer=setInterval(checkDiscovery,1000);
  function visit(key){
    const p=views[key]??land.encounters?.find(e=>e.id===key)?.center;if(!p||key==='overview')return;
    const safe=t.findSafeSpawn(p[0],p[1]+4);
    game.player.group.position.copy(safe);game.player.setMoveTarget?.(null);
    game.alignExploreCameraToPlayer?.();game.updateHud?.(true);view('');
  }
  function rehearse(index){
    if(!manager||manager.active||!Number.isInteger(index)||!land.arenas[index])return false;
    const entry=GAMEPLAY_STATES[index];
    game.player.group.position.copy(approach(entry));game.player.setMoveTarget?.(null);view('');
    const ok=manager.startEncounter({missionId:entry.missionId,force:true});
    rehearsing=ok;
    game.alignExploreCameraToPlayer?.();game.updateHud?.(true);return ok;
  }
  const previousInterior=game.interiorCollision;
  let installedInterior;
  function collisions(bindings){
    const obstacles=[],solids=[];
    for(const {entity,object} of bindings.values()){
      if(!object?.visible||!entity.components.zeknova.type.startsWith('kit:'))continue;
      const type=entity.components.zeknova.type.slice(4);
      solids.push(...worldKitSolids(type,object));
      const radius=/House$|^Orphanage$|^ClimateVault$|^SignalLab$/.test(type)?1.6:/Mast$|Tree$|Palm$|Pine$/.test(type)?.45:0;
      if(radius)obstacles.push({x:object.position.x,z:object.position.z,radius:radius*object.scale.x});
    }
    t.worldEnvironmentObstacles=obstacles;
    if(solids.length){
      const collision=createInteriorCollision(solids);
      installedInterior={
        clipCamera:(from,to)=>Math.min(collision.clipCamera(from,to),previousInterior?.clipCamera(from,to)??1),
        clipOfficer:(from,to)=>Math.min(collision.clipOfficer(from,to),previousInterior?.clipOfficer(from,to)??1),
      };
      game.interiorCollision=installedInterior;
    } else if(game.interiorCollision===installedInterior)game.interiorCollision=previousInterior;
  }
  const result={land,views,surveyEnabled,view,visit,rehearse,approach,collisions,trace,get trailStep(){return trailStep;},guardians:GAMEPLAY_STATES,create(type){
      if(!catalog.has(type))return null;
      const object=new T.Mesh(catalog.get(type),material);object.userData.worldKit=true;return object;
    },
    dispose(){
      clearInterval(discoveryTimer);
      if(game.interiorCollision===installedInterior)game.interiorCollision=previousInterior;
      if(manager){
        manager.findArena=originalFind;manager.startEncounter=originalStart;
        manager.finish=originalFinish;manager.cleanup=originalCleanup;
      }
      t.updateTreeInstance=updateTree;t.zkWasmRocksReady=nativeRockIndex;
      for(const f of forests)f.batch.dispose();
      surfaces.dispose();horizon.removeFromParent();game.renderer.render=originalRender;
      for(const geo of catalog.values())geo.dispose();
      surfaceGrain.dispose();surfaceNormal.dispose();material.dispose();air.removeFromParent();specks.dispose();haze.dispose();lease.release();
    }};
  game.worldLandscape=result;
  return result;
}
