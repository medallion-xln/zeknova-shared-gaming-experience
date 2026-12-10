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
const row = { role: 'juggernaut', world: 'zeknova-verdant-reclamation', revision: 5, errors: [], samples: [] };
try {
  browser = await chromium.launch({ args: ['--use-angle=metal'] });
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  page.on('pageerror', error => row.errors.push(error.message));
  await page.goto(server.base + '?game=zeknova&world=' + row.world + '&rev=5&qaRank=lieutenant');
  await page.waitForFunction(() => globalThis.ZekNovaGame?.officerPresentation
    && !document.querySelector('#zeknova-startup-cover'), null, { timeout: 65000 });
  await page.getByRole('combobox', { name: 'World survey' }).selectOption('visit/highlands');
  const observe = id => page.evaluate(target => {
    const g = ZekNovaGame, p = g.player.group.position;
    const actor = target ? g.enemies.find(item => item.uuid === target) :
      g.enemies.filter(item => item.userData.worldJuggernautSlot && item.userData.health > 0)
        .sort((a, b) => a.position.distanceToSquared(p) - b.position.distanceToSquared(p))[0];
    const result = { officerHealth: g.player.health, kills: g.missionStats.enemiesDefeated };
    if (!actor) return result;
    const { health, juggernautState, hqModel, worldJuggernautSlot } = actor.userData;
    const x = actor.position.x - p.x, z = actor.position.z - p.z, yaw = g.officerPresentation.camera.yaw;
    const ahead = x * Math.sin(yaw) + z * Math.cos(yaw), side = -x * Math.cos(yaw) + z * Math.sin(yaw);
    return { ...result, actor: { id: actor.uuid, slot: worldJuggernautSlot, health, state: juggernautState,
      rig: Boolean(hqModel?.root), distance: actor.position.distanceTo(p),
      key: Math.abs(ahead) > Math.abs(side) ? (ahead > 0 ? 'w' : 's') : (side > 0 ? 'd' : 'a') } };
  }, id);
  const canvas = page.locator('#viewport canvas');
  await page.locator('[data-weapon-id="thunderclaw"]').click();
  await canvas.focus();
  row.before = await observe(null);
  assert(row.before.actor?.slot, 'No native Juggernaut in the nearest authored slot');
  const id = row.before.actor.id;
  for (let step = 0; step < 112; step++) {
    const state = await observe(id);
    if (!state.actor || state.actor.health <= 0) break;
    if (step % 8 === 0) row.samples.push(state);
    if (state.actor.distance > 25 || state.officerHealth < 25 && state.actor.distance < 11) {
      const key = state.actor.distance > 25 ? state.actor.key : 's';
      await page.keyboard.down(key);
      await page.waitForTimeout(330);
      await page.keyboard.up(key);
    }
    await page.keyboard.press('z');
    if (step === 8) await page.screenshot({ path: join(output, 'juggernaut-combat.jpg'), quality: 82 });
    await page.waitForTimeout(420);
  }
  await page.waitForTimeout(500);
  row.after = await observe(id);
  row.motion = await page.evaluate(target => ZekNovaGame.officerPresentation.enemies.filter(item => item.id === target), id);
  assert(row.after.kills > row.before.kills, 'Native defeat was not counted');
  assert(row.motion.some(item => item.state === 'death' && item.rigBones > 0), 'No skeletal death sample');
  assert.deepEqual(row.errors, []);
  row.status = 'PASS';
} catch (error) {
  row.status = 'INCOMPLETE';
  row.failure = error.message;
  process.exitCode = 1;
} finally {
  await writeFile(join(output, 'juggernaut.json'), JSON.stringify(row, null, 2) + '\n');
  console.log(row.status, row.failure ?? '');
  await browser?.close();
  await server.close();
}
