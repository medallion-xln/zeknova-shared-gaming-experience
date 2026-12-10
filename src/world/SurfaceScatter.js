import * as T from '../../assets/vendor/three.module.min.js';
import {regionMix, roadDistance} from './PlanetLayout.js';

const grass = ['#838d51', '#ae9665', '#838371', '#c0cad0', '#809553'];
const gravel = ['#716c59', '#997c65', '#777779', '#c4d0d1', '#736f60'];

// Two static batches give the ground a readable scale at officer height.
// Placement samples the terrain once and has no collision or simulation objects.
export function createSurfaceScatter(terrain, group, textures) {
  let seed = terrain.seed >>> 0;
  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const blades = [], colors = [];
  const root = new T.Color('#655b45'), tip = new T.Color('#ddd8a7');
  for (let i = 0; i < 10; i++) {
    const angle = i * 2.39996, x = Math.cos(angle), z = Math.sin(angle);
    const spread = .18 + random() * .20, h = .20 + random() * .26, width = .018 + random() * .014;
    const base = [x*.06, 0, z*.06], end = [x*spread,h,z*spread];
    const left = [base[0]-z*width,0,base[2]+x*width], right = [base[0]+z*width,0,base[2]-x*width];
    const fold = [x*spread*.36,h*.62,z*spread*.36];
    blades.push(...left,...fold,...right, ...left,...end,...fold, ...fold,...end,...right);
    for (const c of [root,tip,root,root,tip,tip,tip,tip,root]) colors.push(c.r,c.g,c.b);
  }
  const foliage = new T.BufferGeometry();
  foliage.setAttribute('position',new T.Float32BufferAttribute(blades,3));
  foliage.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  foliage.computeVertexNormals();
  const tuft = new T.InstancedMesh(foliage,new T.MeshStandardMaterial({vertexColors:true,side:T.DoubleSide,roughness:.92}),3500);
  const shale = new T.InstancedMesh(new T.DodecahedronGeometry(1),new T.MeshStandardMaterial({map:textures['masonry-grain'],roughness:.88}),3500);
  tuft.name = 'Grass tussocks'; shale.name = 'Loose shale';
  const matrix = new T.Object3D(), tint = new T.Color();
  tuft.count = shale.count = 0;
  for (let i=0; i<1000; i++) {
    const cx=(random()-.5)*terrain.worldSize, cz=(random()-.5)*terrain.worldSize;
    const [a,b,mix]=regionMix(cx,cz), region=random()<mix?b:a;
    const leafy = region!==3 && random() < [.75,.22,.48,0,.88][region];
    const batch = leafy ? tuft : shale;
    for (let j=0; j<4; j++) {
      const x=cx+(random()-.5)*2.8,z=cz+(random()-.5)*2.8;
      if (batch.count>=batch.instanceMatrix.count || Math.max(Math.abs(x),Math.abs(z))>=terrain.worldSize/2) continue;
      const y=terrain.heightAt(x,z);
      if(y<terrain.water.position.y+.12 || roadDistance(x,z,terrain)<1.05) continue;
      const size=.55+random()*.67;
      matrix.rotation.set(leafy?0:random()*.27,random()*Math.PI*2,leafy?0:random()*.22);
      if (leafy) matrix.scale.setScalar(size);
      else matrix.scale.set(size*(.12+random()*.17),size*.10,size*(.10+random()*.16));
      matrix.position.set(x,y-(leafy?.035:.024),z);
      matrix.updateMatrix();
      batch.setMatrixAt(batch.count,matrix.matrix);
      tint.set((leafy?grass:gravel)[region]).multiplyScalar(.75+random()*.35);
      batch.setColorAt(batch.count++,tint);
    }
  }
  for (const batch of [tuft,shale]) {
    batch.computeBoundingSphere();
    batch.receiveShadow=true;
    group.add(batch);
  }
  return () => {
    for (const batch of [tuft,shale]) {
      batch.removeFromParent(); batch.dispose(); batch.geometry.dispose(); batch.material.dispose();
    }
  };
}
