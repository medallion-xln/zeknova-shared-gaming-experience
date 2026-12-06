import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { GLTFLoader } from '../../assets/vendor/GLTFLoader.js';
import { MeshoptDecoder } from '../../assets/vendor/meshopt_decoder.module.js';
import { PropertyBinding, Texture } from '../../assets/vendor/three.module.min.js';

const [inventory, output] = process.argv.slice(2);
assert(inventory && output, 'Provide inventory and output paths');
const root = new URL('../../', import.meta.url);
const manifest = JSON.parse(await readFile(inventory));
globalThis.self ??= globalThis;
globalThis.createImageBitmap ??= async () => ({ width: 1, height: 1, close() {} });
await MeshoptDecoder.ready;
const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).setKTX2Loader({
  load(_url, onLoad) { queueMicrotask(() => onLoad(new Texture())); },
});
const results = [];
for (const asset of Object.values(manifest.assets)) {
  const row = { path: asset.path, quarantineExpected: Boolean(asset.quarantined), clips: [], issues: [] };
  results.push(row);
  let parsed;
  try {
    const data = await readFile(fileURLToPath(new URL(asset.path, root)));
    parsed = await loader.parseAsync(data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength), '');
    for (const clip of parsed.animations) {
      const issues = [];
      if (!Number.isFinite(clip.duration) || clip.duration < .01 || clip.duration > 30) issues.push('duration');
      if (!clip.tracks.length) issues.push('no_tracks');
      for (const track of clip.tracks) {
        if (!track.values.every(Number.isFinite)) issues.push('nonfinite_values');
        if (!track.times.every((time, index) => Number.isFinite(time) && time >= 0 && (!index || time >= track.times[index - 1]))) {
          issues.push('unusable_timestamps');
        }
        const node = PropertyBinding.parseTrackName(track.name).nodeName;
        if (!PropertyBinding.findNode(parsed.scene, node)) issues.push('unbound_track:' + node);
      }
      row.clips.push({ name: clip.name, seconds: Number.isFinite(clip.duration) ? clip.duration : null,
        tracks: clip.tracks.length, issues: [...new Set(issues)] });
    }
    parsed.scene.traverse(node => {
      if (!node.isSkinnedMesh) return;
      const weights = node.geometry.getAttribute('skinWeight');
      const indices = node.geometry.getAttribute('skinIndex');
      const nBones = node.skeleton.bones.length;
      if (!weights || !indices || weights.count !== indices.count || !nBones) {
        row.issues.push('missing_skin_stream:' + node.name);
        return;
      }
      let unweighted = 0, unnormalized = 0, invalidIndex = 0;
      for (let index = 0; index < weights.count; index++) {
        const values = [weights.getX(index), weights.getY(index), weights.getZ(index), weights.getW(index)];
        const joints = [indices.getX(index), indices.getY(index), indices.getZ(index), indices.getW(index)];
        const sum = values.reduce((a, b) => a + b, 0);
        if (sum < 1e-5) unweighted++;
        else if (!Number.isFinite(sum) || Math.abs(sum - 1) > .02) unnormalized++;
        if (joints.some((joint, influence) => values[influence] > 1e-5 && (!Number.isInteger(joint) || joint < 0 || joint >= nBones))) invalidIndex++;
      }
      if (unweighted || unnormalized || invalidIndex) row.issues.push({ node: node.name, unweighted, unnormalized, invalidIndex });
    });
  } catch (error) { row.issues.push(error.message); }
  finally {
    const owned = new Set();
    parsed?.scene.traverse(node => {
      if (node.geometry) owned.add(node.geometry);
      if (node.skeleton) owned.add(node.skeleton);
      for (const material of [node.material].flat().filter(Boolean)) {
        owned.add(material);
        for (const value of Object.values(material)) if (value?.isTexture) owned.add(value);
      }
    });
    for (const item of owned) item.dispose();
  }
  const badClips = row.clips.filter(item => item.issues.length);
  row.status = row.issues.length || badClips.length ? (row.quarantineExpected ? 'QUARANTINED' : 'REVIEW_REQUIRED') : 'PASS';
}
const report = { schema: 'ZGE26_DECODED_ASSET_AUDIT_V1',
  scope: 'GLTFLoader skeletal and timing decode. Material images use headless stubs.',
  assets: results, decodedClips: results.flatMap(row => row.clips).length,
  cleanClips: results.flatMap(row => row.clips.filter(item => !item.issues.length)).length };
await writeFile(output, JSON.stringify(report, null, 2) + '\n');
console.log(JSON.stringify({ assets: results.length, decodedClips: report.decodedClips, cleanClips: report.cleanClips,
  flagged: results.filter(row => row.status !== 'PASS').map(row => [row.path, row.status]) }));
if (results.some(row => row.status === 'REVIEW_REQUIRED')) process.exitCode = 1;
