import fs from 'node:fs/promises';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { authorityServer } from '../../tests/helpers/authority-server.mjs';
import { GAMEPLAY_STATES } from '../../src/game/GameplayStates.js';

const server=await authorityServer({enabled:false});
const browser=await chromium.launch({args:process.platform==='darwin'?['--use-angle=metal']:[]});
const rows=[],errors=[];
try {
  const context=await browser.newContext({viewport:{width:960,height:640}});
  await context.request.post(server.base+'api/session.php',{data:{displayName:'Guardian Art Survey',email:'guardian-art@example.invalid',teamName:'Guardian Survey',teamCode:'GUARDIAN-SURVEY'}});
  for(const state of GAMEPLAY_STATES){
    const page=await context.newPage();
    const warnings=[];
    page.on('pageerror',e=>errors.push(e.message));
    page.on('console',msg=>{if(/failed|unavailable|could not be loaded/i.test(msg.text()))warnings.push(msg.text());});
    try {
      await page.goto(server.base+'?game=zeknova&webgl=1&safe=1&boss='+state.number);
      await page.getByRole('button',{name:'LAUNCH ZEKNOVA',exact:true}).click();
      await page.waitForFunction(id=>{ const g=globalThis.ZekNovaGame;return g?.qaGameplayState?.missionId===id && g.planetArt?.ready && g.bossManager?.config?.missionId===id; },state.missionId,{timeout:60000});
      await page.evaluate(()=>{ZekNovaGame.paused=true;});
      await page.waitForFunction(()=>!!globalThis.ZekNovaGame.bossManager.boss?.userData.bossHqModel?.root,null,{timeout:60000});
      const row=await page.evaluate(()=>{
        const g=ZekNovaGame,m=g.bossManager,a=m.boss,model=a.userData.bossHqModel;
        const colors=new Set();let groups=[];
        model.root.traverse(n=>{
          if(n.userData.artEdition==='Campaign Planet')groups=n.userData.regionalAssemblies;
          for(const mat of [].concat(n.material??[]))if(mat.name.includes(' | '))colors.add(mat.name);
        });
        const pattern=m.config.phases[0].patterns[0];model.playAttack?.(pattern);model.update?.(.2,true);
        g.renderer.render(g.scene,g.camera);
        return {boss:m.config.name,model:a.userData.bossHqModelName,assemblies:groups.length,regionalMaterials:colors.size,bounds:a.userData.bossHqBounds,pattern};
      });
      assert.equal(row.boss,state.bossName);assert.ok(row.assemblies>=4);assert.ok(row.regionalMaterials>=3);assert.ok(row.bounds.height>0);
      const photo=await page.evaluate(async()=>{
        const g=ZekNovaGame,m=g.bossManager,actor=m.boss,root=actor.userData.bossHqModel.root;
        const T=await import('/assets/vendor/three.module.min.js');
        actor.updateWorldMatrix(true,true);
        const bounds=new T.Box3().setFromObject(root,true),size=bounds.getSize(new T.Vector3()),center=bounds.getCenter(new T.Vector3());
        const facing=new T.Vector3(m.config.missionId==='supply-route'?-.52:.24,.15,1).normalize().applyQuaternion(actor.getWorldQuaternion(new T.Quaternion()));
        const distance=Math.max(size.y,size.x/g.camera.aspect)*.59/Math.tan(g.camera.fov*Math.PI/360);
        g.camera.position.copy(center).addScaledVector(facing,distance*1.23);
        g.camera.lookAt(center);g.camera.updateMatrixWorld();
        g.planetArt?.update?.(actor.position,.46);g.planetArt?.updateLods?.(g.camera.position);
        const hidden=[g.player.group,m.weakPoint].filter(Boolean).map(o=>[o,o.visible]);
        for(const [o] of hidden)o.visible=false;
        try {await g.renderer.render(g.scene,g.camera);return g.renderer.domElement.toDataURL('image/jpeg',.90).split(',')[1];}
        finally{for(const [o,visible] of hidden)o.visible=visible;}
      });
      await fs.writeFile('artifacts/boss-rebuild/field-'+String(state.number).padStart(2,'0')+'.jpg',Buffer.from(photo,'base64'));
      rows.push(row);console.log(state.number,JSON.stringify(row));
    }catch(e){errors.push({boss:state.bossName,error:e.message,warnings});console.error(state.number,e.message,warnings);}
    finally {await page.close();}
  }
  await fs.writeFile('artifacts/boss-rebuild/encounters.json',JSON.stringify({rows,errors},null,2));
  assert.equal(rows.length,12);assert.deepEqual(errors,[]);
}finally{await browser.close();await server.close();}
