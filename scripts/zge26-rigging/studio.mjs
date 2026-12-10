import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { authorityServer } from '../../tests/helpers/authority-server.mjs';

const [output] = process.argv.slice(2);
assert(output, 'Provide an evidence directory');
await mkdir(output, { recursive: true });
const server = await authorityServer();
let browser;
const result = { errors: [] };
try {
  browser = await chromium.launch({ args: ['--use-angle=metal'] });
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  page.on('pageerror', error => result.errors.push(error.message));
  await page.goto(server.base + 'examples/studio/?world=zeknova-verdant-reclamation');
  const panel = page.locator('.character-rigging');
  await panel.locator('summary').click({ timeout: 50000 });
  await panel.getByLabel('Rig character').selectOption('forest_serephina');
  const status = panel.locator('[data-rig-status]');
  await page.waitForFunction(() => document.querySelector('[data-rig-status]')?.textContent.includes('47 joints'),
    null, { timeout: 30000 });
  result.serephina = await status.textContent();
  await panel.getByLabel('Rig cue clip').selectOption('Resonance');
  await panel.getByLabel('Compare raw playback').check();
  await panel.getByLabel('Sockets, feet and collider').check();
  await panel.getByLabel('Rig playback speed').fill('0.5');
  await panel.getByLabel('Rig view').selectOption('side');
  await panel.getByRole('button', { name: 'Play transition' }).click();
  await page.waitForTimeout(260);
  await panel.locator('canvas').screenshot({ path: join(output, 'studio-serephina-comparison.jpg'), quality: 86 });
  assert((await panel.locator('output').textContent()).includes('Local XYZ'));
  await page.reload();
  await panel.locator('summary').click({ timeout: 50000 });
  await page.waitForFunction(() => document.querySelector('[data-rig-status]')?.textContent.includes('47 joints'),
    null, { timeout: 30000 });
  assert.equal(await panel.getByLabel('Rig character').inputValue(), 'forest_serephina');
  assert.equal(await panel.getByLabel('Rig cue clip').inputValue(), 'Resonance');
  assert(await panel.getByLabel('Compare raw playback').isChecked());
  assert(await panel.getByLabel('Sockets, feet and collider').isChecked());
  assert.equal(await panel.getByLabel('Rig view').inputValue(), 'side');
  assert.equal(await panel.getByLabel('Rig playback speed').inputValue(), '0.5');
  result.reopened = true;
  for (const view of ['front', 'side', 'rear']) {
    await panel.getByLabel('Rig view').selectOption(view);
    await panel.locator('canvas').screenshot({ path: join(output, 'studio-serephina-' + view + '.jpg'), quality: 86 });
  }
  await panel.getByLabel('Rig character').selectOption('highlands_sentinel_prime');
  await page.waitForFunction(() => document.querySelector('[data-rig-status]')?.textContent.includes('6 embedded clips'),
    null, { timeout: 30000 });
  result.sentinel = await status.textContent();
  await panel.locator('canvas').screenshot({ path: join(output, 'studio-sentinel-prime.jpg'), quality: 86 });
  await panel.getByLabel('Rig character').selectOption('captain-support');
  await page.waitForFunction(() => document.querySelector('[data-rig-status]')?.textContent.includes('1 companion clips'), null, { timeout: 30000 });
  const clips = await panel.getByLabel('Rig base clip').locator('option').allTextContents();
  assert(clips.some(clip => clip.includes('running')));
  result.supportClips = clips;
  await panel.getByLabel('Rig character').selectOption('ensign');
  await page.waitForFunction(() => document.querySelector('[data-rig-status]')?.textContent.includes('companion clips'), null, { timeout: 30000 });
  await page.waitForFunction(() => Number(document.querySelector('.character-rigging canvas')?.dataset.plantedFeet) > 0);
  result.plantedFeet = Number(await panel.locator('canvas').getAttribute('data-planted-feet'));
  await panel.locator('canvas').screenshot({ path: join(output, 'studio-ensign-collider.jpg'), quality: 86 });
  assert.deepEqual(result.errors, []);
  result.status = 'PASS';
} catch (error) {
  result.status = 'FAIL';
  result.failure = error.message;
  process.exitCode = 1;
} finally {
  await writeFile(join(output, 'studio.json'), JSON.stringify(result, null, 2) + '\n');
  console.log(result);
  await browser?.close();
  await server.close();
}
