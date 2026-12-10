const repo = process.argv[2], world = process.argv[3] ?? 'zeknova-verdant-reclamation', rank = process.argv[4] ?? 'ensign';
const { chromium } = await import(repo + '/node_modules/playwright/index.mjs');
const { authorityServer } = await import(repo + '/tests/helpers/authority-server.mjs');
const server = await authorityServer({ enabled: false });
const browser = await chromium.launch({ args: ['--use-angle=metal'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
const errors = []; page.on('pageerror', e => errors.push(e.message));
const out = { world, rank };
try {
  await page.goto(server.base + `?game=zeknova&world=${world}&rev=5&qaRank=${rank}`);
  await page.waitForFunction(() => window.ZekNovaGame?.officerPresentation?.dimensions.bones >= 20 && !document.querySelector('#zeknova-startup-cover'), null, { timeout: 70000 });
  await page.waitForTimeout(1200);
  await page.evaluate(() => { const g = ZekNovaGame; for (const e of g.enemies) e.visible = false; g.enemies.length = 0; g.player.health = 100; });
  const canvas = page.locator('#viewport canvas'); await canvas.click({ position: { x: 640, y: 400 } }).catch(() => {}); await canvas.focus();
  const sample = () => page.evaluate(() => { const g = ZekNovaGame, p = g.player; return { x: p.group.position.x, y: p.group.position.y, z: p.group.position.z, sprint: p.isSprinting, stamina: p.stamina, action: g.officerPresentation.state?.action, phase: g.officerPresentation.state?.phase, speed: Math.hypot(p.velocity.x, p.velocity.z) }; });
  await page.evaluate(() => { ZekNovaGame.__start = ZekNovaGame.player.group.position.clone(); });
  const reset = () => page.evaluate(() => { const g = ZekNovaGame, p = g.player; p.group.position.copy(g.__start); p.health = 100; p.stamina = 100; p.sprintExhausted = false; p.velocity.set(0,0,0); });
  async function run(label, keys, ms = 1500) {
    await reset(); await page.waitForTimeout(150);
    for (const k of keys) await page.keyboard.down(k);
    await page.waitForTimeout(400); // accelerate
    const a = await sample(); const t0 = Date.now();
    let peak = a; const actions = new Set([a.action]);
    while (Date.now() - t0 < ms) { await page.waitForTimeout(100); const s = await sample(); actions.add(s.action); if (s.speed > peak.speed) peak = s; }
    const b = await sample(); const dt = (Date.now() - t0) / 1000;
    for (const k of [...keys].reverse()) await page.keyboard.up(k);
    await page.waitForTimeout(500);
    out[label] = { measuredSpeed: +(Math.hypot(b.x - a.x, b.z - a.z) / dt).toFixed(2), velocity: +peak.speed.toFixed(2), sprinting: b.sprint, staminaUsed: +(100 - b.stamina).toFixed(1), actions: [...actions] };
  }
  await run('walkW', ['w']);
  await run('sprintShiftLeftW', ['Shift', 'w']);
  await run('sprintShiftRightW', ['ShiftRight', 'w']);
  await run('shiftS', ['Shift', 's']);
  await run('walkS', ['s']);
  await run('shiftD', ['Shift', 'd']);
  // Release Shift mid-run
  await reset(); await page.keyboard.down('Shift'); await page.keyboard.down('w'); await page.waitForTimeout(900);
  const fast = await sample(); await page.keyboard.up('Shift'); await page.waitForTimeout(350); const slow = await sample();
  await page.keyboard.up('w'); out.releaseShift = { before: +fast.speed.toFixed(2), after350ms: +slow.speed.toFixed(2), sprintAfter: slow.sprint };
  // Sprint jump
  await reset(); await page.keyboard.down('Shift'); await page.keyboard.down('w'); await page.waitForTimeout(700);
  const g0 = await sample(); await page.keyboard.press('Space'); let maxY = g0.y, phases = new Set(), air = null;
  for (let i = 0; i < 12; i++) { await page.waitForTimeout(60); const s = await sample(); phases.add(s.phase); if (s.y > maxY) { maxY = s.y; air = s; } }
  await page.keyboard.up('w'); await page.keyboard.up('Shift');
  out.sprintJump = { rise: +(maxY - g0.y).toFixed(2), phases: [...phases], airSpeed: air && +air.speed.toFixed(2), airSprint: air?.sprint };
  // Blur while holding shift
  await reset(); await page.keyboard.down('Shift'); await page.keyboard.down('w'); await page.waitForTimeout(500);
  await page.evaluate(() => window.dispatchEvent(new Event('blur'))); await page.waitForTimeout(300);
  out.blur = await page.evaluate(() => ({ controls: { ...ZekNovaGame.player.controls } }));
  await page.keyboard.up('w'); await page.keyboard.up('Shift');
  // Typing in a text field
  await page.evaluate(() => { const i = document.createElement('input'); i.id = 'zge27-probe'; document.body.append(i); i.focus(); });
  await page.keyboard.down('Shift'); await page.keyboard.type('WWW'); await page.waitForTimeout(200);
  out.textEntry = await page.evaluate(() => ({ controls: { ...ZekNovaGame.player.controls }, value: document.getElementById('zge27-probe').value }));
  await page.keyboard.up('Shift'); await page.evaluate(() => document.getElementById('zge27-probe').remove());
  out.errors = errors.slice(0, 5);
} catch (e) { out.failure = String(e); out.errors = errors.slice(0, 5); }
finally { console.log(JSON.stringify(out)); await browser.close(); await server.close?.(); }
