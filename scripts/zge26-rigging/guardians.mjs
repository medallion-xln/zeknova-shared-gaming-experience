import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { GAMEPLAY_STATES } from '../../src/game/GameplayStates.js';
import { authorityServer } from '../../tests/helpers/authority-server.mjs';

const [output] = process.argv.slice(2);
assert(output, 'Provide an evidence directory');
await mkdir(output, { recursive: true });
const server = await authorityServer({ enabled: false });
let browser;
try {
  browser = await chromium.launch({ args: ['--use-angle=metal'] });
  const context = await browser.newContext({ viewport: { width: 960, height: 640 } });
  const session = await context.request.post(server.base + 'api/session.php', {
    data: { displayName: 'Local guardian QA', email: 'guardian-rig@example.invalid', teamName: 'Local Rig QA', teamCode: 'RIG-QA' },
  });
  assert.equal(session.status(), 201);
  const results = [];
  for (const entry of GAMEPLAY_STATES) {
    const page = await context.newPage();
    const row = { id: entry.bossId, number: entry.number, errors: [] };
    results.push(row);
    page.on('pageerror', error => row.errors.push(error.message));
    try {
      await page.goto(server.base + '?game=zeknova&webgl=1&safe=1&combat22=1&boss=' + entry.number);
      await page.getByRole('button', { name: 'LAUNCH ZEKNOVA', exact: true }).click({ timeout: 20000 });
      await page.waitForFunction(id => {
        const g = globalThis.ZekNovaGame;
        return g?.combatPractice && g.bossManager.config?.id === id
          && g.bossManager.boss?.userData.bossHqModel?.root
          && !document.querySelector('#zeknova-startup-cover');
      }, entry.bossId, { timeout: 55000 });
      await page.screenshot({ path: join(output, entry.bossId + '.jpg'), quality: 80 });
      row.staged = await page.evaluate(() => {
        const g = ZekNovaGame, m = g.bossManager, actor = m.boss;
        const model = actor.userData.bossHqModel;
        const staged = { phaseIds: [], patterns: [], motion: [], skinCount: 0, boneCount: 0, dodge: false };
        model.root.traverse(node => {
          staged.skinCount += Number(Boolean(node.isSkinnedMesh));
          staged.boneCount += Number(Boolean(node.isBone));
        });
        const beforeDodge = performance.now();
        document.body.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyX', bubbles: true }));
        staged.dodge = g.bossRollIFrameUntil > beforeDodge;
        g.paused = true;
        for (const fraction of [.98, .60, .28]) {
          actor.userData.health = m.lastBossHealth = m.maxHealth * fraction;
          let pattern = null;
          let motion = null;
          for (let step = 0; step < 360; step++) {
            m.update(.05);
            pattern = m.pool.active.find(shot => shot.patternId?.startsWith('score22_'))?.patternId ?? pattern;
            if (model.motion?.cue) motion = model.motion;
            if (pattern && g.combatPractice.phrase?.opened) break;
          }
          staged.phaseIds.push(m.phase.id);
          staged.patterns.push(pattern);
          staged.motion.push(motion ?? model.motion ?? null);
        }
        const mission = m.config.missionId;
        if (m.config.id === 'forest_max_orphanage') {
          g.player.group.position.copy(actor.position);
          g.paused = false;
          document.body.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, code: 'KeyG' }));
          g.paused = true;
          staged.standDown = g.missionStats.bossDefeats[mission]?.resolution === 'stand-down';
        } else {
          actor.userData.health = m.lastBossHealth = 0;
          m.update(.05);
        }
        staged.exited = !m.active && Boolean(g.missionStats.bossDefeats[mission]);
        return staged;
      });
      assert.deepEqual(row.staged.phaseIds, ['phase_1', 'phase_2', 'phase_3']);
      assert(row.staged.patterns.every(Boolean), 'A staged phase did not publish its native encounter pattern');
      assert(row.staged.exited, 'Native encounter did not exit');
      assert.deepEqual(row.errors, []);
      row.status = 'PASS_STAGED';
    } catch (error) {
      row.status = 'INCOMPLETE';
      row.failure = error.message;
    } finally {
      await page.close();
      await writeFile(join(output, 'guardians.json'), JSON.stringify(results, null, 2) + '\n');
      console.log(row.id, row.status, row.failure?.split('\n')[0] ?? '');
    }
  }
  if (results.some(row => row.status !== 'PASS_STAGED')) process.exitCode = 1;
} finally {
  await browser?.close();
  await server.close();
}
