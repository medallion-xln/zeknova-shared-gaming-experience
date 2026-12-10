import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { authorityServer } from '../../tests/helpers/authority-server.mjs';

const [output] = process.argv.slice(2);
assert(output, 'Provide an output directory');
await mkdir(output, { recursive: true });
const server = await authorityServer({ enabled: false });
const browser = await chromium.launch({ args: ['--use-angle=metal'] });
const report = { world: 'zeknova-verdant-reclamation', revision: 5, rows: [] };
const base = server.base + '?game=zeknova&world=' + report.world + '&rev=' + report.revision;
const boots = page => page.waitForFunction(() => window.ZekNovaGame?.officerPresentation
  && !document.querySelector('#zeknova-startup-cover'), null, { timeout: 85000 });
try {
  for (const [rank, model, rootName] of [
    ['ensign', 'ensign-support-scout.glb', 'ensignScoutHighQualityModel'],
    ['lieutenant', 'lieutenant-mech-walk.glb', 'lieutenantCompanionHighQualityModel'],
    ['captain', 'captain-mech-walk.glb', 'captainMechHighQualityModel'],
  ]) {
    const page = await browser.newPage({ viewport: { width: 1050, height: 680 } });
    const row = { id: rank + '-support', requests: [], errors: [] };
    report.rows.push(row);
    page.on('pageerror', error => row.errors.push(error.message));
    page.on('response', response => {
      const path = new URL(response.url()).pathname;
      if (response.ok() && path.endsWith('/' + model)) row.requests.push(path);
    });
    try {
      await page.goto(base + '&qaRank=' + rank);
      await boots(page);
      await page.waitForFunction(name => ZekNovaGame.player.machine.getObjectByName(name)?.visible,
        rootName, { timeout: 25000 });
      await page.getByRole('combobox', { name: 'World survey' }).selectOption('visit/desert-patrol');
      await page.locator('#viewport canvas').focus();
      const sample = () => page.evaluate(name => {
        const g = ZekNovaGame, machine = g.player.machine;
        const bones = [];
        const root = machine.getObjectByName(name);
        root?.traverse(node => { if (node.isBone) bones.push(node.quaternion.toArray()); });
        return { position: machine.getWorldPosition(machine.position.clone()).toArray(),
          pose: machine.quaternion.toArray(), bones, root: root?.name, shown: root?.visible,
          shots: g.mechAssistShots ?? 0, mode: machine.userData.assistMode };
      }, rootName);
      row.before = await sample();
      await page.keyboard.down('w');
      try { await page.waitForTimeout(750); }
      finally { await page.keyboard.up('w'); }
      row.after = await sample();
      assert(row.after.root === rootName && row.after.shown);
      assert.notDeepEqual(row.after.position, row.before.position);
      if (rank !== 'ensign') assert.notDeepEqual(row.after.bones, row.before.bones);
      assert.deepEqual(row.errors, []);
      row.status = 'MEASURED';
      await page.screenshot({ path: join(output, row.id + '.jpg'), quality: 78 });
    } catch (error) {
      row.status = 'INCOMPLETE';
      row.failure = error.message;
    } finally {
      await page.close();
    }
  }
  const page = await browser.newPage();
  const fallback = { id: 'officer-placeholder', scope: 'Explicit noModels fixture', errors: [] };
  report.rows.push(fallback);
  page.on('pageerror', error => fallback.errors.push(error.message));
  try {
    await page.goto(base + '&qaRank=ensign&noModels=1');
    await boots(page);
    await page.locator('#viewport canvas').focus();
    const position = () => page.evaluate(() => {
      const officer = ZekNovaGame.player;
      return { position: officer.group.position.toArray(), fallback: officer.group.getObjectByName('characterBody')?.visible,
        hq: Boolean(officer.hqModels) };
    });
    fallback.before = await position();
    await page.keyboard.down('w');
    try { await page.waitForTimeout(650); }
    finally { await page.keyboard.up('w'); }
    fallback.after = await position();
    assert(fallback.after.fallback && !fallback.after.hq);
    assert.notDeepEqual(fallback.before.position, fallback.after.position);
    assert.deepEqual(fallback.errors, []);
    fallback.status = 'MEASURED';
    await page.screenshot({ path: join(output, fallback.id + '.jpg'), quality: 78 });
  } catch (error) {
    fallback.status = 'INCOMPLETE'; fallback.failure = error.message;
  } finally { await page.close(); }
} finally {
  await writeFile(join(output, 'companions.json'), JSON.stringify(report, null, 2) + '\n');
  await browser.close();
  await server.close();
  for (const row of report.rows) console.log(row.id, row.status, row.failure?.split('\n')[0] ?? '');
  if (report.rows.some(row => row.status !== 'MEASURED')) process.exitCode = 1;
}
