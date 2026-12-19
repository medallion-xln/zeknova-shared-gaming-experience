import * as T from '../../assets/vendor/three.module.min.js';
import { surveyCrystal } from './SurveyCrystals.js';
import { createContactShadows } from './ContactShadows.js';
import { installTerrainRayLighting } from './TerrainRayLighting.js';
import { REGIONS, regionMix, roadDistance } from './PlanetLayout.js';

export const KIT = 'assets/models/environment/zek-world/';
const clamp = T.MathUtils.clamp;
const palette = REGIONS.map(r=>r.ground.map(c=>new T.Color(c)));
const texNames = ['stone-grain','weathered-normal','tidal-normal','upper-atmosphere-day','upper-atmosphere-night','campaign-albedo','masonry-grain','watch-dock-mural'];

export async function loadSurfaces(){
  const loader=new T.TextureLoader();
  const textures=await Promise.allSettled(texNames.map(n=>loader.loadAsync(KIT+n+'.webp')));
  const failed=textures.find(r=>r.status==='rejected');
  if(failed){for(const r of textures)if(r.status==='fulfilled')r.value.dispose();throw failed.reason;}
  return Object.fromEntries(texNames.map((n,i)=>[n,textures[i].value]));
}

function dyeGround(geometry,terrain) {
  const p=geometry.attributes.position,normal=geometry.attributes.normal,colors=new Float32Array(p.count*3);
  const c=new T.Color(),d=new T.Color(),seed=terrain.seed%189/15;
  for(let i=0;i<p.count;i++){
    const x=p.getX(i),z=p.getZ(i),y=p.getY(i),[a,b,t]=regionMix(x,z);
    const fold=Math.sin(x*.18+Math.sin(z*.13)*1.8+seed)*.20+Math.sin(z*.34+x*.09)*.10;
    const vein=(.5+.5*Math.sin(y*2.4+z*.081+x*.14+fold*2))**4;
    const rock=clamp((1-normal.getY(i))*.98+vein*.18,0,.8);
    const shore=clamp(1-(y-terrain.water.position.y)/2.8,0,1);
    const path=clamp(1-roadDistance(x,z,terrain)/2.2,0,1);
    const dye=(c,pal)=>c.copy(pal[0]).lerp(pal[1],clamp(.32+fold+path*.53,0,1)).lerp(pal[2],clamp(rock+shore*.68,0,1));
    dye(c,palette[a]);dye(d,palette[b]);c.lerp(d,t).lerp(new T.Color('#d7e0dc'),.45).toArray(colors,i*3);
  }
  geometry.setAttribute('color',new T.BufferAttribute(colors,3));
}

// Terrain beyond the map folds up into three individual watersheds. The inner row
// samples the playable mesh, including corners, so the horizon joins the actual ground.
function horizon(terrain) {
  const n=540, depths=Array.from({length:53},(_,i)=>i*3.4),pos=[],colors=[],indices=[],uv=[];
  const temp=new T.Color(),second=new T.Color();
  for(let row=0;row<depths.length;row++){
    const d=depths[row];
    for(let j=0;j<n;j++){
      const a=j*2*Math.PI/n,s=Math.sin(a),c=Math.cos(a),edge=terrain.worldSize*.5/Math.max(Math.abs(c),Math.abs(s)),bx=c*edge,bz=s*edge;
      const x=c*(edge+d),z=s*(edge+d),[l,r,t]=regionMix(bx,bz);
      const ridge=Math.sin(1.8+14*a)+.48*Math.sin(31*a+.2)+.22*Math.sin(66*a+.8);
      const peak=(v,w)=>Math.exp(-((d-v)**2)/(2*w*w));
      const hill=(id)=>{
        if(id===1) return peak(38+9*sinA,10)*(12+11*Math.max(-.1,ridge)) + peak(98+12*ridge,19)*(28+9*ridge);
        if(id===3) return peak(38+10*sinA,13)*(16+8*ridge)+peak(94+18*ridge,15)*(44+16*ridge);
        if(id===2) return peak(50+13*sinA,16)*(25+14*ridge)+peak(108+14*ridge,22)*(47+18*ridge);
        if(id===0) return peak(41+10*sinA,17)*(14+7*ridge)+peak(101,22)*(30+13*ridge);
        return peak(42+10*sinA,12)*(8+4*ridge)+peak(106+13*ridge,25)*(23+9*ridge);
      };
      const sinA=Math.sin(a*9+.83);
      const drainage=Math.sin(a*38+Math.sin(d*.072+a*4)*1.8)+.5*Math.sin(a*83-d*.082)+.21*Math.sin(a*157+d*.09);
      const erosion=(drainage*1.95+1.4*Math.cos(d*.23+drainage))*Math.min(1,d/20);
      const h=erosion+terrain.heightAt(bx,bz)*(1-Math.min(1,d/18))+T.MathUtils.lerp(hill(l),hill(r),t)*Math.min(1,d/12)+3*Math.min(1,d/18);
      pos.push(x,h-.14,z);uv.push(x*.027+z*.014,h*.22+z*.009);
      temp.copy(palette[l][2]).lerp(palette[l][1],.27);second.copy(palette[r][2]).lerp(palette[r][1],.27);
      temp.lerp(second,t).multiplyScalar(.76+.10*Math.sin(h*1.45+drainage*.35)+.15*drainage+.25*clamp(h/55,0,1));
      temp.lerp(new T.Color('#d9e2de'),clamp((h-28+5*ridge)/15,0,1)*([2,3].includes(l)?.85:.22));
      colors.push(temp.r,temp.g,temp.b);
      if(row){const k=(row-1)*n+j,next=(row-1)*n+(j+1)%n;indices.push(k,next,next+n,k,next+n,k+n);}
    }
  }
  const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(pos,3));g.setAttribute('color',new T.Float32BufferAttribute(colors,3));g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));g.setIndex(indices);g.computeVertexNormals();
  const mesh=new T.Mesh(g,new T.MeshStandardMaterial({vertexColors:true,roughness:.96,flatShading:false,side:T.DoubleSide}));mesh.name='Continental shelf and horizon ranges';return mesh;
}

