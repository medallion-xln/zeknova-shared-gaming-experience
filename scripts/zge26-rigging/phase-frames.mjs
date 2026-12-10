import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { chromium } from 'playwright';
import { GAMEPLAY_STATES } from '../../src/game/GameplayStates.js';
import { authorityServer } from '../../tests/helpers/authority-server.mjs';

const [output, snapshot, ...filter] = process.argv.slice(2);
assert(output, 'Provide an output directory and, optionally, a source snapshot and guardian IDs');
const inspect = filter.includes('--inspection-camera');
const verifyExit = filter.includes('--verify-exit');
const selection = filter.filter(value => !value.startsWith('--'));
await mkdir(output, { recursive: true });
const server = await authorityServer({ enabled: false });
const browser = await chromium.launch({ args: ['--use-angle=metal'] });
const context = await browser.newContext({ viewport: { width: 1040, height: 680 } });
const results = [];
try {
  if (snapshot && snapshot !== '-') {
    const paths = JSON.parse(await readFile(join(snapshot, 'paths.json')));
    const modules = new Map(await Promise.all(paths.map(async path => ['/' + path, await readFile(join(snapshot, path))])));
    await context.route('**/*.js*', route => {
      const body = modules.get(new URL(route.request().url()).pathname);
      return body ? route.fulfill({ contentType: 'text/javascript', body }) : route.continue();
    });
  }
  for (const entry of GAMEPLAY_STATES.filter(entry => !selection.length || selection.includes(entry.bossId))) {
    const page = await context.newPage();
    const row = { id: entry.bossId, scope: 'Staged health, live native frame loop and keyboard',
      camera: inspect ? 'Inspection framing for captures' : 'Normal shoulder camera', phases: [], errors: [] };
    results.push(row);
    page.on('pageerror', error => row.errors.push(error.message));
    try {
      await page.goto(server.base + '?game=zeknova&world=zeknova-verdant-reclamation&rev=5&webgl=1&qaRank=lieutenant');
      await page.waitForFunction(() => window.ZekNovaGame?.officerPresentation
        && !document.querySelector('#zeknova-startup-cover'), null, { timeout: 90000 });
      await page.getByRole('combobox', { name: 'World survey' }).selectOption('boss/' + entry.number);
      await page.waitForFunction(id => {
        const g = window.ZekNovaGame;
        return g?.combatPractice && g.bossManager.config?.id === id && g.bossManager.boss?.userData.bossHqModel?.root
          && !document.querySelector('#zeknova-startup-cover');
      }, entry.bossId, { timeout: 55000 });
      await page.locator('#viewport canvas').focus();
      if (inspect) await page.evaluate(async () => {
        const { Box3, Vector3, PerspectiveCamera } = await import('./assets/vendor/three.module.min.js');
        const g = ZekNovaGame, actor = g.bossManager.boss, root = actor.userData.bossHqModel.root;
        const bounds = new Box3().setFromObject(root, true);
        const offset = bounds.getCenter(new Vector3()).sub(actor.position);
        const size = bounds.getSize(new Vector3());
        const distance = Math.max(size.y * 1.59, size.x * 1.13);
        const camera = new PerspectiveCamera(44, g.camera.aspect, g.camera.near, g.camera.far);
        const target = new Vector3(), direction = new Vector3();
        const nativeRender = g.renderer.render;
        g.renderer.render = function (scene, main, ...args) {
          if (scene !== g.scene || main !== g.camera) return nativeRender.call(this, scene, main, ...args);
          const bearing = actor.rotation.y + .35;
          target.copy(actor.position).add(offset);
          direction.set(Math.sin(bearing), .24, Math.cos(bearing)).normalize();
          camera.position.copy(target).addScaledVector(direction, distance);
          camera.lookAt(target);
          camera.updateMatrixWorld(true);
          const visible = g.player.group.visible;
          const weakPoint = g.bossManager.weakPoint;
          const weakPointVisible = weakPoint?.visible;
          g.player.group.visible = false;
          if (weakPoint) weakPoint.visible = false;
          try { return nativeRender.call(this, scene, camera, ...args); }
          finally {
            g.player.group.visible = visible;
            if (weakPoint) weakPoint.visible = weakPointVisible;
          }
        };
      });
      await page.evaluate(() => {
        const manager = ZekNovaGame.bossManager, actor = manager.boss, model = actor.userData.bossHqModel;
        const parts = [];
        model.root.traverse(node => {
          if (node.isBone || /^(Thorax|Pelvis|Hip[A-Z_]|Knee[A-Z_]|Shin_|Shoulder[A-Z_]|Elbow[A-Z_]|Ankle[A-Z_]|Hand_|CoreOrbit|Field|Accelerator|[A-Z]egis)/.test(node.name)) {
            parts.push(node);
          }
        });
        window.phaseTrace = { frames: [], names: parts.map(part => part.name) };
        const start = performance.now();
        function capture(now) {
          if (!window.phaseTrace) return;
          const practice = ZekNovaGame.combatPractice;
          window.phaseTrace.frames.push({
            t: +(now - start).toFixed(2), phase: manager.phase?.id, cue: model.motion?.cue ?? null,
            base: model.motion?.base ?? null, clipPhase: model.motion?.phase ?? null,
            patterns: [...new Set(manager.pool.active.map(shot => shot.patternId).filter(Boolean))],
            open: Boolean(practice.phrase?.opened), paused: ZekNovaGame.paused,
            pos: actor.position.toArray(),
            joints: parts.map(part => part.quaternion.toArray().map(value => +value.toFixed(5))),
          });
          requestAnimationFrame(capture);
        }
        requestAnimationFrame(capture);
      });
      for (const [idx, hp] of [.98, .60, .28].entries()) {
        const phaseId = 'phase_' + (idx + 1);
        await page.evaluate(fraction => {
          const manager = ZekNovaGame.bossManager;
          manager.boss.userData.health = manager.lastBossHealth = manager.maxHealth * fraction;
        }, hp);
        await page.keyboard.press('x');
        await page.keyboard.down('d');
        try {
          await page.waitForTimeout(330);
          await page.keyboard.press('z');
        } finally { await page.keyboard.up('d'); }
        try {
          await page.waitForFunction(phase => window.phaseTrace.frames.some(frame => frame.phase === phase
            && frame.patterns.some(pattern => pattern.startsWith('score22_'))), phaseId, { timeout: 11000 });
        } catch (error) {
          if (error.name !== 'TimeoutError') throw error;
        }
        const hideHud = inspect ? await page.addStyleTag({ content:
          'body * { visibility: hidden !important } #viewport canvas { visibility: visible !important }',
        }) : null;
        try { await page.screenshot({ path: join(output, entry.bossId + '-' + phaseId + '.jpg'), quality: 78 }); }
        finally { await hideHud?.evaluate(node => node.remove()); }
        await page.waitForTimeout(1050);
      }
      const trace = await page.evaluate(() => {
        const trace = window.phaseTrace; delete window.phaseTrace; return trace;
      });
      row.joints = trace.names;
      for (const phase of ['phase_1', 'phase_2', 'phase_3']) {
        const frames = trace.frames.filter(frame => frame.phase === phase && !frame.paused);
        const snapshots = frames.map(frame => JSON.stringify(frame.joints));
        row.phases.push({ phase, frames: frames.length, distinctPoses: new Set(snapshots).size,
          patterns: [...new Set(frames.flatMap(frame => frame.patterns))],
          cues: [...new Set(frames.map(frame => frame.cue).filter(Boolean))],
          bases: [...new Set(frames.map(frame => frame.base).filter(Boolean))] });
      }
      if (verifyExit) {
        const parley = entry.bossId === 'forest_max_orphanage';
        await page.evaluate(offerTruce => {
          const g = ZekNovaGame, m = g.bossManager;
          const actor = m.boss;
          window.guardianExitFixture = { actor, mission: m.config.missionId };
          if (offerTruce) {
            g.diplomacyOutcome = 'negotiate';
            g.diplomacyTension = 50;
            g.player.group.position.copy(actor.position);
          } else {
            actor.userData.health = m.lastBossHealth = 0;
          }
        }, parley);
        if (parley) {
          await page.waitForFunction(() => ZekNovaGame.combatPractice.phrase?.opened, null, { timeout: 14000 });
          await page.locator('#viewport canvas').focus();
          await page.keyboard.press('g');
        }
        await page.waitForFunction(() => {
          const g = ZekNovaGame, { actor, mission } = window.guardianExitFixture;
          return !actor.parent && !g.bossManager.active;
        }, null, { timeout: 13000 });
        row.exit = await page.evaluate(offerTruce => {
          const g = ZekNovaGame, { actor, mission } = window.guardianExitFixture;
          const history = document.getElementById('pause-message-history')?.textContent ?? '';
          return { resolution: offerTruce && history.includes('Safe passage') ? 'stand-down' : 'staged-victory',
            campaignRewarded: Boolean(g.missionStats.bossDefeats[mission]), modelReleased: actor.userData.bossHqModel === null,
            encounterActive: g.bossManager.active, projectiles: g.bossManager.pool.active.length };
        }, parley);
        assert(row.exit.modelReleased && !row.exit.encounterActive && !row.exit.projectiles);
        assert.equal(row.exit.campaignRewarded, false);
        assert.equal(row.exit.resolution, parley ? 'stand-down' : 'staged-victory');
      }
      await writeFile(join(output, entry.bossId + '-frames.json.gz'), gzipSync(JSON.stringify(trace)));
      row.status = row.phases.every(phase => phase.frames >= 30 && phase.distinctPoses > 1 && phase.patterns.length)
        && !row.errors.length ? 'MEASURED' : 'REVIEW_REQUIRED';
    } catch (error) {
      row.status = 'INCOMPLETE';
      row.failure = error.message;
      row.launch = await page.evaluate(() => {
        const g = window.ZekNovaGame;
        return { path: location.search, ready: Boolean(g), practice: Boolean(g?.combatPractice),
          boss: g?.bossManager?.config?.id, hq: Boolean(g?.bossManager?.boss?.userData.bossHqModel?.root),
          cover: document.querySelector('#zeknova-startup-cover')?.textContent ?? null };
      }).catch(() => null);
    } finally {
      await page.close();
      await writeFile(join(output, 'phase-frames.json'), JSON.stringify(results, null, 2) + '\n');
      console.log(row.id, row.status, row.failure?.split('\n')[0] ?? '');
    }
  }
  if (results.some(row => row.status !== 'MEASURED')) process.exitCode = 1;
} finally {
  await browser.close();
  await server.close();
}
