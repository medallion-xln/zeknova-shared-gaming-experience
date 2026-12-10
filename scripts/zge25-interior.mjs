import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {authorityServer} from '../tests/helpers/authority-server.mjs';
const out=process.argv[2]??'docs/engine/evidence/zge25',server=await authorityServer(),browser=await chromium.launch({args:['--use-angle=metal']});
await mkdir(out,{recursive:true});
const result={fixture:'Visible doorway, corridor walls and low ceiling inserted in a private Verdant visit',errors:[]};
try {
 const page=await browser.newPage({viewport:{width:1280,height:800}});
 page.on('pageerror',e=>result.errors.push(e.message));
 await page.goto(server.base+'?game=zeknova&world=zeknova-verdant-reclamation&rev=5');
 await page.waitForFunction(()=>globalThis.ZekNovaGame?.officerPresentation?.dimensions?.bones>0&&!document.querySelector('#zeknova-startup-cover'),null,{timeout:120000});
 result.layout=await page.evaluate(async()=>{
  const T=await import('./assets/vendor/three.module.min.js'),{createInteriorCollision}=await import('./src/game/InteriorCollision.js');
  const g=ZekNovaGame,o=g.player.group.position.clone(),definitions=[
   [-2.9,0,1.30,-.57,2.20,1.55],[.57,0,1.30,2.9,2.20,1.55],
   [-1.38,0,1.55,-1.14,2.26,4.7],[1.14,0,1.55,1.38,2.26,4.7],
   [-1.37,2.20,1.30,1.37,2.43,4.7],
  ],boxes=[];
  const material=new T.MeshStandardMaterial({color:'#60698c',roughness:.76});
  for(const [x,y,z,X,Y,Z] of definitions){
   const mesh=new T.Mesh(new T.BoxGeometry(X-x,Y-y,Z-z),material);
   mesh.position.copy(o).add(new T.Vector3((x+X)/2,(y+Y)/2,(z+Z)/2));mesh.castShadow=true;mesh.receiveShadow=true;g.scene.add(mesh);
   boxes.push(new T.Box3().setFromObject(mesh));
  }
  g.interiorCollision=createInteriorCollision(boxes);g.authoredSettings.ambientThreats=false;
  return {origin:o.toArray(),definitions};
 });
 const state=()=>page.evaluate(()=>{const g=ZekNovaGame;return{player:g.player.group.position.toArray(),camera:g.camera.position.toArray(),follow:g.officerPresentation.camera,phase:g.officerPresentation.state.phase};});
 const key=async(k,ms)=>{await page.keyboard.down(k);await page.waitForTimeout(ms);await page.keyboard.up(k);await page.waitForTimeout(120);};
 const shot=name=>page.screenshot({path:out+'/interior-'+name+'.jpg',quality:88});
 await page.locator('#viewport canvas').focus();
 result.before=await state();await shot('approach');
 await key('w',720);result.inside=await state();await shot('contraction');
 assert.ok(result.inside.player[2]-result.layout.origin[2]>1.75);
 assert.ok(result.inside.follow.length<result.before.follow.length-.2);
 const jumpBase=result.inside.player[1];
 await page.keyboard.press('Space');
 result.peak=await page.evaluate(async()=>{let peak=-Infinity;for(let i=0;i<37;i++){await new Promise(requestAnimationFrame);peak=Math.max(peak,ZekNovaGame.player.group.position.y);}return peak;});
 result.jumpRise=result.peak-jumpBase;
 assert.ok(result.jumpRise>.10&&result.jumpRise<.53);
 await key('d',390);result.wall=await state();
 assert.ok(Math.abs(result.wall.player[0]-result.layout.origin[0])<.85);
 await key('w',870);await page.waitForTimeout(570);
 result.after=await state();await shot('recovery');
 assert.ok(result.after.player[2]-result.layout.origin[2]>4.9);
 assert.ok(result.after.follow.length>result.inside.follow.length+.2);
 result.passed=true;
}finally{await writeFile(out+'/interior.json',JSON.stringify(result,null,2));await browser.close();await server.close();}
