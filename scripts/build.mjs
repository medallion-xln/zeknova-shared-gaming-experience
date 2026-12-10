#!/usr/bin/env node
/* Production build: `npm run build` → dist/ (deployable to medallionxln.com/zeknova/).
 *
 * The game boots from src/main.js, which pulls ~220 unminified ES modules, many of
 * them through runtime string imports (packages/zeknova-compat importModule(...)).
 * This script bundles that graph with esbuild (minified, code-split, hashed) while
 * keeping every module that the legacy runtime also imports at its original URL, so
 * the browser still sees exactly one instance of each shared module.
 *
 * Module identity rules (the reason this is more than `esbuild src/main.js`):
 *  - assets/**            stays external at its original URL (legacy runtime
 *                         assets/index-02987539.js, vendored three.module.min.js,
 *                         model/environment runtimes and their ?v= importmap aliases).
 *  - "three" (bare)       stays external and resolves through index.html's importmap.
 *  - SHARED modules       = src/ and packages/ files the legacy assets/*.js import
 *                         (BossSystem, Enemies, Player, threeAssetService, ...) plus
 *                         their transitive imports. They are emitted unbundled and
 *                         minified at their original paths; bundled code imports them
 *                         by URL, keeping any ?v= query exactly as written.
 *  - import.meta.url      in bundled modules is rewritten to the module's original
 *                         source URL (resolved against document.baseURI), so every
 *                         `new URL('../../assets/...', import.meta.url)` keeps working.
 *  - importModule(path)   specifiers from packages/zeknova-compat are compiled into a
 *                         registry of literal dynamic imports, so they are bundled too.
 *
 * Usage: node scripts/build.mjs [--no-assets] [--sourcemap] [--out <dir>]
 *   --no-assets   skip copying assets/ (fast rebuilds while iterating on code)
 *   --sourcemap   emit external source maps next to the hashed bundles
 *   --out <dir>   write somewhere other than dist/ (used by tests/production-build.test.mjs)
 */
