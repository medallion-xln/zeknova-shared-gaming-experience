// Run with Node and ffmpeg. Positional seconds render contact frames only.
import {chromium} from 'playwright';
import {localProjectServer} from '../../tests/helpers/local-project-server.mjs';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
const server=await localProjectServer();
const browser=await chromium.launch({args:['--use-angle=metal']});
try{
  const page=await browser.newPage();
  page.on('console',m=>console.log(m.text().slice(0,200)));
  page.on('pageerror',e=>console.error(e));
  await page.route(server.base+'film',r=>r.fulfill({contentType:'text/html',body:'<!doctype html><body></body>'}));
  await page.goto(server.base+'film');
  await page.evaluate(async()=>{window.film=await import('/scripts/arrival/scene.js');await film.prepare();});
  const shot=async(t,w)=>Buffer.from(await page.evaluate(([t,w])=>film.frame(t,w),[t,w]),'base64');
  if(process.argv.length>2){
    for(const t of process.argv.slice(2)){
      const path=join(tmpdir(),'arrival-'+t+'.jpg');
      await writeFile(path,await shot(+t,960));console.log(path);
    }
  }else{
    const {score}=await import('./score.mjs');
    const output=new URL('../../assets/cinematics/arrival.mp4',import.meta.url).pathname;
    const proc=spawn('ffmpeg',['-hide_banner','-loglevel','error','-y','-f','image2pipe','-framerate','24','-vcodec','mjpeg','-i','pipe:0',
      '-f','s16le','-ar','48000','-ac','2','-i','pipe:3','-vf','fade=in:d=0.5,fade=out:st=23:d=1,format=yuv420p',
      '-c:v','libx264','-crf','20','-preset','fast','-movflags','+faststart','-c:a','aac','-b:a','192k',output],{stdio:['pipe','ignore','inherit','pipe']});
    const done=once(proc,'exit');
    proc.stdio[3].end(score());
    for(let i=0;i<24*24;i++){
      if(!proc.stdin.write(await shot(i/24,1600)))await once(proc.stdin,'drain');
      if(i%24===0)console.log('Rendered second',i/24);
    }
    proc.stdin.end();
    if((await done)[0])throw Error('ffmpeg failed');
  }
}finally{await browser.close();await server.close();}
