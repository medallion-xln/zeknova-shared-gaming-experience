import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { chromium, webkit } from 'playwright';
import { authorityServer } from '../../tests/helpers/authority-server.mjs';

const server=await authorityServer({enabled:false});
const report={};
try {
  for (const [name,driver] of Object.entries({chromium,webkit})) {
    const browser=await driver.launch(name==='webkit' && process.env.ZGE28_WEBKIT ? {executablePath:process.env.ZGE28_WEBKIT} : {});
    try {
      const page=await browser.newPage();
      await page.goto(server.base+'assets/audio/v1/manifest.json');
      report[name]=await page.evaluate(async()=>{
        const {assets}=await (await fetch(location.href)).json();
        const context=new OfflineAudioContext(2,48000,48000);
        const result={events:0,takes:0,minRms:1,peak:0,failures:[]};
        for(const [key,asset] of Object.entries(assets)){
          try{
            const response=await fetch(new URL(asset.file,location.href));
            const buffer=await context.decodeAudioData(await response.arrayBuffer());
            const channel=buffer.getChannelData(0);
            for(const [offset,seconds] of asset.regions){
              const from=Math.round(offset*buffer.sampleRate),to=Math.round((offset+seconds)*buffer.sampleRate);
              if(to>channel.length+48)throw Error('truncated take');
              let sum=0,peak=0;
              for(let i=from;i<Math.min(channel.length,to);i++){
                peak=Math.max(peak,Math.abs(channel[i]));sum+=channel[i]**2;
              }
              const rms=Math.sqrt(sum/(to-from));
              if(!Number.isFinite(rms)||rms<.005)throw Error('inaudible take');
              if(peak>=1)throw Error('clipped take');
              result.minRms=Math.min(result.minRms,rms);result.peak=Math.max(result.peak,peak);result.takes++;
            }
            result.events++;
          }catch(e){result.failures.push({key,message:e.message});}
        }
        return result;
      });
      console.log(name, report[name]);
    }finally{await browser.close();}
  }
}finally{
  await server.close();
  await writeFile(new URL('../../docs/engine/evidence/zge28/library-decode.json',import.meta.url),JSON.stringify(report,null,2)+'\n');
}
for(const item of Object.values(report))assert.equal(item.failures.length,0);
