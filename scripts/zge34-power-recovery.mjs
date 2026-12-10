import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { chromium } from 'playwright';
import { localProjectServer } from '../tests/helpers/local-project-server.mjs';

const [output, backend = 'WebGL'] = process.argv.slice(2);
assert.ok(output, 'Specify an evidence JSON path.');
const server = await localProjectServer();
const browser = await chromium.launch({ args: ['--use-angle=metal'] });
const report = { scope: 'Staged single-officer power outage with native sabotage, extraction, interaction and PHP saves', steps: {} };
try {
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  await context.route('**/*', (route) => route.request().url().startsWith(server.base) ? route.continue() : route.abort());
  const page = await context.newPage();
  report.pageErrors = [];
  page.on('pageerror', (error) => report.pageErrors.push(error.message));
  const launch = async () => {
    await page.getByRole('button', { name: 'LAUNCH ZEKNOVA', exact: true }).click();
    await page.waitForFunction(() => globalThis.ZekNovaGame?.planetArt?.ready && !document.querySelector('#zeknova-startup-cover'), null, { timeout: 120000 });
  };
  await page.goto(server.base + '?game=zeknova'+(backend==='WebGL'?'&webgl=1':''));
  await page.getByRole('textbox', { name: 'Callsign', exact: true }).fill('Power QA');
  await page.getByRole('textbox', { name: 'Email', exact: true }).fill('power-zge34@example.invalid');
  await page.getByRole('textbox', { name: 'New team name', exact: true }).fill('Power QA');
  await page.getByRole('button', { name: 'COMPLETE ENLISTMENT', exact: true }).click();
  await launch();
  report.backend = await page.evaluate(()=>ZekNovaGame.renderer.backend?.isWebGPUBackend?'WebGPU':'WebGL');
  assert.equal(report.backend,backend);
  const training = page.getByRole('complementary', { name: 'Field training' });
  await training.getByText('Leave training early', { exact: true }).click();
  await training.getByRole('button', { name: 'Skip training and begin patrol' }).click();
  await page.getByRole('button', { name: /Force Access/ }).click();
  const ids = { power: 'zge34-power', hub: 'zge34-hub', reward: 'zge34-stormback-reward' };
  const snapshot = () => page.evaluate(({ power, hub }) => {
    const g = ZekNovaGame;
    return { power: g.buildings.records.find(({ id }) => id === power)?.health,
      hub: g.buildings.records.find(({ id }) => id === hub)?.health,
      hubOnline: g.buildings.utilityOperational.get(hub), reward: g.missionStats.bossDefeats['tower-one']?.rewardId,
      officer: g.player.health, credits: g.simulation.resources.credits };
  }, ids);
  const reload = async () => {
    await page.evaluate(() => localStorage.removeItem(ZekNovaGame.saves.key(ZekNovaGame.user.teamCode)));
    await page.reload();
    await launch();
  };
  const isolateAmbient = () => page.evaluate(() => {
    const g = ZekNovaGame;
    g.enemySpawnDelay = Infinity;
    g.updateEnemies = () => {};
  });
  await isolateAmbient();
  await page.evaluate(({ power, hub, reward }) => {
    const g = ZekNovaGame, site = g.terrain.findSafeSpawn(-72, -20);
    const add = (id, type, x, health) => g.buildings.addRecord({ id, type, x, z: site.z, y: g.terrain.heightAt(x, site.z), rotation: 0, level: 1, health, healthSchemaVersion: 1 });
    add(power, 'power', site.x, 25);
    add(hub, 'communications', site.x + 8, 1000);
    g.missionStats.bossDefeats['tower-one'] = { missionId: 'tower-one', rewardId: reward, at: Date.now() };
    g.missionStats.claimedBossRewards = [reward];
    Object.assign(g.simulation.resources, { minerals: 100, iron: 100, biomass: 100, credits: 100 });
  }, ids);
  report.steps.damaged = await snapshot();
  assert.equal(report.steps.damaged.power, 25);
  assert.equal(report.steps.damaged.hubOnline, true);

  const saved = (health) => page.waitForResponse((response) => response.url() === server.base + 'api/save.php' &&
    response.request().method() === 'POST' && response.request().postDataJSON()?.buildings?.some(({ id, health: hull }) => id === ids.power && hull === health), { timeout: 18000 });
  const [outageSave] = await Promise.all([saved(0), page.evaluate((id) => {
    const g = ZekNovaGame, grid = g.buildings.records.find((record) => record.id === id);
    g.player.group.position.set(grid.x + 12, grid.y, grid.z);
    const enemy = g.spawnEnemy(true, 'saboteur');
    enemy.position.set(grid.x, grid.y, grid.z);
    enemy.userData.attackCooldown = 0;
    g.updateEnemyUnit(enemy, .05);
    g.enemies.splice(g.enemies.indexOf(enemy), 1);
    enemy.removeFromParent();
  }, ids.power)]);
  assert.ok(outageSave.ok());
  const outageHud = page.locator('.zk-next-actions [data-recovery] article');
  await outageHud.getByText(/Communications Hub unpowered/).waitFor();
  await outageHud.getByText(/Restore a Solar Grid/).waitFor();
  await reload();
  await isolateAmbient();
  report.steps.reloaded = await snapshot();
  assert.equal(report.steps.reloaded.power, 0);
  assert.equal(report.steps.reloaded.hubOnline, false);
  assert.equal(report.steps.reloaded.reward, ids.reward);
  await outageHud.getByText(/Communications Hub unpowered/).waitFor();

  await page.evaluate(() => { ZekNovaGame.player.health = 0; });
  const extraction = await page.waitForFunction(() => {
    const game = ZekNovaGame;
    const before = game.simulation.resources.credits;
    // Advance the shipping extraction lifecycle explicitly while ambient frames are suppressed in this fixture.
    Object.getPrototypeOf(game).updateEnemies.call(game, .05);
    return game.player.health > 0 && {before, after:game.simulation.resources.credits};
  }, null, { timeout: 10000 });
  report.steps.extracted = await snapshot();
  assert.equal(report.steps.extracted.officer, 100);
  report.extractionTransaction = await extraction.jsonValue();
  assert.equal(report.extractionTransaction.after, Math.max(0,report.extractionTransaction.before-15));
  assert.equal(report.steps.extracted.power, 0);
  assert.equal(report.steps.extracted.reward, ids.reward);

  const interact = (funded) => page.evaluate(async ({ id, funded }) => {
    const g = ZekNovaGame, grid = g.buildings.records.find((record) => record.id === id);
    Object.assign(g.simulation.resources, { minerals: funded ? 100 : 0, iron: 100, biomass: 100, credits: 100 });
    g.player.group.position.set(grid.x, grid.y, grid.z);
    const canvas = g.renderer.domElement;
    canvas.focus({ preventScroll: true });
    canvas.dispatchEvent(new KeyboardEvent('keydown', { key: 'e', code: 'KeyE', bubbles: true, cancelable: true }));
    if (grid.health === 1000) await g.flushAdaptiveSave?.();
  }, { id: ids.power, funded });
  await interact(false);
  report.steps.insufficientMinerals = await snapshot();
  assert.equal(report.steps.insufficientMinerals.power, 0);
  assert.equal(report.steps.insufficientMinerals.hubOnline, false);
  const [repairSave] = await Promise.all([saved(1000), interact(true)]);
  assert.ok(repairSave.ok());
  await reload();
  report.steps.rebuiltAndReloaded = await snapshot();
  assert.ok(report.steps.rebuiltAndReloaded.power > 0);
  assert.equal(report.steps.rebuiltAndReloaded.hubOnline, true);
  assert.equal(report.steps.rebuiltAndReloaded.reward, ids.reward);
  assert.deepEqual(report.pageErrors, []);
  report.status = 'PASS';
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
