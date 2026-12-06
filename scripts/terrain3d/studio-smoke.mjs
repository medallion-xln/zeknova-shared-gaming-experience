import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { createGameProject } from '../../src/authoring/GameProject.js';
import { localProjectServer } from '../../tests/helpers/local-project-server.mjs';

const server = await localProjectServer({ project: createGameProject() });
const browser = await chromium.launch({ args: process.platform === 'darwin' ? ['--use-angle=metal'] : ['--use-angle=swiftshader','--enable-unsafe-swiftshader'] });
try {
  const context = await browser.newContext({ viewport: { width: 1440, height: 980 } });
  const page = await context.newPage(), errors = [];
  page.on('pageerror', error => errors.push(error.message));
  const ready = () => page.getByRole('status').filter({ hasText: 'Editing the actual ZekNova world' }).waitFor({ timeout: 120000 });
  const runtimeFrame = () => page.frames().find(frame => new URL(frame.url()).searchParams.get('studio') === 'edit');
  await page.goto(server.base + 'examples/studio/?renderer=webgl');
  await ready();
  await page.getByRole('button',{ name:'Terrain3D heightmap', exact:true }).click();
  const dialog = page.getByRole('dialog', { name:'Import Terrain3D heightmap' });
  await dialog.getByLabel('Terrain3D R16 file').setInputFiles(fileURLToPath(new URL('../../assets/terrain3d/verdant-reclamation.r16', import.meta.url)));
  await dialog.getByLabel('Minimum height (m)', { exact:true }).fill('-2');
  await dialog.getByLabel('Maximum height (m)', { exact:true }).fill('18');
  await dialog.getByRole('button', { name:'Apply heightmap' }).click();
  await dialog.waitFor({ state:'hidden' });
  await ready();
  let frame = runtimeFrame();
  const terrain = await frame.evaluate(() => {
    const runtime = ZGE.engine.world.getResource('game.project');
    return { revision: runtime.game.terrain.navigationRevision, heightmap: runtime.project.metadata.game.terrain3d?.schema };
  });
  assert.equal(terrain.heightmap, 'zeknova.terrain3d-r16.v1');
  assert.ok(terrain.revision > 0);
  console.log('Terrain3D R16 visible in Studio');

  const tool = page.getByRole('combobox',{ name:'Voxel tool' });
  const rendered = (count, view = frame) => view.waitForFunction(count => {
    const runtime = globalThis.ZGE?.engine.world.getResource('game.project');
    return runtime && [...runtime.bindings.values()].filter(binding => binding.object?.visible && binding.entity.components.zeknova.type === 'voxel:solid').length === count;
  }, count, { timeout: 120000 });
  const canvas = frame.locator('canvas').first();
  const click = async voxel => {
    const point = await frame.evaluate(onVoxel => {
      const runtime = ZGE.engine.world.getResource('game.project'), { game, editorCamera } = runtime;
      const canvas = game.renderer.domElement, { width, height } = canvas.getBoundingClientRect();
      const next = [...runtime.bindings.values()].find(binding => binding.object?.visible && binding.entity.components.zeknova.type === 'voxel:solid');
      const target = game.player.group.position.clone();
      if (onVoxel) target.copy(next.object.position);
      else for (const [x,z] of [[-12,22],[8,22],[-16,26],[20,22]]) {
        if (!game.terrain.isObstacleAt(x,z,2) && !game.terrain.isWaterAt(x,z,.5)) {
          target.set(x, game.terrain.heightAt(x,z), z);
          break;
        }
      }
      const ndc = target.project(editorCamera);
      return { x: (ndc.x+1)*width/2, y: (1-ndc.y)*height/2 };
    }, voxel);
    await canvas.click({ position:point });
  };
  await tool.selectOption('add');
  await click(false);
  await rendered(1);
  await page.getByLabel('Voxel color').fill('#497e9b');
  await tool.selectOption('paint');
  await click(true);
  const painted = () => frame.waitForFunction(() => [...ZGE.engine.world.getResource('game.project').bindings.values()]
    .some(binding => binding.object?.visible && binding.entity.components.zeknova.type === 'voxel:solid' && binding.entity.components.zeknova.color === '#497e9b'));
  await painted();
  await tool.selectOption('erase');
  await click(true);
  await rendered(0);
  await page.getByRole('button', { name:'Undo', exact:true }).click();
  await rendered(1);
  await painted();
  console.log('Voxel placement, paint, erase and undo verified');

  await page.getByRole('button', { name:'Save', exact:true }).click();
  await page.getByRole('status').filter({ hasText: 'Saved ZekNova project r1' }).waitFor();
  await page.getByRole('button', { name:'Reload', exact:true }).click();
  await ready();
  frame = runtimeFrame();
  await rendered(1);
  const popup = context.waitForEvent('page');
  await page.getByRole('link', { name:'Play ZekNova ↗', exact:true }).click();
  const play = await popup;
  play.on('pageerror', error => errors.push(error.message));
  await rendered(1, play);
  const obstruction = await play.evaluate(() => {
    const runtime = ZGE.engine.world.getResource('game.project');
    const voxel = [...runtime.bindings.values()].find(binding => binding.entity.components.zeknova.type === 'voxel:solid');
    return runtime.game.terrain.isObstacleAt(voxel.object.position.x, voxel.object.position.z, .2);
  });
  assert.ok(obstruction);
  assert.deepEqual(errors, []);
  console.log('Voxel and Terrain3D metadata saved and reloaded, and voxel is solid in isolated gameplay');
} finally {
  await browser.close();
  await server.close();
}
