import assert from 'node:assert/strict';
import test from 'node:test';
import * as T from '../assets/vendor/three.module.min.js';
import { createOfficerFingers } from '../src/game/animation/OfficerFingers.js';
import { CompanionReactions } from '../src/game/companion/CompanionReactions.js';
import { createUnderstory } from '../src/world/Understory.js';
import { PlanetWeather } from '../src/world/PlanetWeather.js';
import { PlanetSurfaces } from '../src/world/PlanetSurfaces.js';

test('three joints per digit flex independently without changing source skins or the wrist pose',()=>{
  for(const rank of ['ensign','lieutenant','captain']){
    const root=new T.Group();
    root.name=rank+'HighQualityModel';
    const hands=['RightHand','LeftHand'].map(name=>Object.assign(new T.Bone(),{name}));
    const geometry=new T.BufferGeometry();
    geometry.setAttribute('skinIndex',new T.Uint16BufferAttribute([0,0,0,0,1,0,0,0],4));
    geometry.setAttribute('skinWeight',new T.Float32BufferAttribute([1,0,0,0,1,0,0,0],4));
    geometry.setAttribute('position',new T.Float32BufferAttribute([0,27,0,0,0,0],3));
    const mesh=new T.SkinnedMesh(geometry);
    root.add(...hands,mesh);
    mesh.bind(new T.Skeleton(hands));
    const rig=createOfficerFingers(root);
    assert(mesh.geometry.attributes.position.getY(0)<20);
    assert.equal(mesh.geometry.attributes.position.getY(1),0);
    assert.equal(geometry.attributes.position.getY(0),27);
    const state={weapon:'voidsting',action:'idle',air:0};
    rig.update(.1,state,true,false,true);
    const joints=[];
    root.traverse(o=>{if(o.isBone&&!hands.includes(o))joints.push(o);});
    assert.equal(joints.length,30);
    const rotations=joints.map(o=>o.quaternion.clone());
    const left=root.getObjectByName('LeftHandMiddle2');
    const right=root.getObjectByName('RightHandIndex2');
    const free=left.rotation.z,ready=right.rotation.z;
    state.weapon='singularity';
    rig.update(.2,state,true,true,true);
    assert(left.rotation.z>free+.2);
    assert(right.rotation.z<ready);
    state.action='land';
    rig.update(.2,state,true,false,true);
    assert(joints.every((o,i)=>o.quaternion.angleTo(rotations[i])>.001));
    for(const hand of hands){
      assert.equal(hand.quaternion.w,1);
      const batch=hand.children.find(o=>o.isInstancedMesh);
      assert(batch.instanceMatrix.array.every(Number.isFinite));
    }
    rig.dispose();
    assert.equal(mesh.geometry,geometry);
    assert(hands.every(h=>!h.children.length));
  }
});

test('reaction cues consume transitions once, prioritize victories and respect pause and reconnect',()=>{
  const r=new CompanionReactions();
  const g={player:{health:100},traversal:{mask:7},guardianCounters:{},bossManager:{active:false}};
  const step=dt=>r.advance(dt,g,false);
  step(.1);
  assert.equal(r.kind,null);
  g.traversal.support='dash';step(.1);
  assert.equal(r.kind,'assist');
  g.player.health-=20;step(.1);step(.45);
  assert.equal(r.kind,'concern');
  assert(r.nod<0);
  g.paused=true;step(2);
  assert.equal(r.age,.45);
  g.paused=false;
  g.guardianCounters.active={won:true};step(.1);
  assert.equal(r.kind,'cheer');
  g.traversal.mask=15;step(.1);
  assert.equal(r.kind,'victory');
  g.player.health=100;step(.4);
  assert.equal(r.kind,'victory');
  step(2.3);
  assert.equal(r.kind,null);
  g.player={health:100};g.traversal.mask=31;step(.1);
  assert.equal(r.kind,null);
  g.bossManager={active:true,elapsed:.5};step(.1);
  assert.equal(r.kind,null);
  g.bossManager.elapsed=2;step(.1);
  assert.equal(r.kind,'alert');
});

test('wind never translates the grass roots or stones, and stops without residual drift',()=>{
  const terrain={seed:17,worldSize:180,heightAt:()=>1,riverCenterAt:()=>0,water:{position:{y:0}}};
  const group=new T.Group(),p={x:0,y:1,z:0};
  const cover=createUnderstory(group,terrain,seed=>()=>Math.abs(Math.sin(seed++)));
  cover.update(p);
  const [grass,stones]=group.children.map(o=>o.instanceMatrix.array);
  const base=grass.slice(),rock=stones.slice();
  cover.animate(p,1.5,.9);
  const moving=grass.slice();
  assert.notDeepEqual(base,moving);
  for(let i=0;i<grass.length;i++)if(![4,6].includes(i%16))assert.equal(grass[i],base[i]);
  cover.animate(p,7,1);
  assert.notDeepEqual(grass,moving);
  cover.animate(p,1.5,.9);
  assert.deepEqual(grass,moving);
  cover.animate(p,8,0);
  assert.deepEqual(grass,base);
  assert.deepEqual(stones,rock);
  cover.dispose();
});

test('water rings expand where they began as the officer moves away',()=>{
  const w=Object.create(PlanetWeather.prototype);
  w.game={terrain:{water:{position:{y:1}},isWaterAt:()=>true}};
  w.rings=Array.from({length:24},()=>({age:Infinity}));
  w.wakeAt=0;w.tint=new T.Color();w.ringPose=new T.Object3D();
  w.ripple=new T.InstancedMesh(new T.RingGeometry(),new T.MeshBasicMaterial(),24);
  w.animateRings({x:1,y:1,z:2},0,.01);
  const matrix=w.ripple.instanceMatrix.array,scale=matrix[0];
  w.animateRings({x:4,y:1,z:5},1,.5);
  assert.equal(w.ripple.count,2);
  assert(matrix[0]>scale);
  assert.equal(matrix[12],1);
  assert.equal(matrix[28],4);
  w.animateRings({x:7,y:5,z:5},2,.1);
  assert.equal(w.ripple.count,2);
});

test('polar curtain animates from a stable baseline only while visible',()=>{
  const s=Object.create(PlanetSurfaces.prototype);
  const offset=new T.Vector2();
  s.game={terrain:{water:{material:{normalMap:{offset}}}}};
  s.curtain=new Float32Array([1,0,0,1,3,0]);
  const position=new T.BufferAttribute(s.curtain.slice(),3);
  s.aurora={visible:true,geometry:{attributes:{position}}};
  s.animate(1,false);
  const first=position.array.slice();
  s.animate(5,false);
  assert.notDeepEqual(position.array,first);
  s.animate(1,false);
  assert.deepEqual(position.array,first);
  const water=offset.clone();
  s.animate(3,true);
  assert.deepEqual(offset,water);
  s.aurora.visible=false;
  s.animate(4,false);
  assert.deepEqual(position.array,first);
});
