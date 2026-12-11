#!/usr/bin/env node
/* Boot the game in headless Chromium (software WebGL, real PHP session) from either
 * the source tree or dist/, and report what the page loaded until the planet is ready.
 *
 *   node scripts/measure-load.mjs            # source tree (what `npm run dev` serves)
 *   node scripts/measure-load.mjs --dist     # production build in dist/
 *
 * Exits non-zero on any page error, console error or 404 from the local server.
 * Writes a JSON report to $ZGE_EVIDENCE_DIR (default artifacts/build-verify/). */
import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import net from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const useDist = process.argv.includes('--dist');
const docroot = useDist ? join(ROOT, 'dist') : ROOT;
if (useDist && !existsSync(join(docroot, 'index.html'))) { console.error('dist/ missing: run `npm run build` first'); process.exit(2); }
const label = useDist ? 'dist' : 'source';

const port = await new Promise((ok, fail) => { const s = net.createServer(); s.once('error', fail); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => ok(p)); }); });
const tmp = await mkdtemp(join(tmpdir(), 'zeknova-measure-'));
await mkdir(join(tmp, 'data'));
const php = spawn('php', ['-S', `127.0.0.1:${port}`, '-t', docroot], { cwd: docroot, env: { ...process.env, ZEKNOVA_ENV: 'local', ZEKNOVA_DATA_DIR: join(tmp, 'data') }, stdio: ['ignore', 'ignore', 'pipe'] });
const base = `http://127.0.0.1:${port}/`;
for (let i = 0; i < 100; i++) { try { if ((await fetch(base + 'api/session.php')).ok) break; } catch {} await new Promise((r) => setTimeout(r, 50)); }

const browser = await chromium.launch({ headless: true, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const report = { schema: 'zeknova.load-measure.v1', label, docroot, errors: [], consoleErrors: [], missing: [] };
let code = 0;
try {
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, serviceWorkers: 'block' });
  const page = await context.newPage();
  page.on('pageerror', (e) => report.errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') report.consoleErrors.push(m.text()); });
  page.on('response', (r) => { if (r.status() === 404 && r.url().startsWith(base)) report.missing.push(r.url()); });

  // Enlist once (real PHP session), then measure a clean game boot with that session.
  await page.goto(base + '?game=zeknova&webgl=1');
  await page.getByRole('textbox', { name: 'Callsign', exact: true }).fill('Build QA');
  await page.getByRole('textbox', { name: 'Email', exact: true }).fill(`qa-${label}@example.invalid`);
  await page.getByRole('textbox', { name: 'New team name', exact: true }).fill(`Build QA ${label}`);
  await page.getByRole('button', { name: 'COMPLETE ENLISTMENT', exact: true }).click();

  const scripts = new Map();
  let requests = 0;
  page.on('request', () => { requests++; });
  page.on('response', async (r) => {
    const req = r.request();
    if (req.resourceType() !== 'script' && !/\.m?js(\?|$)/.test(new URL(r.url()).pathname)) return;
    try { const body = await r.body(); scripts.set(r.url(), body.length); } catch {}
  });
  const t0 = Date.now();
  await page.goto(base + '?game=zeknova&webgl=1');
  await page.getByRole('button', { name: 'LAUNCH ZEKNOVA', exact: true }).click();
  await page.waitForFunction(() => globalThis.ZekNovaGame?.planetArt?.ready && !document.querySelector('#zeknova-startup-cover'), null, { timeout: 180000 });
  report.planetReadyMs = Date.now() - t0;
  await page.waitForTimeout(5000); // let deferred directors settle so their modules are counted
  const urls = [...scripts.keys()];
  const sum = (f) => urls.filter(f).reduce((a, u) => a + scripts.get(u), 0);
  const isGameCode = (u) => !/\/assets\//.test(u) && !/\/node_modules\//.test(u);
  report.totalRequests = requests;
  report.jsRequests = urls.length;
  report.jsBytes = sum(() => true);
  report.gameCodeRequests = urls.filter(isGameCode).length;     // src/, packages/, build/ (what the build changes)
  report.gameCodeBytes = sum(isGameCode);
  report.legacyAndVendorBytes = report.jsBytes - report.gameCodeBytes; // assets/ + node_modules/ (unchanged by design)
  report.gpuBackend = await page.evaluate(() => document.documentElement.dataset.zeknovaRenderer || null);
  const evidence = resolve(process.env.ZGE_EVIDENCE_DIR || join(ROOT, 'artifacts/build-verify'));
  await mkdir(evidence, { recursive: true });
  await writeFile(join(evidence, `load-${label}.json`), JSON.stringify({ ...report, scripts: Object.fromEntries(scripts) }, null, 2));
  await page.screenshot({ path: join(evidence, `load-${label}.png`) });
} catch (e) {
  report.errors.push('measure: ' + (e?.message || e)); code = 1;
} finally {
  await browser.close();
  php.kill('SIGTERM');
  await rm(tmp, { recursive: true, force: true });
}
const fail = report.errors.length || report.consoleErrors.length || report.missing.length;
const { scripts: _, ...summary } = report;
console.log(JSON.stringify(summary, null, 2));
process.exit(code || (fail ? 1 : 0));
