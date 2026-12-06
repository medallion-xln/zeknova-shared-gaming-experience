import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { chromium } from 'playwright';
import { authorityServer } from '../../tests/helpers/authority-server.mjs';

const [output, snapshot] = process.argv.slice(2);
assert(output, 'Provide an output JSON path');
await mkdir(dirname(output), { recursive: true });
const server = await authorityServer({ enabled: false });
const browser = await chromium.launch({ args: ['--use-angle=metal', '--enable-precise-memory-info'] });
const page = await browser.newPage({ viewport: { width: 980, height: 660 } });
const cdp = await page.context().newCDPSession(page);
const report = { scope: 'Repeat the same Serephina practice at the same published waypoint. Sample each inactive state after browser GC.', samples: [], errors: [] };
page.on('pageerror', error => report.errors.push(error.message));
try {
  if (snapshot) {
    const paths = JSON.parse(await readFile(join(snapshot, 'paths.json')));
    const modules = new Map(await Promise.all(paths.map(async path => ['/' + path, await readFile(join(snapshot, path))])));
    await page.route('**/*.js*', route => {
      const body = modules.get(new URL(route.request().url()).pathname);
      return body ? route.fulfill({ contentType: 'text/javascript', body }) : route.continue();
    });
  }
  await page.goto(server.base + '?game=zeknova&world=zeknova-verdant-reclamation&rev=5&qaRank=lieutenant');
  await page.waitForFunction(() => window.ZekNovaGame?.officerPresentation && !document.querySelector('#zeknova-startup-cover'),
    null, { timeout: 90000 });
  const survey = page.getByRole('combobox', { name: 'World survey' });
  const canvas = page.locator('#viewport canvas');
  async function inspectMixers() {
    const objectGroup = 'zge-rig-lifecycle';
    try {
      const { result: prototype } = await cdp.send('Runtime.evaluate', {
        expression: "import('./assets/vendor/three.module.min.js').then(module => module.AnimationMixer.prototype)",
        awaitPromise: true, objectGroup,
      });
      const { objects } = await cdp.send('Runtime.queryObjects', { prototypeObjectId: prototype.objectId, objectGroup });
      const { result } = await cdp.send('Runtime.callFunctionOn', {
        objectId: objects.objectId,
        functionDeclaration: `function () {
          const groups = {};
          for (const mixer of this) {
            const root = mixer.getRoot();
            let owner = root;
            while (owner && !owner.isScene) owner = owner.parent;
            const key = (root?.name || root?.type || 'unnamed') + (owner ? ' · scene' : ' · detached');
            const group = groups[key] ??= { count: 0, actions: 0 };
            group.count++;
            group.actions += mixer.stats.actions.total;
          }
          return { count: this.length, groups };
        }`,
        returnByValue: true,
      });
      return result.value;
    } finally {
      await cdp.send('Runtime.releaseObjectGroup', { objectGroup });
    }
  }
  const count = async cycle => {
    await cdp.send('HeapProfiler.collectGarbage');
    const mixers = await inspectMixers().catch(() => null);
    const sample = await page.evaluate(() => {
      const g = ZekNovaGame, info = g.renderer.info;
      const skeletons = new Set(), graphs = new Set(), liveGeometries = new Set();
      g.scene.traverse(node => {
        if (node.skeleton) skeletons.add(node.skeleton.id ?? node.skeleton.uuid);
        if (node.geometry) liveGeometries.add(node.geometry.id);
        if (node.name) graphs.add(node.name);
      });
      const groups = [...document.body.children].map(element => ({
        id: element.id || element.tagName, elements: element.querySelectorAll('*').length,
      })).sort((a,b) => b.elements-a.elements).slice(0,12);
      return { liveSkeletons: skeletons.size, namedSceneNodes: graphs.size, liveGeometries: liveGeometries.size,
        renderer: { geometries: info.memory.geometries, textures: info.memory.textures, bytes: info.memory.total },
        documentElements: document.querySelectorAll('*').length, htmlGroups: groups,
        pauseHistoryRows: document.querySelector('#pause-message-history')?.children.length ?? 0,
        projectileCount: g.bossManager.pool.active.length, guardianActive: g.bossManager.active, assetService: window.ZGE?.assets?.() ?? null };
    });
    report.samples.push({ cycle, animationMixersInCanonicalModule: mixers?.count ?? null, mixerGroups: mixers?.groups ?? null,
      ...sample, ...await cdp.send('Runtime.getHeapUsage'), ...await cdp.send('Memory.getDOMCounters') });
  };
  const settle = async () => {
    await survey.selectOption('visit/forest-patrol');
    await canvas.focus();
    await page.waitForTimeout(2300);
  };
  await settle();
  await count(0);
  for (let cycle = 1; cycle <= 6; cycle++) {
    await survey.selectOption('boss/8');
    await canvas.focus();
    await page.waitForFunction(() => ZekNovaGame.bossManager.boss?.userData.bossHqModel?.motion, null, { timeout: 35000 });
    await page.keyboard.press('z');
    await page.waitForTimeout(2600);
    await page.evaluate(() => ZekNovaGame.bossManager.cleanup(false));
    await settle();
    await count(cycle);
  }
  report.status = !report.errors.length && report.samples.length === 7
    && report.samples.every(row => !row.guardianActive && !row.projectileCount) ? 'MEASURED' : 'REVIEW_REQUIRED';
} catch (error) {
  report.status = 'INCOMPLETE';
  report.failure = error.message;
  process.exitCode = 1;
} finally {
  await writeFile(output, JSON.stringify(report, null, 2) + '\n');
  await browser.close();
  await server.close();
  console.log(report.status, report.samples.length, report.failure ?? '');
}
