import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { GLTFLoader } from '../../assets/vendor/GLTFLoader.js';
import { MeshoptDecoder } from '../../assets/vendor/meshopt_decoder.module.js';
import { Texture } from '../../assets/vendor/three.module.min.js';
import { COMPACT_RUN_CLIPS } from '../../src/game/animation/RunClips.js';

globalThis.self ??= globalThis;
globalThis.createImageBitmap ??= async () => ({ width: 1, height: 1, close() {} });
const root = new URL('../../', import.meta.url);
const extractor = fileURLToPath(new URL('../extract-animation-glb.mjs', import.meta.url));
const [evidence, mode] = process.argv.slice(2);
await MeshoptDecoder.ready;
const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).setKTX2Loader({
  load(_url, onLoad) { queueMicrotask(() => onLoad(new Texture())); },
});
async function decode(path) {
  const bytes = await readFile(new URL(path, root));
  const decoded = await loader.parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), '');
  return { bytes: bytes.length, ...decoded };
}

const rows = [];
for (const [sourcePath, clipPath] of Object.entries(COMPACT_RUN_CLIPS)) {
  if (mode !== '--verify') {
    execFileSync(process.execPath, [extractor, fileURLToPath(new URL(sourcePath, root)), fileURLToPath(new URL(clipPath, root))], { stdio: 'inherit' });
  }
  const original = await decode(sourcePath);
  const compact = await decode(clipPath);
  assert.equal(original.animations.length, 1);
  assert.equal(compact.animations.length, 1);
  const [reference] = original.animations;
  const [candidate] = compact.animations;
  assert.equal(candidate.name, reference.name);
  assert.equal(candidate.duration, reference.duration);
  assert.ok(candidate.duration > 0 && candidate.duration < 30);
  assert.equal(candidate.tracks.length, reference.tracks.length);
  for (const [index, track] of candidate.tracks.entries()) {
    const expected = reference.tracks[index];
    assert.equal(track.name, expected.name);
    assert.equal(track.getInterpolation(), expected.getInterpolation());
    assert.deepEqual(track.times, expected.times);
    assert.deepEqual(track.values, expected.values);
    assert.ok(track.values.every(Number.isFinite));
    assert.ok(track.times.every((time, i) => Number.isFinite(time) && time >= 0 && (i === 0 || time > track.times[i - 1])));
  }
  compact.scene.traverse(node => assert.ok(!node.isMesh));
  rows.push({ sourcePath, clipPath, action: 'run', clip: candidate.name, seconds: candidate.duration,
    tracks: candidate.tracks.length, fullBytes: original.bytes, compactBytes: compact.bytes, identicalSamples: true });
}
if (evidence) await writeFile(evidence, JSON.stringify(rows, null, 2) + '\n');
console.log(`${rows.length} motion-only GLBs match their source tracks and samples exactly`);
