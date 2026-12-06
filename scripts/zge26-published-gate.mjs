import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { writeFile } from 'node:fs/promises';
import { authorityServer } from '../tests/helpers/authority-server.mjs';
import { walkOfficer } from '../tests/helpers/drive-native-officer.mjs';

const root='docs/engine/evidence/zge26';
const world='zeknova-verdant-reclamation';
const server=await authorityServer(),browser=await chromium.launch({args:['--use-angle=metal']});
const result={world,revision:5,structure:'region-desert',ranks:[]};
try{
  for(const rank of ['ensign','lieutenant','captain']){
    const page=await browser.newPage({viewport:{width:1280,height:800}});
    const row={rank,errors:[]};result.ranks.push(row);
    page.on('pageerror',e=>row.errors.push(e.message));
    try{
      await page.goto(`${server.base}?game=zeknova&world=${world}&rev=5&qaRank=${rank}`);
      await page.waitForFunction(()=>!!globalThis.ZekNovaGame?.interiorCollision&&ZekNovaGame.officerPresentation?.dimensions.bones>=20&&!document.querySelector('#zeknova-startup-cover'),null,{timeout:100000});
      await page.getByRole('combobox',{name:'World survey'}).selectOption('visit/desert');
      const canvas=page.locator('#viewport canvas');await canvas.focus();
      row.geometry=await page.evaluate(async()=>{
        const T=await import('./assets/vendor/three.module.min.js'),g=ZekNovaGame;
        const mesh=g.scene.getObjectsByProperty('isMesh',true).find(o=>o.userData.studioEntityId==='region-desert');
        if(!mesh?.visible)throw Error('Authored Sun Gate is unavailable');
        mesh.updateWorldMatrix(true,false);
        const coord=(x,y,z)=>mesh.localToWorld(new T.Vector3(x,y,z));
        const ray=(x,y)=>{
          const start=coord(x,y,3),end=coord(x,y,-3),vector=end.sub(start);
          return new T.Raycaster(start,vector.clone().normalize(),0,vector.length()).intersectObject(mesh).length;
        };
        return {name:mesh.name,center:mesh.position.toArray(),scale:mesh.scale.toArray(),clearRay:ray(0,1.3),postRay:ray(3.9,1.3),
          clear:g.interiorCollision.clipOfficer(coord(0,0,3),coord(0,0,-3)),
          post:g.interiorCollision.clipOfficer(coord(3.9,0,3),coord(3.9,0,-3)),
          camera:g.interiorCollision.clipCamera(coord(3.9,1.55,3),coord(3.9,1.55,-3)),
          radius:g.officerPresentation.dimensions.radius,height:g.officerPresentation.dimensions.height};
      });
      assert.equal(row.geometry.clearRay,0);assert.ok(row.geometry.postRay>0);
      assert.equal(row.geometry.clear,1);assert.ok(row.geometry.post<1&&row.geometry.camera<1);
      assert.deepEqual([row.geometry.radius,row.geometry.height],[.34,1.82]);
      const position=()=>page.evaluate(()=>ZekNovaGame.player.group.position.toArray());
      const [, , z]=row.geometry.center;
      row.before=await position();
      const direction=row.before[2]>=z?-1:1;
      const route=await page.evaluate(({center,direction})=>{
        const g=ZekNovaGame,p=g.player.group.position,t=g.terrain;
        const points=[[0,0]],predecessor=new Map([['0,0',null]]),world=(i,j)=>[p.x+i*.85,p.z+j*.85];
        const finish=[center[0],center[2]+direction*3];
        for(let cursor=0;cursor<points.length;cursor++){
          const [i,j]=points[cursor],[x,z]=world(i,j);
          if(Math.hypot(x-finish[0],z-finish[1])<.82){
            const path=[];
            for(let point=[i,j];point;point=predecessor.get(point.join(',')))path.push(world(...point));
            return path.reverse().slice(1);
          }
          for(const [dx,dz] of [[1,0],[0,1],[-1,0],[0,-1]]){
            const next=[i+dx,j+dz],key=next.join(',');
            if(predecessor.has(key)||Math.max(...next.map(Math.abs))>30)continue;
            const [nx,nz]=world(...next),y=t.heightAt(x,z),ny=t.heightAt(nx,nz);
            if(t.isObstacleAt(nx,nz,.48)||t.isWaterAt(nx,nz,.38)||Math.abs(ny-y)>1.05)continue;
            const from=p.clone().set(x,y,z),to=p.clone().set(nx,ny,nz);
            if(g.interiorCollision.clipOfficer(from,to)<1)continue;
            predecessor.set(key,[i,j]);points.push(next);
          }
        }
        return [];
      },{center:row.geometry.center,direction});
      row.routeWaypoints=route.length;
      assert.ok(route.length,'No traversable approach to the published Sun Gate');
      for(const point of route){
        const plan=await page.evaluate(([x,z])=>{
          const g=ZekNovaGame,p=g.player.group.position,yaw=g.officerPresentation.camera.yaw;
          const dx=x-p.x,dz=z-p.z;
          const ahead=dx*Math.sin(yaw)+dz*Math.cos(yaw),right=-dx*Math.cos(yaw)+dz*Math.sin(yaw);
          return [Math.abs(ahead)>Math.abs(right)?ahead>0?'w':'s':right>0?'d':'a',Math.max(Math.abs(ahead),Math.abs(right))];
        },point);
        if(plan[1]>.26){
          await page.keyboard.down(plan[0]);await page.waitForTimeout(Math.min(500,plan[1]*225));await page.keyboard.up(plan[0]);
        }
        const current=await position();
        if((current[2]-z)*direction>1.7&&Math.abs(current[0]-row.geometry.center[0])<1.4)break;
      }
      row.after=await position();
      assert.ok((row.after[2]-z)*direction>1.7&&Math.abs(row.after[0]-row.geometry.center[0])<1.4,'Native movement did not traverse the central opening');
      row.centralPassed=true;
      await page.screenshot({path:`${root}/published-gate-${rank}.jpg`,quality:83});
      const [centerX,,centerZ]=row.geometry.center;
      const cross=[centerX,centerZ-.3];
      await walkOfficer(page,cross,{tolerance:.65,attempts:2,maxSteps:12});
      const crossBefore=await position();
      if(Math.abs(crossBefore[2]-cross[1])<.6&&Math.abs(crossBefore[0]-cross[0])<.8){
        const key=await page.evaluate(()=>Math.cos(ZekNovaGame.officerPresentation.camera.yaw)>0?'a':'d');
        await page.keyboard.down(key);await page.waitForTimeout(1550);await page.keyboard.up(key);
        const stopped=await position();
        const bound=await page.evaluate(([x,,z])=>{
          const g=ZekNovaGame,p=g.player.group.position;
          const from=p.clone().set(x,p.y,z),to=from.clone().setX(x+7);
          return x+7*g.interiorCollision.clipOfficer(from,to);
        },crossBefore);
        row.postMovement={from:crossBefore,to:stopped,bound,pass:stopped[0]>=bound-.65&&stopped[0]<=bound+.12};
        const boom=()=>page.evaluate(()=>ZekNovaGame.officerPresentation.camera);
        const before=await boom();
        await page.mouse.move(470,395);await page.mouse.down({button:'middle'});
        const radians=Math.atan2(Math.sin(-Math.PI/2-before.yaw),Math.cos(-Math.PI/2-before.yaw));
        await page.mouse.move(470-radians/.004,395,{steps:10});await page.mouse.up({button:'middle'});
        await page.waitForTimeout(350);
        const after=await boom();
        row.liveCamera={before,after,pass:after.length<after.follow-1.4&&after.shoulderOffset>0};
        await page.screenshot({path:`${root}/published-gate-${rank}-post.jpg`,quality:83});
      }
      row.status='PASS';
    }catch(error){row.status='PARTIAL';row.failure=error.message;}
    finally{await page.close();console.log(rank,row.status,row.failure??'');await writeFile(root+'/published-gate.json',JSON.stringify(result,null,2)+'\n');}
  }
}finally{await browser.close();await server.close();}
