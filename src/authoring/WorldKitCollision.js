import { Box3, Vector3 } from '../../assets/vendor/three.module.min.js';

// Sample the two supports separately below the visible arch. Wide boxes across
// the entire kit would fill the real passage. Cache local bounds per baked mesh.
const gateBounds=new WeakMap();
function localGateBounds(geometry){
  if(gateBounds.has(geometry))return gateBounds.get(geometry);
  const cuts=[[-.55,1.35],[1.35,3.75],[3.75,5.45]],point=new Vector3();
  const supports=[cuts.map(()=>new Box3()),cuts.map(()=>new Box3())];
  const arch=new Box3(),vertices=geometry.attributes.position;
  for(let i=0;i<vertices.count;i++){
    point.fromBufferAttribute(vertices,i);
    if(point.y>=5.45){arch.expandByPoint(point);continue;}
    if(Math.abs(point.x)<.55)continue;
    const side=supports[Number(point.x>0)];
    for(const [j,[low,high]] of cuts.entries())if(point.y>=low-.12&&point.y<=high+.12)side[j].expandByPoint(point);
  }
  const boxes=supports.flat().filter(box=>!box.isEmpty());
  if(!arch.isEmpty())boxes.push(arch);
  gateBounds.set(geometry,boxes);
  return boxes;
}

export function worldKitSolids(type, object) {
  if (type !== 'SunGate') return [];
  object.updateWorldMatrix(true, false);
  return localGateBounds(object.geometry).map(box=>box.clone().applyMatrix4(object.matrixWorld));
}
