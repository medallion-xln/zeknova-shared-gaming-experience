import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { authorityServer } from '../../tests/helpers/authority-server.mjs';

const [output] = process.argv.slice(2);
assert(output, 'Provide an output directory');
await mkdir(output, { recursive: true });
const inventory = JSON.parse(await readFile('docs/engine/evidence/zge26-rigging/character-inventory.json'));
const server = await authorityServer({ enabled: false });
const browser = await chromium.launch({ args: ['--use-angle=metal'] });
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
const report = { scope: 'Studio model inspection and the first available compatible playback, from three directions', rows: [], errors: [] };
page.on('pageerror', error => report.errors.push(error.message));
try {
  await page.goto(server.base + 'examples/studio/?world=zeknova-verdant-reclamation');
  const panel = page.locator('.character-rigging');
  await panel.locator('summary').click({ timeout: 55000 });
  const character = panel.getByLabel('Rig character');
  const canvas = panel.locator('canvas');
  await character.locator('option').first().waitFor({ state: 'attached', timeout: 30000 });
  await panel.getByLabel('Skeleton', { exact: true }).uncheck();
  for (const entry of inventory.characters) {
    const row = { id: entry.id, views: [] };
    report.rows.push(row);
    try {
      await character.selectOption(entry.id);
      const status = panel.locator('[data-rig-status]');
      if (!entry.model) {
        await status.filter({ hasText: 'procedural runtime representation' }).waitFor();
        row.preview = 'NO_STANDALONE_MODEL';
        row.description = await status.textContent();
        continue;
      }
      await status.filter({ hasText: entry.name }).filter({ hasText: 'embedded clips' }).waitFor({ timeout: 28000 });
      row.description = await status.textContent();
      row.activeClip = await panel.getByLabel('Rig base clip').inputValue();
      for (const view of ['front', 'side', 'rear']) {
        await panel.getByLabel('Rig view').selectOption(view);
        await page.waitForTimeout(130);
        const name = entry.id + '-' + view + '.jpg';
        await canvas.screenshot({ path: join(output, name), quality: 81 });
        row.views.push({ view, file: name });
      }
      row.preview = 'CAPTURED';
    } catch (error) {
      row.preview = 'INCOMPLETE';
      row.failure = error.message;
    }
  }
} catch (error) {
  report.errors.push(error.message);
} finally {
  await writeFile(join(output, 'gallery.json'), JSON.stringify(report, null, 2) + '\n');
  console.log(report.rows.length, 'entries;', report.rows.filter(row => row.preview === 'CAPTURED').length, 'with captured views');
  if (report.errors.length || report.rows.length !== inventory.characters.length || report.rows.some(row => row.preview === 'INCOMPLETE')) process.exitCode = 1;
  await browser.close();
  await server.close();
}
