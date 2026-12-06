import {chromium} from 'playwright';
import {writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {authorityServer} from '../../tests/helpers/authority-server.mjs';

const baseline=process.argv.includes('--baseline');
const server=await authorityServer({enabled:false}),browser=await chromium.launch({args:process.platform==='darwin'?['--use-angle=metal']:[]});
try{
 const page=await browser.newPage({viewport:{width:1280,height:800}}),errors=[];
 if(baseline)await page.route('**/world/PlanetDirector.js',r=>r.fulfill({contentType:'text/javascript',body:'export class PlanetDirector {install(){return this;}dispose(){}}'}));
 page.on('pageerror',e=>{errors.push(e.message);console.warn('Play error',e.message);});
 await page.request.post(server.base+'api/session.php',{data:{displayName:'Survey Flight',email:'survey-flight@example.invalid',teamName:'Planet Survey',teamCode:'PLANET-SURVEY'}});
 await page.goto(server.base+'?game=zeknova&mission=1');await page.getByRole('button',{name:'LAUNCH ZEKNOVA',exact:true}).click();
 await page.waitForFunction(base=>!!globalThis.ZekNovaGame?.player&&(base||globalThis.ZekNovaGame?.planetArt?.ready),baseline,{timeout:120000});
 await page.waitForFunction(()=>globalThis.ZekNovaGame?.animationFrame&&globalThis.ZekNovaGame?.terrain?.mesh,null,{timeout:120000});
 const profiles=await page.evaluate(async()=>{
   const g=ZekNovaGame,d=g.planetArt;
   const meta={backend:g.renderer.backend?.constructor?.name??g.renderer.constructor.name,webGPU:!!g.renderer.backend?.isWebGPUBackend,trees:g.terrain.harvestableTrees.length,kitTypes:d?d.ecology.catalog.size/4:0,viewport:[innerWidth,innerHeight],regions:[]};
   for(const [name,x] of [['forest',-72],['desert',-36],['highlands',0],['arctic',36],['wetlands',72]]){
     const p=g.terrain.findSafeSpawn(x,24);g.player.group.position.copy(p);g.alignExploreCameraToPlayer();g.aoEnvironment?.update(p);if(d){d.update(p,.5);d.updateLods(g.camera.position);}
     let last;const deltas=[];
     await new Promise(resolve=>{
       const original=g.renderer.render;
       g.renderer.render=function(scene,camera,...args){
         const result=original.call(this,scene,camera,...args);
         if(scene===g.scene&&camera===g.camera){
           // Startup may place the officer again when the isolated mission finishes staging.
           if(Math.hypot(g.player.group.position.x-p.x,g.player.group.position.z-p.z)>3){
             g.player.group.position.copy(p);g.alignExploreCameraToPlayer();g.aoEnvironment?.update(p);
             if(d){d.update(p,.5);d.updateLods(g.camera.position);}
             last=0;deltas.length=0;return result;
           }
           const now=performance.now();if(last)deltas.push(now-last);last=now;
           if(deltas.length>=210){this.render=original;resolve();}
         }
         return result;
       };
     });
     const data=deltas.slice(60).sort((a,b)=>a-b),at=q=>Number(data[Math.floor(q*data.length)].toFixed(2));
     const heavy=[];let artTriangles=0;
     g.scene.traverseVisible(o=>{
       if(!o.isMesh)return;
       const tri=(o.geometry.index?.count??o.geometry.attributes.position?.count??0)/3*(o.isInstancedMesh?o.count:1);
       let node=o;while(node.parent&&node.parent!==g.scene)node=node.parent;
       if(node.name==='ZEK_WORLD')artTriangles+=tri;
       if(tri>15000)heavy.push([o.name||o.geometry.name||o.type,node.name||node.type,Math.round(tri)]);
     });
     meta.regions.push({name,playerX:g.player.group.position.x,playerZ:g.player.group.position.z,artTriangles:Math.round(artTriangles),largestVisible:heavy.sort((a,b)=>b[2]-a[2]).slice(0,3),frames:data.length,p50ms:at(.5),p95ms:at(.95),p99ms:at(.99),maxMs:data.at(-1),render:g.renderer.info?.render?{calls:g.renderer.info.render.drawCalls??g.renderer.info.render.calls,triangles:g.renderer.info.render.triangles}:null});
   }
   return meta;
 });
 profiles.errors=errors;await writeFile('artifacts/world-rebuild/qa/'+(baseline?'desktop-before':'desktop')+'.json',JSON.stringify(profiles,null,2));console.log(profiles);assert.deepEqual(errors,[]);
}finally{await browser.close();await server.close();}
