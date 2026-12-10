/** Pair Blender-authored regional forms with the campaign's original bind matrices and clips.
 * prepare and pack both take a staging folder containing the pre-rebuild GLBs in input/.
 */
import fs from 'node:fs/promises';
import { GAMEPLAY_STATES } from '../../src/game/GameplayStates.js';
import { BOSS_CONFIGS } from '../../src/game/BossSystem.js';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import sharp from 'sharp';
import { NodeIO, Accessor } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTMeshoptCompression, EXTTextureWebP } from '@gltf-transform/extensions';
import { copyToDocument, cloneDocument, dequantize, dedup, prune, joinPrimitives, weld, quantize, reorder } from '@gltf-transform/functions';
import { Matrix4 } from 'three';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';

const [stage, dir] = process.argv.slice(2);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
  'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder,
});
await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready]);
const families = {
  'sunscar-colossus': ['33292b','9e6447','ecc28d','ffdf81'],
  'mire-siren': ['192f37','486b63','b4cc9b','adead0'],
  stormback: ['222a36','505d74','a2a8a1','a1e0ed'],
  'ancient-thornwarden': ['252f32','64644f','a0aa77','bce39d'],
  'obsidian-knight': ['262734','524448','9b7761','f19762'],
  'insect-king': ['233332','656340','c0ab71','f0d897'],
  'archive-shade': ['242d49','5a7186','afc4cd','c6eced'],
  serephina: null,
  'drowned-tremor': ['203438','576561','a49979','9fdaba'],
  'max-orphanage': null, 'sentinel-prime': null,
  'white-screecher': ['2d374b','6e8694','cad9da','e8f8ed'],
};
const roster=GAMEPLAY_STATES.map((state,i)=>({...state,file:Object.keys(families)[i],title:BOSS_CONFIGS[state.bossId].title}));
if(stage==='prepare')await fs.writeFile(path.join(dir,'roster.json'),JSON.stringify(roster));
const rgb = hex => [0,2,4].map(i=>parseInt(hex.slice(i,i+2),16));
const inPath = (name,tier='') => path.join(dir,'input','boss-'+name+tier+'.glb');
await fs.mkdir(path.join(dir,'sources'),{recursive:true});
await fs.mkdir(path.join(dir,'game'),{recursive:true});

