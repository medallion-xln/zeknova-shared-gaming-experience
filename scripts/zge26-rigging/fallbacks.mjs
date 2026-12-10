import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { authorityServer } from '../../tests/helpers/authority-server.mjs';

const [output] = process.argv.slice(2);
assert(output, 'Provide an evidence directory');
await mkdir(output, { recursive: true });
const server = await authorityServer({ enabled: false });
const browser = await chromium.launch({ args: ['--use-angle=metal'] });
const report = { scope: 'Deliberately unavailable GLB. Observe native placeholder, movement or combat and collision metadata.', rows: [] };
try {
  for (const fixture of [
    { id: 'enemy-placeholder', asset: /zeknovan-stalker[^/?]*\.glb(?:\?|$)/, waypoint: 'visit/forest-patrol' },
    { id: 'guardian-placeholder', asset: '**/boss-serephina.glb', waypoint: 'boss/8' },
  ]) {
    const context = await browser.newContext({ viewport: { width: 1100, height: 680 } });
    const page = await context.newPage();
    const row = { id: fixture.id, refused: 0, errors: [] };
    report.rows.push(row);
    page.on('pageerror', error => row.errors.push(error.message));
    await context.route(fixture.asset, route => { row.refused++; return route.abort(); });
    try {
      await page.goto(server.base + '?game=zeknova&world=zeknova-verdant-reclamation&rev=5&qaRank=lieutenant&assetCache=0');
      await page.waitForFunction(() => window.ZekNovaGame?.officerPresentation
        && !document.querySelector('#zeknova-startup-cover'), null, { timeout: 90000 });
      await page.getByRole('combobox', { name: 'World survey' }).selectOption(fixture.waypoint);
      const guardian = fixture.id === 'guardian-placeholder';
      row.actorId = await page.evaluate(useGuardian => {
        const g = ZekNovaGame;
        const actor = useGuardian ? g.bossManager.boss : g.enemies.find(unit => unit.userData.enemyType === 'stalker')
          ?? g.spawnEnemy(true, 'stalker');
        return actor?.uuid ?? null;
      }, guardian);
      assert(row.actorId);
      const peek = () => page.evaluate(({ id, guardian }) => {
        const g = ZekNovaGame, actor = g.enemies.find(unit => unit.uuid === id);
        if (!actor) return null;
        const data = actor.userData;
        return { position: actor.position.toArray(), visible: actor.visible,
          fallbackParts: data.fallbackParts?.filter(part => part.visible).length ?? 0,
          hq: Boolean(guardian ? data.bossHqModel : data.hqModel), size: data.collisionRadius ?? null,
          phase: guardian ? g.bossManager.phase.id : null,
          patterns: guardian ? [...new Set(g.bossManager.pool.active.map(shot => shot.patternId))] : [],
        };
      }, { id: row.actorId, guardian });
      row.before = await peek();
      await page.locator('#viewport canvas').focus();
      await page.keyboard.press('z');
      await page.waitForTimeout(guardian ? 4200 : 1900);
      row.after = await peek();
      assert(row.refused > 0, 'The model request did not exercise the fixture');
      assert(row.after?.visible && row.after.fallbackParts > 0 && !row.after.hq);
      if (guardian) assert(row.after.patterns.some(pattern => pattern?.startsWith('score22_')));
      else assert.notDeepEqual(row.after.position, row.before.position);
      assert.deepEqual(row.errors, []);
      await page.screenshot({ path: join(output, row.id + '.jpg'), quality: 79 });
      row.status = 'MEASURED';
    } catch (error) {
      row.status = 'INCOMPLETE';
      row.failure = error.message;
    } finally {
      await context.close();
    }
  }
} finally {
  await writeFile(join(output, 'fallbacks.json'), JSON.stringify(report, null, 2) + '\n');
  await browser.close();
  await server.close();
  for (const row of report.rows) console.log(row.id, row.status, row.failure?.split('\n')[0] ?? '');
  if (report.rows.some(row => row.status !== 'MEASURED')) process.exitCode = 1;
}
