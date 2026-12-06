// Each entry is an ordered score. Forms in the same phase play in succession.
const motif = (name, forms, counter) => ({name, forms: forms.split(' '), counter});
export const scores = {
  desert_sunscar_colossus: [
    motif('Exposed seam', 'radial', 'Step between the sun rays.'),
    motif('Heliostat', 'curtain wall', 'Leave the marked fall line, then cross the moving front.'),
    motif('Kiln doors', 'rings pocket', 'Pass the first rim and hold the open sector.')],
  wetlands_mire_siren: [
    motif('Reed channel', 'wall', 'Hold the missing channel on dry ground.'),
    motif('Watershed braid', 'cross', 'Find the opening shared by both currents.'),
    motif('Ebb and answer', 'shock spiral', 'Retreat with the ebb before cutting through the curl.')],
  highlands_stormback: [
    motif('Fault step', 'shock', 'Move uphill through the break in the ground wave.'),
    motif('Broken summit', 'cluster curtain', 'Leave the marked shelf before the summit falls.'),
    motif('Forked ridge', 'cross shock', 'Clear the intersection, then answer the ground pulse.')],
  forest_ancient_thornwarden: [
    motif('Seed wheel', 'radial', 'Read the space between seeds.'),
    motif('Briar trellis', 'cross wall', 'Follow the break through the branching roots.'),
    motif('Canopy shedding', 'curtain rings', 'Exit the seedfall before the trunk releases two rims.')],
  desert_cinder_scrapper: [
    motif('Glass oath', 'fan', 'Sidestep the marked cut.'),
    motif('Ashen salute', 'wall fan', 'Stay in the breach until the second cut commits.'),
    motif('Obsidian tribunal', 'pocket cross', 'Walk into the open sector before crossing the blades.')],
  wetlands_broodwarden: [
    motif('Scout flight', 'seek', 'Draw the scouts sideways until they lose their turn.'),
    motif('Hatching reeds', 'cluster spiral', 'Leave the brood mark and follow the curling brood.'),
    motif('Royal procession', 'wall seek', 'Cross the open channel before the scouts reacquire.')],
  arctic_archive_shade: [
    motif('First erasure', 'fan', 'Strafe past the recorded slash.'),
    motif('Vault index', 'curtain cross', 'Leave the marked column before the grid closes.'),
    motif('Palimpsest', 'spiral fan', 'Follow the rotating margin and sidestep the last stroke.')],
  forest_serephina: [
    motif('Petal procession', 'rings', 'Step into the silent sector between petal rings.'),
    motif('Reed counterpoint', 'wall spiral', 'Follow the missing note through the stave.'),
    motif('Returning chorus', 'rings cross rings', 'Hold a rest between the echoed phrases.')],
  wetlands_drowned_tremor: [
    motif('Mud sounding', 'cluster', 'Leave the marked breach before the mud breaks.'),
    motif('Pressure shelf', 'shock wall', 'Pass through the missing crest on dry ground.'),
    motif('Floodplain return', 'cluster rings', 'Bait the breach away from the second rim.')],
  forest_max_orphanage: [
    motif('Shelter perimeter', 'shock', 'Read the amber shock rim around the shelter.'),
    motif('Backbeam traverse', 'wall curtain', 'Use the gap as the back cannon sweeps.'),
    motif('Guardian’s vow', 'rings pocket', 'Hold the shelter opening. Approach at rest to signal a truce.')],
  highlands_sentinel_prime: [
    motif('Halo calibration', 'spiral', 'Track the missing facet as the halo rotates.'),
    motif('Fracture lattice', 'cross seek', 'Cross the lattice before the fragments can turn.'),
    motif('Final simulation', 'pocket curtain rings', 'Read the pocket, leave the fall line, then take the halo opening.')],
  arctic_white_screecher: [
    motif('Frost call', 'fan', 'Sidestep the flyer’s committed line.'),
    motif('Ice shelf descent', 'curtain seek', 'Clear the descending shelf before the tail turns.'),
    motif('Last whiteout', 'spiral shock curtain', 'Follow the curl, clear the crest, then leave the dive mark.')]
};

const tau = Math.PI * 2;
const wrap = angle => Math.atan2(Math.sin(angle),Math.cos(angle));
// Positions are relative to a fixed warning origin in the XZ plane. Positive X
// points down the surveyed escape lane. Each list is finite before pool admission.
export function beats(form) {
  if (['spiral','cross','cluster'].includes(form)) return 3;
  return ['rings','wall','curtain','pocket'].includes(form) ? 2 : 1;
}
export function formation(form, beat, refuge={x:6,z:0,held:false}) {
  const shots=[];
  const shot=(x,z,dx,dz,options={})=>shots.push({x,z,dx,dz,y:1,dy:0,life:2.1,...options});
  if (['radial','rings','shock','spiral','pocket','cluster'].includes(form)) {
    const n=form==='spiral'?9:form==='pocket'?24:16;
    for(let i=0;i<n;i++){
      const angle=wrap(i*tau/n + (form==='spiral'?.34:.10)*beat);
      if(Math.abs(angle)<.54)continue;
      const c=Math.cos(angle),s=Math.sin(angle),speed=form==='shock'?7.3:5.6;
      const r=form==='pocket'?10:.85;
      // Sector lines travel outwards or stop at an inner rim on inward beats.
      const inward=form==='pocket';
      shot(r*c,r*s,(inward?-1:1)*speed*c,(inward?-1:1)*speed*s,
        {y:form==='shock'?.65:1,life:inward?1.1:2.1});
    }
  } else if (['wall','cross','curtain'].includes(form)) {
    for(let i=-5;i<=5;i++){
      if(Math.abs(i)<2)continue;
      const lane=i*1.7;
      if(form==='curtain')shot(beat*3-2,lane,0,0,{y:8,dy:-8,life:1.15});
      else if(form==='cross'&&beat%2)shot(lane,-7,0,6);
      else shot(-7,lane,6,0);
    }
  } else {
    for(let i=-2;i<=2;i++){
      const a=i*.19;
      shot(.8,0,7*Math.cos(a),7*Math.sin(a),{homing:form==='seek'?.6:0});
    }
  }
  if (!refuge.held && (form==='fan'||form==='seek')) return shots;
  // Keep the marked refuge clear over each shot's entire horizontal path.
  return shots.filter(note=>{
    const qx=refuge.x-note.x,qz=refuge.z-note.z;
    const speed2=note.dx*note.dx+note.dz*note.dz;
    const t=speed2?Math.max(0,Math.min(note.life,(qx*note.dx+qz*note.dz)/speed2)):0;
    if(refuge.held)note.homing=0;
    return Math.hypot(qx-note.dx*t,qz-note.dz*t)>1.55;
  });
}
