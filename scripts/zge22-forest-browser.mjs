import assert from 'node:assert/strict';
import {mkdir,writeFile,readdir} from 'node:fs/promises';
import {chromium} from 'playwright';
import {authorityServer} from '../tests/helpers/authority-server.mjs';
const out='docs/engine/evidence/zge22',webgl=process.argv.includes('--webgl');
await mkdir(out,{recursive:true});
const server=await authorityServer(),browser=await chromium.launch({args:process.platform==='darwin'?['--use-angle=metal']:[]});
const pages=[],contexts=[],errors=[],checks=[];
const report={backend:null,checks,phases:[],errors};
const pass=s=>{checks.push(s);console.log('PASS',s);};
async function launch(i,reload=false){
  const ctx=contexts[i]??await browser.newContext({viewport:{width:1280,height:800}});contexts[i]=ctx;
  if(!reload){
    await ctx.request.post(server.base+'api/session.php',{data:{displayName:'Choir '+i,email:'choir'+i+'@example.invalid',teamName:'Garden Survey',teamCode:'CHOIR-22'}});
    pages[i]=await ctx.newPage();pages[i].on('pageerror',e=>{errors.push({officer:i,message:e.message,stack:e.stack});console.error('Page exception',i,e.stack);});pages[i].on('console',m=>{if(m.type()==='error')console.log(i,m.text().slice(0,230));});
    await pages[i].goto(server.base+'?game=zeknova&authority=1&encounter=forest'+(webgl?'&webgl=1':''));
  }else await pages[i].reload();
  const p=pages[i];await p.getByRole('button',{name:'LAUNCH ZEKNOVA',exact:true}).click();
  await p.waitForFunction(()=>globalThis.ZekNovaAuthority?.choir && ZekNovaAuthority.client.state==='online',null,{timeout:45000});
}
const state=p=>p.evaluate(()=>{const c=ZekNovaAuthority.client;return {self:c.replica.state.players[c.playerId],down:Object.values(c.replica.state.players).find(p=>p.id!==c.playerId&&p.hp===0),o:c.replica.state.objective};});
try{
  await launch(0);const p=pages[0];await p.bringToFront();
  await p.getByRole('button',{name:'Begin rehearsal',exact:true}).click();
  await p.waitForFunction(()=>ZekNovaAuthority.client.replica.state.objective.stage==='warning');
  if(!webgl)await p.screenshot({path:out+'/forest-warning.png'});
  const before=(await state(p)).self;
  await p.keyboard.down('d');await p.waitForTimeout(200);const start=performance.now();await p.keyboard.press('v');await p.keyboard.up('d');
  await p.waitForFunction(()=>{const c=ZekNovaAuthority.client;return c.replica.state.players[c.playerId].lastDash>=0;});
  report.dodgeAckMs=+(performance.now()-start).toFixed(1);
  report.backend=await p.evaluate(()=>ZekNovaGame.renderer.backend?.isWebGPUBackend?'WebGPU':'WebGL2');
  assert.ok((await state(p)).self.x>before.x+1);pass('keyboard movement and directional dodge acknowledged');
  // Measure real foreground render submissions while the score runs, without a second renderer competing.
  report.performance=await p.evaluate(async()=>{
    const g=ZekNovaGame,base=g.renderer.render,times=[],until=performance.now()+20000;let last;
    return await new Promise((resolve,reject)=>{
      const timeout=setTimeout(()=>{g.renderer.render=base;reject(Error('Render sample timed out'));},21000);
      g.renderer.render=function(s,c,...args){
        const r=base.call(this,s,c,...args);
        if(s!==g.scene||c!==g.camera)return r;
        const now=performance.now();if(last)times.push(now-last);last=now;
        if(times.length===300||now>=until){
          clearTimeout(timeout);g.renderer.render=base;const data=times.slice(60).sort((a,b)=>a-b);
          resolve({backend:g.renderer.backend?.constructor?.name,webGPU:!!g.renderer.backend?.isWebGPUBackend,samples:data.length,
            p50:data[Math.floor(data.length*.5)],p95:data[Math.floor(data.length*.95)],p99:data[Math.floor(data.length*.99)],max:data.at(-1)});
        }return r;
      };
    });
  });console.log(report.performance);
  await p.waitForFunction(()=>{
    const {client,choir}=ZekNovaAuthority,o=client.replica.state.objective;
    return o.stage==='flight'&&o.tick-o.at>=15&&o.tick-o.at<=25&&choir.notes[0].count>10;
  });
  if(!webgl)await p.screenshot({path:out+'/forest-flight.png'});
  const held=[new Set(),new Set()];
  async function play(n,fire=true){
    const page=pages[n],{self,o,down}=await state(page);
    if(!report.phases.includes(o.phase))report.phases.push(o.phase);
    if(o.complete||o.stage==='fallen'||!self.hp)return;
    let x=o.bossX+4*Math.cos(o.angle),z=o.bossZ+4*Math.sin(o.angle);
    if(o.pattern===1){x=-Math.sin(o.angle)*2;z=Math.cos(o.angle)*2;}
    if(o.stage==='intro') {x=0;z=1;}
    if(down){x=down.x;z=down.z;if(Math.hypot(x-self.x,z-self.z)<2)await page.keyboard.press('e');}
    const dx=x-self.x,dz=z-self.z;
    const next=new Set();
    if(Math.abs(dx)>.40)next.add(dx>0?'d':'a');
    if(Math.abs(dz)>.40)next.add(dz>0?'s':'w');
    for(const k of held[n])if(!next.has(k))await page.keyboard.up(k);
    for(const k of next)if(!held[n].has(k))await page.keyboard.down(k);
    held[n]=next;
    if(o.stage==='flight'&&Math.hypot(dx,dz)>2.8&&self.dashAt<=o.tick)await page.keyboard.press('v');
    if(fire)await page.getByRole('button',{name:'Fire',exact:true}).click({timeout:2500});
  }
  async function coverJoin(work){
    let done=false;
    const result=work.then(()=>({}),error=>({error})).finally(()=>{done=true;});
    while(!done){await play(0,false);await p.waitForTimeout(140);}
    const {error}=await result;if(error)throw error;
  }
  await coverJoin(launch(1));pass('second authenticated officer joined the running Forest round');
  for(let i=0;i<270;i++){
    const {o}=await state(p);if(o.complete)break;
    if(o.stage==='fallen')throw Error('crew fell before resolution');
    await Promise.all(pages.map((_,n)=>play(n)));
    if(i===9){
      await contexts[1].setOffline(true);await p.waitForTimeout(650);await contexts[1].setOffline(false);
      held[1].clear();await coverJoin(launch(1,true));pass('second officer rejoined during combat');
    }
    await p.waitForTimeout(185);
  }
  for(const page of pages)await page.waitForFunction(()=>ZekNovaAuthority.client.replica.state.objective.complete,null,{timeout:3500});
  const [a,b]=await Promise.all(pages.map(state));assert.deepEqual(a.o,b.o);
  assert.deepEqual(report.phases,[1,2,3]);assert.ok(a.self.hits&&b.self.hits);assert.ok(a.o.duets>0);report.duets=a.o.duets;
  pass('both officers fired, alternated during a rest and converged on three phases and a single resolution');
  if(!webgl)await p.screenshot({path:out+'/forest-resolved.png'});
  const files=await readdir(server.directory+'/data');assert.ok(!files.some(f=>/^(team-|room-)/.test(f)));pass('rehearsal created no legacy team-save or room records');
  assert.deepEqual(errors,[]);report.status='PASS';
}catch(e){report.status='FAIL';report.reason=String(e.stack);console.error(e);process.exitCode=1;if(pages[0])await pages[0].screenshot({path:out+'/forest-diagnostic.png'}).catch(()=>{});}
finally{await writeFile(out+'/forest-browser'+(webgl?'-webgl':'')+'.json',JSON.stringify(report,null,2));await browser.close();await server.close();}
