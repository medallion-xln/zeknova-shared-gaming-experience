/** Route observation for browser QA. Movement is executed only through key input. */
export async function walkOfficer(page, goal, { tolerance = 1.6, attempts = 3, maxSteps = 80 } = {}) {
  const blocked=[];
  const deadline=performance.now()+65000;
  for (let attempt = 0; attempt < attempts; attempt++) {
    const route = await page.evaluate(({goal,tolerance,blocked})=>{
      const g=ZekNovaGame,position=g.player.group.position,terrain=g.terrain;
      if(Math.hypot(goal[0]-position.x,goal[1]-position.z)<=tolerance)return [];
      const from=position.clone(),to=position.clone(),step=1.4;
      const point=(i,j)=>[position.x+i*step,position.z+j*step];
      const open=[{i:0,j:0,score:0,distance:0}],records=new Map([['0,0',null]]);
      while(open.length&&records.size<7000){
        open.sort((a,b)=>b.score-a.score);
        const {i,j,distance}=open.pop(),[x,z]=point(i,j);
        if(Math.hypot(x-goal[0],z-goal[1])<tolerance){
          const path=[];
          for(let current=[i,j];current;current=records.get(current.join(',')))path.push(current);
          path.reverse();
          return path.slice(1).filter(([u,v],index)=>{
            const [a,b]=path[index],next=path[index+2];
            return !next||next[0]-u!==u-a||next[1]-v!==v-b||index%3===2;
          }).map(cell=>point(...cell));
        }
        const y=terrain.heightAt(x,z);
        for(const [dx,dz] of [[1,0],[0,1],[-1,0],[0,-1]]){
          const next=[i+dx,j+dz],key=next.join(',');
          if(records.has(key))continue;
          const [nx,nz]=point(...next),ny=terrain.heightAt(nx,nz),mx=(x+nx)/2,mz=(z+nz)/2;
          if(Math.abs(nx)>81||Math.abs(nz)>83||Math.abs(ny-y)>1.8
            ||terrain.isObstacleAt(nx,nz,.49)||terrain.isWaterAt(nx,nz,.25)
            ||terrain.isObstacleAt(mx,mz,.43)||terrain.isWaterAt(mx,mz,.22))continue;
          if(blocked.some(([bx,bz])=>Math.hypot(nx-bx,nz-bz)<.90))continue;
          if(g.interiorCollision?.clipOfficer(from.set(x,y,z),to.set(nx,ny,nz))<1)continue;
          records.set(key,[i,j]);
          open.push({i:next[0],j:next[1],distance:distance+1,score:distance+1+Math.hypot(nx-goal[0],nz-goal[1])/step});
        }
      }
      return null;
    },{goal,tolerance,blocked});
    if (!route) return false;
    waypoint: for (const target of route.slice(0,maxSteps)) {
      for(let steering=0;steering<3;steering++){
        if(performance.now()>=deadline)return false;
        const control=await page.evaluate(([x,z])=>{
          const g=ZekNovaGame,p=g.player.group.position,yaw=g.officerPresentation.camera.yaw;
          const dx=x-p.x,dz=z-p.z,a=dx*Math.sin(yaw)+dz*Math.cos(yaw),b=-dx*Math.cos(yaw)+dz*Math.sin(yaw);
          const distance=Math.max(Math.abs(a),Math.abs(b));
          return {distance,x:p.x,z:p.z,key:Math.abs(a)>Math.abs(b)?a>0?'w':'s':b>0?'d':'a'};
        },target);
        if(control.distance<.55)break;
        await page.keyboard.down(control.key);
        try{await page.waitForTimeout(Math.min(900,control.distance*232));}
        finally{await page.keyboard.up(control.key);}
        const point=await page.evaluate(()=>ZekNovaGame.player.group.position.toArray());
        if(Math.hypot(point[0]-control.x,point[2]-control.z)<.10){
          const dx=target[0]-point[0],dz=target[1]-point[2],length=Math.hypot(dx,dz)||1;
          blocked.push([point[0]+dx*.9/length,point[2]+dz*.9/length]);
          break waypoint;
        }
      }
    }
    if(await page.evaluate(({goal,tolerance})=>{
      const p=ZekNovaGame.player.group.position;
      return Math.hypot(p.x-goal[0],p.z-goal[1])<tolerance+1.15;
    },{goal,tolerance}))return true;
  }
  return false;
}
