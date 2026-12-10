import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { chromium } from 'playwright';
import { localProjectServer } from '../tests/helpers/local-project-server.mjs';

const [output] = process.argv.slice(2);
assert.ok(output, 'Specify an evidence JSON path.');
const server = await localProjectServer();
const browser = await chromium.launch({ args: ['--use-angle=metal'] });
const report = { scope: 'Sequential input drills in one staged Guardian practice encounter', lanes: [] };
try {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  await context.route('**/*', (route) => route.request().url().startsWith(server.base) ? route.continue() : route.abort());
  const page = await context.newPage();
  report.errors = [];
  page.on('pageerror', (error) => report.errors.push(error.message));
  const enrolled = await page.request.post(server.base + 'api/session.php', { data: {
    displayName: 'Combat QA', email: 'zge34-combat@example.invalid', teamCode: 'ZGE34-COMBAT', teamName: 'Combat QA',
  } });
  assert.ok(enrolled.ok());
  await page.goto(server.base + '?game=zeknova&webgl=1&boss=8&combat22=1');
  await page.getByRole('button', { name: 'LAUNCH ZEKNOVA', exact: true }).click();
  await page.waitForFunction(() => globalThis.ZekNovaGame?.combatPractice && ZekNovaGame.planetArt?.ready &&
    ZekNovaGame.bossManager?.boss?.userData.bossHqModel?.root, null, { timeout: 120000 });
  await page.locator('#viewport canvas').first().focus();
  const snapshot = () => page.evaluate(() => {
    const game = ZekNovaGame, manager = game.bossManager;
    return {
      guardian: manager.config?.id, phase: manager.phase?.id, bossHull: manager.boss?.userData.health ?? null,
      officerHull: game.player.health, position: game.player.group.position.toArray(),
      shots: game.officerPresentation?.shots.length ?? null, dodgeUntil: game.bossRollIFrameUntil ?? 0,
      guardianShots: manager.pool.active.length, grade: game.missionStats.lastBossGrade ?? null,
    };
  });
  const aim = (weakPoint) => page.evaluate((preferWeakPoint) => {
    const game = ZekNovaGame, boss = game.bossManager.boss, canvas = game.renderer.domElement;
    if (!boss) return null;
    let marker;
    if (preferWeakPoint) boss.traverse((object) => {
      if (!marker && object.visible && /weak.?point/i.test(object.name)) marker = object;
    });
    const point = marker?.getWorldPosition(boss.position.clone()) ?? boss.position.clone().add({ x: 0, y: 1.25, z: 0 });
    const rect = canvas.getBoundingClientRect(), projected = point.project(game.camera);
    const x = rect.left + (projected.x + 1) * rect.width / 2;
    const y = rect.top + (1 - projected.y) * rect.height / 2;
    if (projected.z < -1 || projected.z > 1 || document.elementFromPoint(x, y) !== canvas) return null;
    return { x, y, marker: Boolean(marker) };
  }, weakPoint);

  for (const name of ['stationary', 'mobile', 'evasion-heavy', 'weak-point targeting', 'weapon and ability combination']) {
    const lane = { name, before: await snapshot(), inputs: { aimedShots: 0, dodgeAttempts: 0, visibleWeakPointAims: 0, specialAttempts: 0 } };
    if (name === 'weapon and ability combination') {
      const weapon = page.locator('[data-weapon-id="singularity"]:visible').first();
      if (await weapon.count()) await weapon.click();
      lane.inputs.specialAttempts++;
      await page.keyboard.press('z');
    }
    for (let step = 0; step < 8; step++) {
      if (name === 'mobile' || name === 'evasion-heavy') {
        const key = step % 2 === 0 ? 'a' : 'd';
        await page.keyboard.down(key);
        if (name === 'evasion-heavy') {
          await page.keyboard.press('x');
          lane.inputs.dodgeAttempts++;
        }
        await page.waitForTimeout(240);
        await page.keyboard.up(key);
      }
      const target = await aim(name === 'weak-point targeting');
      if (target) {
        await page.mouse.click(target.x, target.y);
        lane.inputs.aimedShots++;
        if (target.marker) lane.inputs.visibleWeakPointAims++;
      } else await page.keyboard.press('Space');
      await page.waitForTimeout(460);
    }
    lane.after = await snapshot();
    report.lanes.push(lane);
  }
  assert.deepEqual(report.errors, []);
  report.status = 'PASS_DRILLS_ONLY';
} catch (error) {
  report.failure = error.message;
  report.status = 'FAIL';
  process.exitCode = 1;
} finally {
  await browser.close();
  await server.close();
  await writeFile(output, JSON.stringify(report, null, 2) + '\n');
  console.log(JSON.stringify(report, null, 2));
}
