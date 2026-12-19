import * as T from '../../assets/vendor/three.module.min.js';
import { regionMix, roadDistance } from './PlanetLayout.js';

// The WebGPU backend binds the matrix array as a uniform buffer on some
// devices. Each 4x4 matrix consumes 64 bytes of the 64 KiB binding limit.
const batchLimit = 960;
const foliage = ['#7caf5e','#da9052','#90ad80','#afd9f0','#70bd96'];
const rock = ['#556553','#bc8963','#606c75','#a6c5ce','#566b66'];

// Seven folded blades per clump. Dark roots and bright tips keep the shape
// legible against both the rock texture and the night sky.
function tuft() {
  const pos = [], colors = [];
  for (let i=0; i<7; i++) {
    const a = i*2.4, x = Math.cos(a), z = Math.sin(a);
    const lean = .35+.1*i, h = 1.15-.09*i;
    pos.push(-z*.12,-.24,x*.12, z*.12,-.24,-x*.12, x*lean,h,z*lean);
    colors.push(.14,.18,.18, .34,.38,.27, 1,.98,.68);
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(pos,3));
  geometry.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  geometry.computeVertexNormals();
  return geometry;
}

// Two instanced draws. World-space seeds keep every clump fixed across camera
// cuts, respawns and streaming. No collision proxies or harvest targets.
export function createUnderstory(group, terrain, seeded) {
  const leaves = new T.InstancedMesh(tuft(),new T.MeshStandardMaterial({
    vertexColors:true, side:T.DoubleSide, roughness:.93,
  }), batchLimit);
  const stones = new T.InstancedMesh(new T.DodecahedronGeometry(1),new T.MeshStandardMaterial({
    roughness:.94, flatShading:true,
  }), batchLimit);
  leaves.name = 'River grasses and alpine sedges';
  stones.name = 'Talus';
  const meshes = [leaves, stones];
  leaves.instanceMatrix.setUsage(T.DynamicDrawUsage);
  const rest=new Float32Array(batchLimit*2);
  for (const mesh of meshes) {
    mesh.count=0;
    mesh.receiveShadow=true;
    group.add(mesh);
  }
  const o = new T.Object3D(), color = new T.Color();
  let lastX,lastZ;
  function scatter(ix,iz) {
    const random=seeded(terrain.seed ^ Math.imul(ix,73856093) ^ Math.imul(iz,19349663));
    const x=(ix+random())*1.45, z=(iz+random())*1.45;
    if(Math.max(Math.abs(x),Math.abs(z))>terrain.worldSize*.5-1)return;
    const y=terrain.heightAt(x,z), shore=y-terrain.water.position.y;
    if(shore<.02 || roadDistance(x,z,terrain)<.94)return;
    const [a,b,mix]=regionMix(x,z), region=random()<mix?b:a;
    const grass=region!==3 && random()<(shore < 1.6 ? .87 : region === 1 ? .19 : .48);
    if(!grass && random()<.57)return;
    const mesh=grass?leaves:stones;
    const count=grass?3:2;
    for (let i=0; i<count && mesh.count<mesh.instanceMatrix.count; i++) {
      const u=x+(random()-.5)*.85, v=z+(random()-.5)*.85;
      const h=terrain.heightAt(u,v);
      if(h<terrain.water.position.y || Math.abs(h-y)>.27)continue;
      const size=(grass ? .11 : .06)+random()*(grass ? .18 : .16);
      o.position.set(u,h-.012,v);
      o.rotation.set(0,random()*6.28,random()*.42-.21);
      o.scale.set(size,grass?size*(shore<1.6?1.65:1):size*.51,size*.77);
      o.updateMatrix();
      mesh.setMatrixAt(mesh.count,o.matrix);
      mesh.setColorAt(mesh.count++,color.set((grass?foliage:rock)[region]).multiplyScalar(.66+random()*.65));
    }
  }
  return {
    update(player) {
      const x=Math.round(player.x/5.8), z=Math.round(player.z/5.8);
      if(x===lastX && z===lastZ)return;
      lastX=x;lastZ=z;
      for(const mesh of meshes)mesh.count=0;
      for(let i=-12;i<=12;i++)for(let j=-12;j<=12;j++)scatter(x*4+i,z*4+j);
      const data=leaves.instanceMatrix.array;
      for(let i=0;i<leaves.count;i++){
        rest[i*2]=data[16*i+4];
        rest[i*2+1]=data[16*i+6];
      }
      for(const mesh of meshes) {
        mesh.visible=mesh.count>0;
        mesh.instanceMatrix.needsUpdate=true;
        if(mesh.instanceColor)mesh.instanceColor.needsUpdate=true;
        mesh.computeBoundingSphere();
      }
    },
    animate(player,t,wind){
      if(!leaves.count)return;
      const data=leaves.instanceMatrix.array;
      // Shear the up axis, leaving every clump rooted. Adjacent blades
      // share a travelling wave and part around the officer at ground level.
      for(let i=0;i<leaves.count;i++){
        const n=16*i,x=data[n+12],z=data[n+14],height=data[n+5];
        const dx=x-player.x,dz=z-player.z;
        const push=wind&&Math.abs(data[n+13]-player.y)<.7?Math.max(0,1.35-dx*dx-dz*dz)*1.6:0;
        const phase=t*2.25-x*.69-z*.31;
        data[n+4]=rest[i*2]+height*(wind*(.22+.34*Math.sin(phase))+dx*push);
        data[n+6]=rest[i*2+1]+height*(wind*.18*Math.sin(phase*.81+z)+dz*push);
      }
      leaves.instanceMatrix.needsUpdate=true;
    },
    dispose() {
      const data=leaves.instanceMatrix.array;
      for(let i=0;i<leaves.count;i++){
        rest[i*2]=data[16*i+4];
        rest[i*2+1]=data[16*i+6];
      }
      for(const mesh of meshes) {
        mesh.removeFromParent();
        mesh.geometry.dispose();
        mesh.material.dispose();
        mesh.dispose();
      }
    },
  };
}
