import {chromium} from 'playwright';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {authorityServer} from '../tests/helpers/authority-server.mjs';
const output='docs/engine/evidence/zge25/performance',duration=60000,warmup=6000;
const server=await authorityServer(),browser=await chromium.launch({args:['--use-angle=metal']});
const viewport={width:1280,height:800};
const requested=process.argv.slice(2);
const defaultScenarios=['empty','open','combat','high-activity','dense','obstruction','guardian','authority','open','dense'];
const indexes=requested.length?requested.map(name=>defaultScenarios.indexOf(name)):defaultScenarios.map((_,i)=>i);
if(indexes.some(i=>i<0))throw Error('Unknown benchmark scenario');
const runs=requested.length?await readFile(output+'/summary.json','utf8').then(JSON.parse).catch(()=>[]):[];
await mkdir(output,{recursive:true});
function summary(times){
 const sorted=times.toSorted((a,b)=>a-b),at=p=>sorted[Math.max(0,Math.ceil(sorted.length*p)-1)]??null;
 return {median:at(.50),p95:at(.95),p99:at(.99),max:sorted.at(-1)??null,longFrames:times.filter(t=>t>25).length};
}
try{
 for(const index of indexes){
  const scenario=defaultScenarios[index];
  const contexts=[],row={scenario,index,duration,viewport,errors:[]};
  let page;
  try{
   const create=async()=>{const ctx=await browser.newContext({viewport});contexts.push(ctx);return ctx.newPage();};
   if(scenario==='authority'){
    const a=await create(),b=await create();page=a;
    for(const [i,p] of [a,b].entries()){
     await p.request.post(server.base+'api/session.php',{data:{displayName:'Sustained '+i,email:'sustained-'+index+i+'@example.invalid',teamName:'ZGE 25 Sustained',teamCode:'ZGE25-SUSTAINED'}});
     await p.goto(server.base+'?game=zeknova&authority=1&encounter=forest');
     await p.getByRole('button',{name:'LAUNCH ZEKNOVA',exact:true}).click();
     await p.waitForFunction(()=>globalThis.ZekNovaAuthority?.choir&&ZekNovaAuthority.client.state==='online',null,{timeout:95000});
    }
    await a.bringToFront();
    await a.getByRole('button',{name:'Begin rehearsal',exact:true}).click();
   }else{
    page=await create();
    const rank=scenario==='combat'?'&qaRank=lieutenant':'';
    await page.goto(server.base+'?game=zeknova&world=zeknova-verdant-reclamation&rev=5'+rank);
    await page.waitForFunction(()=>globalThis.ZekNovaGame?.officerPresentation?.dimensions?.bones>0&&!document.querySelector('#zeknova-startup-cover'),null,{timeout:95000});
    const survey=page.getByRole('combobox',{name:'World survey'});
    if(['open','empty'].includes(scenario))await survey.selectOption('visit/highlands');
    if(scenario==='combat'){
     await survey.selectOption('visit/desert-patrol');
     await page.locator('[data-weapon-id="singularity"]').click();
    }
    if(['dense','obstruction','high-activity'].includes(scenario))await survey.selectOption('visit/forest');
    if(scenario==='guardian')await survey.selectOption('boss/8');
    if(scenario==='high-activity'){
     // Seed a disposable local encounter load once. The native AI continues to
     // run during the interval, with its stock tuning and damage.
     row.staged=true;
     await page.evaluate(()=>{for(const role of ['stalker','spitter','saboteur','skyray','burrower'])ZekNovaGame.spawnEnemy(true,role);});
    }
    if(scenario==='empty'){
     row.staged=true;
     await page.evaluate(()=>{
      const game=ZekNovaGame;
      game.authoredSettings.ambientThreats=false;
      game.worldPatrols?.dispose();
      game.worldPatrols=null;
      // Regular world Juggernauts have an independent periodic reconciler.
      clearInterval(game.worldJuggernautTimer);
      game.nextWorldJuggernautCheckAt=Infinity;
      for(const enemy of game.enemies){enemy.userData.hqModel?.dispose?.();enemy.removeFromParent();}
      game.enemies.length=0;
      game.spawnEnemy=()=>null;
     });
    }
    if(scenario==='obstruction'){
     row.staged=true;
     await page.evaluate(async()=>{
      const T=await import('./assets/vendor/three.module.min.js'),{createInteriorCollision}=await import('./src/game/InteriorCollision.js');
      const g=ZekNovaGame,p=g.player.group.position,view=g.officerPresentation.camera,yaw=view.yaw;
      const mesh=new T.Mesh(new T.BoxGeometry(2.4,3.3,2.4),new T.MeshStandardMaterial({color:'#625e86'}));
      mesh.position.set(p.x-Math.sin(yaw)*2.3,p.y+1.35,p.z-Math.cos(yaw)*2.3);g.scene.add(mesh);
      g.interiorCollision=createInteriorCollision([new T.Box3().setFromObject(mesh)]);
     });
    }
   }
   page.on('pageerror',e=>row.errors.push(e.message));await page.bringToFront();await page.waitForTimeout(warmup);
   const measurement=page.evaluate(async({duration})=>{
    const g=ZekNovaGame,r=g.renderer,original=r.render,animate=g.animate,updateEnemies=g.updateEnemies;
    const frames=[],renderCpu=[],frameCpu=[],enemyCpu=[],longTasks=[],memory=[],work=[];
    const begin=performance.now();
    const sample=()=>{
     const counters=g.officerPresentation?.costs;
     const render=r.info.render;
     return{t:performance.now()-begin,heap:performance.memory?.usedJSHeapSize,gpuMemory:r.info.memory?.total??null,drawCalls:render.drawCalls??render.calls,triangles:render.triangles,officer:counters?.officer,camera:counters?.camera,enemy:counters?.enemy,officerFrames:counters?.frames,actors:g.enemies.length,defeats:g.missionStats.enemiesDefeated,playerHealth:g.player.health,playerPosition:g.player.group.position.toArray(),boom:g.officerPresentation?.camera?.length,follow:g.officerPresentation?.camera?.follow,shots:g.officerPresentation?.shots.length,boss:!!g.bossManager?.active,authority:globalThis.ZekNovaAuthority?.client.replica.state.objective.stage};
    };
    const observer=new PerformanceObserver(list=>{for(const e of list.getEntries())longTasks.push({t:e.startTime-begin,ms:e.duration});});
    if(PerformanceObserver.supportedEntryTypes.includes('longtask'))observer.observe({type:'longtask'});
    r.render=function(scene,camera,...args){
     if(scene!==g.scene||camera!==g.camera)return original.call(this,scene,camera,...args);
     const start=performance.now(),before=r.info.render.drawCalls??r.info.render.calls;
     try{return original.call(this,scene,camera,...args);}
     finally {renderCpu.push(performance.now()-start);const after=r.info.render.drawCalls??r.info.render.calls;if(Number.isFinite(after-before))work.push(after-before);}
    };
    if(typeof animate==='function')g.animate=function(...args){
     const start=performance.now();
     try{return animate.apply(this,args);}finally{frameCpu.push(performance.now()-start);}
    };
    if(typeof updateEnemies==='function')g.updateEnemies=function(...args){
     const start=performance.now();
     try{return updateEnemies.apply(this,args);}finally{enemyCpu.push(performance.now()-start);}
    };
    let previous;
    try{await new Promise(resolve=>{function frame(ts){
     if(previous!==undefined)frames.push(ts-previous);previous=ts;
     if(!memory.length||performance.now()-begin-memory.at(-1).t>10000)memory.push(sample());
     if(performance.now()-begin<duration)requestAnimationFrame(frame);else resolve();
    }requestAnimationFrame(frame);});}
    finally{r.render=original;g.animate=animate;g.updateEnemies=updateEnemies;observer.disconnect();}
    memory.push(sample());
    return {frames,renderCpu,frameCpu,enemyCpu,drawCallsPerSubmission:work,memory,longTasks,foreground:document.visibilityState,backend:r.backend?.isWebGPUBackend?'WebGPU':'WebGL',wall:performance.now()-begin};
   },{duration});
   row.automation=[];
   if(['open','dense','combat','guardian','authority'].includes(scenario)){
    await page.locator('#viewport canvas').focus();
    const automated=async()=>{
     const start=performance.now();
     const combat=scenario==='combat',steps=combat?32:8;
     for(let step=0;step<steps;step++){
      await new Promise(resolve=>setTimeout(resolve,combat?1550:6800));
      const before=performance.now();
      if(['combat','guardian','authority'].includes(scenario)){
       await page.keyboard.press(scenario==='authority'?'Space':'z');
       if(combat&&step%4===3){
        const key=step%8===3?'a':'d';
        await page.keyboard.down(key);await new Promise(resolve=>setTimeout(resolve,275));await page.keyboard.up(key);
       }
      }
      else {
       const key=step%2?'s':'w';
       await page.keyboard.down(key);await new Promise(resolve=>setTimeout(resolve,200));await page.keyboard.up(key);
      }
      row.automation.push({at:before-start,driverMs:performance.now()-before});
     }
    };
    const [record]=await Promise.all([measurement,automated()]);
    Object.assign(row,record);
   }else Object.assign(row,await measurement);
   row.display=summary(row.frames);row.cpu=summary(row.renderCpu);row.mainFrame=summary(row.frameCpu);row.enemyFrame=summary(row.enemyCpu);
   row.effectiveFPS=row.frames.length/(row.frames.reduce((a,b)=>a+b,0)/1000);
   if(scenario==='empty'&&row.memory.some(s=>s.actors!==0))row.error='Empty baseline acquired enemies';
   if(scenario==='combat'&&!row.memory.some(s=>s.shots>row.memory[0].shots&&s.actors>0))row.error='Native combat shot activity was not observed';
   if(scenario==='obstruction'&&!row.memory.some(s=>s.boom<s.follow-.30))row.error='Fixture did not contract camera';
  }catch(e){row.error=e.message;}
  finally{for(const ctx of contexts)await ctx.close();}
  await writeFile(output+'/'+String(index).padStart(2,'0')+'-'+scenario+'.json',JSON.stringify(row));
  const at=runs.findIndex(run=>run.index===index);
  if(at>=0)runs.splice(at,1);
  runs.push({scenario,index,display:row.display,cpu:row.cpu,mainFrame:row.mainFrame,enemyFrame:row.enemyFrame,effectiveFPS:row.effectiveFPS,samples:row.frames?.length,wall:row.wall,backend:row.backend,error:row.error});
  runs.sort((a,b)=>a.index-b.index);
  await writeFile(output+'/summary.json',JSON.stringify(runs,null,2));
  console.log(runs.find(run=>run.index===index));
 }
}finally{await browser.close();await server.close();}
