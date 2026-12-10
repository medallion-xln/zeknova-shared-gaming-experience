import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { test } from 'node:test';
import { chromium } from 'playwright';
import { authorityServer } from './helpers/authority-server.mjs';

const angleDelta = (from, to) => Math.atan2(Math.sin(to - from), Math.cos(to - from));
const distance = (a, b) => Math.hypot(b.x - a.x, b.z - a.z);

test('Forest expedition strafe, Alt-click dodge and camera tracking', async () => {
  const server = await authorityServer({ persistent: true });
  let browser, page;
  const report = { world: 'zeknova-verdant-reclamation', revision: 5, errors: [] };
  const evidence = process.env.FOREST_MOVEMENT_EVIDENCE;
  try {
    browser = await chromium.launch({ args: process.platform === 'darwin' ? ['--use-angle=metal'] : [] });
    page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    page.setDefaultTimeout(12000);
    await page.route('**/*', route => route.request().url().startsWith(server.base) ? route.continue() : route.abort());
    await page.addInitScript(() => {
      const record = event => {
        const trace = window.forestMovementTrace;
        trace?.inputs.push({
          t: performance.now(), lane: trace.label.value, type: event.type, code: event.code,
          button: event.button, alt: event.altKey, px: event.clientX, py: event.clientY,
        });
      };
      for (const event of ['keydown', 'keyup', 'pointerdown', 'pointerup']) window.addEventListener(event, record, true);
    });
    page.on('pageerror', error => report.errors.push(error.message));
    const enrolled = await page.request.post(server.base + 'api/session.php', {
      data: { displayName: 'Movement QA', email: 'forest-movement@example.invalid', teamCode: 'FOREST-MOVEMENT', teamName: 'Forest Movement QA' },
    });
    assert.equal(enrolled.status(), 201);
    await page.goto(server.base + '?game=zeknova&authority=1&encounter=forest&world=zeknova-verdant-reclamation&rev=5&run=movement-qa&webgl=1');
    await page.getByRole('button', { name: 'LAUNCH ZEKNOVA', exact: true }).click();
    await page.waitForFunction(() => window.ZekNovaAuthority?.client.state === 'online' &&
      ZekNovaAuthority.client.release?.digest && !document.documentElement.hasAttribute('data-game-input-modal'), null, { timeout: 105000 });
    assert.equal(await page.locator('#forest-choir').isVisible(), false);
    const openExpedition = async () => {
      await page.getByRole('button', { name: 'Pause game' }).click();
      await page.getByRole('button', { name: 'EXPEDITION', exact: true }).click();
    };
    await openExpedition();
    await page.getByRole('button', { name: 'Begin expedition', exact: true }).click();
    await page.waitForFunction(() => !ZekNovaGame.paused);
    assert.equal(await page.locator('#forest-choir').isVisible(), false);
    await page.locator('#viewport canvas').first().focus();
    await page.waitForFunction(() => ZekNovaAuthority.client.replica.state.objective.stage === 'warning');
    await page.evaluate(() => {
      const game = ZekNovaGame, { client } = ZekNovaAuthority;
      const { renderer, camera } = game;
      const forward = camera.position.clone();
      const frames = [], inputs = [];
      const label = { value: 'opening' };
      const original = renderer.render;
      window.forestMovementTrace = { frames, inputs, label };
      renderer.render = function (scene, view, ...args) {
        if (scene === game.scene && view === camera) {
          const rendered = game.player.group.position;
          const { objective, players } = client.replica.state;
          const self = players[client.playerId];
          camera.getWorldDirection(forward);
          frames.push({
            t: performance.now(), lane: label.value, controls: { ...game.player.controls },
            route: game.player.moveTarget?.toArray() ?? null,
            x: rendered.x, y: rendered.y, z: rendered.z,
            vx: client.predicted.vx, vz: client.predicted.vz, hp: self.hp,
            camera: camera.position.toArray(), yaw: Math.atan2(forward.x, forward.z), pitch: Math.asin(-forward.y),
            bossX: objective.bossX, bossZ: objective.bossZ, stage: objective.stage, phrase: objective.phrase, tick: objective.tick,
            serverX: self.x, serverZ: self.z, lastShot: self.lastShot, lastDash: self.lastDash, seq: self.seq,
            pending: client.pending.map(({ seq, kind, x, z }) => ({ seq, kind, x, z })),
          });
        }
        return original.call(this, scene, view, ...args);
      };
    });
    const mark = label => page.evaluate(label => { window.forestMovementTrace.label.value = label; }, label);
    await mark('strafe');
    await page.keyboard.down('d');
    await page.waitForFunction(() => {
      const frames = window.forestMovementTrace.frames.filter(frame => frame.lane === 'strafe' && frame.controls.right);
      return frames.length > 2 && frames.at(-1).t - frames[0].t >= 900;
    });
    await page.keyboard.up('d');
    await mark('release');
    await page.waitForFunction(() => Math.hypot(ZekNovaAuthority.client.predicted.vx, ZekNovaAuthority.client.predicted.vz) === 0);
    await mark('alt-click');
    const pixel = await page.evaluate(() => {
      const game = ZekNovaGame, { renderer, camera } = game;
      const p = game.player.group.position;
      const canvas = renderer.domElement, box = canvas.getBoundingClientRect();
      const target = p.clone();
      const heading = camera.getWorldDirection(p.clone()); heading.y = 0; heading.normalize();
      for (const range of [6, 5, 4]) {
        for (const side of [0, -.6, .6, -1.2, 1.2]) {
          target.copy(p).addScaledVector(heading, range);
          target.x += side;
          if (Math.abs(target.x) > 4.4 || Math.abs(target.z) > 9) continue;
          const goal = target.toArray();
          target.project(camera);
          const x = box.left + box.width * (1 + target.x) / 2;
          const y = box.top + box.height * (1 - target.y) / 2;
          if (target.z > -1 && target.z < 1 && document.elementFromPoint(x, y) === canvas) return { x, y, goal };
        }
      }
    });
    assert.ok(pixel, 'a walkable destination projects onto the visible arena');
    report.clicked = pixel;
    await page.keyboard.down('Alt');
    await page.mouse.click(pixel.x, pixel.y);
    await page.keyboard.up('Alt');
    await page.evaluate(() => new Promise(resolve => setTimeout(resolve, 320)));
    await mark('dodge');
    await page.keyboard.press('v');
    await page.waitForFunction(() => {
      const { client } = ZekNovaAuthority;
      return client.replica.state.players[client.playerId].lastDash >= 0;
    });
    await mark('idle');
    await page.waitForFunction(() => {
      const frames = window.forestMovementTrace.frames;
      const idleStart = frames.find(frame => frame.lane === 'idle');
      if (!idleStart) return false;
      const nextPhrase = frames.find(frame => frame.lane === 'idle' && frame.phrase > idleStart.phrase);
      return nextPhrase && frames.at(-1).t - nextPhrase.t >= 900;
    });
    const { frames, inputs } = await page.evaluate(() => window.forestMovementTrace);
    report.frames = frames;
    report.inputs = inputs;
    const strafing = frames.filter(frame => frame.lane === 'strafe' && frame.controls.right);
    const start = strafing[0], end = strafing.at(-1);
    const click = inputs.find(input => input.type === 'pointerdown' && input.alt);
    const dodge = inputs.find(input => input.type === 'keydown' && input.code === 'KeyV');
    assert.ok(click && dodge && click.t < dodge.t, 'the recording captured Alt-click followed by V');
    const afterClick = frames.findLast(frame => frame.t < dodge.t);
    const firstDash = frames.find(frame => frame.lastDash >= 0);
    const idle = frames.filter(frame => frame.lane === 'idle');
    const last = idle.at(-1);
    const preDash = frames[frames.indexOf(firstDash) - 1];
    const metrics = report.metrics = {
      strafeDistance: distance(start, end),
      strafeForwardDrift: (end.x - start.x) * Math.sin(start.yaw) + (end.z - start.z) * Math.cos(start.yaw),
      strafeCameraDegrees: angleDelta(start.yaw, end.yaw) * 180 / Math.PI,
      altClickSetRoute: !!afterClick.route,
      altClickFired: afterClick.lastShot !== start.lastShot,
      altClickWalk: distance(frames.find(frame => frame.lane === 'alt-click'), afterClick),
      dashDistance: distance(preDash, firstDash),
      dashRoute: firstDash.route,
      dashServerError: Math.hypot(firstDash.x - firstDash.serverX, firstDash.z - firstDash.serverZ),
      afterDashDrift: Math.max(...idle.map(frame => distance(firstDash, frame))),
      idlePeakCameraDegrees: Math.max(...idle.slice(1).map((frame, i) => Math.abs(angleDelta(idle[i].yaw, frame.yaw)))) * 180 / Math.PI,
      finalBossBearingErrorDegrees: Math.abs(angleDelta(last.yaw, Math.atan2(last.bossX - last.x, last.bossZ - last.z))) * 180 / Math.PI,
      finalRoute: last.route,
      finalAuthorityError: Math.hypot(last.x - last.serverX, last.z - last.serverZ),
    };
    console.log(metrics);
    assert.deepEqual(report.errors, []);
    assert.ok(metrics.strafeDistance > 2, 'held strafe moves the officer');
    assert.ok(Math.abs(metrics.strafeForwardDrift) < .12, 'held strafe keeps its direction while the boss camera tracks');
    assert.ok(metrics.altClickSetRoute && !metrics.altClickFired && metrics.altClickWalk > .1, 'Alt-click walks without firing');
    assert.ok(metrics.dashDistance > 1 && metrics.dashRoute === null, 'the server accepted the dodge and the route was cleared');
    assert.ok(metrics.afterDashDrift < .03 && metrics.finalAuthorityError < .03, 'rendered and server position settle at the dash endpoint');
    assert.ok(metrics.idlePeakCameraDegrees < 9, 'the camera follows a boss reposition without snapping during idle');
    assert.ok(metrics.finalBossBearingErrorDegrees < 6, 'the idle camera resumes framing the boss');
    await mark('sprint-and-shoot');
    await page.keyboard.down('Shift');
    await page.keyboard.down('d');
    await page.waitForFunction(()=>ZekNovaGame.player.isSprinting);
    await page.keyboard.press('Space');
    await page.waitForFunction(()=>ZekNovaAuthority.client.predicted.lastShot>=0);
    await page.keyboard.up('Shift');
    await mark('disconnect-while-moving');
    await page.context().setOffline(true);
    await page.waitForFunction(()=>ZekNovaAuthority.client.state==='recovering');
    await page.keyboard.up('d');
    await page.context().setOffline(false);
    await page.waitForFunction(()=>ZekNovaAuthority.client.state==='online' &&
      !ZekNovaGame.player.controls.right && !ZekNovaGame.player.moveTarget &&
      Math.hypot(ZekNovaAuthority.client.predicted.vx,ZekNovaAuthority.client.predicted.vz)===0);
    await mark('staged-lethal-contact');
    // Prepare a lethal native score contact under the same file lock as PHP.
    // ForestEncounter advances the actual damage tick. Browser inputs drive the restart.
    const world = await page.evaluate(()=>ZekNovaAuthority.client.worldId);
    await page.keyboard.down('d');
    execFileSync('php',['-r',`
      require 'api/authority/WorldAuthority.php';
      $path=$argv[1];$lock=fopen($path.'.lock','c+');flock($lock,LOCK_EX);
      $world=json_decode(file_get_contents($path),true);$o=&$world['objective'];
      $o['stage']='flight';$o['pattern']=0;$o['tick']=100;$o['at']=99;
      $next=$o;$next['tick']++;
      [$x,$z]=ForestEncounter::points($next)[0];
      $id=array_key_first($world['players']);$p=&$world['players'][$id];
      $p['hp']=1;$p['immuneUntil']=0;$p['vx']=2.;$p['vz']=1.;$p['x']=$x;$p['z']=$z;
      $now=microtime(true)*1000;$world['combatClock']=$now-ForestEncounter::score()['tickMs']-1;
      ForestEncounter::advance($world,$now);
      if ($p['hp']!==0 || $o['stage']!=='fallen') exit(1);
      file_put_contents($path.'.qa',json_encode($world));rename($path.'.qa',$path);
    `,server.store+'/'+world+'.json']);
    await page.waitForFunction(()=>ZekNovaAuthority.client.predicted.hp===0);
    await page.keyboard.up('d');
    await mark('respawn');
    await openExpedition();
    await page.locator('#forest-choir [data-act=ready]').click();
    await page.waitForFunction(()=>ZekNovaAuthority.client.predicted.hp===100);
    await page.waitForTimeout(750);
    const extra = await page.evaluate(()=>{
      const {client}=ZekNovaAuthority, p=ZekNovaGame.player;
      return {hp:client.predicted.hp,round:client.replica.state.objective.round,
        controls:{...p.controls},route:p.moveTarget,velocity:[client.predicted.vx,client.predicted.vz]};
    });
    assert.equal(extra.round,2);assert.equal(extra.route,null);
    assert.ok(Object.values(extra.controls).every(v=>!v));assert.deepEqual(extra.velocity,[0,0]);
    report.transitions=extra;
    Object.assign(report,await page.evaluate(()=>({frames:forestMovementTrace.frames,inputs:forestMovementTrace.inputs})));
    report.status = 'PASS';
  } catch (error) {
    report.status = 'FAIL';
    report.error = error.message;
    if (page && !report.frames) {
      const trace = await page.evaluate(() => window.forestMovementTrace).catch(() => null);
      if (trace) Object.assign(report, trace);
    }
    throw error;
  } finally {
    if (evidence) await writeFile(evidence, JSON.stringify(report) + '\n');
    await browser?.close();
    await server.close();
  }
});
