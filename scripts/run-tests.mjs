#!/usr/bin/env node
/* `npm test`: run every default-gate suite, keep going after failures, then print a
 * summary and exit non-zero if anything failed.
 *
 * The suite list is the old `npm test` && chain. npm scripts in it are expanded
 * (recursively, splitting their own && chains) so that one failing command never
 * hides the result of the commands after it.
 *
 *   node scripts/run-tests.mjs                 # everything
 *   node scripts/run-tests.mjs --list          # show the expanded suites
 *   node scripts/run-tests.mjs --only picasso  # suites whose name/command contains "picasso"
 *   node scripts/run-tests.mjs --bail          # stop at the first failure (old behaviour)
 *
 * Strict wall-clock budgets are not part of this gate: see `npm run test:perf`. */
import { spawn } from 'node:child_process';
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

export const SUITES = [
  'npm run check', 'npm run test:navigation', 'npm run audit:animations', 'npm run test:adaptive', 'npm run test:picasso',
  'npm run test:gameplay-release', 'npm run test:persistence-certification', 'npm run test:network-recovery-certification',
  'npm run test:render-performance-certification', 'npm run test:renderer-ownership-certification',
  'npm run test:zek18', 'npm run test:zek18b', 'npm run test:zek18c', 'npm run test:zek18d', 'npm run test:zek19',
  'npm run test:zek20', 'npm run test:zek21', 'npm run test:zek22', 'node tests/audio-mix.test.mjs', 'npm run test:worldclaw',
  'node tests/azl-zeknova-adapter.test.cjs', 'node tests/azl-engine.test.cjs', 'node tests/w0o-identity-contract.test.cjs',
  'node tests/w0o-identity-integration.test.cjs', 'node tests/w0o1-perception-event-contract.test.cjs',
  'node tests/w0o1-perception-event-integration.test.cjs', 'node tests/stage1az2-prime-search-observability-contract.test.cjs',
  'npm run test:build', 'npm run test:frame-spikes', 'npm run test:runner',
];

export function expand(command, scripts, via = null, seen = new Set()) {
  const out = [];
  for (const part of command.split(/\s+&&\s+/)) {
    const m = part.trim().match(/^npm run ([\w:.-]+)$/);
    if (m && scripts[m[1]] !== undefined) {
      if (seen.has(m[1])) throw new Error(`npm script cycle at ${m[1]}`);
      out.push(...expand(scripts[m[1]], scripts, via ?? m[1], new Set([...seen, m[1]])));
    } else out.push({ group: via ?? part.trim(), command: part.trim() });
  }
  return out;
}

function run(command) {
  return new Promise((done) => {
    const started = Date.now();
    const child = spawn(command, { cwd: ROOT, shell: true, stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, FORCE_COLOR: '0' } });
    let output = '';
    const keep = (chunk) => { process.stdout.write(chunk); output += chunk; if (output.length > 400_000) output = output.slice(-200_000); };
    child.stdout.on('data', keep); child.stderr.on('data', keep);
    child.on('close', (code, signal) => done({ code: code ?? 1, signal, ms: Date.now() - started, output }));
  });
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const argv = process.argv.slice(2);
  const scripts = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')).scripts;
  // ZGE_TEST_SUITES (newline-separated commands) replaces the list; used by tests/run-tests.test.mjs.
  const list = process.env.ZGE_TEST_SUITES ? process.env.ZGE_TEST_SUITES.split('\n').filter(Boolean) : SUITES;
  let suites = list.flatMap((s) => expand(s, scripts));
  const only = argv.indexOf('--only');
  if (only >= 0) suites = suites.filter((s) => (s.group + ' ' + s.command).includes(argv[only + 1]));
  if (argv.includes('--list')) { for (const s of suites) console.log(`${s.group.padEnd(40)} ${s.command}`); process.exit(0); }

  const results = [];
  for (const [i, suite] of suites.entries()) {
    console.log(`\n━━ [${i + 1}/${suites.length}] ${suite.group}: ${suite.command}`);
    const r = await run(suite.command);
    results.push({ ...suite, ...r });
    if (r.code !== 0) console.log(`✘ FAILED (exit ${r.code}${r.signal ? ', ' + r.signal : ''}) — continuing`);
    if (r.code !== 0 && argv.includes('--bail')) break;
  }

  const failed = results.filter((r) => r.code !== 0);
  const total = results.reduce((a, r) => a + r.ms, 0);
  console.log('\n━━ Test summary');
  for (const r of results) console.log(`${r.code === 0 ? '✔' : '✘'} ${(r.ms / 1000).toFixed(1).padStart(6)} s  ${r.group === r.command ? r.command : `${r.group} › ${r.command}`}`);
  console.log(`\n${results.length - failed.length}/${results.length} passed, ${failed.length} failed, ${(total / 1000).toFixed(1)} s`);
  if (failed.length) {
    console.log('\nFailures (last lines of output):');
    for (const r of failed) console.log(`\n✘ ${r.command}\n` + r.output.trimEnd().split('\n').slice(-15).map((l) => '    ' + l).join('\n'));
  }
  if (process.env.ZGE_TEST_SUMMARY) {
    mkdirSync(dirname(resolve(process.env.ZGE_TEST_SUMMARY)), { recursive: true });
    writeFileSync(process.env.ZGE_TEST_SUMMARY, JSON.stringify(results.map(({ output, ...r }) => r), null, 2));
  }
  process.exit(failed.length ? 1 : 0);
}
