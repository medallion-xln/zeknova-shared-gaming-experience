import assert from 'node:assert/strict';
import test from 'node:test';
import { chromium } from 'playwright';
import { localProjectServer } from './helpers/local-project-server.mjs';

const position = () => {
  const { x, z } = ZekNovaGame.player.group.position;
  return { x, z };
};

async function withGame(encounter, verify) {
  const server = await localProjectServer();
  let browser;
  try {
    browser = await chromium.launch({ args: process.platform === 'darwin' ? ['--use-angle=metal'] : [] });
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
    page.setDefaultTimeout(15000);
    await page.route('**/*', route => route.request().url().startsWith(server.base) ? route.continue() : route.abort());
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    const enrolled = await page.request.post(server.base + 'api/session.php', {
      data: { displayName: 'Movement QA', email: 'movement-qa@example.invalid', teamCode: 'MOVEMENT-QA', teamName: 'Movement QA' },
    });
    assert.ok(enrolled.ok());
    await page.goto(server.base + `?game=zeknova&webgl=1&${encounter}`);
    await page.getByRole('button', { name: 'LAUNCH ZEKNOVA', exact: true }).click();
    await page.waitForFunction(encounter => window.ZekNovaGame?.officerPresentation?.camera && ZekNovaGame.planetArt?.ready &&
      (!encounter || ZekNovaGame.bossManager?.boss?.userData.bossHqModel?.root) &&
      !document.documentElement.hasAttribute('data-game-input-modal'), encounter, { timeout: 120000 });
    await page.locator('#viewport canvas').first().focus();
    await verify(page);
    assert.deepEqual(errors, []);
  } finally {
    await browser?.close();
    await server.close();
  }
}

async function sampleIdle(page) {
  return page.evaluate(() => new Promise(resolve => {
    const positions = [];
    function sample() {
      const { x, z } = ZekNovaGame.player.group.position;
      positions.push({ x, z });
      if (positions.length === 12) resolve(positions);
      else requestAnimationFrame(sample);
    }
    requestAnimationFrame(sample);
  }));
}

async function stageOpenWalk(page) {
  return page.evaluate(() => {
    const { player, terrain, bossManager, interiorCollision } = ZekNovaGame;
    const origin = player.group.position;
    const { center, radius } = bossManager;
    const start = origin.clone();
    const goal = origin.clone();
    for (let i = 0; i < 24; i++) {
      const dx = Math.cos(i * Math.PI / 12);
      const dz = Math.sin(i * Math.PI / 12);
      for (let distance = 1; distance <= 4; distance++) {
        const x = origin.x + dx * distance;
        const z = origin.z + dz * distance;
        const open = Array.from({ length: 29 }, (_, j) => {
          const u = x + j * .25 * dx;
          const v = z + j * .25 * dz;
          return Math.abs(u) < 83 && Math.abs(v) < 83 && Math.hypot(u - center.x, v - center.z) < radius - 1
            && !terrain.isObstacleAt(u, v, .75) && !terrain.isWaterAt(u, v, .65);
        }).every(Boolean);
        if (!open) continue;
        start.set(x, terrain.walkHeightAt(x, z, false), z);
        goal.set(x + dx * 7, 0, z + dz * 7);
        goal.y = terrain.walkHeightAt(goal.x, goal.z, false);
        if (interiorCollision?.clipOfficer(start, goal) < 1) continue;
        // Stage the officer on clear ground inside the arena.
        origin.copy(start);
        return goal.toArray();
      }
    }
    throw new Error('No open walk in the Guardian arena');
  });
}

