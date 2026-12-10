export function bindPose(root) {
  const bones = new Map();
  root?.traverse(o=>{if(o.isBone)bones.set(o.name,o);});
  const offsets = new Map();
  const positions = new Map();
  return {
    count:bones.size,
    restore(){
      for(const [bone,pose] of offsets)bone.quaternion.copy(pose);
      for(const [bone,position] of positions)bone.position.copy(position);
      offsets.clear();positions.clear();
    },
    rotate(name,x=0,y=0,z=0){
      const bone=bones.get(name);if(!bone)return;
      if(!offsets.has(bone))offsets.set(bone,bone.quaternion.clone());
      bone.rotateX(x);bone.rotateY(y);bone.rotateZ(z);
    },
    setRotation(bone, rotation, weight) {
      if(!offsets.has(bone))offsets.set(bone,bone.quaternion.clone());
      bone.quaternion.slerp(rotation,weight);
    },
    setPosition(bone, position) {
      if(!positions.has(bone))positions.set(bone,bone.position.clone());
      bone.position.copy(position);
    },
  };
}
