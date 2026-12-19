import assert from 'node:assert/strict';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { localProjectServer } from '../tests/helpers/local-project-server.mjs';

const server = await localProjectServer();
const directory = await mkdtemp(join(tmpdir(),'picasso-'));
console.log(directory);
const errors = [];
let browser, page;
try {
  browser = await chromium.launch({args:process.platform === 'darwin' ? ['--use-angle=metal'] : []});
  const context = await browser.newContext({viewport:{width:1360,height:850}});
  page = await context.newPage();
  page.on('pageerror', error => errors.push(error.message));
  await context.request.post(server.base+'api/session.php',{data:{
    displayName:'Picasso', email:'picasso@example.invalid',teamName:'Picasso',teamCode:'ART-12',
  }});
  await page.goto(server.base+'?game=zeknova'+(process.argv.includes('--webgl')?'&webgl=1':''));
  await page.getByRole('button',{name:'LAUNCH ZEKNOVA'}).click();
  await page.waitForFunction(()=>globalThis.ZekNovaGame?.planetArt?.ready && !document.querySelector('#zeknova-startup-cover'),null,{timeout:120000});
  console.log(await page.evaluate(()=>ZekNovaVisualThemeManager.rendererBackend()));
  await page.keyboard.press('Escape');
  await page.locator('.zk-pause-tabs [data-tab=picasso]').click({timeout:7000});
  const slider = page.getByRole('slider',{name:'Palette strength'});
  const hasGrade = () => page.evaluate(() =>
    getComputedStyle(ZekNovaVisualThemeManager.renderer.domElement).filter.includes('picasso-grade'));
  const capture = async name => {
    await page.waitForTimeout(300);
    return page.screenshot({path:join(directory,name+'.png')});
  };
  for (const theme of ['zeknova','anime','cartoon','alien_dream','ultra_realistic','cinematic','zeknova']) {
    const button = page.locator('.zk-picasso-themes [data-theme='+theme+']');
    await button.click();
    await page.waitForFunction(id=>ZekNovaVisualThemeManager.activeThemeId()===id &&
      ZekNovaVisualThemeManager.paletteReport().source!=='pending',theme);
    const native = theme === 'zeknova';
    assert.equal(await button.getAttribute('aria-pressed'),'true');
    assert.equal(await slider.isDisabled(),native);
    assert.equal(await hasGrade(),!native);
    console.log(theme,await page.locator('.zk-picasso-status small').textContent());
    await capture(theme);
    assert.equal(await hasGrade(),!native);
    if (theme === 'anime') {
      await slider.press('Home');
      assert.equal(await page.evaluate(()=>ZekNovaVisualThemeManager.paletteReport().mix),0);
      assert.equal(await hasGrade(),false);
      await capture('anime-base');
      await slider.press('End');
    }
  }
  await page.evaluate(()=>ZekNovaPicasso.configureDiffusion({generateStyleTarget:()=>[]}));
  await page.locator('.zk-picasso-themes [data-theme=cartoon]').click();
  await page.getByText('Palette unavailable. Using the base style.').waitFor();
  assert.equal(await hasGrade(),false);
  assert.ok(await slider.isDisabled());
  await page.evaluate(()=>ZekNovaPicasso.configureDiffusion());
  await page.locator('.zk-picasso-themes [data-theme=anime]').click();
  await slider.press('Home');
  await slider.press('ArrowRight');
  assert.equal(await page.evaluate(()=>localStorage.getItem('zeknova.picasso.paletteMix.v1')),'0.01');
  await slider.press('End');
  await page.locator('.zk-picasso-resume').click();
  await page.waitForSelector('html:not(.zk-paused)');
  await page.evaluate(()=>ZekNovaGame.applyGraphicsQuality('low','picasso-test'));
  await capture('resumed');
  assert.ok(await hasGrade());
  await page.evaluate(()=>ZekNovaVisualThemeManager.reset());
  assert.equal(await hasGrade(),false);
  assert.equal(await page.locator('#picasso-svg-filters, #picasso-screen-composite').count(),0);
  assert.deepEqual(errors,[]);
} catch (error) {
  console.log(errors);
  await page?.screenshot({path:join(directory,'error.png')});
  throw error;
} finally {
  await browser?.close();
  await server.close();
}
