import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { chromium } from 'playwright';
import { localProjectServer } from '../tests/helpers/local-project-server.mjs';
import { showFullHud } from '../tests/helpers/hud-preferences.mjs';
import { countShaderCompiles, waitForRendererSettled } from '../tests/helpers/renderer-settle.mjs';
import { createGameProject } from '../src/authoring/GameProject.js';
import { verifyMissionAuthoring } from './studio-mission-smoke.mjs';

// Ordinary CI smoke uses software WebGL, real PHP sessions and temporary saves.
// Hardware WebGPU, sustained performance and full campaign certification remain
// in their separate lanes. No production endpoints or runtime mocks are used.
const output = resolve(process.env.ZGE_EVIDENCE_DIR || 'artifacts/browser-smoke');
await mkdir(output, { recursive: true });
const metal = process.env.ZGE_BROWSER_BACKEND === 'metal' && process.platform === 'darwin';
const browser = await chromium.launch({ headless: true, args: metal ? ['--use-angle=metal'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const report = { schema: 'zeknova.browser-smoke.v1', renderer: metal ? 'metal-webgl' : 'software-webgl', runs: [] };
try {
  for (const subpath of ['', 'zeknova']) {
    const server = await localProjectServer({ subpath, project:createGameProject() });
    const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, serviceWorkers: 'block' });
    await showFullHud(context);
    await countShaderCompiles(context);
    const page = await context.newPage(), failures = [], missing = [], runtimeRequests = [];
    page.on('pageerror', error => failures.push(error.message));
    page.on('response', response => { if (response.status() === 404 && response.url().startsWith(server.base)) missing.push(response.url()); });
    page.on('request', request => { if (/assets\/index-02987539\.js/.test(request.url())) runtimeRequests.push(request.url()); });
    const label = subpath || 'root';
    try {
      await page.goto(server.base + '?utm_source=smoke');
      await page.getByRole('heading', { name: 'Build worlds. Ship games.' }).waitFor();
      assert.equal(runtimeRequests.length, 0, 'platform does not load game');
      const gameLink = page.getByRole('link', { name: 'Launch ZekNova: Prepare the Planet', exact: true });
      assert.equal(new URL(await gameLink.getAttribute('href'), server.base).pathname, new URL(server.base).pathname);
      await gameLink.click();
      await page.getByRole('textbox', { name: 'Callsign', exact: true }).fill('Browser QA');
      await page.getByRole('textbox', { name: 'Email', exact: true }).fill(`qa-${label}@example.invalid`);
      await page.getByRole('textbox', { name: 'New team name', exact: true }).fill(`Browser QA ${label}`);
      await page.getByRole('button', { name: 'COMPLETE ENLISTMENT', exact: true }).click();
      // Select software WebGL through the public launch URL while retaining the
      // real session created above.
      await page.goto(server.base + '?game=zeknova&webgl=1');
      await page.getByRole('button', { name: 'LAUNCH ZEKNOVA', exact: true }).click();
      const training = page.getByRole('complementary', { name: 'Field training' });
      await training.waitFor({ timeout: 90000 });
      await page.locator('.zk-cooperation summary').waitFor();
      // The training director mounts before the campaign world finishes placing
      // its officer. Exercise the persistent HUD after the real planet is ready.
      await page.waitForFunction(()=>globalThis.ZekNovaGame?.planetArt?.ready && !document.querySelector('#zeknova-startup-cover'),null,{timeout:120000});
      const health = page.locator('#health-value');
      const initialHealth = await health.textContent();
      // Exercise enough live frames to catch a method gate bypass, without
      // replacing the dedicated sustained hardware/performance certification.
      await page.waitForTimeout(16000);
      assert.equal(await health.textContent(), initialHealth, 'ambient damage is suppressed during training');
      await page.getByRole('button', { name: /ENTER COMMAND MODE/ }).click();
      const dock = page.locator('#build-dock');
      await dock.waitFor();
      const a = await training.boundingBox(), b = await dock.boundingBox();
      assert.ok(a && b && a.y + a.height <= b.y, 'training does not obscure construction');
      // The overhead command camera brings new art into view; let its shaders
      // finish compiling before driving the build menu.
      await waitForRendererSettled(page);
      await page.getByRole('button', { name: /Solar Grid/ }).click();
      const geometry = await page.locator('#viewport').evaluate(node => ({ top: node.getBoundingClientRect().top, height: node.getBoundingClientRect().height }));
      assert.equal(Math.round(geometry.top), 0, 'construction selection keeps viewport at origin');
      assert.ok(geometry.height >= 990);
      await page.screenshot({ path: resolve(output, `${label}-command.png`), fullPage: false });

      // Author through the public Studio UI, save the temporary source project,
      // reopen it and play the actual game from the current editor scene.
      await page.goto(server.base+'examples/studio/?renderer=webgl');
      const connected=page.getByRole('status').filter({hasText:/Editing the actual ZekNova world/});
      await connected.waitFor({timeout:90000});
      await page.locator('[data-entity="spawn"]').click();
      await page.getByRole('spinbutton',{name:'position X',exact:true}).fill('12');
      await page.getByRole('spinbutton',{name:'position Z',exact:true}).fill('12');
      await page.getByRole('button',{name:'Apply transform',exact:true}).click();
      await page.getByRole('button',{name:'＋ Add to game',exact:true}).click();
      await page.getByRole('button',{name:'Save',exact:true}).click();
      await page.getByRole('status').filter({hasText:'Saved ZekNova project r1'}).waitFor();
      const published=await(await context.request.get(server.base+'api/editor-project.php')).json();
      assert.equal(published.project.metadata.game.revision,1);
      assert.equal(published.project.worlds.main.entities.length,3,'unchanged procedural content is not dumped into source');
      assert.deepEqual(published.project.worlds.main.entities.find(e=>e.id==='spawn').components.transform.position,[12,0,12]);
      await page.getByRole('button',{name:'Reload',exact:true}).click();
      await connected.waitFor({timeout:90000});
      await page.locator('[data-entity="spawn"]').click();
      assert.equal(await page.getByRole('spinbutton',{name:'position X',exact:true}).inputValue(),'12');
      const popup=context.waitForEvent('page');
      await page.getByRole('link',{name:'Play ZekNova ↗',exact:true}).click();
      const playtest=await popup;
      await playtest.locator('.studio-preview-badge').filter({hasText:'STUDIO PLAYTEST'}).waitFor({timeout:90000});
      assert.match(await playtest.locator('#utility-network-status').textContent(),/1 STRUCTURES ONLINE/);
      await page.screenshot({path:resolve(output,`${label}-studio.png`),fullPage:false});
      await playtest.close();
      const missions=await verifyMissionAuthoring({page,context,base:server.base,output,label,failures});
      assert.deepEqual(failures, [], 'no browser runtime exceptions');
      assert.deepEqual(missing, [], 'all requested local modules and assets exist');
      report.runs.push({ deployment: label, status: 'PASS', initialHealth, geometry, studioSourceRevision:2, editedGamePlaytest:true, missions, missing, failures });
    } catch (error) {
      report.runs.push({ deployment: label, status: 'FAIL', error: String(error), missing, failures });
      await page.screenshot({ path: resolve(output, `${label}-failure.png`), fullPage: false }).catch(() => {});
      process.exitCode = 1;
    } finally { await context.close(); await server.close(); }
  }
} finally {
  await browser.close();
  await writeFile(resolve(output, 'report.json'), JSON.stringify(report, null, 2) + '\n');
}
console.log(JSON.stringify(report, null, 2));
