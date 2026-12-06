import fs from 'node:fs/promises';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
const require=createRequire(process.cwd()+'/package.json');
const {chromium}=require('playwright');
const {authorityServer}=await import(pathToFileURL(process.cwd()+'/tests/helpers/authority-server.mjs'));
const version=process.argv[2]||'after',dir='artifacts/world-rebuild/'+version;
await fs.mkdir(dir,{recursive:true});
const server=await authorityServer({enabled:false});let browser;
try{
browser=await chromium.launch({args:process.platform==='darwin'?['--use-angle=metal']:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const page=await browser.newPage({viewport:{width:900,height:590}});page.on('pageerror',e=>console.log('ERROR',e.message));
page.on('console',m=>{if(/world rebuild|planet art|ZEK_WORLD/i.test(m.text()))console.log(m.text())});
if(version==='before')await page.route('**/world/PlanetDirector.js',r=>r.fulfill({contentType:'text/javascript',body:'export class PlanetDirector {install(){return this;}dispose(){}}'}));
await page.request.post(server.base+'api/session.php',{data:{displayName:'Planet Survey',email:'world-survey@example.invalid',teamName:'Planet Survey',teamCode:'PLANET-SURVEY'}});
await page.goto(server.base+'?game=zeknova&webgl=1&safe=1&mission=1');
await page.getByRole('button',{name:'LAUNCH ZEKNOVA',exact:true}).click();
await page.waitForFunction(()=>globalThis.ZekNovaGame?.qaGameplayState&&globalThis.ZekNovaGame?.terrain?.mesh&&globalThis.ZekNovaGame?.renderer?.domElement);
if(version==='after')await page.waitForFunction(()=>globalThis.ZekNovaGame?.planetArt?.ready,null,{timeout:90000});
await page.waitForTimeout(1500);
const meta=await page.evaluate(()=>{const g=ZekNovaGame,t=g.terrain;g.paused=true;return {seed:t.seed,water:t.water.position.y,territories:t.localTerritories.map(v=>v.toArray()),spawn:g.player.group.position.toArray(),renderer:g.renderer.constructor.name,lights:g.scene.children.filter(c=>c.isLight).map(c=>[c.type,c.intensity]),far:g.camera.far,trees:t.harvestableTrees.length,rocks:t.mineableRocks.length,buildings:g.buildings.records,terrain:t.heightGridSize,keys:Object.keys(g).filter(k=>/audio|sky|light|environment/i.test(k))}});
await fs.writeFile(dir+'/survey.json',JSON.stringify(meta,null,2));console.log(JSON.stringify(meta).slice(0,1100));
if(version==='after'&&process.argv[3]){
  const layout=await page.evaluate(()=>{
    const g=ZekNovaGame,t=g.terrain,d=g.planetArt,e=d.ecology;
    const mesh=o=>({pos:Array.from(o.geometry.attributes.position.array),indices:Array.from(o.geometry.index.array),colors:Array.from(o.geometry.attributes.color.array)});
    return {seed:t.seed,water:t.water.position.y,land:mesh(t.mesh),horizon:mesh(d.surfaces.ranges),sites:[...e.sites.values()].map(({label,x,y,z})=>({label,x,y,z})),objects:e.records.map(({type,x,y,z,s,yaw,small,hero})=>({type,x,y,z,s,yaw,small:!!small,hero:!!hero})),collisions:e.discs.map(({x,z,r})=>({x,z,r})),spawn:g.player.group.position.toArray()};
  });
  await fs.writeFile(process.argv[3],JSON.stringify(layout));
}
const regions=[['forest',-72],['desert',-36],['highlands',0],['arctic',36],['wetlands',72]];
for(const [biome,x] of regions){for(const [kind,start,target] of [
 ['front',[x+2,10,32],[x,9,-24]],['aerial',[x+16,63,49],[x,2,-8]],['eye',[x,3,17],[x-3,7,-28]],['landmark',[x+11,8,-42],[x,12,-76]],['night',[x+2,10,32],[x,9,-24]]]){
const data=await page.evaluate(async({x,kind,start,target,version})=>{const g=ZekNovaGame,t=g.terrain,c=g.camera;g.player.group.position.set(start[0]+1,t.heightAt(start[0]+1,start[2]+4),start[2]+4);
c.position.set(start[0],t.heightAt(start[0],start[2])+start[1],start[2]);c.lookAt(target[0],t.heightAt(target[0],target[2])+target[1],target[2]);c.updateMatrixWorld();
if(g.planetArt){g.planetArt.update({x,z:start[2]},kind==='night'?.01:.50);g.planetArt.updateLods(c.position);}
await g.renderer.render(g.scene,c);
const out=document.createElement('canvas');out.width=820;out.height=520;out.getContext('2d').drawImage(g.renderer.domElement,0,0,820,520);return out.toDataURL('image/jpeg',.85).split(',')[1];
},{x,kind,start,target,version});
await fs.writeFile(dir+'/'+biome+'-'+kind+'.jpg',Buffer.from(data,'base64'));
}console.log(biome)}
}finally{await browser?.close();await server.close();}
