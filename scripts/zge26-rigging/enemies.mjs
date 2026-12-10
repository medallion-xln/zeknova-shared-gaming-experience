import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { ENEMY_ROSTER } from '../../src/game/Enemies.js';
import { authorityServer } from '../../tests/helpers/authority-server.mjs';

const [output] = process.argv.slice(2);
assert(output, 'Provide an evidence directory');
await mkdir(output, { recursive: true });
const server = await authorityServer();
let browser;
const report = { world: 'zeknova-verdant-reclamation', revision: 5, scope: 'Native runtime spawner QA fixture', rows: [] };
try {
  browser = await chromium.launch({ args: ['--use-angle=metal'] });
  for (const role of ENEMY_ROSTER) {
    const page = await browser.newPage({ viewport: { width: 1000, height: 700 } });
    const row = { role, errors: [] };
    report.rows.push(row);
    const responses = [];
    page.on('pageerror', error => row.errors.push(error.message));
    page.on('response', response => {
      const pathname = new URL(response.url()).pathname;
      if (pathname.endsWith(`/zeknovan-${role}-run.glb`) && response.ok()) responses.push(pathname);
    });
    try {
      await page.goto(server.base + '?game=zeknova&world=' + report.world + '&rev=5&qaRank=lieutenant');
      await page.waitForFunction(() => globalThis.ZekNovaGame?.officerPresentation
        && !document.querySelector('#zeknova-startup-cover'), null, { timeout: 55000 });
      row.id = await page.evaluate(role => {
        const g = ZekNovaGame;
        const p = g.player.group.position;
        const found = g.enemies.filter(e => e.userData.enemyType === role && e.userData.health > 0)
          .sort((a, b) => a.position.distanceToSquared(p) - b.position.distanceToSquared(p))[0];
        const actor = found ?? g.spawnEnemy(true, role);
        return actor?.userData.enemyType === role ? actor.uuid : null;
      }, role);
      assert(row.id, 'Native spawner did not provide requested role');
      await page.waitForFunction(id => ZekNovaGame.enemies.find(e => e.uuid === id)?.userData.hqModel?.root,
        row.id, { timeout: 20000 });
      const sample = () => page.evaluate(id => {
        const actor = ZekNovaGame.enemies.find(node => node.uuid === id);
        const root = actor?.userData.hqModel?.root;
        if (!root) return null;
        const joints = [];
        root.traverse(node => { if (node.isBone) joints.push(node.quaternion.toArray().map(n => +n.toFixed(5))); });
        return { hp: actor.userData.health, collider: actor.userData.collisionRadius ?? null,
          state: actor.userData.roleState ?? actor.userData.juggernautState ?? actor.userData.perception ?? null,
          position: actor.position.toArray(), joints };
      }, row.id);
      row.before = await sample();
      await page.waitForTimeout(550);
      row.after = await sample();
      assert(row.before?.joints.length >= 13, 'Expected native rig with hierarchy');
      assert(row.after?.joints.length === row.before.joints.length, 'Actor rig was removed mid-sample');
      row.jointChange = JSON.stringify(row.before.joints) !== JSON.stringify(row.after.joints);
      row.moved = JSON.stringify(row.before.position) !== JSON.stringify(row.after.position);
      row.runAsset = [...new Set(responses)];
      if (role !== 'burrower') {
        assert(row.runAsset.includes(`/assets/models/motion/zeknovan-${role}-run.glb`));
      }
      assert.deepEqual(row.errors, []);
      row.status = 'PASS_STAGED_LOAD';
    } catch (error) {
      row.status = 'INCOMPLETE';
      row.failure = error.message;
    } finally {
      await page.close();
      await writeFile(join(output, 'enemy-archetypes.json'), JSON.stringify(report, null, 2) + '\n');
      console.log(role, row.status, row.failure?.split('\n')[0] ?? '');
    }
  }
  if (report.rows.some(row => row.status !== 'PASS_STAGED_LOAD')) process.exitCode = 1;
} finally {
  await browser?.close();
  await server.close();
}
