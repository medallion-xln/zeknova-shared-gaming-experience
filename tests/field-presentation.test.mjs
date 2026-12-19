import assert from 'node:assert/strict';
import test from 'node:test';
import {
  BufferGeometry, Float32BufferAttribute, Group, PerspectiveCamera, Scene, Vector3,
} from '../assets/vendor/three.module.min.js';
import { separateGloveWeights } from '../src/game/animation/OfficerGloves.js';
import { createShoulderCamera } from '../src/game/ShoulderCamera.js';
import { RenderPerformanceDirector } from '../src/game/RenderPerformanceDirector.js';
import { createContactShadows } from '../src/world/ContactShadows.js';
import { createUnderstory } from '../src/world/Understory.js';
import { surveyCrystal } from '../src/world/SurveyCrystals.js';

test('the gloves and trousers move independently while wrist blending survives', () => {
  const bones=['RightHand','RightForeArm','RightUpLeg','Hips'].map(name=>({name}));
  const geometry=new BufferGeometry();
  geometry.setAttribute('skinIndex',new Float32BufferAttribute([0,1,2,3,0,1,2,3,0,1,2,3],4));
  geometry.setAttribute('skinWeight',new Float32BufferAttribute([
    .57,.03,.40,0,  .04,0,.72,.24,  .9,.1,0,0,
  ],4));
  const mesh={geometry,skeleton:{bones}};
  separateGloveWeights(mesh);
  const weight=geometry.attributes.skinWeight;
  assert.deepEqual([...weight.array].map(n=>Math.round(n*100)),[
    95,5,0,0,  0,0,75,25,  90,10,0,0,
  ]);
  separateGloveWeights(mesh);
  assert.equal(geometry.attributes.skinWeight,weight);
});

test('a tall encounter lifts the eye, manual aim settles back, and portrait keeps both shoulders visible',()=>{
  const camera=new PerspectiveCamera(58,1.6,.1,100);
  const view=createShoulderCamera(camera,{heightAt:()=>0,obstructed:()=>false});
  const position=new Vector3();
  view.update(1/60,position,{yaw:0,pitch:0,distance:14,framingLift:2.6});
  assert(camera.position.y>4);
  for(let i=0;i<90;i++)view.update(1/60,position,{yaw:0,aiming:true});
  assert(camera.position.y<2);
  camera.aspect=390/844;
  camera.updateProjectionMatrix();
  view.reset();
  view.update(1/60,position,{yaw:0});
  camera.updateMatrixWorld();
  for(const x of [-.68,.68]){
    const edge=new Vector3(x,1.4,0).project(camera);
    assert(Math.abs(edge.x)<1);
  }
});

test('contact footprints follow slopes, fade in the air, stay out of water and respect authored culling',()=>{
  const scene=new Scene(), actor=new Group();
  const game={scene,player:{group:actor},terrain:{heightAt:x=>x*.15,water:{position:{y:-1}}}};
  const shadow=createContactShadows(game,scene);
  const mesh=scene.children[0];
  shadow.update();
  const {color,position}=mesh.geometry.attributes;
  assert(position.getY(13)>position.getY(19));
  const alpha=color.getW(0);
  actor.position.y=1.5;
  shadow.update();
  assert(color.getW(0)<alpha && color.getW(0)>0);
  new RenderPerformanceDirector({game}).optimizeScene();
  assert.equal(mesh.frustumCulled,false);
  game.terrain.water.position.y=1;
  shadow.update();
  assert.equal(mesh.geometry.drawRange.count,0);
  shadow.dispose();
  assert.equal(scene.children.length,0);
});

test('ground cover streams deterministically under a 64 KiB matrix binding budget',()=>{
  const terrain={seed:17,worldSize:180,heightAt:()=>1,riverCenterAt:()=>0,water:{position:{y:0}}};
  const group=new Group();
  const cover=createUnderstory(group,terrain,seed=>()=>Math.abs(Math.sin(seed++)));
  const snapshot=()=>group.children.map(mesh=>{
    assert(mesh.instanceMatrix.array.byteLength<=65536);
    assert(mesh.count>0 && mesh.count<=mesh.instanceMatrix.count);
    return mesh.instanceMatrix.array.slice(0,mesh.count*16);
  });
  cover.update({x:0,z:0});
  const initial=snapshot();
  cover.update({x:50,z:30});
  cover.update({x:0,z:0});
  assert.deepEqual(snapshot(),initial);
  cover.dispose();
  assert.equal(group.children.length,0);
});

test('survey crystals have colored, outward-facing facets',()=>{
  const gem=surveyCrystal(), {position,normal,color}=gem.attributes;
  assert.equal(position.count,color.count);
  for(let i=0;i<position.count;i+=3){
    const p=new Vector3().fromBufferAttribute(position,i);
    assert(p.dot(new Vector3().fromBufferAttribute(normal,i))>0);
  }
  gem.dispose();
});
