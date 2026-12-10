/** Original in-place run clips exported without their duplicate mesh and textures. */
export const COMPACT_RUN_CLIPS = Object.freeze(Object.fromEntries([
  'captain-mech',
  'zeknovan-juggernaut',
  'zeknovan-saboteur',
  'zeknovan-skyray',
  'zeknovan-spitter',
  'zeknovan-stalker',
].map(rig => [`./assets/models/${rig}-run.glb`, `./assets/models/motion/${rig}-run.glb`])));
