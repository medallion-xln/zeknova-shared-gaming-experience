// scripts/run-tests.mjs keeps every suite of the old && chain and does not stop at a failure.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { test } from 'node:test';
import { SUITES, expand } from '../scripts/run-tests.mjs';

const ROOT = resolve(import.meta.dirname, '..');
const scripts = JSON.parse(readFileSync(resolve(ROOT, 'package.json'), 'utf8')).scripts;
// The `npm test` chain as it was before the runner (perf/1-production-build).
const OLD_CHAIN = 'npm run check && npm run test:navigation && npm run audit:animations && npm run test:adaptive && npm run test:picasso && npm run test:gameplay-release && npm run test:persistence-certification && npm run test:network-recovery-certification && npm run test:render-performance-certification && npm run test:renderer-ownership-certification && npm run test:zek18 && npm run test:zek18b && npm run test:zek18c && npm run test:zek18d && npm run test:zek19 && npm run test:zek20 && npm run test:zek21 && npm run test:zek22 && node tests/audio-mix.test.mjs && npm run test:worldclaw && node tests/azl-zeknova-adapter.test.cjs && node tests/azl-engine.test.cjs && node tests/w0o-identity-contract.test.cjs && node tests/w0o-identity-integration.test.cjs && node tests/w0o1-perception-event-contract.test.cjs && node tests/w0o1-perception-event-integration.test.cjs && node tests/stage1az2-prime-search-observability-contract.test.cjs && npm run test:build';

test('runner covers exactly the commands of the old chain (plus its own and the frame-spike tests)', () => {
  const now = SUITES.flatMap((s) => expand(s, scripts)).map((s) => s.command).filter((c) => !c.includes('tests/run-tests.test.mjs') && !c.includes('tests/frame-spikes.test.mjs'));
  const before = expand(OLD_CHAIN, scripts).map((s) => s.command);
  assert.deepEqual(now, before);
  assert.ok(now.length >= 50, `${now.length} leaf commands`);
  assert.ok(now.includes('node tests/picasso-performance-report.mjs'), 'perf report stays in the gate in median mode');
});

test('npm test uses the runner and strict budgets live in test:perf', () => {
  assert.equal(scripts.test, 'node scripts/run-tests.mjs');
  assert.match(scripts['test:perf'], /picasso-performance-report\.mjs --strict/);
});

test('a failing suite does not stop later suites, and the exit code is non-zero', () => {
  const fake = { a: 'node -e "process.exit(3)" && node -e "console.log(\'after-in-chain\')"' };
  const leaves = expand('npm run a && node -e "1"', fake);
  assert.deepEqual(leaves.map((l) => l.group), ['a', 'a', 'node -e "1"']);
  const ZGE_TEST_SUITES = ['node -e "process.exit(3)"', 'node -e "console.log(\'second-suite-ran\')"'].join('\n');
  const r = spawnSync(process.execPath, ['scripts/run-tests.mjs'], { cwd: ROOT, encoding: 'utf8', env: { ...process.env, ZGE_TEST_SUITES } });
  assert.equal(r.status, 1);
  assert.match(r.stdout, /second-suite-ran/);
  assert.match(r.stdout, /1\/2 passed, 1 failed/);
  const bail = spawnSync(process.execPath, ['scripts/run-tests.mjs', '--bail'], { cwd: ROOT, encoding: 'utf8', env: { ...process.env, ZGE_TEST_SUITES } });
  assert.equal(bail.status, 1);
  assert.doesNotMatch(bail.stdout, /second-suite-ran\n/);
});