import * as esbuild from 'esbuild';
import { cp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { brotliCompressSync, constants as zlib, gzipSync } from 'node:zlib';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const argv = process.argv.slice(2);
const args = new Set(argv);
const outArg = argv.indexOf('--out');
const DIST = outArg >= 0 ? resolve(argv[outArg + 1]) : join(ROOT, 'dist');
const OUT = join(DIST, 'build');            // hashed, immutable bundle output
const ASSETS = join(ROOT, 'assets');
const started = Date.now();

const posix = (p) => p.split(sep).join('/');
const rel = (abs) => posix(relative(ROOT, abs));
const inside = (abs, dir) => abs === dir || abs.startsWith(dir + sep);
const splitQuery = (spec) => { const i = spec.search(/[?#]/); return i < 0 ? [spec, ''] : [spec.slice(0, i), spec.slice(i)]; };
const isSource = (abs) => /\.m?js$/.test(abs) && !inside(abs, join(ROOT, 'node_modules')) && !inside(abs, ASSETS);

/* ---------- 1. SHARED: source modules the legacy runtime imports by URL ---------- */
async function legacySourceImports() {
  const found = new Set();
  for (const name of await readdir(ASSETS)) {
    if (!name.endsWith('.js')) continue;
    const text = await readFile(join(ASSETS, name), 'utf8');
    for (const m of text.matchAll(/(?:from\s*|import\s*\(\s*)["']((?:\.\.\/)+(?:src|packages)\/[^"']+)["']/g)) {
      const [path] = splitQuery(m[1]);
      const abs = resolve(ASSETS, path);
      if (existsSync(abs)) found.add(abs);
    }
  }
  return [...found];
}

// Resolve relative specifiers ourselves so "?v=" cache-busters never reach esbuild's resolver.
function resolveRelative(spec, resolveDir) {
  const [path, query] = splitQuery(spec);
  return { abs: resolve(resolveDir, path), query };
}

async function sharedClosure(entries) {
  const result = await esbuild.build({
    entryPoints: entries, bundle: true, write: false, metafile: true, format: 'esm', outdir: '/tmp/zk-shared', logLevel: 'silent',
    plugins: [{ name: 'shared-scan', setup(b) {
      b.onResolve({ filter: /.*/ }, (a) => {
        if (a.kind === 'entry-point') return;
        if (!a.path.startsWith('.') && !a.path.startsWith('/')) return { path: a.path, external: true };
        const { abs } = resolveRelative(a.path, a.resolveDir);
        if (!isSource(abs)) return { path: abs, external: true };
        return { path: abs };
      });
    } }],
  });
  return new Set(Object.keys(result.metafile.inputs).map((p) => resolve(ROOT, p)).filter(isSource));
}

/* ---------- 2. importModule() registry from packages/zeknova-compat ---------- */
async function compatSpecifiers() {
  const dir = join(ROOT, 'packages/zeknova-compat/src');
  const specs = new Set(), missing = [];
  for (const name of await readdir(dir)) {
    if (!name.endsWith('.js')) continue;
    const text = await readFile(join(dir, name), 'utf8');
    for (const m of text.matchAll(/["'`](\.\.?\/[^"'`\s$]+?\.m?js(?:\?[^"'`\s$]*)?)["'`]/g)) {
      const [path] = splitQuery(m[1]);
      if (/\/X\.js$/.test(path)) continue; // placeholder in a doc comment
      if (existsSync(resolve(ROOT, 'src', path))) specs.add(m[1]);
      else if (!existsSync(resolve(dir, path))) missing.push(`${name}: ${m[1]}`); // package-internal imports are bundled normally
    }
  }
  return { specs: [...specs].sort(), missing };
}

function registrySource(specs) {
  const cases = specs.map((s) => `    case ${JSON.stringify(s)}: return import(${JSON.stringify(s)});`).join('\n');
  return `// Generated by scripts/build.mjs: literal imports for packages/zeknova-compat importModule().
export function zkImport(specifier) {
  switch (specifier) {
${cases}
    default:
      console.warn("[zeknova build] importModule specifier not in the bundle registry; loading source copy:", specifier);
      return import(new URL(specifier, new URL("./src/", document.baseURI)).href);
  }
}
`;
}

/* ---------- 3. bundle ---------- */
function externalUrl(abs, query) {
  // Bundle chunks all live in dist/build/, so original repo paths are one level up.
  return posix(relative(OUT, join(DIST, relative(ROOT, abs)))) + query;
}

const MAIN_IMPORT_MODULE = 'importModule: (specifier) => import(specifier)';

function gamePlugin(shared, specs) {
  return { name: 'zeknova', setup(b) {
    b.onResolve({ filter: /^zeknova:registry$/ }, () => ({ path: 'registry', namespace: 'zeknova' }));
    b.onLoad({ filter: /.*/, namespace: 'zeknova' }, () => ({ contents: registrySource(specs), resolveDir: join(ROOT, 'src'), loader: 'js' }));
    b.onResolve({ filter: /.*/ }, (a) => {
      if (a.kind === 'entry-point' || a.namespace === 'zeknova' && a.path === 'registry') return;
      if (a.path === 'three' || a.path.startsWith('three/')) return { path: a.path, external: true };
      if (!a.path.startsWith('.') && !a.path.startsWith('/')) return; // other bare specifiers: let esbuild resolve
      const { abs, query } = resolveRelative(a.path, a.resolveDir);
      if (inside(abs, ASSETS) || inside(abs, join(ROOT, 'node_modules')) || shared.has(abs)) return { path: externalUrl(abs, query), external: true };
      if (!existsSync(abs)) return { errors: [{ text: `Cannot resolve ${a.path} from ${rel(a.importer)}` }] };
      return { path: abs };
    });
    b.onLoad({ filter: /\.m?js$/ }, async (a) => {
      if (!isSource(a.path)) return;
      let contents = await readFile(a.path, 'utf8');
      if (a.path === join(ROOT, 'src/main.js')) {
        if (!contents.includes(MAIN_IMPORT_MODULE)) throw new Error(`src/main.js no longer contains "${MAIN_IMPORT_MODULE}"; update scripts/build.mjs`);
        contents = `import { zkImport as __zkImport } from "zeknova:registry";\n` + contents.replace(MAIN_IMPORT_MODULE, 'importModule: (specifier) => __zkImport(specifier)');
      }
      if (contents.includes('import.meta.url')) {
        contents = contents.replaceAll('import.meta.url', `new URL(${JSON.stringify('./' + rel(a.path))}, document.baseURI).href`);
      }
      return { contents, loader: 'js' };
    });
  } };
}

/* ---------- 4. copy deployable tree ---------- */
const COPY = ['api', 'platform', 'examples', 'packages', 'src', 'azl', 'games', 'index.php', 'version.php', '.htaccess',
  'node_modules/three/build', 'node_modules/three/examples/jsm',
  // Fetched by URL at runtime (src/game/physics/JoltProjectileQueries.js imports it by relative path).
  'node_modules/jolt-physics/dist/jolt-physics.wasm.js', 'node_modules/jolt-physics/dist/jolt-physics.wasm.wasm'];
async function copyTree() {
  for (const item of COPY) {
    const src = join(ROOT, item);
    if (!existsSync(src)) continue;
    await mkdir(dirname(join(DIST, item)), { recursive: true });
    await cp(src, join(DIST, item), { recursive: true, filter: (s) => !/(^|\/)(\.DS_Store|\.env(\.[^/]*)?)$/.test(s) && !/\/packages\/[^/]+\/test(\/|$)/.test(s) });
  }
  // Data is written at runtime by the PHP API; ship only its deny rules.
  await mkdir(join(DIST, 'data'), { recursive: true });
  if (existsSync(join(ROOT, 'data/.htaccess'))) await cp(join(ROOT, 'data/.htaccess'), join(DIST, 'data/.htaccess'));
  if (!args.has('--no-assets')) {
    // source-art holds .blend/authoring files that the runtime never fetches.
    await cp(ASSETS, join(DIST, 'assets'), { recursive: true, filter: (s) => !inside(s, join(ASSETS, 'source-art')) && !s.endsWith('.DS_Store') });
  }
}

/* ---------- 5. compression + cache rules for hashed output ---------- */
const BUILD_HTACCESS = `# Generated by scripts/build.mjs. Everything in build/ is content-hashed and immutable.
<IfModule mod_headers.c>
  <FilesMatch "\\.(?:js|css|map)(?:\\.br|\\.gz)?$">
    Header always set Cache-Control "public, max-age=31536000, immutable"
    Header always unset Pragma
    Header always unset Expires
    Header append Vary Accept-Encoding
  </FilesMatch>
</IfModule>

# Serve the precompressed .br / .gz siblings when the client accepts them.
<IfModule mod_rewrite.c>
  RewriteEngine On
  RewriteCond %{HTTP:Accept-Encoding} br
  RewriteCond %{REQUEST_FILENAME}.br -f
  RewriteRule ^(.+\\.(?:js|css))$ $1.br [L]
  RewriteCond %{HTTP:Accept-Encoding} gzip
  RewriteCond %{REQUEST_FILENAME}.gz -f
  RewriteRule ^(.+\\.(?:js|css))$ $1.gz [L]
</IfModule>
<FilesMatch "\\.js\\.(?:br|gz)$">
  ForceType text/javascript
</FilesMatch>
<FilesMatch "\\.css\\.(?:br|gz)$">
  ForceType text/css
</FilesMatch>
<FilesMatch "\\.br$">
  <IfModule mod_headers.c>
    Header set Content-Encoding br
  </IfModule>
  <IfModule mod_env.c>
    SetEnv no-gzip 1
    SetEnv no-brotli 1
  </IfModule>
</FilesMatch>
<FilesMatch "\\.gz$">
  <IfModule mod_headers.c>
    Header set Content-Encoding gzip
  </IfModule>
  <IfModule mod_env.c>
    SetEnv no-gzip 1
    SetEnv no-brotli 1
  </IfModule>
</FilesMatch>

# Fallback: on-the-fly compression when no precompressed file exists.
<IfModule mod_brotli.c>
  AddOutputFilterByType BROTLI_COMPRESS text/javascript application/javascript text/css
</IfModule>
<IfModule !mod_brotli.c>
  <IfModule mod_deflate.c>
    AddOutputFilterByType DEFLATE text/javascript application/javascript text/css
  </IfModule>
</IfModule>
`;

async function precompress(dir) {
  let raw = 0, br = 0, gz = 0;
  for (const name of await readdir(dir)) {
    if (!/\.(js|css)$/.test(name)) continue;
    const buf = await readFile(join(dir, name));
    const b = brotliCompressSync(buf, { params: { [zlib.BROTLI_PARAM_QUALITY]: 11, [zlib.BROTLI_PARAM_SIZE_HINT]: buf.length } });
    const g = gzipSync(buf, { level: 9 });
    await writeFile(join(dir, name + '.br'), b); await writeFile(join(dir, name + '.gz'), g);
    raw += buf.length; br += b.length; gz += g.length;
  }
  return { raw, br, gz };
}

/* ---------- main ---------- */
if (DIST === ROOT || !inside(DIST, ROOT) && outArg < 0) throw new Error(`refusing to clear ${DIST}`);
await rm(DIST, { recursive: true, force: true });
await mkdir(OUT, { recursive: true });

const legacyEntries = await legacySourceImports();
const shared = await sharedClosure(legacyEntries);
const { specs, missing } = await compatSpecifiers();
if (missing.length) console.warn(`[build] ${missing.length} compat specifier(s) not found under src/ (left to runtime fallback):\n  ${missing.join('\n  ')}`);

await copyTree();

const common = { bundle: true, format: 'esm', minify: true, target: 'es2022', legalComments: 'none', logLevel: 'warning', charset: 'utf8',
  sourcemap: args.has('--sourcemap') ? 'external' : false };
const result = await esbuild.build({
  ...common, entryPoints: { main: join(ROOT, 'src/main.js') }, splitting: true, outdir: OUT,
  entryNames: '[name]-[hash]', chunkNames: 'chunk-[hash]', metafile: true, plugins: [gamePlugin(shared, specs)],
});

// SHARED modules: minified one-for-one at their original URLs (no bundling ⇒ identity preserved).
for (const abs of shared) {
  const out = await esbuild.transform(await readFile(abs, 'utf8'), { loader: 'js', format: 'esm', minify: true, target: 'es2022', legalComments: 'none', charset: 'utf8' });
  await writeFile(join(DIST, rel(abs)), out.code);
}

// Module workers referenced via new URL('./X.js', import.meta.url): bundle in place.
const WORKERS = ['src/world/TerrainLightWorker.js', 'src/workers/adaptive-runtime-worker.js'].filter((p) => existsSync(join(ROOT, p)));
for (const w of WORKERS) {
  await esbuild.build({ ...common, entryPoints: [join(ROOT, w)], outfile: join(DIST, w), allowOverwrite: true,
    plugins: [{ name: 'worker-queries', setup(b) { b.onResolve({ filter: /^\.\.?\// }, (a) => { const { abs } = resolveRelative(a.path, a.resolveDir); return inside(abs, ASSETS) ? { path: posix(relative(dirname(join(DIST, w)), join(DIST, rel(abs)))), external: true } : { path: abs }; }); } }] });
}

// dist/index.html: same document, entry script swapped for the hashed bundle + modulepreload hints.
const outputs = result.metafile.outputs;
const entryOut = Object.keys(outputs).find((k) => outputs[k].entryPoint === 'src/main.js' && k.endsWith('.js'));
const entryUrl = './' + posix(relative(DIST, resolve(ROOT, entryOut)));
const preloads = outputs[entryOut].imports.filter((i) => i.kind === 'import-statement' && !i.external)
  .map((i) => `    <link rel="modulepreload" href="./${posix(relative(DIST, resolve(ROOT, i.path)))}">`);
let html = await readFile(join(ROOT, 'index.html'), 'utf8');
const scriptTag = /<script type="module" src="\.\/src\/main\.js[^"]*"><\/script>/;
if (!scriptTag.test(html)) throw new Error('index.html entry <script type="module" src="./src/main.js…"> not found');
html = html.replace(scriptTag, [`<script type="module" src="${entryUrl}"></script>`, ...preloads].join('\n'));
await writeFile(join(DIST, 'index.html'), html);

await writeFile(join(OUT, '.htaccess'), BUILD_HTACCESS);
const sizes = await precompress(OUT);

const files = Object.keys(outputs).filter((k) => k.endsWith('.js'));
const manifest = {
  schema: 'zeknova.build.v1', builtAt: new Date().toISOString(), entry: entryUrl,
  chunks: files.length, bundleBytes: sizes.raw, brotliBytes: sizes.br, gzipBytes: sizes.gz,
  bundledSourceModules: Object.keys(result.metafile.inputs).filter((p) => !p.startsWith('zeknova:')).length,
  sharedModules: [...shared].map(rel).sort(), workers: WORKERS, registrySpecifiers: specs.length,
  assetsCopied: !args.has('--no-assets'),
};
await writeFile(join(DIST, 'build-manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
console.log(`[build] dist/ ready in ${((Date.now() - started) / 1000).toFixed(1)} s — ${manifest.bundledSourceModules} source modules → ${files.length} chunk(s), `
  + `${(sizes.raw / 1024).toFixed(0)} KiB min / ${(sizes.br / 1024).toFixed(0)} KiB br / ${(sizes.gz / 1024).toFixed(0)} KiB gz; `
  + `${shared.size} shared module(s) kept at original URLs; entry ${entryUrl}`);
