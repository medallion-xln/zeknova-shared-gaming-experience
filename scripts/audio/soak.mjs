import { chromium } from 'playwright';
import { writeFile } from 'node:fs/promises';
import { authorityServer } from '../../tests/helpers/authority-server.mjs';

// Compare identical published scenes and input schedules with and without the new audio layer.
// GC only at block boundaries, outside the measured rAF intervals.
const seconds=Number(process.env.ZGE28_SOAK_SECONDS??180);
const mode=process.argv[2]??'webgl';
const server=await authorityServer({enabled:false}),report={mode,seconds,runs:[]};
const file=new URL('../../docs/engine/evidence/zge28/soak-'+mode+'.json',import.meta.url);
const save=()=>writeFile(file,JSON.stringify(report,null,2)+'\n');
try{
  for(const enabled of [false,true]){
    const browser=await chromium.launch({args:['--use-angle=metal','--enable-unsafe-webgpu','--enable-precise-memory-info']});
    try{
      const page=await browser.newPage({viewport:{width:960,height:640}});
      const run={enabled,samples:[],errors:[]};report.runs.push(run);page.on('pageerror',e=>run.errors.push(e.message));
      if(!enabled)await page.route('**/src/main.js*',async route=>{
        const response=await route.fetch(),source=await response.text();
        if(!source.includes('new GameSound('))throw Error('Control source changed');
        await route.fulfill({response,body:source.replace('audioEngine.arm();','').replace("if (projectSession.mode !== 'edit') new GameSound","if (false) new GameSound")});
      });
      await page.goto(server.base+'?game=zeknova&world=zeknova-verdant-reclamation&'+mode+'=1');
      await page.waitForFunction(()=>!!globalThis.ZekNovaGame?.officerPresentation && !document.querySelector('#zeknova-startup-cover'),null,{timeout:120000});
      await page.locator('#viewport canvas').focus();await page.keyboard.press('j');
      const cdp=await page.context().newCDPSession(page);
      run.backend=await page.evaluate(()=>ZekNovaGame.renderer.backend?.isWebGPUBackend?'WebGPU':'WebGL');
      if(run.backend.toLowerCase()!==mode)throw Error('Requested '+mode+', observed '+run.backend);
      // Fixed gameplay inputs, same published start. Stage the supplies needed to repeat actual firing.
      await page.evaluate(()=>{
        const g=ZekNovaGame;g.diplomacyShown=true;g.diplomacyOutcome='share';g.paused=false;
        window.workload=setInterval(()=>{
          if(g.paused)return;g.weaponState.ammo.voidsting.mag=9;g.attack();
          g.player.group.rotation.y+=.21;
        },760);
      });
      await page.waitForTimeout(9000);
      const started=Date.now();
      while(Date.now()-started<seconds*1000){
        await cdp.send('HeapProfiler.collectGarbage');
        const memory=await cdp.send('Runtime.getHeapUsage');
        const result=await page.evaluate(()=>new Promise(resolve=>{
          const samples=[];let previous=performance.now();
          const end=previous+14000;
          function next(now){if(now>previous)samples.push(now-previous);previous=now;
            if(now<end){requestAnimationFrame(next);return;}
            samples.sort((a,b)=>a-b);
            const a=ZekNovaGame.sound?.snapshot();
            resolve({frames:samples.length,p50:samples[Math.floor(samples.length*.5)],p95:samples[Math.floor(samples.length*.95)],p99:samples[Math.floor(samples.length*.99)],max:samples.at(-1),
              stalls250:samples.filter(n=>n>=250).length,bytes:a?.bytes,voices:a?.voices,peak:a?.peak,failures:a?.failed});
          }
          requestAnimationFrame(next);
        }));
        run.samples.push({elapsedMs:Date.now()-started,postGcHeap:memory.usedSize,...result});await save();
      }
      run.dispose=await page.evaluate(async()=>{
        clearInterval(window.workload);const sound=ZekNovaGame.sound;
        if(!sound)return null;
        sound.dispose();await new Promise(r=>setTimeout(r,400));return sound.snapshot();
      });
    }finally{await browser.close();await save();}
  }
}catch(e){report.failure=e.message;await save();process.exitCode=1;}
finally{await server.close();}