test('Serephina dodge cancels an Alt-click walk and leaves the officer at rest', async () => {
  await withGame('boss=8&combat22=1', async page => {
    const goal = await stageOpenWalk(page);
    const drag = await page.evaluate(([x, , z]) => {
      const game = ZekNovaGame, p = game.player.group.position;
      const yaw = game.officerPresentation.camera.yaw;
      const turn = Math.atan2(x - p.x, z - p.z) - yaw;
      const pixels = Math.atan2(Math.sin(turn), Math.cos(turn)) / .004;
      const box = game.renderer.domElement.getBoundingClientRect();
      const center = box.left + box.width / 2;
      return { from: center + pixels / 2, to: center - pixels / 2, y: box.top + box.height / 2 };
    }, goal);
    await page.mouse.move(drag.from, drag.y);
    await page.mouse.down({ button: 'right' });
    await page.mouse.move(drag.to, drag.y);
    await page.mouse.up({ button: 'right' });
    const pixel = await page.waitForFunction(goal => {
      const game = ZekNovaGame, canvas = game.renderer.domElement;
      const projected = game.player.group.position.clone().fromArray(goal).project(game.camera);
      const box = canvas.getBoundingClientRect();
      const x = box.left + (projected.x + 1) * box.width / 2;
      const y = box.top + (1 - projected.y) * box.height / 2;
      if (projected.z > -1 && projected.z < 1 && document.elementFromPoint(x, y) === canvas) return { x, y };
    }, goal);
    const { x, y } = await pixel.jsonValue();
    await page.keyboard.down('Alt');
    await page.mouse.click(x, y);
    await page.keyboard.up('Alt');
    await page.waitForFunction(() => ZekNovaGame.player.moveTarget && ZekNovaGame.player.velocity.length() > .5);
    const before = await page.evaluate(position);
    await page.keyboard.press('x');
    const after = await page.evaluate(() => {
      const { player, bossManager, bossRollIFrameUntil } = ZekNovaGame;
      const { x, z } = player.group.position;
      return { x, z, route: player.moveTarget?.toArray() ?? null, dodgeUntil: bossRollIFrameUntil, active: bossManager.active };
    });
    assert.ok(after.active && after.dodgeUntil > 0, 'dodge activated against an active Guardian');
    assert.ok(Math.hypot(after.x - before.x, after.z - before.z) > .2, 'dodge displaced the officer');
    assert.equal(after.route, null, 'dodge cancels the previous waypoint');
    const samples = await sampleIdle(page);
    for (const sample of samples) assert.deepEqual(sample, { x: after.x, z: after.z });
  });
});

test('Sunscar Colossus rolling fire preserves held strafe and stops after release', async () => {
  await withGame('boss=1', async page => {
    const basis = await page.evaluate(() => {
      const game = ZekNovaGame;
      const { x, z } = game.camera.getWorldDirection(game.player.group.position.clone());
      const length = Math.hypot(x, z);
      return { x: x / length, z: z / length };
    });
    await page.keyboard.down('d');
    await page.waitForFunction(() => ZekNovaGame.player.velocity.length() > .5);
    const before = await page.evaluate(position);
    await page.keyboard.press('v');
    const roll = await page.evaluate(() => ({
      held: ZekNovaGame.player.controls.right,
      cooldown: ZekNovaGame.rollingShotCooldownUntil ?? 0,
      active: ZekNovaGame.bossManager.active,
    }));
    assert.ok(roll.active && roll.cooldown > 0, 'rolling fire activated against an active Guardian');
    assert.equal(roll.held, true, 'rolling fire preserves the held strafe key');
    await page.waitForFunction(({ x, z, basis, cooldown }) => {
      const position = ZekNovaGame.player.group.position;
      const forward = (position.x - x) * basis.x + (position.z - z) * basis.z;
      const right = -(position.x - x) * basis.z + (position.z - z) * basis.x;
      return forward > 1 && right > .45 && performance.now() < cooldown - 3450;
    }, { ...before, basis, cooldown: roll.cooldown }, { timeout: 3500 });
    await page.keyboard.up('d');
    await page.waitForFunction(cooldown => performance.now() > cooldown - 3700 && ZekNovaGame.player.velocity.lengthSq() === 0, roll.cooldown);
    const stopped = await page.evaluate(position);
    const samples = await sampleIdle(page);
    for (const sample of samples) assert.deepEqual(sample, stopped);
  });
});

