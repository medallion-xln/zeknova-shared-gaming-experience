import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';
import {chromium} from 'playwright';
import {authorityServer} from '../../tests/helpers/authority-server.mjs';
import {attachProbe,arm} from './pcm-probe.mjs';

const server=await authorityServer({enabled:false}),browser=await chromium.launch({args:['--use-angle=metal']});
const page=await browser.newPage({viewport:{width:900,height:650}});
const report={worlds:{},errors:[]};
page.on('pageerror',e=>report.errors.push(e.message));
async function load(world){
  await page.goto(server.base+'?game=zeknova&world=zeknova-'+world+'&webgl=1');
  await page.waitForFunction(()=>!!globalThis.ZekNovaGame?.sound&&!document.querySelector('#zeknova-startup-cover'),null,{timeout:90000});
  await arm(page);
  await page.evaluate(attachProbe);
}
try{
  for(const world of ['shattered-frontier','ashfall-meridian','ancient-convergence','eclipse-basin','verdant-reclamation']){
    await load(world);
    await page.evaluate(()=>ZekNovaGame.sound.engine.stop('world',.02));
    await page.waitForFunction(k=>measured.some(v=>v.key===k && v.peak>.0001),'env.'+world,{timeout:6000});
    report.worlds[world]=await page.evaluate(k=>measured.find(v=>v.key===k && v.peak>.0001),'env.'+world);
  }
  report.spatial=await page.evaluate(async()=>{
    const g=ZekNovaGame,e=g.sound.engine,p=g.player.group.position,wait=ms=>new Promise(r=>setTimeout(r,ms));
    const m=g.camera.matrixWorld.elements,right={x:m[0],z:m[2]},result={};
    for(const [label,distance,obstructed] of [['left',-2,false],['right',2,false],['far',32,false],['obstructed',2,true]]){
      const point={x:p.x+distance*right.x,y:p.y+1.4,z:p.z+distance*right.z};
      const voice=await e.play('weapon.rotor',{slot:'spatial-test',point,loop:true,obstructed});
      if(!voice)throw Error('Spatial sample unavailable');
      await wait(550); e.stop('spatial-test',.02);await wait(80);
      result[label]={...measured.filter(r=>r.key==='weapon.rotor').at(-1)};
    }
    return result;
  });
  const {left,right,far,obstructed}=report.spatial;
  assert.ok(left.left>3*left.right && right.right>3*right.left);
  assert.ok(far.peak<right.peak*.38 && obstructed.peak>0);
  report.interior=await page.evaluate(async()=>{
    const {createInteriorCollision}=await import('./src/game/InteriorCollision.js');
    const g=ZekNovaGame,p=g.player.group.position,original=g.interiorCollision;
    const start=measured.length;
    g.interiorCollision=createInteriorCollision([{min:{x:p.x-2,y:p.y+2.6,z:p.z-2},max:{x:p.x+2,y:p.y+3,z:p.z+2}}]);
    await new Promise(r=>setTimeout(r,800));g.interiorCollision=original;
    await new Promise(r=>setTimeout(r,800));return measured.slice(start).filter(r=>r.key.startsWith('env.'));
  });
  assert.ok(report.interior.some(r=>r.key==='env.interior'&&r.peak>.001&&r.ended));
  report.plants=await page.evaluate(async()=>{
    const g=ZekNovaGame,s=g.sound,e=s.engine,m=g.buildings,p=g.player.group.position;
    const keys=Object.keys(e.assets).filter(k=>k.startsWith('plant.')),result={};
    // Install ordinary saved records. Force utility availability to isolate each machine irrespective of build order.
    for(const [i,key] of keys.entries()){
      const record={id:'audio-machine-'+i,type:key.slice(6),x:p.x,y:p.y,z:p.z,health:1000};
      m.addRecord(record);
      for(const old of m.records)m.utilityOperational.set(old.id,old.id===record.id);
      s.nextScene=0;s.tick();
      await new Promise(r=>setTimeout(r,450));
      const sound=measured.filter(r=>r.key===key).at(-1);result[key]=sound?{peak:sound.peak,left:sound.left,right:sound.right}:null;
    }
    return result;
  });
  assert.equal(Object.values(report.plants).filter(row=>row?.peak>.0001).length,26);
  await page.evaluate(()=>{
    for(const label of document.querySelectorAll('.zk-sound-mix label')){
      const input=label.querySelector('input');
      if(input.type==='range'){input.value='35';input.dispatchEvent(new Event('input'));}
      else {input.checked=true;input.dispatchEvent(new Event('change'));}
    }
    const music=document.querySelector('#zk-music-volume');music.value='55';music.dispatchEvent(new Event('input'));
  });
  await page.reload();await page.waitForFunction(()=>!!globalThis.ZekNovaGame?.sound);
  report.saved=await page.evaluate(()=>({mix:ZekNovaGame.sound.engine.mix,music:ZekNovaMusic.snapshot().volume}));
  for(const key of ['master','effects','ambience','voice','ui'])assert.equal(report.saved.mix[key],.35);
  assert.ok(report.saved.mix.muted && report.saved.mix.gentle);assert.equal(report.saved.music,.55);
  assert.equal(report.errors.length,0);
}catch(error){report.failure=error.message;console.error(error);process.exitCode=1;}
finally{await writeFile(new URL('../../docs/engine/evidence/zge28/acoustic-scene.json',import.meta.url),JSON.stringify(report,null,2)+'\n');await browser.close();await server.close();}
