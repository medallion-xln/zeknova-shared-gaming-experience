import { mkdtemp, mkdir, symlink, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import net from 'node:net';

export async function localProjectServer({ subpath = '', project = null, environment = 'local' } = {}) {
  const root = fileURLToPath(new URL('../../', import.meta.url));
  const directory = await mkdtemp(join(tmpdir(), 'zeknova-project-'));
  const data = join(directory, 'data');
  await mkdir(data);
  const projectPath = project ? join(directory, 'project.json') : null;
  if (project) await writeFile(projectPath, JSON.stringify(project));
  let publicRoot = root;
  if (subpath) {
    publicRoot = join(directory, 'public');
    await mkdir(publicRoot);
    await symlink(root, join(publicRoot, subpath));
  }
  const port = await new Promise((resolve, reject) => {
    const server = net.createServer();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => { const port = server.address().port; server.close(() => resolve(port)); });
  });
  const child = spawn('php', ['-S', `127.0.0.1:${port}`, '-t', publicRoot], {
    cwd: root, env: { ...process.env, ZEKNOVA_ENV: environment, ZEKNOVA_DATA_DIR: data, ...(projectPath ? { ZEKNOVA_PROJECT_PATH:projectPath } : {}) }, stdio: ['ignore', 'ignore', 'pipe'],
  });
  let errors = '';
  child.stderr.on('data', chunk => { errors += chunk; });
  const base = `http://127.0.0.1:${port}/${subpath ? subpath + '/' : ''}`;
  const close = async () => {
    if (child.exitCode === null && child.signalCode === null) {
      const exited = new Promise(resolve => child.once('exit', resolve));
      child.kill('SIGTERM'); await exited;
    }
    await rm(directory, { recursive: true, force: true });
  };
  for (let attempt = 0; attempt < 80; attempt++) {
    try { const response = await fetch(base + 'api/session.php'); if (response.ok) return { base, data, close, projectPath }; } catch {}
    if (child.exitCode !== null) break;
    await new Promise(resolve => setTimeout(resolve, 30));
  }
  await close();
  throw new Error('Local PHP fixture failed to start: ' + errors);
}

export function localClient(base) {
  let cookie = '';
  return async (path, { body, method = body ? 'POST' : 'GET', headers = {} } = {}) => {
    const response = await fetch(base + path, {
      method, headers: { ...(cookie ? { Cookie: cookie } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}), ...headers },
      body: body ? (typeof body === 'string' ? body : JSON.stringify(body)) : undefined,
    });
    const nextCookie = response.headers.get('set-cookie');
    if (nextCookie) cookie = nextCookie.split(';')[0];
    return { status: response.status, body: await response.json() };
  };
}

// Mirrors src/multiplayer/WorldGeneration.js: the game reads the shared world
// generation once and sends it with every fenced write. Bind after enrollment.
const FENCED = /^api\/(save|reset|multiplayer|progression|ai-advisor)\.php(?:$|\?)/;
export function localGameClient(base) {
  const client = localClient(base);
  let generation = null;
  return async (path, options = {}) => {
    const { body, method = body ? 'POST' : 'GET', headers = {} } = options;
    if (method === 'GET' || !FENCED.test(path)) return client(path, options);
    generation ??= (await client('api/save.php')).body.generation;
    return client(path, { ...options, headers: { ...headers, 'X-ZekNova-Generation': generation } });
  };
}
