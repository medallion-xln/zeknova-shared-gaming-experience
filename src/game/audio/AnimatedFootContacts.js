/** Detect support-foot changes from the rendered ankle heights, including reversed clips. */
export function contactProbe(root) {
  const left=root?.getObjectByName('LeftFoot'), right=root?.getObjectByName('RightFoot');
  if (!left?.isBone || !right?.isBone) return null;
  let support;
  return moving => {
    if(!moving){support=undefined;return false;}
    left.updateWorldMatrix(true,false);right.updateWorldMatrix(true,false);
    const delta=left.matrixWorld.elements[13]-right.matrixWorld.elements[13];
    if(Math.abs(delta)<.024)return false;
    const next=delta<0?'left':'right';
    const changed=support!==undefined && next!==support;
    support=next;
    return changed;
  };
}
