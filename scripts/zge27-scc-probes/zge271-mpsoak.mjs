// ZGE-27.1 multiplayer soak: node mpsoak.mjs <repo> <minutes>
const [repo, minutes] = process.argv.slice(2);
const { chromium } = await import(repo + '/node_modules/playwright/index.mjs');
const { authorityServer } = await import(repo + '/tests/helpers/authority-server.mjs');
const { writeFileSync } = await import('node:fs');
const browser = await chromium.launch({ args: ['--use-angle=metal', '--enable-precise-memory-info'] });
const server = await authorityServer();
const sleep = ms => new Promise(r => setTimeout(r, ms));
const out = { startedAt: new Date().toISOString(), cycles: [], counters: { cycles: 0, reconnects: 0, reconnectFailures: 0, stuckSprint: 0, resumedSprint: 0, staleRejected: 0, staleAccepted: 0, stepFailures: 0 } }, errors = [];
const file = '/tmp/zge271/soak-multiplayer.json', save = () => writeFileSync(file, JSON.stringify({ ...out, errors: errors.slice(0, 30), errorCount: errors.length }));
const pages = [], contexts = [];
for (const name of ['alice', 'bob']) {
  const context = await browser.newContext({ viewport: { width: 900, height: 640 }, serviceWorkers: 'block' }); contexts.push(context);
  await context.request.post(server.base + 'api/session.php', { data: { displayName: name, email: name + '-soak@example.invalid', teamName: 'Z271 Soak', teamCode: 'Z271-SOAK' } });
  const page = await context.newPage(); pages.push(page); page.on('pageerror', e => errors.push(name + ': ' + e.message.slice(0, 160)));
  await page.goto(server.base + '?game=zeknova&authority=1');
  await page.getByRole('button', { name: 'LAUNCH ZEKNOVA', exact: true }).click();
  await page.waitForFunction(() => globalThis.ZekNovaAuthority?.client.state === 'online', null, { timeout: 120000 });
}
const [alice, bob] = pages, aliceCtx = contexts[0];
const bobSees = () => bob.evaluate(() => { const c = ZekNovaAuthority.client, o = Object.values(c.replica.state.players).find(p => p.id !== c.playerId); return { x: o?.x, z: o?.z, speed: o ? Math.hypot(o.vx, o.vz) : 0, remote: ZekNovaAuthority.remoteMotion[0]?.state }; });
const heap = p => p.evaluate(() => performance.memory ? +(performance.memory.usedJSHeapSize / 1048576).toFixed(1) : null);
const started = Date.now(), deadline = started + Number(minutes) * 60000;
let dSign = 0; // +1 if 'd' increases x, -1 if it decreases x (camera yaw is fixed in this mode)
const aliceX = () => alice.evaluate(() => { const c = ZekNovaAuthority.client; return c.replica.state.players[c.playerId].x; });
while (Date.now() < deadline) {
  const n = ++out.counters.cycles, row = { n, t: Math.round((Date.now() - started) / 1000) };
  const x0 = await aliceX().catch(() => 0);
  const key = dSign === 0 ? 'd' : (x0 * dSign > 0 ? 'a' : 'd'), k = ['Shift', key];
  try {
    await alice.bringToFront(); await alice.locator('canvas').first().focus().catch(() => {});
    for (const key of k) await alice.keyboard.down(key);
    await sleep(700);
    row.sprintSeen = +(await bobSees()).speed.toFixed(2);
    if (dSign === 0) { const x1 = await aliceX(); dSign = Math.sign(x1 - x0) || 1; }
    await aliceCtx.setOffline(true); await sleep(1500);
    if (n % 2) { for (const key of [...k].reverse()) await alice.keyboard.up(key); }
    const t0 = Date.now(); await aliceCtx.setOffline(false);
    const ok = await alice.waitForFunction(() => ZekNovaAuthority.client.state === 'online', null, { timeout: 20000 }).then(() => true).catch(() => false);
    row.reconnectMs = Date.now() - t0; ok ? out.counters.reconnects++ : out.counters.reconnectFailures++;
    await sleep(900);
    const seen = await bobSees();
    if (n % 2) { // released while offline: must not stay sprinting
      row.afterReleaseSpeed = +seen.speed.toFixed(2); row.afterReleaseRemote = seen.remote;
      if (seen.speed > 4.6 || seen.remote === 'sprint') out.counters.stuckSprint++;
    } else { // held across the drop: sprint resumes
      row.heldSpeed = +seen.speed.toFixed(2); if (seen.speed > 6) out.counters.resumedSprint++;
      for (const key of [...k].reverse()) await alice.keyboard.up(key);
    }
    const replay = await alice.evaluate(async () => { const c = ZekNovaAuthority.client; try { await c.request({ action: 'input', epoch: c.replica.epoch, token: c.token, inputs: [{ seq: 1, kind: 'move', x: 0, z: 1, sprint: true }] }); return 'accepted'; } catch (e) { return e.message; } });
    replay === 'replay-conflict' ? out.counters.staleRejected++ : out.counters.staleAccepted++;
    if (n % 5 === 0) { row.aliceHeapMB = await heap(alice); row.bobHeapMB = await heap(bob); row.alicePending = await alice.evaluate(() => ZekNovaAuthority.client.pending.length); }
  } catch (e) { out.counters.stepFailures++; row.error = String(e).slice(0, 160); for (const key of ['Shift', 'a', 'd']) await alice.keyboard.up(key).catch(() => {}); await aliceCtx.setOffline(false).catch(() => {}); }
  out.cycles.push(row); if (out.cycles.length > 400) out.cycles.shift(); save();
}
out.finishedAt = new Date().toISOString(); save();
await browser.close(); await server.close?.();
