import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';
import {chromium} from 'playwright';
import {authorityServer} from '../../tests/helpers/authority-server.mjs';
import {attachProbe,arm} from './pcm-probe.mjs';
const server=await authorityServer({enabled:false}),browser=await chromium.launch({args:['--use-angle=metal']});
const page=await browser.newPage({viewport:{width:850,height:600}});
const report={courses:{},errors:[]};page.on('pageerror',e=>report.errors.push(e.message));
try{
  await page.goto(server.base+'?game=zeknova&world=zeknova-verdant-reclamation&webgl=1');
  await page.waitForFunction(()=>globalThis.ZekNovaGame?.sound&&ZekNovaGame.officerPresentation.dimensions.bones>0&&!document.querySelector('#zeknova-startup-cover'));
  await arm(page);await page.evaluate(attachProbe);
  for(const [kind,cx] of [['grass',-72],['sand',-36],['rock',0],['snow',36],['dirt',72],['floor',0],['metal',2],['water',2]]){
    const setup=await page.evaluate(async({kind,cx})=>{
      const g=ZekNovaGame,p=g.player,t=g.terrain,yaw=g.officerPresentation.camera.yaw;
      let point,dx=Math.sin(yaw),dz=Math.cos(yaw);
      if(kind==='metal'||kind==='water'){
        let wet;
        for(let x=kind==='metal'?-64:12;x<(kind==='metal'?-12:75)&&!wet;x++)for(let z=-75;z<72&&!wet;z++){
          let clear=true;
          for(let d=0;d<6.5;d+=.5)if(!t.isWaterAt(x+d*dx,z+d*dz,.05)||t.isObstacleAt(x+d*dx,z+d*dz,.55)){clear=false;break;}
          if(clear)wet={x,z};
        }
        if(!wet)throw Error('No navigable water course');
        const {x,z}=wet;
        if(kind==='metal'){g.waterTraversalUnlocked=false;g.buildings.addRecord({id:'audio-bridge',type:'bridge',x:x+dx*2.3,y:t.heightAt(x,z),z:z+dz*2.3,rotation:-yaw,health:1000});}
        else {
          // Restore the late-campaign hydro prerequisites for this isolated course.
          const count=g.buildings.countByType.bind(g.buildings);
          g.buildings.countByType=()=>({...count(),research:2});
          g.simulation.phase=3;g.simulation.productionAccumulator=-5;
        }
        point={x,y:t.walkHeightAt(x,z,true),z};
      } else {
        for(let x=cx-9;x<=cx+9&&!point;x+=2)for(let z=12;z<62&&!point;z+=2){
          let open=true;for(let d=0;d<8;d+=.5)if(t.isWaterAt(x+d*dx,z+d*dz,.4)||t.isObstacleAt(x+d*dx,z+d*dz,.55))open=false;
          if(open)point={x,y:t.heightAt(x,z),z};
        }
      }
      if(!point)throw Error('No walking course for '+kind);
      p.group.position.copy(point);p.velocity.set(0,0,0);p.setMoveTarget(null);p.stamina=100;
      if(kind==='floor'){
        const {createInteriorCollision}=await import('./src/game/InteriorCollision.js');
        window.priorCollision=g.interiorCollision;
        g.interiorCollision=createInteriorCollision([{min:{x:point.x-10,y:point.y+3,z:point.z-10},max:{x:point.x+10,y:point.y+3.4,z:point.z+10}}]);
      }
      return {point,dx,dz,marker:measured.length};
    },{kind,cx});
    await page.waitForTimeout(450);await page.keyboard.down('w');await page.waitForTimeout(1400);await page.keyboard.up('w');await page.waitForTimeout(240);
    report.courses[kind]=await page.evaluate(({marker,kind})=>{
      const g=ZekNovaGame,result={keys:[...new Set(measured.slice(marker).filter(x=>x.peak>.0002).map(x=>x.key))],surface:g.sound.surface};
      if(kind==='floor')g.interiorCollision=window.priorCollision;return result;
    },{marker:setup.marker,kind});
  }
  for(const [kind,course] of Object.entries(report.courses))assert.ok(course.keys.includes('step.'+kind),kind+' '+course.keys);
  assert.ok(report.courses.water.keys.includes('move.wake'));assert.deepEqual(report.errors,[]);
}catch(e){report.failure=e.message;console.error(e);process.exitCode=1;}
finally{await writeFile(new URL('../../docs/engine/evidence/zge28/traversal-audio.json',import.meta.url),JSON.stringify(report,null,2)+'\n');await browser.close();await server.close();}