test('Sunscar stops directed movement on release during fire and a rolling shot', async () => {
  await withGame('boss=1', async page => {
    await page.evaluate(() => { ZekNovaGame.bossDamageInvulnerableUntil = performance.now() + 30000; });
    const trace = [];
    const recordRelease = async action => {
      // Capture at the input boundary, before either the game loop or the roll's
      // animation callback gets another frame.
      await page.evaluate(() => {
        window.releaseFrames = new Promise(resolve => {
          window.addEventListener('keyup', function release(event) {
            if (event.code !== 'KeyD') return;
            window.removeEventListener('keyup', release, true);
            const samples = [];
            const sample = () => {
              const game = ZekNovaGame, p = game.player, at = performance.now();
              samples.push({at, x:p.group.position.x, z:p.group.position.z, right:p.controls.right,
                waypoint: p.moveTarget?.toArray() ?? null, speed:p.velocity.length(),
                yaw:game.officerPresentation.camera.yaw, camera:game.camera.position.toArray(),
                hp:p.health, boss:game.bossManager.config?.id});
              if (at - samples[0].at >= 900) resolve(samples);
              else requestAnimationFrame(sample);
            };
            sample();
          }, true);
        });
      });
      await page.keyboard.up('d');
      const frames = await page.evaluate(() => window.releaseFrames);
      const drift = Math.max(...frames.map(f => Math.hypot(f.x-frames[0].x,f.z-frames[0].z)));
      trace.push({action,drift,frames});
      return drift;
    };
    for (const action of ['fire','rolling-fire']) {
      await page.keyboard.down('d');
      await page.waitForFunction(() => ZekNovaGame.player.velocity.length() > .5);
      await page.keyboard.press(action === 'fire' ? 'z' : 'v');
      if (action === 'rolling-fire') await page.waitForFunction(() =>
        ZekNovaGame.rollingShotCooldownUntil - performance.now() > 4000);
      await recordRelease(action);
    }
    // A deliberate roll from rest still travels, then stops at the landing.
    await page.waitForFunction(() => ZekNovaGame.rollingShotCooldownUntil <= performance.now());
    const goal = await stageOpenWalk(page);
    const previousCooldown = await page.evaluate(([x, , z]) => {
      const g = ZekNovaGame, officer = g.player.group;
      officer.rotation.y = Math.atan2(x - officer.position.x, z - officer.position.z);
      return g.rollingShotCooldownUntil;
    }, goal);
    const start = await page.evaluate(position);
    await page.keyboard.press('v');
    await page.waitForFunction(previous => ZekNovaGame.rollingShotCooldownUntil > previous &&
      ZekNovaGame.rollingShotCooldownUntil - performance.now() < 3700, previousCooldown);
    const landed = await page.evaluate(position);
    assert.ok(Math.hypot(landed.x-start.x, landed.z-start.z) > .2);
    for(const frame of await sampleIdle(page)) assert.deepEqual(frame,landed);
    if (process.env.SUNSCAR_RELEASE_TRACE) {
      const {writeFile} = await import('node:fs/promises');
      await writeFile(process.env.SUNSCAR_RELEASE_TRACE, JSON.stringify(trace));
    }
    for(const {action,drift} of trace) assert.ok(drift < 1e-6, action+' moved '+drift+' after release');
  });
});

test('Sunscar camera arrows cannot latch strafe across officer recovery', async () => {
  await withGame('boss=1', async page => {
    for (const [arrow, strafe] of [['ArrowRight', 'right'], ['ArrowLeft', 'left']]) {
      // Dispatch down synchronously so simulation cannot teleport a dead
      // officer between setting health and sampling the movement handler.
      const down = await page.evaluate(([arrow, strafe]) => {
        const player = ZekNovaGame.player, health = player.health;
        try {
          player.health = 0;
          document.activeElement.dispatchEvent(new KeyboardEvent('keydown', {
            key: arrow, code: arrow, bubbles: true, cancelable: true,
          }));
          return player.controls[strafe];
        } finally {
          player.health = health;
        }
      }, [arrow, strafe]);
      await page.keyboard.up(arrow);
      const released = await page.evaluate(key => ZekNovaGame.player.controls[key], strafe);
      assert.deepEqual({down, released}, {down: false, released: false}, arrow);
      const start = await page.evaluate(position);
      for (const frame of await sampleIdle(page)) assert.deepEqual(frame, start);
    }
    await page.keyboard.down('d');
    await page.keyboard.press('ArrowRight');
    assert.equal(await page.evaluate(() => ZekNovaGame.player.controls.right), true);
    await page.keyboard.up('d');
    assert.equal(await page.evaluate(() => ZekNovaGame.player.controls.right), false);
  });
});

