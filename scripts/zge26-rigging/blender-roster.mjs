import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const [inventory, output] = process.argv.slice(2);
assert(inventory && output, 'Provide inventory and report paths');
const root = new URL('../../', import.meta.url);
const transform = fileURLToPath(new URL('node_modules/.bin/gltf-transform', root));
const pipeline = fileURLToPath(new URL('./blender_pipeline.py', import.meta.url));
const blender = process.env.ZGE_BLENDER ?? 'blender';
const { assets, characters } = JSON.parse(await readFile(inventory));
const models = [...new Set(characters.map(record => record.model).filter(Boolean))];
const temporary = await mkdtemp(join(tmpdir(), 'zge-rig-audit-'));
const rows = [];
try {
  for (const model of models) {
    const source = fileURLToPath(new URL(model, root));
    const decoded = join(temporary, rows.length + '.glb');
    const row = { model, sha256: Object.values(assets).find(asset => asset.path === model)?.sha256 };
    rows.push(row);
    try {
      execFileSync(transform, ['dequantize', source, decoded], { stdio: 'pipe' });
      const log = execFileSync(blender, ['-b', '--python-exit-code', '1', '--python', pipeline, '--', 'pose-audit', decoded], { encoding: 'utf8' });
      const result = log.split('\n').find(line => line.startsWith('ZGE26_BLENDER '));
      assert(result, 'Blender audit output is missing');
      row.result = JSON.parse(result.slice('ZGE26_BLENDER '.length));
      assert(row.result.meshes > 0 && row.result.vertices > 0);
      row.status = 'IMPORTED';
    } catch (error) {
      row.status = 'REVIEW_REQUIRED';
      row.error = String(error.stdout ?? error.message).split('\n').filter(Boolean).slice(-4).join('\n');
    }
    console.log(model, row.status);
  }
  const report = { blender: execFileSync(blender, ['--version'], { encoding: 'utf8' }).split('\n')[0], rows };
  await writeFile(output, JSON.stringify(report, null, 2) + '\n');
  if (rows.some(row => row.status !== 'IMPORTED')) process.exitCode = 1;
} finally { await rm(temporary, { recursive: true, force: true }); }
