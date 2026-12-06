import { chromium } from 'playwright';
import { readFile, writeFile } from 'node:fs/promises';
import { authorityServer } from '../tests/helpers/authority-server.mjs';

const output = 'docs/engine/evidence/zge25';
const file = `${output}/rank-actions.json`;
const ranks = ['ensign', 'lieutenant', 'captain'];
const selected = process.argv.slice(2);
const results = selected.length ? await readFile(file, 'utf8').then(JSON.parse).catch(() => []) : [];
const server = await authorityServer();
const browser = await chromium.launch({ args: ['--use-angle=metal'] });

try {
  for (const rank of ranks.filter(rank => !selected.length || selected.includes(rank))) {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    const row = { rank, cases: [], errors: [] };
    const previous = results.findIndex(result => result.rank === rank);
    if (previous < 0) results.push(row);
    else results[previous] = row;
    page.on('pageerror', error => row.errors.push(error.message));
    const wait = (predicate, value, timeout = 5000) => page.waitForFunction(predicate, value, { timeout });
    const canvas = page.locator('#viewport canvas');
    const button = weapon => page.locator(`[data-weapon-id="${weapon}"]`);
    const observe = () => page.evaluate(() => {
      const game = ZekNovaGame, presentation = game.officerPresentation;
      const player = game.player;
      return { speed: Math.hypot(player.velocity.x, player.velocity.z), phase: presentation.state.phase,
        health: player.health, shots: presentation.shots.length, rockets: game.weaponState.ammo.thunderclaw.rockets,
        rifleMagazine: game.weaponState.ammo.singularity.mag };
    });
    const action = async (name, callback) => {
      try { row.cases.push({ name, ...await callback() }); }
      catch (error) { row.cases.push({ name, error: error.message }); }
    };
    const rounds = async (weapon, before) => {
      await wait(({ count, weapon }) => ZekNovaGame.officerPresentation.shots.slice(count).some(s => s.weapon === weapon), { count: before.shots, weapon });
      return page.evaluate(count => ZekNovaGame.officerPresentation.shots.slice(count, count + 4), before.shots);
    };
    try {
      await page.goto(`${server.base}?game=zeknova&world=zeknova-verdant-reclamation&rev=5&qaRank=${rank}`);
      await wait(expected => globalThis.ZekNovaGame?.user.officerClass === expected && ZekNovaGame.officerPresentation?.dimensions.bones >= 20 && !document.querySelector('#zeknova-startup-cover'), rank, 110000);
      await canvas.focus();
      if (rank === 'ensign') await action('live Solar Grid placement', async () => {
        const writes = [];
        const collect = request => {
          if (request.method() !== 'GET' && request.url().includes('/api/')) writes.push(request.url());
        };
        page.on('request', collect);
        const mode = page.locator('#mode-button');
        try {
          await mode.click();
          await page.locator('[data-build="power"]').click();
          await wait(() => ZekNovaGame.mode === 'command' && ZekNovaGame.buildings.selectedType === 'power');
          await page.waitForTimeout(350);
          const layout = await page.evaluate(() => {
            const game = ZekNovaGame;
            const bounds = game.renderer.domElement.getBoundingClientRect();
            const candidates = [];
            game.camera.updateMatrixWorld(true);
            for (const y of [.53, .61, .69, .44, .38, .77]) for (const x of [.5, .4, .6, .32, .68, .25, .75]) {
              const sx = bounds.left + x * bounds.width, sy = bounds.top + y * bounds.height;
              if (document.elementFromPoint(sx, sy) !== game.renderer.domElement) continue;
              game.raycaster.setFromCamera({ x: x * 2 - 1, y: 1 - y * 2 }, game.camera);
              const hit = game.raycaster.intersectObject(game.terrain.mesh, false)[0];
              if (hit && game.buildings.isValidSite('power', hit.point.x, hit.point.z, game.terrain)) candidates.push({ x: sx, y: sy });
            }
            return { candidates: candidates.slice(0, 5), shortages: game.buildings.resourceShortfalls('power', game.simulation.resources) };
          });
          const required = Object.fromEntries(Object.entries(layout.shortages ?? {}).filter(([, amount]) => amount > 0));
          if (Object.keys(required).length) await page.evaluate(shortages => {
            // Supply the private fixture's missing materials. Placement and
            // resource deduction still run through the native command HUD.
            const resources = ZekNovaGame.simulation.resources;
            for (const [resource, quantity] of Object.entries(shortages)) {
              resources[resource] = Number(resources[resource] ?? 0) + quantity;
            }
          }, required);
          const before = await page.evaluate(() => ZekNovaGame.buildings.records.length);
          for (const target of layout.candidates) {
            await page.mouse.click(target.x, target.y);
            if (await page.evaluate(() => ZekNovaGame.buildings.records.length) > before) break;
          }
          if (await page.evaluate(() => ZekNovaGame.buildings.records.length) <= before) {
            return { ...layout, apiWrites: writes, pass: false };
          }
          const record = await page.evaluate(() => ZekNovaGame.buildings.records.at(-1));
          await page.screenshot({ path: `${output}/construction.jpg`, quality: 85 });
          return { placed: { type: record.type, x: record.x, z: record.z }, fixtureInventory: required, apiWrites: writes, pass: record.type === 'power' && writes.length === 0 };
        } finally {
          if (await page.evaluate(() => ZekNovaGame.mode === 'command')) await mode.click();
          page.off('request', collect);
        }
      });
      await action('moving rifle and reload', async () => {
        await button('singularity').click();
        await canvas.focus();
        await page.keyboard.down('w');
        let before, shots;
        try {
          await wait(() => ZekNovaGame.player.velocity.length() > .4);
          before = await observe();
          await page.keyboard.press('z');
          shots = await rounds('singularity', before);
        } finally { await page.keyboard.up('w'); }
        await wait(() => performance.now() > Number(ZekNovaGame.rifleBurstActiveUntil ?? 0));
        const depleted = (await observe()).rifleMagazine;
        await page.keyboard.press('c');
        await wait(() => ZekNovaGame.officerPresentation.animations.some(s => s.action === 'reload'));
        await wait(start => ZekNovaGame.weaponState.ammo.singularity.mag > start, depleted);
        return { before, shots, depleted, after: await observe(), pass: before.speed > .4 && depleted < before.rifleMagazine };
      });
      await action('airborne pistol', async () => {
        await button('voidsting').click();
        await canvas.focus();
        await page.keyboard.press('Space');
        await wait(() => ZekNovaGame.officerPresentation.state.phase === 'ascent');
        const before = await observe();
        await page.keyboard.press('z');
        const shots = await rounds('voidsting', before);
        const after = await observe();
        await page.screenshot({ path: `${output}/${rank}/airborne-fire.jpg`, quality: 85 });
        return { before, after, shots, pass: before.phase === 'ascent' && after.phase !== 'grounded' };
      });
      await action('Thunderclaw rocket', async () => {
        await wait(() => ZekNovaGame.officerPresentation.state.phase === 'grounded');
        await button('thunderclaw').click();
        await canvas.focus();
        const current = await page.evaluate(() => ZekNovaGame.weaponState.thunderMode);
        if (current !== 'rocket') await page.keyboard.press('x');
        await wait(() => ZekNovaGame.weaponState.thunderMode === 'rocket' && performance.now() - ZekNovaGame.lastShotAt > 1550);
        const before = await observe();
        await page.keyboard.press('z');
        const shots = await rounds('thunderclaw', before);
        const after = await observe();
        await page.screenshot({ path: `${output}/${rank}/rocket-fire.jpg`, quality: 85 });
        return { before, after, shots, pass: after.rockets === before.rockets - 1 && shots.every(s => Number.isFinite(s.supportGap) && s.supportGap < .02 && Number.isFinite(s.barrelErrorDegrees) && s.barrelErrorDegrees < .1) };
      });
      await action('native injury reaction', async () => {
        const survey = page.getByRole('combobox', { name: 'World survey' });
        await survey.selectOption('visit/desert-patrol');
        await canvas.focus();
        const before = await observe();
        const time = await page.evaluate(() => performance.now());
        await wait(() => ZekNovaGame.enemies.some(enemy => enemy.userData.authoredPatrol === 'desert-patrol'), null, 16000);
        await wait(since => ZekNovaGame.officerPresentation.animations.some(state => state.action === 'hit' && state.t >= since), time, 21000);
        const after = await observe();
        const trace = await page.evaluate(since => ZekNovaGame.officerPresentation.animations.filter(s => s.t >= since), time);
        return { before, after, trace, pass: after.health < before.health && trace.some(a => a.action === 'hit' && a.rigBones >= 20) };
      });
    } catch (error) { row.failure = error.message; }
    finally {
      await page.close();
      await writeFile(file, JSON.stringify(results, null, 2));
      console.log(rank, row.failure ?? row.cases.map(c => [c.name, c.pass ?? c.error]));
    }
  }
} finally { await browser.close(); await server.close(); }
