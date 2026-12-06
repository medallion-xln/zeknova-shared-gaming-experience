import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { chromium } from 'playwright';
import { authorityServer } from '../../tests/helpers/authority-server.mjs';

const [output] = process.argv.slice(2);
assert(output, 'Provide an evidence file');
const server = await authorityServer({ enabled: false });
const browser = await chromium.launch({ args: ['--use-angle=metal'] });
const report = { world: 'zeknova-verdant-reclamation', revision: 5, errors: [] };
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  page.on('pageerror', error => report.errors.push(error.message));
  await page.goto(server.base + `?game=zeknova&world=${report.world}&rev=${report.revision}`);
  await page.waitForFunction(() => globalThis.ZekNovaGame?.officerPresentation && !document.querySelector('#zeknova-startup-cover'));
  await page.getByRole('combobox', { name: 'World survey' }).selectOption('visit/settlement');
  await page.waitForFunction(() => {
    const residents = ZekNovaGame.residentNPCs;
    return ['traveler', 'villager'].every(kind => residents.some(resident =>
      resident.userData.residentKind === kind && resident.visible && resident.userData.hqModel?.motion));
  }, null, { timeout: 20000 });
  const sample = () => page.evaluate(() => ZekNovaGame.residentNPCs.map(actor => ({
    id: actor.userData.residentId, kind: actor.userData.residentKind, mode: actor.userData.residentMode,
    position: actor.position.toArray(), assignedModel: actor.userData.hqType, motion: actor.userData.hqModel?.motion ?? null,
  })));
  report.before = await sample();
  await page.waitForTimeout(2400);
  report.after = await sample();
  report.roles = ['villager', 'traveler'].map(kind => {
    const pairs = report.before.filter(row => row.kind === kind).map(row => [row, report.after.find(after => after.id === row.id)]);
    const moved = pairs.filter(([a,b]) => b && Math.hypot(a.position[0]-b.position[0],a.position[2]-b.position[2]) > .2);
    const skeletalMotion = moved.filter(([a,b]) => a.motion && b.motion && a.motion.phase !== b.motion.phase);
    assert(moved.length > 0 && skeletalMotion.length > 0, `No skeletal patrol motion for ${kind}`);
    return { kind, residents: pairs.length, moved: moved.length, skeletalMotion: skeletalMotion.length };
  });
  assert.deepEqual(report.errors, []);
  report.status = 'PASS';
} catch (error) {
  report.status = 'INCOMPLETE';
  report.failure = error.message;
  process.exitCode = 1;
} finally {
  await writeFile(output, JSON.stringify(report, null, 2) + '\n');
  console.log(report.status, report.roles ?? report.failure);
  await browser.close();
  await server.close();
}
