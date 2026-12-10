// ZGE-29: run a newline-separated list of test files individually. usage: node run-list.mjs <list> <outDir>
import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
const root = new URL('../../', import.meta.url).pathname, [list, out] = process.argv.slice(2);
mkdirSync(out, { recursive: true }); const results = [];
for (const f of readFileSync(list, 'utf8').split('\n').filter(Boolean)) {
  const t0 = Date.now(), cmd = f.endsWith('.mjs') && /^(aim|runtime|sdk|world|zge)/.test(f) ? ['--test', 'tests/' + f] : ['tests/' + f];
  const r = spawnSync('node', cmd, { cwd: root, encoding: 'utf8', maxBuffer: 1 << 27, timeout: 600000 });
  const text = (r.stdout || '') + (r.stderr || ''); writeFileSync(`${out}/${f}.log`, text);
  results.push({ f, code: r.status, signal: r.signal, ms: Date.now() - t0, pass: +(text.match(/# pass (\d+)/)?.[1] ?? NaN), fail: +(text.match(/# fail (\d+)/)?.[1] ?? NaN), tail: text.trim().split('\n').slice(-4).join(' | ').slice(0, 400) });
  writeFileSync(`${out}/summary.json`, JSON.stringify(results, null, 1)); console.log(r.status === 0 ? 'PASS' : 'FAIL', f);
}
