// ZGE-29: JS initiator stacks for any request containing a pattern (default ".medium.glb").
import { chromium } from 'playwright';
import { authorityServer } from '../../../tests/helpers/authority-server.mjs';
const [rank = 'lieutenant', pattern = '.medium.glb'] = process.argv.slice(2);
const server = await authorityServer({ enabled: false }); const browser = await chromium.launch({ args: ['--use-angle=metal', '--enable-unsafe-webgpu'] });
try {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, serviceWorkers: 'block' });
  await context.request.post(server.base + 'api/session.php', { data: { displayName: 'ZGE29 Init', email: `zge29-init-${rank}@example.invalid`, teamName: 'ZGE29 Init', teamCode: 'ZGE29-INIT' } });
  const page = await context.newPage(); const cdp = await context.newCDPSession(page); await cdp.send('Network.enable');
  cdp.on('Network.requestWillBeSent', e => { if (!e.request.url.includes(pattern)) return; const frames = []; for (let s = e.initiator.stack; s && frames.length < 60; s = s.parent) for (const f of s.callFrames) frames.push(`${f.functionName || '(anon)'} ${f.url.split('/').pop().split('?')[0]}:${f.lineNumber + 1}`); console.log('REQ', e.request.url.replace(server.base, '/'), '\n  ' + frames.slice(12, 40).join('\n  ')); });
  await page.goto(server.base + `?game=zeknova&qaRank=${rank}`);
  await page.getByRole('button', { name: 'LAUNCH ZEKNOVA', exact: true }).click({ timeout: 40000 }).catch(() => {});
  await page.waitForFunction(() => window.ZekNovaGame?.player && !document.querySelector('#zeknova-startup-cover'), null, { timeout: 120000 });
  await page.waitForTimeout(8000);
} finally { await browser.close(); await server.close(); }
