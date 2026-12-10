import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { localProjectServer } from '../../tests/helpers/local-project-server.mjs';

const server = await localProjectServer();
const browser = await chromium.launch({ args: process.platform === 'darwin' ? ['--use-angle=metal'] : ['--use-angle=swiftshader','--enable-unsafe-swiftshader'] });
const worlds = process.argv.slice(2);
if (!worlds.length) worlds.push(
  'zeknova-ancient-convergence', 'zeknova-ashfall-meridian', 'zeknova-eclipse-basin',
  'zeknova-shattered-frontier', 'zeknova-verdant-reclamation',
);
try {
  for (const world of worlds) {
    const context = await browser.newContext({ viewport: { width:1440, height:980 } });
    try {
      const studio = await context.newPage(), errors = [];
      studio.on('pageerror', error => errors.push(error.message));
      await studio.goto(server.base + 'examples/studio/?world=' + world + '&renderer=webgl');
      await studio.getByRole('status').filter({hasText: 'Editing the actual ZekNova world'}).waitFor({ timeout:120000 });
      const endpoint = server.base + 'api/world-library.php?world=' + world;
      const { project: draft } = await (await context.request.get(endpoint + '&edit=1')).json();
      const browserTab = context.waitForEvent('page');
      await studio.getByRole('link',{name:'Play ZekNova ↗',exact:true}).click();
      const play = await browserTab;
      play.on('pageerror', error => errors.push(error.message));
      await play.waitForFunction(() => {
        const runtime = globalThis.ZGE?.engine.world.getResource('game.project');
        return runtime?.landscape && runtime.game.enemyNavigation?.ready && !document.querySelector('#zeknova-startup-cover');
      }, null, { timeout:120000 });
      const result = await play.evaluate(async () => {
        const { landscapeSample, prepareLandscapeSampling } = await import('/src/authoring/WorldLandscape.js');
        const runtime = ZGE.engine.world.getResource('game.project'), { game, project } = runtime;
        prepareLandscapeSampling(project);
        const { terrain } = game;
        const { landscape, terrain3d, revision } = project.metadata.game;
        const water = terrain.water.position.y;
        let maxChange = 0, maxRoadChange = 0, shiftedWaterline = 0;
        for (let row = 0; row < terrain.heightGridSize; row++) for (let column = 0; column < terrain.heightGridSize; column++) {
          const x = column * terrain.heightGridStep - terrain.worldSize / 2;
          const z = row * terrain.heightGridStep - terrain.worldSize / 2;
          const sample = landscapeSample(landscape, x, z, water);
          const actual = terrain.heightGrid[row * terrain.heightGridSize + column];
          const change = Math.abs(actual - sample.h);
          maxChange = Math.max(maxChange, change);
          if (sample.road < 3.5) maxRoadChange = Math.max(maxRoadChange, change);
          if ((actual <= water) !== (sample.h <= water)) shiftedWaterline++;
        }
        const voxels = [...runtime.bindings.values()].filter(({entity,object}) =>
          entity.components.zeknova.type === 'voxel:solid' && object?.visible);
        const ground = voxels.filter(({entity}) => Math.abs(entity.components.transform.position[1] - 1) < 1e-6);
        const missingCollision = ground.filter(({object}) =>
          !terrain.isObstacleAt(object.position.x, object.position.z, .2)).map(({entity,object}) => ({
          name: entity.name, position: object.position.toArray(), floor: terrain.heightAt(object.position.x, object.position.z),
        }));
        const approaches = runtime.landscape.guardians.map(guardian => runtime.landscape.approach(guardian));
        return {
          revision, schema: terrain3d?.schema, maxChange, maxRoadChange, shiftedWaterline, voxels: voxels.length,
          groundVoxels: ground.length,
          missingCollision,
          clearApproaches: approaches.filter(({x,z}) => !terrain.isWaterAt(x,z,.35) && !terrain.isObstacleAt(x,z,.65)).length,
        };
      });
      assert.equal(result.revision, draft.metadata.game.revision);
      assert.equal(result.schema, 'zeknova.terrain3d-r16.v1');
      assert.ok(result.maxChange > .18);
      assert.ok(result.maxRoadChange < .001, 'baked terrain must preserve authored approaches');
      assert.equal(result.shiftedWaterline, 0);
      assert.equal(result.voxels, 15);
      assert.equal(result.groundVoxels, 10);
      assert.deepEqual(result.missingCollision, []);
      assert.equal(result.clearApproaches, 12);
      assert.deepEqual(errors, []);
      console.log(world + ' saved Studio launch:', JSON.stringify(result));
    } finally {
      await context.close();
    }
  }
} finally {
  await browser.close();
  await server.close();
}
