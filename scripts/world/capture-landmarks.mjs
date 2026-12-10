import fs from 'node:fs/promises';
import {createRequire} from 'node:module';import {pathToFileURL} from 'node:url';
const req=createRequire(process.cwd()+'/package.json');const {chromium}=req('playwright');
const {authorityServer}=await import(pathToFileURL(process.cwd()+'/tests/helpers/authority-server.mjs'));
const server=await authorityServer({enabled:false});const browser=await chromium.launch({args:['--use-angle=metal']});
try{
const page=await browser.newPage({viewport:{width:1200,height:780}});page.on('pageerror',e=>console.log('ERROR',e.message));
await page.request.post(server.base+'api/session.php',{data:{displayName:'Location Photos',email:'env-loc@example.invalid',teamName:'Planet Survey',teamCode:'PLANET-SURVEY'}});
await page.goto(server.base+'?game=zeknova&webgl=1&safe=1&mission=1');await page.getByRole('button',{name:'LAUNCH ZEKNOVA',exact:true}).click();await page.waitForFunction(()=>globalThis.ZekNovaGame?.qaGameplayState&&globalThis.ZekNovaGame?.planetArt?.ready);
for(const type of ['Orphanage','Stronghold','MotherTree','SunGate','Armillary','ClimateVault','TideEngine','SimAperture']){
const setup=await page.evaluate(async type=>{
 const g=ZekNovaGame,d=g.planetArt,m=g.bossManager;g.paused=true;let p=d.ecology.sites.get(type);
 if(type==='SimAperture'){
 if(m.active)m.cleanup(false);const pos=g.terrain.findSafeSpawn(1,17);g.player.group.position.copy(pos);m.startEncounter({missionId:'advanced-research',force:true});p={x:m.boss.position.x,z:m.boss.position.z,y:m.boss.position.y};
 }
 const {x,y,z}=p;g.player.group.position.set(x+5,g.terrain.heightAt(x+5,z+11),z+11);g.camera.position.set(x+(type==='Orphanage'?-11:8),y+(type==='MotherTree'?14:type==='Stronghold'?10:6.8),z+(type==='MotherTree'?42:type==='SimAperture'?19:18));g.camera.lookAt(x,y+(type==='MotherTree'?12:type==='SimAperture'?5.2:3.4),z);g.camera.updateMatrixWorld();
 if(type!=='SimAperture')g.player.group.position.set(g.camera.position.x+2,y,g.camera.position.z+2);
 d.update(g.player.group.position,type==='Orphanage'?.32:.49);d.updateLods(g.camera.position);return [x,z];
},type);
if(type==='Orphanage')await page.waitForFunction(()=>!!ZekNovaGame.planetArt.watch,null,{timeout:45000});
if(type==='SimAperture')await page.waitForFunction(()=>ZekNovaGame.bossManager.boss.userData.bossHqModelName==='SentinelPrimeCombatMech',null,{timeout:60000});
const b64=await page.evaluate(async()=>{const g=ZekNovaGame;g.planetArt.updateLods(g.camera.position);await g.renderer.render(g.scene,g.camera);return g.renderer.domElement.toDataURL('image/jpeg',.92).split(',')[1]});
await fs.writeFile('artifacts/world-rebuild/'+type+'.jpg',Buffer.from(b64,'base64'));console.log(type,setup);
}
}finally{await browser.close();await server.close();}
