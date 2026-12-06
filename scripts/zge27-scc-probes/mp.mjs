const repo = process.argv[2];
const { chromium } = await import(repo + '/node_modules/playwright/index.mjs');
const { authorityServer } = await import(repo + '/tests/helpers/authority-server.mjs');
const browser = await chromium.launch({ args: ['--use-angle=metal'] });
const server = await authorityServer();
const pages = [], errors = [], out = {};
try {
  for (const name of ['alice', 'bob']) {
    const context = await browser.newContext({ viewport: { width: 1100, height: 760 }, serviceWorkers: 'block' });
    const r = await context.request.post(server.base + 'api/session.php', { data: { displayName: name, email: name + '-zge27@example.invalid', teamName: 'ZGE27 MP', teamCode: 'ZGE27-MP' } });
    const page = await context.newPage(); pages.push(page); page.on('pageerror', e => errors.push(name + ': ' + e.message));
    await page.goto(server.base + '?game=zeknova&authority=1');
    await page.getByRole('button', { name: 'LAUNCH ZEKNOVA', exact: true }).click();
    await page.waitForFunction(() => globalThis.ZekNovaAuthority?.client.state === 'online', null, { timeout: 120000 });
  }
  const [alice, bob] = pages;
  await bob.waitForFunction(() => ZekNovaAuthority.remoteMotion.length >= 1 && ZekNovaAuthority.remoteMotion[0].rigged, null, { timeout: 30000 }).catch(() => {});
  out.layout = await alice.evaluate(() => { const l = ZekNovaAuthority.client.replica.layout; return { speed: l.speed, sprintSpeed: l.sprintSpeed }; });
  const observe = async (keys, label) => {
    await alice.bringToFront(); await alice.locator('canvas').first().focus().catch(() => {});
    for (const k of keys) await alice.keyboard.down(k);
    let peakServer = 0, states = new Set(), localSprint = false;
    for (let i = 0; i < 14; i++) {
      await alice.waitForTimeout(100);
      localSprint ||= await alice.evaluate(() => ZekNovaGame.player.isSprinting);
      const seen = await bob.evaluate(() => { const c = ZekNovaAuthority.client, other = Object.values(c.replica.state.players).find(p => p.id !== c.playerId); return { speed: other ? Math.hypot(other.vx, other.vz) : 0, state: ZekNovaAuthority.remoteMotion[0]?.state }; });
      peakServer = Math.max(peakServer, seen.speed); states.add(seen.state);
    }
    for (const k of [...keys].reverse()) await alice.keyboard.up(k);
    await alice.waitForTimeout(700);
    out[label] = { serverSpeedSeenByBob: +peakServer.toFixed(2), bobRemoteStates: [...states], aliceLocalSprint: localSprint };
  };
  await observe(['w'], 'walk');
  await observe(['Shift', 'w'], 'sprint');
  await observe(['Shift', 's'], 'shiftBackpedal');
  out.remote = await bob.evaluate(() => ZekNovaAuthority.remoteMotion);
} catch (e) { out.failure = String(e).slice(0, 400); }
finally { out.errors = errors.slice(0, 5); console.log(JSON.stringify(out, null, 1)); await browser.close(); await server.close?.(); }
