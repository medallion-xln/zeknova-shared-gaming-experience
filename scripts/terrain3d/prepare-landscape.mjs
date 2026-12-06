import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { decodeTerrain3DHeightmap } from '../../src/authoring/Terrain3DHeightmap.js';
import { landscapeRefinementWeight, landscapeSample, prepareLandscapeSampling } from '../../src/authoring/WorldLandscape.js';

const [worldPath, workDir, requestedRevision, mode] = process.argv.slice(2);
if (!worldPath || !workDir || (mode && mode !== '--stage')) {
  throw new Error('Usage: node scripts/terrain3d/prepare-landscape.mjs WORLD_RECORD GODOT_DIR [REVISION] [--stage]');
}
const stageProfiles = {
  'zeknova-ancient-convergence': { seed: 646, frequency: .044, aspect: 1.55, relief: 1.4, smoothing: .95, terrace: .7, bench: .17 },
  'zeknova-ashfall-meridian': { seed: 112, frequency: .056, aspect: .62, relief: 1.4, smoothing: 1.08, terrace: 1.05, bench: .24 },
  'zeknova-eclipse-basin': { seed: 417, frequency: .039, aspect: .78, relief: 1.55, smoothing: 1.04, terrace: .8, bench: .18 },
  'zeknova-shattered-frontier': { seed: 803, frequency: .05, aspect: .54, relief: 1.48, smoothing: .94, terrace: .85, bench: .21 },
  'zeknova-verdant-reclamation': { seed: 291, frequency: .032, aspect: 1.27, relief: 1.15, smoothing: .80, terrace: .56, bench: .12 },
};
const record = JSON.parse((await readFile(worldPath, 'utf8')).split('\n', 2)[1]);
const project = record.versions[requestedRevision ?? record.published]?.project;
const landscape = project?.metadata.game.landscape;
if (!landscape) throw new Error('The chosen world revision has no authored landscape.');
const profile = mode ? stageProfiles[record.id] : null;
if (mode && !profile) throw new Error('No stage profile is available for ' + record.id);
prepareLandscapeSampling(project);
const size = 256, origin = -128, water = -.35;
const height = Buffer.alloc(size * size * 4), weight = Buffer.alloc(size * size * 4);
const previous = profile && project.metadata.game.terrain3d
  ? decodeTerrain3DHeightmap(project.metadata.game.terrain3d)
  : null;
const sites = profile ? [...landscape.arenas, ...landscape.plots] : [];
for (let z = 0; z < size; z++) for (let x = 0; x < size; x++) {
  const px = x + origin, pz = z + origin;
  const sample = landscapeSample(landscape, px, pz, water);
  const at = (z * size + x) * 4;
  const siteClearance = sites.reduce((distance, [sx, sz]) => Math.min(distance, Math.hypot(px - sx, pz - sz)), Infinity);
  const feather = Math.max(0, Math.min(1, (siteClearance - 8) / 5));
  height.writeFloatLE(previous?.(px, pz, sample.h) ?? sample.h, at);
  weight.writeFloatLE(landscapeRefinementWeight(sample, px, pz, water) * feather * feather * (3 - 2 * feather), at);
}
await mkdir(workDir, { recursive: true });
await writeFile(join(workDir, 'base.f32'), height);
await writeFile(join(workDir, 'sculpt-mask.f32'), weight);
await writeFile(join(workDir, 'sculpt-profile.json'), JSON.stringify(profile ?? {}));
