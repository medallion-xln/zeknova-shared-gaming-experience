import { mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';

// Prepare an operator-local opt-in for the configuration hook shipped by ZekNova.
const [configFile, directory] = process.argv.slice(2);
if (!configFile || !directory) throw Error('Expected a private collector config and a new output directory');
if ((await stat(configFile)).mode & 0o077) throw Error('Private collector config must be owner-only');
const config = JSON.parse(await readFile(configFile, 'utf8'));
const origin = 'https://medallionxln.com';
const game = '/agents/apps/zeknova/';
if (config.deploymentOrigin !== origin || config.host !== '127.0.0.1' ||
    !Number.isInteger(config.port) || config.port < 1024 || config.port > 65535 ||
    typeof config.token !== 'string' || config.token.length < 32 || config.evidenceMode !== 'QUALIFICATION')
  throw Error('Expected a production-origin loopback qualification collector');
const browserConfig = {
  enabled: true, endpoint: 'http://127.0.0.1:' + config.port, token: config.token,
  environmentId: config.environmentId, sampleIntervalMs: config.sampleIntervalMs,
};
const root = resolve(directory);
await mkdir(root, { mode: 0o700 });
const manifest = {
  manifest_version: 3, version: '1.0', name: 'ZekNova read-only shadow observer',
  description: 'Pairs an opt-in ZekNova tab with the local read-only collector.',
  content_scripts: [{ matches: [origin + game + '*'], js: ['pair.js'], run_at: 'document_start', world: 'MAIN' }],
};
function pair(config) {
  if (window !== window.top || !['/agents/apps/zeknova/', '/agents/apps/zeknova/index.php',
    '/agents/apps/zeknova/index.html'].includes(location.pathname)) return;
  const flag = new URLSearchParams(location.search).get('sentinelShadow');
  const key = 'zeknova.r0.observer.optIn';
  if (flag === '0') sessionStorage.removeItem(key);
  if (flag === '1') sessionStorage.setItem(key, '1');
  if (sessionStorage.getItem(key) === '1') {
    Object.defineProperty(window, 'XLN_STAGE2F_RUNTIME_COLLECTOR_CONFIG', { value: Object.freeze(config) });
  }
}
await writeFile(join(root, 'manifest.json'), JSON.stringify(manifest, null, 2), { mode: 0o600, flag: 'wx' });
await writeFile(join(root, 'pair.js'), '(' + pair.toString() + ')(' + JSON.stringify(browserConfig) + ');\n', { mode: 0o600, flag: 'wx' });
