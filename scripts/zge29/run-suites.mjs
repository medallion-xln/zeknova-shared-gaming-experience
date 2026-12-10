// ZGE-29: run every unit/engine suite individually and record exit codes (no && short-circuit).
// usage: node scripts/zge29/run-suites.mjs <outDir>
import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
const root = new URL('../../', import.meta.url).pathname, out = process.argv[2];
mkdirSync(out, { recursive: true });
const pkg = JSON.parse(readFileSync(root + 'package.json', 'utf8'));
const expand = s => s.split('&&').map(x => x.trim()).flatMap(c => { const m = c.match(/^npm run (\S+)$/); return m ? expand(pkg.scripts[m[1]]) : [c]; });
const cmds = [...new Set([...expand(pkg.scripts.test), 'node --test --test-concurrency=1 packages/*/test/*.test.mjs'])];
const results = [];
for (const [i, cmd] of cmds.entries()) {
  const t0 = Date.now();
  const r = spawnSync('/bin/sh', ['-c', cmd], { cwd: root, encoding: 'utf8', maxBuffer: 1 << 27, timeout: 900000 });
  const text = (r.stdout || '') + (r.stderr || '');
  writeFileSync(`${out}/${String(i).padStart(2, '0')}.log`, `$ ${cmd}\n${text}`);
  const pass = text.match(/# pass (\d+)/)?.[1], fail = text.match(/# fail (\d+)/)?.[1];
  results.push({ i, cmd, code: r.status, signal: r.signal, ms: Date.now() - t0, pass: pass && +pass, fail: fail && +fail, tail: text.trim().split('\n').slice(-3).join(' | ').slice(0, 300) });
  writeFileSync(`${out}/summary.json`, JSON.stringify(results, null, 1));
  console.log(r.status === 0 ? 'PASS' : 'FAIL', cmd);
}
