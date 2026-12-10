// `npm run build` contract: hashed, minified, code-split bundle with module identity preserved.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { test } from 'node:test';

const ROOT = resolve(import.meta.dirname, '..');
const out = mkdtempSync(join(tmpdir(), 'zeknova-build-'));
test.after(() => rmSync(out, { recursive: true, force: true }));
execFileSync(process.execPath, ['scripts/build.mjs', '--no-assets', '--out', out], { cwd: ROOT, stdio: 'pipe' });
const manifest = JSON.parse(readFileSync(join(out, 'build-manifest.json'), 'utf8'));
const html = readFileSync(join(out, 'index.html'), 'utf8');
const chunks = readdirSync(join(out, 'build')).filter((f) => f.endsWith('.js'));

test('index.html loads the hashed bundle and keeps the import map', () => {
  assert.match(html, /<script type="module" src="\.\/build\/main-[A-Z0-9]{8}\.js"><\/script>/);
  assert.doesNotMatch(html, /src\/main\.js/);
  assert.match(html, /<script type="importmap">/);
  assert.match(html, /"three": "\.\/node_modules\/three\/build\/three\.module\.min\.js"/);
  assert.ok(existsSync(join(out, manifest.entry)));
});

test('bundle is minified, split and precompressed', () => {
  assert.ok(chunks.length > 1, 'dynamic imports are code-split');
  for (const f of chunks) {
    assert.match(f, /^(main|chunk)-[A-Z0-9]{8}\.js$/);
    assert.ok(existsSync(join(out, 'build', f + '.br')) && existsSync(join(out, 'build', f + '.gz')));
  }
  assert.ok(manifest.bundledSourceModules > 150);
  const entry = readFileSync(join(out, manifest.entry), 'utf8');
  assert.doesNotMatch(entry, /\n\s+(const|let|function|await) /, 'entry is minified (no indented statements)');
  assert.doesNotMatch(entry, /ZGE-01: ZekNova now boots/, 'comments stripped');
});

test('legacy runtime stays external and shared modules keep their URLs', () => {
  const all = chunks.map((f) => readFileSync(join(out, 'build', f), 'utf8')).join('\n');
  assert.doesNotMatch(all, /import\.meta\.url/, 'import.meta.url rewritten to original source URLs');
  assert.match(all, /assets\/index-02987539\.js\?v=/, 'legacy bundle still loaded by URL');
  assert.match(all, /"\.\.\/assets\/vendor\/three\.module\.min\.js"/, 'vendored three is a single external instance');
  for (const shared of ['src/game/Enemies.js', 'src/game/Player.js', 'packages/assets/src/threeAssetService.js']) {
    assert.ok(manifest.sharedModules.includes(shared), shared);
    assert.ok(existsSync(join(out, shared)), shared + ' emitted at original path');
    assert.match(all, new RegExp('"\\.\\./' + shared.replace(/[./]/g, (c) => '\\' + c) + '"'), shared + ' imported by URL');
  }
  assert.ok(manifest.registrySpecifiers >= 40, 'compat importModule() targets are bundled');
});

test('hashed output gets immutable caching and compression; index.html stays no-cache', () => {
  const rules = readFileSync(join(out, 'build/.htaccess'), 'utf8');
  assert.match(rules, /max-age=31536000, immutable/);
  assert.match(rules, /Content-Encoding br/);
  assert.match(rules, /Content-Encoding gzip/);
  const root = readFileSync(join(out, '.htaccess'), 'utf8');
  assert.match(root, /FilesMatch "\\\.\(\?:html\|php\)\$"[\s\S]*no-store, no-cache/);
});
