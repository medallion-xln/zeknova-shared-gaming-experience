export const gloveLandmarks = {
  ensignHighQualityModel: [[-2, 17, -1], [3, 16, -1]],
  lieutenantHighQualityModel: [[-1, 16, 4], [-5, 14, -1]],
  captainHighQualityModel: [[0, 16, 2], [-5, 12, -1]],
};

// In the source rest pose the fingertips touch the thighs. Automatic skinning
// assigned some glove vertices to the leg and some trouser vertices to the
// hand. Keep the dominant chain and preserve blending within that chain.
export function separateGloveWeights(mesh) {
  const { skinWeight, skinIndex } = mesh.geometry.attributes;
  if (!skinWeight || !skinIndex) return;
  const chains = mesh.skeleton.bones.map(({name}) =>
    /^(Left|Right)(Hand|ForeArm)$/.test(name) ? 1 :
    /^(Hips|Spine\d*|(Left|Right)(UpLeg|Leg))$/.test(name) ? -1 : 0);
  let weights;
  for (let i=0; i<skinIndex.count; i++) {
    let arm=0, body=0;
    for (let j=0; j<4; j++) {
      const group=chains[skinIndex.getComponent(i,j)];
      if (group===1) arm+=skinWeight.getComponent(i,j);
      if (group===-1) body+=skinWeight.getComponent(i,j);
    }
    if (!arm || !body) continue;
    weights ??= skinWeight.clone();
    const discard=arm>=body ? -1 : 1;
    const retained=1-Math.min(arm,body);
    for (let j=0; j<4; j++) {
      const group=chains[skinIndex.getComponent(i,j)];
      weights.setComponent(i,j,group===discard ? 0 : skinWeight.getComponent(i,j)/retained);
    }
  }
  if (weights) mesh.geometry.setAttribute('skinWeight',weights);
}