test('Sunscar fires both burst weapons with the ammo crafting button focused', async () => {
  await withGame('boss=1', async page => {
    // Match the recorded magazine counts and the last crafting click before Z.
    await page.evaluate(() => {
      const g = ZekNovaGame;
      Object.assign(g.weaponState.ammo.singularity, {mag: 4, reserve: 300});
      g.weaponState.ammo.thunderclaw.mag = 41;
      g.simulation.resources.iron = 4;
      // Isolate keyboard routing from bursts interrupted by officer extraction.
      g.bossDamageInvulnerableUntil = performance.now() + 30000;
    });
    await page.keyboard.press('p');
    await page.getByRole('button', {name:'HUD', exact:true}).click();
    await page.getByLabel('Weapons and ammo', {exact:true}).check();
    await page.locator('#resume-button').click();
    await page.keyboard.press('2');
    const craft = page.locator('[data-weapon-craft]');
    await craft.click();
    const state = () => page.evaluate(() => {
      const g = ZekNovaGame;
      return {
        focused: document.activeElement.matches('[data-weapon-craft]'),
        rifle: g.weaponState.ammo.singularity.mag,
        reserve: g.weaponState.ammo.singularity.reserve,
        minigun: g.weaponState.ammo.thunderclaw.mag,
        rifleShots: g.officerPresentation.shots.filter(s => s.weapon === 'singularity').length,
        minigunShots: g.officerPresentation.shots.filter(s => s.weapon === 'thunderclaw').length,
        active: g.bossManager.active,
      };
    });
    assert.deepEqual(await state(), {focused:true, rifle:4, reserve:330, minigun:41, rifleShots:0, minigunShots:0, active:true});

    // The first Z can only reload. The recording's sixth press came just
    // after the 1.1-second reload. Wait for that boundary if a reload began.
    await page.keyboard.press('z');
    for (const delay of [243, 269, 184, 203]) {
      await page.waitForTimeout(delay);
      await page.keyboard.press('z');
    }
    await page.waitForTimeout(205);
    await page.waitForFunction(() => !ZekNovaGame.weaponReloadUntil);
    await page.keyboard.press('z');
    await page.waitForTimeout(1790);
    await page.keyboard.press('3');
    await page.waitForFunction(() => ZekNovaGame.weaponState.equipped === 'thunderclaw');
    await page.keyboard.press('z');
    for (const delay of [305, 210, 208, 225]) {
      await page.waitForTimeout(delay);
      await page.keyboard.press('z');
    }
    await page.waitForFunction(() => ZekNovaGame.minigunBurstRound === 30);
    await page.waitForFunction(() => ZekNovaGame.weaponBurstTimers.size === 0, null, {timeout:3000});
    assert.deepEqual(await state(), {focused:true, rifle:20, reserve:304, minigun:11, rifleShots:10, minigunShots:30, active:true});
  });
});

