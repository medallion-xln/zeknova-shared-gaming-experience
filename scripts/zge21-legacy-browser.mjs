import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { chromium } from 'playwright';
import { authorityServer } from '../tests/helpers/authority-server.mjs';
import { showFullHud } from '../tests/helpers/hud-preferences.mjs';
const output=resolve('docs/engine/evidence/zge21/legacy-game');await mkdir(output,{recursive:true});
process.env.TMPDIR=resolve('.local/zge21/browser-profiles');await mkdir(process.env.TMPDIR,{recursive:true,mode:0o700});
const server=await authorityServer({enabled:false});
const browser=await chromium.launch({headless:true,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const context=await browser.newContext({viewport:{width:1440,height:1000},serviceWorkers:'block'});await showFullHud(context);
const page=await context.newPage(),errors=[],authorityRequests=[];
const report={schema:'zge21.legacy-game.v1',checks:[],errors};
const check=name=>{report.checks.push(name);console.log('PASS '+name);};
page.on('pageerror',e=>errors.push(e.message));page.on('request',r=>{if(r.url().endsWith('/api/authority.php'))authorityRequests.push(r.url());});
try {
  const enrollment=await context.request.post(server.base+'api/session.php',{data:{displayName:'Legacy QA',email:'legacy-qa@example.invalid',teamName:'Legacy QA',teamCode:'LEGACY-QA'}});assert.equal(enrollment.status(),201);
  await page.goto(server.base+'?game=zeknova&webgl=1&safe=1');await page.getByRole('button',{name:'LAUNCH ZEKNOVA',exact:true}).click();
  const training=page.getByRole('complementary',{name:'Field training'});await training.waitFor({timeout:120000});
  // Field training mounts before the world finishes deploying; wait, as the
  // project smoke check does, until the deployment cover has gone.
  await page.waitForFunction(()=>globalThis.ZekNovaGame?.planetArt?.ready&&!document.querySelector('#zeknova-startup-cover'),null,{timeout:240000});
  await page.locator('.zk-cooperation summary').waitFor();
  const health=page.locator('#health-value'),initial=await health.textContent();await page.waitForTimeout(16000);assert.equal(await health.textContent(),initial);check('protected training keeps health stable through live frames');
  await page.locator('.zk-cooperation summary').click();await page.getByRole('button',{name:'Rally here',exact:true}).click();
  await page.locator('.zk-cooperation [data-feedback]').filter({hasText:'Team signal delivered.'}).waitFor({timeout:15000});
  await page.getByRole('button',{name:'Legacy QA: Rally here',exact:true}).click();
  await page.locator('.zk-cooperation [data-feedback]').filter({hasText:'Team location marked on your map.'}).waitFor();check('authenticated team signal is delivered and sets the map guide');
  await page.getByRole('button',{name:/ENTER COMMAND MODE/}).click();const dock=page.locator('#build-dock');await dock.waitFor();
  const a=await training.boundingBox(),b=await dock.boundingBox();assert.ok(a&&b&&a.y+a.height<=b.y);await page.getByRole('button',{name:/Solar Grid/}).click();
  const viewport=await page.locator('#viewport').boundingBox();assert.equal(Math.round(viewport.y),0);check('construction guidance stays above the dock and selection preserves viewport');
  const board=await context.request.get(server.base+'api/leaderboard.php');assert.equal(board.status(),200);assert.ok(Array.isArray((await board.json()).leaderboard));check('legacy leaderboard route responds using isolated persistence');
  assert.deepEqual(authorityRequests,[]);assert.deepEqual(errors,[]);check('disabled feature makes no authority requests and raises no page exceptions');
  await page.screenshot({path:resolve(output,'legacy-construction-signals.png')});report.status='PASS';
} catch(error){report.status='FAIL';report.failure=error.stack;console.error(error);await page.screenshot({path:resolve(output,'failure.png')}).catch(()=>{});process.exitCode=1;}
finally {
  try { await writeFile(resolve(output,'report.json'),JSON.stringify(report,null,2)+'\n'); }
  finally { await Promise.allSettled([context.close()]); try { await browser.close(); } finally { await server.close(); } }
}
