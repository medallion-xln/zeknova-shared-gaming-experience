import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { writeFile } from 'node:fs/promises';
import { authorityServer } from '../tests/helpers/authority-server.mjs';

const file='docs/engine/evidence/zge26/world-switches.json';
const worlds=['verdant-reclamation','shattered-frontier','ashfall-meridian','ancient-convergence','eclipse-basin','verdant-reclamation'];
const server=await authorityServer();
const browser=await chromium.launch({args:['--use-angle=metal','--enable-precise-memory-info']});
const page=await browser.newPage({viewport:{width:1280,height:800}}), cdp=await page.context().newCDPSession(page);
const report={entries:[],legacyWrites:[],errors:[]};
page.on('pageerror',e=>report.errors.push(e.message));
page.on('request',r=>{if(r.method()!=='GET'&&r.url().includes('/api/'))report.legacyWrites.push(new URL(r.url()).pathname);});
try{
  for(const suffix of worlds){
    const world='zeknova-'+suffix;
    await page.goto(server.base+'#worlds');
    await page.locator(`[data-world="${world}"]`).getByText('Explore / Play',{exact:true}).click();
    await page.waitForFunction(()=>globalThis.ZekNovaGame?.officerPresentation?.dimensions.bones>=20&&document.documentElement.dataset.gameProjectRevision==='5',null,{timeout:100000});
    const canvas=page.locator('#viewport canvas');await canvas.focus();
    await page.keyboard.down('w');await page.waitForTimeout(450);await page.keyboard.up('w');
    const gameplay=await page.evaluate(()=>{
      const g=ZekNovaGame;
      return {visible:document.visibilityState,actors:g.enemies.length,position:g.player.group.position.toArray(),
        rig:g.officerPresentation.dimensions.bones,revision:Number(document.documentElement.dataset.gameProjectRevision),name:g.worldLandscape?.views&&document.querySelector('.studio-preview-badge')?.textContent?.split(' · ')[0]};
    });
    const [dom,heap]=await Promise.all([cdp.send('Memory.getDOMCounters'),cdp.send('Runtime.getHeapUsage')]);
    report.entries.push({world,gameplay,...dom,...heap});
    await writeFile(file,JSON.stringify(report,null,2)+'\n');
    console.log(world,dom.documents,dom.jsEventListeners);
  }
  assert.deepEqual(report.errors,[]);assert.deepEqual(report.legacyWrites,[]);report.status='PASS';
}catch(error){report.failure=error.message;report.status='PARTIAL';}
finally{await writeFile(file,JSON.stringify(report,null,2)+'\n');await browser.close();await server.close();}
