const repo = process.argv[2];
const { chromium } = await import(repo + '/node_modules/playwright/index.mjs');
const { authorityServer } = await import(repo + '/tests/helpers/authority-server.mjs');
const browser = await chromium.launch({ args: ['--use-angle=metal'] });
const server = await authorityServer();
const pages = [], contexts = [], errors = [], out = { phases: [] };
const sleep = ms => new Promise(r => setTimeout(r, ms));
try {
  for (const name of ['alice', 'bob']) {
    const context = await browser.newContext({ viewport: { width: 1000, height: 700 }, serviceWorkers: 'block' }); contexts.push(context);
    await context.request.post(server.base + 'api/session.php', { data: { displayName: name, email: name + '-z271@example.invalid', teamName: 'Z271 MP', teamCode: 'Z271-MP' } });
    const page = await context.newPage(); pages.push(page); page.on('pageerror', e => errors.push(name + ': ' + e.message));
    await page.goto(server.base + '?game=zeknova&authority=1');
    await page.getByRole('button', { name: 'LAUNCH ZEKNOVA', exact: true }).click();
    await page.waitForFunction(() => globalThis.ZekNovaAuthority?.client.state === 'online', null, { timeout: 120000 });
  }
  const [alice, bob] = pages, [aliceCtx] = contexts;
  await bob.waitForFunction(() => ZekNovaAuthority.remoteMotion[0]?.rigged, null, { timeout: 30000 }).catch(() => {});
  const aliceView = () => alice.evaluate(() => { const c = ZekNovaAuthority.client; return { state: c.state, pending: c.pending.length, sprinting: ZekNovaGame.player.isSprinting, controls: { ...ZekNovaGame.player.controls }, lastError: c.lastError ?? null }; });
  const bobView = () => bob.evaluate(() => { const c = ZekNovaAuthority.client, o = Object.values(c.replica.state.players).find(p => p.id !== c.playerId); return { x: +o.x.toFixed(2), z: +o.z.toFixed(2), speed: +Math.hypot(o.vx, o.vz).toFixed(2), remote: ZekNovaAuthority.remoteMotion[0]?.state }; });
  async function watch(label, ms) {
    const samples = [];
    for (let t = 0; t < ms; t += 200) { await sleep(200); samples.push({ a: await aliceView(), b: await bobView() }); }
    const moved = Math.hypot(samples.at(-1).b.x - samples[0].b.x, samples.at(-1).b.z - samples[0].b.z);
    const row = { label, aliceStates: [...new Set(samples.map(s => s.a.state))], aliceSprinting: [...new Set(samples.map(s => s.a.sprinting))], bobPeakSpeed: Math.max(...samples.map(s => s.b.speed)), bobFinalSpeed: samples.at(-1).b.speed, bobRemoteStates: [...new Set(samples.map(s => s.b.remote))], bobSawMoveM: +moved.toFixed(2), maxPending: Math.max(...samples.map(s => s.a.pending)), lastError: samples.at(-1).a.lastError };
    out.phases.push(row); return row;
  }
  const focus = async () => { await alice.bringToFront(); await alice.locator('canvas').first().focus().catch(() => {}); };
  // A: sprint online
  await focus(); await alice.keyboard.down('Shift'); await alice.keyboard.down('w');
  await watch('A sprinting online', 1600);
  // B: network drop while still holding sprint
  await aliceCtx.setOffline(true);
  await watch('B offline, keys still held', 3000);
  // C: release keys while offline, then reconnect -> must not stay sprinting
  await alice.keyboard.up('w'); await alice.keyboard.up('Shift');
  await watch('C offline, keys released', 1200);
  await aliceCtx.setOffline(false);
  await alice.waitForFunction(() => ZekNovaAuthority.client.state === 'online', null, { timeout: 20000 }).catch(() => {});
  await watch('D reconnected after release', 2400);
  // E: drop and restore while holding sprint -> sprint resumes at server speed
  await focus(); await alice.keyboard.down('Shift'); await alice.keyboard.down('d'); await sleep(300);
  out.beforeSecondDrop = await alice.evaluate(() => ({ active: (document.activeElement?.id || document.activeElement?.tagName) + '/' + (document.activeElement?.className ?? '').toString().slice(0, 40), controls: { ...ZekNovaGame.player.controls }, paused: ZekNovaGame.paused, mode: ZekNovaGame.mode, state: ZekNovaAuthority.client.state, hp: ZekNovaAuthority.client.predicted?.hp }));
  await aliceCtx.setOffline(true); await sleep(2000); await aliceCtx.setOffline(false);
  await alice.waitForFunction(() => ZekNovaAuthority.client.state === 'online', null, { timeout: 20000 }).catch(() => {});
  await watch('E reconnected while holding sprint', 1000);
  await alice.keyboard.up('d'); await alice.keyboard.up('Shift');
  await watch('F released after reconnect', 1600);
  // G: replay an already-acknowledged sequence number at the real endpoint
  out.staleReplay = await alice.evaluate(async () => {
    const c = ZekNovaAuthority.client, me = () => structuredClone(c.replica.state.players[c.playerId]), before = me();
    try { await c.request({ action: 'input', epoch: c.replica.epoch, token: c.token, inputs: [{ seq: 1, kind: 'move', x: 0, z: 1, sprint: true }] }); return { accepted: true }; }
    catch (e) { return { status: e.status, error: e.message, positionUnchanged: JSON.stringify([before.x, before.z]) === JSON.stringify([me().x, me().z]) }; }
  });
  out.unauthorizedSprint = await alice.evaluate(async () => {
    const c = ZekNovaAuthority.client;
    try { await c.request({ action: 'input', epoch: c.replica.epoch, token: c.token, inputs: [{ seq: c.sequence + 50, kind: 'move', x: 0, z: 1, sprint: 'turbo' }] }); return { accepted: true }; }
    catch (e) { return { status: e.status, error: e.message }; }
  });
  out.oversizedDirection = await alice.evaluate(async () => {
    const c = ZekNovaAuthority.client;
    try { await c.request({ action: 'input', epoch: c.replica.epoch, token: c.token, inputs: [{ seq: c.sequence + 60, kind: 'move', x: 0, z: 9, sprint: true }] }); return { accepted: true }; }
    catch (e) { return { status: e.status, error: e.message }; }
  });
  await sleep(800);
  out.afterProbe = { alice: await aliceView(), bob: await bobView() };
} catch (e) { out.failure = String(e).slice(0, 400); }
finally { out.errors = errors.slice(0, 5); console.log(JSON.stringify(out, null, 1)); await browser.close(); await server.close?.(); }