export class PlanetSurfaces {
  constructor(game,group,textures) {
    this.game=game;this.textures=textures;this.group=group;
    const t=game.terrain,ground=t.mesh,water=t.water;
    this.original={environment:game.scene.environment,envIntensity:game.scene.environmentIntensity,geo:ground.geometry,land:ground.material,water:water.material,waterGeometry:water.geometry,fog:game.scene.fog?.clone(),background:game.scene.background};
    this.lights=game.scene.children.filter(o=>o.isDirectionalLight||o.isHemisphereLight).map(o=>[o,o.color.clone(),o.intensity]);
    this.originalAtmosphere=game.updateBiomeAtmosphere;
    // The campaign ordinarily writes its biome colors every update. Own that visual
    // pass while installed so it cannot alternately overwrite the regional lighting.
    game.updateBiomeAtmosphere=()=>{};
    const g=ground.geometry.clone();dyeGround(g,t);ground.geometry=g;
    for(const n of texNames.slice(0,3)) {const tex=textures[n];tex.wrapS=tex.wrapT=T.RepeatWrapping;tex.repeat.set(n==='tidal-normal'?30:42,n==='tidal-normal'?30:42);tex.anisotropy=4;}
    textures['stone-grain'].colorSpace=T.SRGBColorSpace;
    textures['campaign-albedo'].colorSpace=T.SRGBColorSpace;textures['campaign-albedo'].anisotropy=8;
    textures['masonry-grain'].colorSpace=T.SRGBColorSpace;textures['masonry-grain'].wrapS=textures['masonry-grain'].wrapT=T.MirroredRepeatWrapping;
    ground.material=new T.MeshStandardMaterial({map:textures['campaign-albedo'],normalMap:textures['weathered-normal'],normalScale:new T.Vector2(.31,.31),vertexColors:true,roughness:.89,metalness:.025});
    const w=water.material.clone();w.color.set('#4a999a');w.normalMap=textures['tidal-normal'];w.normalScale=new T.Vector2(.39,.39);w.roughness=.19;w.metalness=.17;w.opacity=.87;
    if('transmission' in w)w.transmission=0;
    const bed=new T.PlaneGeometry(t.worldSize*1.15,t.worldSize*1.15,144,144);bed.rotateX(-Math.PI/2);
    const bp=bed.attributes.position,sediment=new Float32Array(bp.count*3),color=new T.Color(),shallow=new T.Color('#c1c5a5'),deep=new T.Color('#3d737c'),ice=new T.Color('#bacfd9');
    for(let i=0;i<bp.count;i++){
      const x=bp.getX(i),z=bp.getZ(i),depth=clamp((water.position.y-t.heightAt(x,z))/3.2,0,1);
      const pale=T.MathUtils.smoothstep(x,15,26)*(1-T.MathUtils.smoothstep(x,47,58));
      color.copy(shallow).lerp(deep,depth).lerp(ice,pale*(.52+.19*Math.cos(z*1.02+x*.34))).toArray(sediment,i*3);
    }
    bed.setAttribute('color',new T.BufferAttribute(sediment,3));w.vertexColors=true;water.geometry=bed;water.material=w;
    this.rayLighting=installTerrainRayLighting(t);
    this.ranges=horizon(t);this.ranges.material.map=textures['masonry-grain'];group.add(this.ranges);
    for(const n of texNames.slice(3,5)){textures[n].colorSpace=T.SRGBColorSpace;textures[n].wrapS=T.RepeatWrapping;}
    const skyGeo=new T.SphereGeometry(365,64,34);
    this.skies=texNames.slice(3,5).map((n,i)=>{
      const sky=new T.Mesh(skyGeo,new T.MeshBasicMaterial({map:textures[n],side:T.BackSide,depthWrite:false,fog:false,toneMapped:false,transparent:!!i}));
      sky.name=i?'Night sky':'Day sky';sky.renderOrder=-100+i;group.add(sky);return sky;
    });
    const planetGeo=new T.SphereGeometry(12.7,48,32),planetColors=[],gp=planetGeo.attributes.position,shade=new T.Color();
    for(let i=0;i<gp.count;i++){
      const x=gp.getX(i),y=gp.getY(i),z=gp.getZ(i);
      const band=.5+.5*Math.sin(y*1.51+.44*Math.sin(x*.43)+.38*Math.sin(z*.56));
      shade.set('#b19a8f').lerp(new T.Color('#f1dac1'),band*.55).multiplyScalar(.39+.58*Math.max(0,(-x*.55+y*.42+z*.36)/12.7));
      planetColors.push(shade.r,shade.g,shade.b);
    }
    planetGeo.setAttribute('color',new T.Float32BufferAttribute(planetColors,3));
    this.moon=new T.Mesh(planetGeo,new T.MeshBasicMaterial({vertexColors:true,fog:false}));this.moon.name='Vesper and its shepherd rings';this.moon.position.set(-57,61,-213);group.add(this.moon);
    for(const [ri,ro,alpha] of [[16.3,16.9,.46],[17.8,19.5,.55],[20.1,20.5,.34]]){
      const hoop=new T.Mesh(new T.RingGeometry(ri,ro,76),new T.MeshBasicMaterial({color:'#c8beb1',transparent:true,opacity:alpha,side:T.DoubleSide,depthWrite:false,fog:false}));
      hoop.rotation.set(1.27,.33,-.45);this.moon.add(hoop);
    }
    this.stars=game.scene.children.find(o=>o.isPoints&&!o.name);
    this.starVisibility=this.stars?.visible;
    this.env=textures['upper-atmosphere-day'].clone();this.env.mapping=T.EquirectangularReflectionMapping;this.env.needsUpdate=true;w.envMap=this.env;w.envMapIntensity=.52;
    // The same sky reflects in water, metal, and visor glass.
    game.scene.environment=this.env;
    this.contacts=createContactShadows(game,group);
    this.markers=[];
    this.crystal=surveyCrystal();
    this.resources=[];
    this.crystalMaterials=new Map();
    for(const node of t.resourceNodes??[]){
      // Use local materials so the other models sharing the original keep
      // their own art direction. Leave the resource and its interaction intact.
      const mat=node.material;
      if(node.userData.aoResource && mat?.emissive && node.isMesh){
        if(!this.crystalMaterials.has(mat)){
          const crystal=mat.clone();
          crystal.vertexColors=true;
          crystal.emissiveIntensity=.14;
          crystal.roughness=.32;
          this.crystalMaterials.set(mat,crystal);
        }
        this.resources.push([node,node.geometry,mat]);
        node.geometry=this.crystal;
        node.material=this.crystalMaterials.get(mat);
      }
      for(const marker of node.children){
        if(!['relayGlow','resourceMarker'].includes(marker.name))continue;
        this.markers.push([marker,marker.scale.clone(),marker.position.clone(),marker.material.opacity]);
        const relay=marker.name==='relayGlow';
        marker.scale.multiplyScalar(relay ? .52 : .68);
        marker.position.y*=.6;
        if(!relay)marker.material.opacity=.42;
      }
    }
    const points=[];for(let j=0;j<=90;j++){
      const x=14+j*.88,y=36+5*Math.sin(j*.065)+2*Math.sin(j*.17);
      points.push(x,y,-112-9*Math.sin(j*.033),x,y+3+5*Math.sin(j/90*Math.PI)**2,-114-9*Math.sin(j*.033));
    }
    const auroraGeo=new T.BufferGeometry(),idx=[],rgba=[];
    for(let j=0;j<=90;j++){const fade=Math.sin(j*Math.PI/90)**.65;rgba.push(.16,.73,.58,.32*fade,.31,.27,.69,0);if(j<90)idx.push(2*j,2*j+1,2*j+2,2*j+2,2*j+1,2*j+3);}
    auroraGeo.setAttribute('position',new T.Float32BufferAttribute(points,3));auroraGeo.setAttribute('color',new T.Float32BufferAttribute(rgba,4));auroraGeo.setIndex(idx);
    this.curtain=auroraGeo.attributes.position.array.slice();
    auroraGeo.attributes.position.setUsage(T.DynamicDrawUsage);
    this.aurora=new T.Mesh(auroraGeo,new T.MeshBasicMaterial({vertexColors:true,transparent:true,side:T.DoubleSide,depthWrite:false,blending:T.AdditiveBlending}));this.aurora.name='Polar ion curtain';group.add(this.aurora);
  }
  update(p,day,storm,seconds){
    const {game}=this,[a,b,t]=regionMix(p.x,p.z);
    const daylight=clamp((1-Math.cos(day*Math.PI*2))*.67,0,1);
    this.rayLighting?.update(daylight);
    const fog=new T.Color(REGIONS[a].fog).lerp(new T.Color(REGIONS[b].fog),t)
      .lerp(new T.Color('#b4d5de'),.32).lerp(new T.Color('#344d68'),1-daylight);
    if(game.scene.fog){game.scene.fog.color.copy(fog);game.scene.fog.density=game.mode==='command' ? .0035 : .0075+storm*.0022;}
    const sun=['#ffe1ad','#ffd19d','#ffe3be','#f7f5ff','#ffedcc'];
    const warm=new T.Color(sun[a]).lerp(new T.Color(sun[b]),t).lerp(new T.Color('#a2bfff'),1-daylight);
    const bounce=new T.Color('#91d3ef').lerp(new T.Color('#82a7eb'),1-daylight);
    game.scene.environmentIntensity=.26+.28*daylight;
    for(const [light,,base] of this.lights){
      const key=light.isDirectionalLight&&light.castShadow;
      const intensity=key ? .39+.77*daylight : light.isHemisphereLight ? .53+.29*daylight : .62+.32*daylight;
      light.intensity=base*intensity*(1-storm*.14);
      if(key)light.color.copy(warm);
      else if(light.isHemisphereLight)light.color.copy(fog).lerp(new T.Color('#e0efff'),.56);
      else light.color.copy(bounce);
    }
    this.skies[1].material.opacity=1-daylight;this.skies[1].visible=daylight<.997;this.skies[0].rotation.y=seconds*.00065%6.283;
    if(this.stars)this.stars.visible=daylight<.58;
    this.aurora.visible=daylight<.58;this.aurora.material.opacity=1-daylight;
    const water=game.terrain.water.material;
    water.color.set(a===4?'#85d1b8':a===3?'#acdcef':'#72d3d9');water.envMapIntensity=.33+.46*daylight;
  }
  animate(t,reduced){
    if(reduced)return;
    this.game.terrain.water.material.normalMap.offset.set(t*.018%1,(t*.009+.016*Math.sin(t*.63))%1);
    if(!this.aurora.visible)return;
    const v=this.aurora.geometry.attributes.position;
    for(let i=0;i<v.count;i++){
      const phase=(i>>1)*.16-t*.52;
      const fold=Math.sin(phase)+.4*Math.sin(2.3*phase+t);
      v.setY(i,this.curtain[3*i+1]+fold*(i%2?2.4:1.5));
      v.setZ(i,this.curtain[3*i+2]+3.1*Math.cos(phase));
    }
    v.needsUpdate=true;
  }
  dispose(){
    const g=this.game,t=g.terrain,o=this.original;
    this.rayLighting?.dispose();
    this.contacts.dispose();
    if(g.scene.environment===this.env){
      g.scene.environment=o.environment;
      g.scene.environmentIntensity=o.envIntensity;
    }
    for(const [node,geometry,material] of this.resources){
      if(node.geometry===this.crystal)node.geometry=geometry;
      if(node.material===this.crystalMaterials.get(material))node.material=material;
    }
    for(const mat of this.crystalMaterials.values())mat.dispose();
    this.crystal.dispose();
    for(const [marker,scale,position,opacity] of this.markers){
      marker.scale.copy(scale);marker.position.copy(position);marker.material.opacity=opacity;
    }
    t.mesh.geometry.dispose();t.mesh.material.dispose();t.water.material.dispose();t.water.geometry.dispose();t.water.geometry=o.waterGeometry;
    t.mesh.geometry=o.geo;t.mesh.material=o.land;t.water.material=o.water;g.updateBiomeAtmosphere=this.originalAtmosphere;
    for(const [light,color,intensity] of this.lights){light.color.copy(color);light.intensity=intensity;}
    if(g.scene.fog&&o.fog)g.scene.fog.copy(o.fog);
    if(this.stars)this.stars.visible=this.starVisibility;
    this.moon.traverse(o=>{o.geometry.dispose();o.material.dispose();});
    this.ranges.geometry.dispose();this.ranges.material.dispose();this.skies[0].geometry.dispose();this.skies.forEach(s=>s.material.dispose());this.aurora.geometry.dispose();this.aurora.material.dispose();this.env.dispose();
    for(const t of Object.values(this.textures))t.dispose();
  }
}
