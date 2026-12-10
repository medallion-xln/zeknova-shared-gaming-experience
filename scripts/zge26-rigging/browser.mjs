import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { authorityServer } from '../../tests/helpers/authority-server.mjs';

const [output, ...options] = process.argv.slice(2);
const only = options.find(value => !value.startsWith('--'));
assert(output, 'Provide an evidence directory');
await mkdir(output, { recursive: true });
const server = await authorityServer();
let browser;
try {
  browser = await chromium.launch({ args: ['--use-angle=metal'] });
  const { worlds } = await (await fetch(server.base + 'api/world-library.php')).json();
  const ranks = ['ensign', 'lieutenant', 'captain'];
  const onlyRank = options.find(value => value.startsWith('--rank='))?.split('=')[1];
  assert(!onlyRank || ranks.includes(onlyRank), 'Select a supported officer rank');
  const report = { browser: browser.version(), worlds: [] };
  const visited = only ? worlds.filter(world => world.id === only) : worlds;
  assert(visited.length, 'No world selected');
  const matrix = visited.flatMap((world, index) => (onlyRank ? [onlyRank] : options.includes('--all-ranks') ? ranks : [ranks[index % ranks.length]])
    .map(rank => ({ world, rank })));
  for (const { world, rank } of matrix) {
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const page = await context.newPage();
    const row = { id: world.id, revision: world.published, rank, errors: [] };
    report.worlds.push(row);
    page.on('pageerror', error => row.errors.push(error.message));
    try {
      const canonical = world.id === 'zeknova';
      if (canonical) {
        const enrolled = await context.request.post(server.base + 'api/session.php', {
          data: { displayName: 'Local animation QA', email: `rig-qa-${rank}@example.invalid`, teamName: 'Local QA ' + rank, teamCode: 'ZGE26-RIG-' + rank },
        });
        assert.equal(enrolled.status(), 201);
      }
      await page.goto(server.base + '?game=zeknova&qaRank=' + rank
        + (canonical ? '' : '&world=' + world.id + '&rev=' + world.published)
        + (options.includes('--legacy-grounding') ? '&rigGrounding=0' : '')
        + (options.includes('--webgl') ? '&webgl=1' : ''));
      if (canonical) {
        const launch = page.getByRole('button', { name: 'LAUNCH ZEKNOVA', exact: true });
        await launch.click({ timeout: 25000 });
      }
      await page.waitForFunction(() => globalThis.ZekNovaGame?.officerPresentation?.dimensions.bones >= 20
        && !document.querySelector('#zeknova-startup-cover'), null, { timeout: 55000 });
      if (canonical && await page.getByText('Leave training early', { exact: true }).isVisible()) {
        await page.getByText('Leave training early', { exact: true }).click();
        await page.getByRole('button', { name: 'Skip training and begin patrol' }).click();
        const contact = page.getByRole('button', { name: 'Negotiate a Safe Zone' });
        if (await contact.isVisible()) await contact.click();
      }
      if (world.id === 'zeknova-ashfall-meridian') {
        await page.getByRole('combobox', { name: 'World survey' }).selectOption('visit/desert-patrol');
      }
      const imageName = options.includes('--all-ranks') ? `${world.id}-${rank}` : world.id;
      const sample = () => page.evaluate(() => {
        const g = ZekNovaGame, p = g.player, o = g.officerPresentation;
        const root = p.hqModels?.marine ?? p.group.children.find(model => model.userData.targetHeight === 1.82);
        const ankle = id => {
          const bone = root?.getObjectByName(id);
          if (!bone) return null;
          const position = bone.getWorldPosition(bone.position.clone());
          return { y: position.y, terrain: g.terrain.walkHeightAt(position.x, position.z, false) };
        };
        return {
          rank: p.officerClass, position: p.group.position.toArray(), rotation: p.group.rotation.y,
          phase: o.state?.phase, action: o.state?.action, body: o.dimensions,
          paused: g.paused, wet: g.terrain.isWaterAt(p.group.position.x, p.group.position.z, .15),
          backend: g.renderer.isWebGLRenderer || g.renderer.backend?.isWebGLBackend ? 'WebGL'
            : g.renderer.backend?.isWebGPUBackend ? 'WebGPU' : g.renderer.backend?.constructor?.name ?? null,
          feet: [ankle('LeftFoot'), ankle('RightFoot')], footIK: o.footIK ?? null,
          enemies: [...new Set(g.enemies.map(enemy => enemy.userData.enemyType).filter(Boolean))].sort(),
          costs: { ...o.costs }, revision: document.documentElement.dataset.gameProjectRevision ?? null,
        };
      });
      const canvas = page.locator('#viewport canvas');
      await canvas.focus();
      row.rest = await sample();
      assert.equal(row.rest.rank, rank);
      assert.equal(row.rest.body.height, 1.82);
      assert.equal(row.rest.body.radius, .34);
      assert.equal(row.rest.body.modelTarget, 1.82);
      await page.screenshot({ path: join(output, imageName + '-idle.jpg'), quality: 82 });
      await page.keyboard.down('w');
      await page.waitForTimeout(460);
      row.walk = await sample();
      await page.keyboard.up('w');
      await page.waitForTimeout(250);
      if (!canonical && (row.walk.wet || Math.hypot(row.walk.position[0] - row.rest.position[0], row.walk.position[2] - row.rest.position[2]) < .08)) {
        row.routeRetry = 'Travel to the existing desert patrol waypoint';
        await page.getByRole('combobox', { name: 'World survey' }).selectOption('visit/desert-patrol');
        await canvas.focus();
        row.jumpSite = await sample();
      }
      await page.keyboard.press('Space');
      await page.waitForFunction(() => ZekNovaGame.officerPresentation.animations.some(a => a.action === 'ascent'), null, { timeout: 4000 });
      await page.waitForFunction(() => ZekNovaGame.officerPresentation.animations.some(a => a.action === 'land'), null, { timeout: 5500 });
      row.jumpAndLand = true;
      row.directional = {};
      for (const [key, action] of [['s', 'walk-backward'], ['a', 'strafe-left'], ['d', 'strafe-right']]) {
        await page.keyboard.down(key);
        try {
          await page.waitForFunction(action => ZekNovaGame.officerPresentation.state?.action === action, action, { timeout: 2000 });
          row.directional[action] = await sample();
        } finally { await page.keyboard.up(key); }
        await page.waitForTimeout(200);
      }
      row.shots = [];
      for (const weapon of ['voidsting', 'singularity', 'thunderclaw']) {
        await page.waitForFunction(() => performance.now() > Math.max(
          Number(ZekNovaGame.rifleBurstActiveUntil ?? 0), Number(ZekNovaGame.minigunBurstActiveUntil ?? 0)),
        null, { timeout: 4500 });
        await page.locator('[data-weapon-id="' + weapon + '"]').click();
        await canvas.focus();
        const initial = await page.evaluate(() => ZekNovaGame.officerPresentation.shots.at(-1)?.t ?? 0);
        await page.mouse.move(710, 402);
        await page.mouse.down({ button: 'right' });
        try {
          await page.mouse.move(713, 365, { steps: 4 });
          await page.keyboard.press('z');
          await page.waitForFunction(({ weapon, initial }) => ZekNovaGame.officerPresentation.shots
            .some(shot => shot.weapon === weapon && shot.t > initial), { weapon, initial }, { timeout: 5000 });
          const shot = await page.evaluate(({ weapon, initial }) => ZekNovaGame.officerPresentation.shots
            .find(shot => shot.weapon === weapon && shot.t > initial), { weapon, initial });
          assert(Number.isFinite(shot.barrelErrorDegrees) && shot.barrelErrorDegrees < 2, 'Barrel alignment exceeded 2°');
          if (weapon !== 'voidsting') assert(shot.supportGap !== null && shot.supportGap < .08, 'Support grip exceeded 8 cm');
          row.shots.push(shot);
        } finally {
          await page.mouse.up({ button: 'right' });
        }
      }
      if (rank === 'ensign') {
        await page.keyboard.press('v');
        await page.waitForFunction(() => ZekNovaGame.officerPresentation.animations.some(a => a.action === 'dodge'), null, { timeout: 4500 });
        row.rollingFire = true;
        await page.waitForTimeout(800);
      }
      await page.evaluate(() => { ZekNovaGame.player.health = 0; });
      await page.waitForFunction(() => ZekNovaGame.officerPresentation.animations.some(a => a.action === 'respawn'), null, { timeout: 13000 });
      row.nativeExtraction = await sample();
      await page.screenshot({ path: join(output, imageName + '-gameplay.jpg'), quality: 82 });
      assert.deepEqual(row.errors, []);
      row.status = 'PASS';
    } catch (error) {
      row.status = 'INCOMPLETE';
      row.failure = error.message;
    } finally {
      await context.close();
      await writeFile(join(output, 'browser.json'), JSON.stringify(report, null, 2) + '\n');
      process.stdout.write(row.id + ' ' + row.status + (row.failure ? ' ' + row.failure.split('\n')[0] : '') + '\n');
    }
  }
  if (report.worlds.some(world => world.status !== 'PASS')) process.exitCode = 1;
} finally {
  await browser?.close();
  await server.close();
}