function stripped(doc, extension) {
  doc.getRoot().listExtensionsUsed().find(ext=>ext.extensionName===extension)?.dispose();
}
async function regionalSurface(doc, name) {
  const root=doc.getRoot(), texture=root.listMaterials()[0].getBaseColorTexture();
  let input=Buffer.from(texture.getImage());
  if(texture.getMimeType()==='image/ktx2') {
    const temp=path.join(dir,'solar.ktx2');
    await fs.writeFile(temp,input);
    execFileSync('basisu',['-unpack','-file','solar.ktx2','-no_ktx','-format_only','1'],{cwd:dir,stdio:'ignore'});
    input=await fs.readFile(path.join(dir,'solar_unpacked_rgb_ETC2_RGBA_level_0_face_0_layer_0000.png'));
    stripped(doc,'KHR_texture_basisu');
  }
  const {data,info}=await sharp(input).resize({width:name==='sunscar-colossus'?2048:1536,withoutEnlargement:true}).removeAlpha().raw().toBuffer({resolveWithObject:true});
  const ramp=families[name].map(rgb), stops=[0,.35,.73,1];
  for(let i=0;i<data.length;i+=3){
    const value=(.30*data[i]+.51*data[i+1]+.19*data[i+2])/255;
    const k=value<stops[1]?0:value<stops[2]?1:2;
    const t=(value-stops[k])/(stops[k+1]-stops[k]);
    for(let c=0;c<3;c++){
      const glaze=ramp[k][c]*(1-t)+ramp[k+1][c]*t;
      data[i+c]=Math.round(glaze*.72+data[i+c]*.28);
    }
  }
  texture.setImage(await sharp(data,{raw:info}).webp({quality:91}).toBuffer()).setMimeType('image/webp');
  doc.createExtension(EXTTextureWebP).setRequired(true);
}
function targets(doc) {
  const root=doc.getRoot(),skin=root.listSkins()[0], nodes=root.listNodes();
  if(!skin)return Object.fromEntries(nodes.map(n=>[n.getName(),n.getWorldTranslation()]));
  return Object.fromEntries(skin.listJoints().map((n,i)=>[n.getName(),
    new Matrix4().fromArray(skin.getInverseBindMatrices().getElement(i,[])).invert().elements.slice(12,15)]));
}
async function addSculpt(doc, name) {
  const sculpt=await io.read(path.join(dir,name+'.glb')), root=doc.getRoot();
  const skin=root.listSkins()[0],source=root.listNodes().find(n=>n.getSkin()===skin && skin);
  // Three empty accent primitives in the goddess source have no vertices.
  for(const mesh of root.listMeshes())for(const prim of mesh.listPrimitives()){
    if(!prim.getAttribute('POSITION')?.getCount())prim.dispose();
  }
  const originalNodes=root.listNodes(), made=[];
  const pieces=sculpt.getRoot().listNodes().filter(n=>n.getMesh());
  const mapped=copyToDocument(doc,sculpt,pieces.map(n=>n.getMesh()));
  const byMaterial=new Map();
  for(const part of pieces){
    const target=part.getExtras().mount, mesh=mapped.get(part.getMesh());
    if(skin){
      const index=skin.listJoints().findIndex(j=>j.getName()===target);
      if(index<0)throw Error(name+' missing joint '+target);
      for(const prim of mesh.listPrimitives()){
        const count=prim.getAttribute('POSITION').getCount(), joints=new Uint16Array(count*4), weights=new Uint8Array(count*4);
        for(let i=0;i<count;i++){joints[i*4]=index;weights[i*4]=255;}
        const attr=(a)=>doc.createAccessor().setType(Accessor.Type.VEC4).setArray(a).setBuffer(root.listBuffers()[0]);
        prim.setAttribute('JOINTS_0',attr(joints)).setAttribute('WEIGHTS_0',attr(weights).setNormalized(true));
        const key=prim.getMaterial();if(!byMaterial.has(key))byMaterial.set(key,[]);byMaterial.get(key).push(prim);
      }
    }else{
      const parent=originalNodes.find(n=>n.getName()===target);
      if(!parent)throw Error(name+' missing pivot '+target);
      const matrix=new Matrix4().fromArray(parent.getWorldMatrix()).invert();
      const node=doc.createNode(part.getName()).setMesh(mesh).setMatrix(matrix.elements);
      parent.addChild(node);
    }
    made.push(part.getName());
  }
  if(skin){
    for(const list of byMaterial.values()){
      const prim=list.length===1?list[0]:joinPrimitives(list);
      source.getMesh().addPrimitive(prim);
    }
  }
  root.getDefaultScene().setExtras({...root.getDefaultScene().getExtras(),artEdition:'Campaign Planet',regionalAssemblies:made});
  const [primary,...extraBuffers]=root.listBuffers();
  for(const accessor of root.listAccessors())accessor.setBuffer(primary);
  for(const buffer of extraBuffers)buffer.dispose();
  await doc.transform(dedup(),prune({keepAttributes:true,keepLeaves:true}));
}
for(const [name,palette] of Object.entries(families)){
  if(stage==='prepare'){
    const doc=await io.read(inPath(name));await doc.transform(dequantize());
    const mesh=doc.getRoot().listNodes().find(n=>n.getSkin())?.getMesh();
    const surface=[];
    if(palette){
      const p=mesh.listPrimitives()[0].getAttribute('POSITION');
      for(let i=0;i<p.getCount();i++)surface.push(p.getElement(i,[]));
    }
    await fs.writeFile(path.join(dir,name+'.json'),JSON.stringify({joints:targets(doc),surface}));
  }else if(stage==='pack'){
    for(const tier of (name==='sunscar-colossus'?['','.high','.medium','.low']:[''])){
      const doc=await io.read(inPath(name,tier));
      await doc.transform(dequantize());
      if(palette)await regionalSurface(doc,name);
      await addSculpt(doc,name);
      const runtime=path.join(dir,'game','boss-'+name+tier+'.glb');
      const game=cloneDocument(doc);
      if(name==='ancient-thornwarden'){
        const bark=game.getRoot().listMaterials()[0].getBaseColorTexture();
        bark.setImage(await sharp(bark.getImage()).resize({width:768,withoutEnlargement:true}).webp({quality:79}).toBuffer());
      }
      if(palette)await game.transform(
        weld(),quantize({quantizePosition:14,quantizeNormal:10,quantizeTexcoord:13,quantizeColor:8}),
        reorder({encoder:MeshoptEncoder}),dedup()
      );
      game.createExtension(EXTMeshoptCompression).setRequired(true);
      await io.write(runtime,game);
      if(!tier){
        stripped(doc,'EXT_meshopt_compression');stripped(doc,'EXT_texture_webp');
        for(const tex of doc.getRoot().listTextures()){
          if(tex.getMimeType()==='image/webp')tex.setImage(await sharp(tex.getImage()).png().toBuffer()).setMimeType('image/png');
        }
        await io.write(path.join(dir,'sources',name+'.glb'),doc);
      }
    }
  }else throw Error('Expected prepare or pack.');
  console.log(stage,name);
}
