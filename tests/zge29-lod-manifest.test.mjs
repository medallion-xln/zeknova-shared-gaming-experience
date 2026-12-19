// ZGE-29 D007: every model the runtime resolves to an LOD tier must ship all three tier files.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { resolveModelLodPath } from '../assets/model-lod-manifest.js';
const root = new URL('../', import.meta.url);
const manifest = readFileSync(new URL('assets/model-lod-manifest.js', root), 'utf8');
const declared = [...manifest.slice(manifest.indexOf('new Set(['), manifest.indexOf(']);')).matchAll(/^\s*"([^"]+\.glb)"/gm)].map(m => m[1]);

test('LOD manifest declares models', () => assert.ok(declared.length >= 10, `parsed ${declared.length}`));
test('the foreground Lieutenant walker keeps its original rig at every graphics quality', () => {
  const path = '/assets/models/lieutenant-mech-walk.glb';
  assert.ok(existsSync(new URL(path.slice(1), root)));
  for (const quality of ['low', 'medium', 'high']) assert.equal(resolveModelLodPath(path, quality), path);
});
test('every declared LOD model ships its source and high/medium/low tiers', () => {
  const missing = [];
  for (const path of declared) for (const file of [path, ...['high', 'medium', 'low'].map(t => path.replace(/\.glb$/, `.${t}.glb`))])
    if (!existsSync(new URL('assets/models/' + file, root))) missing.push(file);
  assert.deepEqual(missing, []);
});