test('an overdue reload transfers once when fire beats the timer callback', async () => {
  await withGame('boss=1', async page => {
    await page.keyboard.press('2');
    await page.evaluate(() => {
      const game = ZekNovaGame;
      Object.assign(game.weaponState.ammo.singularity, { mag: 4, reserve: 330 });
      const schedule = window.setTimeout;
      try {
        // Hold the reload completion as if the browser delivered input first.
        window.setTimeout = function (callback, delay, ...args) {
          if (delay === 1100) {
            window.delayedReload = callback;
            return schedule.call(window, callback, 60000);
          }
          return schedule.call(window, callback, delay, ...args);
        };
        game.reloadWeapon();
      } finally {
        window.setTimeout = schedule;
      }
    });
    await page.waitForFunction(() => window.delayedReload && ZekNovaGame.weaponReloadUntil <= performance.now());
    await page.keyboard.press('z');
    await page.evaluate(() => window.delayedReload());
    await page.waitForFunction(() => ZekNovaGame.rifleBurstRound === 10);
    const ammo = await page.evaluate(() => ZekNovaGame.weaponState.ammo.singularity);
    assert.equal(ammo.mag, 20);
    assert.equal(ammo.reserve, 304);
  });
});


test('Sunscar starts clear and restores independent HUD choices across a reload', async () => {
  await withGame('boss=1', async page => {
    const hud = page.locator('.zk-field-pause');
    const part = name => page.getByLabel(name, {exact:true});
    const tab = name => page.locator('.zk-pause-tabs').getByRole('button', {name, exact:true});
    const visible = selector => page.locator(selector).first().isVisible();
    const open = async () => {
      await hud.click();
      await tab('HUD').click();
    };
    const resume = async () => {
      await page.locator('#resume-button').click();
      await page.waitForFunction(() => !ZekNovaGame.paused && !document.documentElement.classList.contains('zk-paused'));
    };
    for (const selector of ['.status-card', '#weapon-system-status', '#boss-encounter-hud', '.zk-minimap', '.team-chat', '.resources-card', '#toast-stack', '.action-pad', '.top-hud']) {
      assert.equal(await visible(selector), false, selector);
    }
    await open();
    assert.equal(await page.locator('.zk-hud-settings :checked').count(), 0);
    await part('Officer status').check();
    await part('Weapons and ammo').check();
    for (const [section, selector] of [
      ['OFFICER', '#health-value'], ['MISSIONS', '.zk-mission-archive-panel'], ['WORLD MAP', '.zk-world-map-panel'],
      ['COLONY', '#save-button'], ['RELATIONS', '.zeknovan-relations-panel'], ['TEAM COMMS', '.team-chat-panel'], ['MESSAGE LOG', '#pause-message-panel'],
      ['PICASSO', '.zk-picasso-panel'], ['CONTROLS', '.controls-card']
    ]) {
      await tab(section).click();
      assert.equal(await visible(selector), true, section);
    }
    await resume();
    assert.equal(await visible('.status-card'), true);
    assert.equal(await visible('#weapon-system-status'), true);
    assert.equal(await visible('.zk-minimap'), false);
    await open();
    await part('Officer status').uncheck();
    await resume();
    assert.equal(await visible('.status-card'), false);
    await hud.click();
    await tab('CONTROLS').click();
    assert.ok(await page.getByText('Construction unlocks after the Guardian fight.').isVisible());
    await resume();
    await page.reload();
    await page.getByRole('button', {name:'LAUNCH ZEKNOVA', exact:true}).click();
    await page.waitForFunction(() => document.documentElement.classList.contains('zk-hud') && document.getElementById('weapon-system-status') && !document.documentElement.hasAttribute('data-game-input-modal'));
    assert.equal(await visible('#weapon-system-status'), true);
    assert.equal(await visible('.status-card'), false);
    await page.setViewportSize({width:390,height:720});
    await open();
    await part('Weapons and ammo').uncheck();
    await resume();
    assert.equal(await visible('#weapon-system-status'), false);
  });
});

test('pause controls enter and exit construction in a fresh campaign', async () => {
  await withGame('', async page => {
    await page.setViewportSize({width:390,height:720});
    for (const mode of ['command', 'explore']) {
      await page.getByRole('button', {name:'Pause game'}).click();
      await page.locator('.zk-pause-tabs [data-tab=controls]').click();
      await page.locator('#mode-button').click();
      await page.waitForFunction(mode => !ZekNovaGame.paused && ZekNovaGame.mode === mode, mode);
    }
  });
});
