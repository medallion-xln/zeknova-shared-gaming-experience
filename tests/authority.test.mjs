import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { readFile, writeFile, readdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { authorityServer, authorityHttpClient } from './helpers/authority-server.mjs';
import { AUTHORITY_PROTOCOL, AuthorityReplica, AuthorityClient, predictAuthorityMove } from '../src/multiplayer/AuthorityClient.js';
const run=promisify(execFile), sleep=ms=>new Promise(r=>setTimeout(r,ms));
const worldId=team=>'calibration-'+createHash('sha256').update(team).digest('hex').slice(0,24);
const envelope=(world,action,extra={})=>({protocol:AUTHORITY_PROTOCOL,worldId:world,action,...extra});
async function participant(server,name,team='ZGE21-LOCAL') {
  const http=authorityHttpClient(server.base);await http.enroll(name,team);
  const world=worldId(team), joined=await http.request('api/authority.php',envelope(world,'join')); assert.equal(joined.status,200,JSON.stringify(joined));
  const grant=joined.body.grant, epoch=joined.body.epoch;
  const request=(action,extra={})=>http.request('api/authority.php',envelope(world,action,{token:grant.token,epoch,...extra}));
  return {http,world,joined:joined.body,grant,epoch,request,seq:joined.body.selfSeq};
}
async function checkpoint(s,w=worldId('ZGE21-LOCAL')) {return readFile(s.store+'/'+w+'.json','utf8');}
async function ticks(players,direction,count=22) {
  for(let i=0;i<count;i++) { await sleep(58); await Promise.all(players.map(async p=>{const r=await p.request('input',{inputs:[{seq:++p.seq,kind:'move',...direction}]});assert.equal(r.status,200,JSON.stringify(r));})); }
}

test('authority gate is disabled by default and production refuses an enabled flag',async()=>{
  for(const config of [{enabled:false},{environment:'production'}]) {
    const s=await authorityServer(config);try {const response=await fetch(s.base+'api/authority.php');assert.equal(response.status,404);assert.deepEqual(await readdir(s.store),[]);}finally{await s.close();}
  }
});

test('three real HTTP clients, session isolation, atomic abuse rejection, concurrent contributions, replay and restart recovery',async()=>{
  let s=await authorityServer();let directory;
  try {
    const a=await participant(s,'alice'),b=await participant(s,'bob'),c=await participant(s,'carol');
    const outsider=await participant(s,'outsider','OTHER-LOCAL');
    assert.notEqual(a.grant.playerId,b.grant.playerId);
    const initial=JSON.parse(await checkpoint(s));
    // All rejected requests must preserve the complete persisted canonical bytes.
    const reject=async(request,status)=>{const before=await checkpoint(s);const r=await request();assert.equal(r.status,status,JSON.stringify(r));assert.equal(await checkpoint(s),before);};
    const intent=(kind,extra={})=>({seq:1,kind,...extra});
    for(const input of [intent('move',{x:999,z:0}),intent('move',{x:1,z:0,position:{x:90}}),intent('move',{x:1,z:0,dt:999}),intent('move',{x:'1',z:0}),intent('move',{x:0,z:0,playerId:b.grant.playerId}),intent('damage',{amount:1000}),intent('defeat',{enemyId:'boss'}),intent('build',{type:'power'}),intent('inventory',{credits:999}),intent('mission',{reward:999}),intent('calibrate',{station:'west'}),{seq:2,kind:'move',x:1,z:0}]) {
      await reject(()=>a.request('input',{inputs:[input]}),['calibrate','move'].includes(input.kind)&&input.seq===2?409:input.kind==='calibrate'?409:422);
    }
    await reject(()=>b.request('sync',{token:a.grant.token}),403);
    await reject(()=>outsider.http.request('api/authority.php',envelope(a.world,'sync',{token:outsider.grant.token,epoch:a.epoch})),403);
    await reject(()=>a.request('sync',{epoch:'wrong'}),409);
    await reject(()=>a.request('sync',{afterVersion:999}),409);
    await reject(()=>a.request('input',{inputs:Array.from({length:5},(_,i)=>({seq:i+1,kind:'move',x:0,z:0}))}),422);
    await sleep(65);
    await reject(()=>a.request('input',{inputs:[intent('move',{x:0,z:0}),intent('damage')]}),422);
    await reject(()=>a.http.request('api/authority.php','{'),400);
    await reject(()=>a.http.request('api/authority.php',' '.repeat(8193)),413);
    await reject(()=>a.http.request('api/authority.php','[]'),422);
    await reject(()=>a.http.request('api/authority.php',JSON.stringify({nested:Array.from({length:40}).reduce(value=>({nested:value}),{})})),400);
    await reject(()=>a.http.request('api/authority.php',envelope(a.world,'join'),{headers:{Origin:'https://evil.invalid'}}),403);
    await reject(()=>a.http.request('api/authority.php',envelope(a.world,'join'),{headers:{'X-ZGE-Authority':''}}),415);
    assert.deepEqual(JSON.parse(await checkpoint(s)).players[b.grant.playerId],initial.players[b.grant.playerId]);
    const isolated=await checkpoint(s);
    const {generation}=(await a.http.request('api/save.php',undefined,{method:'GET'})).body;
    const legacy=await a.http.request('api/multiplayer.php',{expectedGeneration:generation,teamCode:'ZGE21-LOCAL',clientId:'forged-legacy',player:{x:100,z:100},world:{buildings:[]}});
    assert.equal(legacy.status,200);assert.equal(await checkpoint(s),isolated,'legacy room writes cannot enter canonical authority state');
    await ticks([a,c],{x:-1,z:0});await ticks([b],{x:1,z:0});
    // Two officers conflict on one station under distinct PHP worker sessions.
    const conflict=await Promise.all([a,c].map(p=>p.request('input',{inputs:[{seq:p.seq+1,kind:'calibrate',station:'west'}]})));
    assert.deepEqual(conflict.map(r=>r.status).sort(),[200,409]);
    const winner=conflict[0].status===200?a:c;winner.seq++;
    const west=JSON.parse(await checkpoint(s)).objective.stations.west;assert.equal(west,winner.grant.playerId);
    const eastInput={seq:++b.seq,kind:'calibrate',station:'east'};
    const east=await b.request('input',{inputs:[eastInput]});assert.equal(east.status,200);assert.equal(east.body.state.objective.complete,true);
    const rewarded=await checkpoint(s);
    const duplicate=await b.request('input',{inputs:[eastInput]});assert.equal(duplicate.status,200);assert.equal(await checkpoint(s),rewarded);
    await reject(()=>b.request('input',{inputs:[{...eastInput,station:'west'}]}),409);
    for(const id of [west,b.grant.playerId]) assert.equal(JSON.parse(rewarded).players[id].credits,10);
    assert.equal(JSON.parse(rewarded).players[(winner===a?c:a).grant.playerId].credits,0);
    // Same email in a new PHP session cannot resume or mutate another principal.
    const impostor=await participant(s,'alice');assert.notEqual(impostor.grant.playerId,a.grant.playerId);
    await reject(()=>impostor.request('sync',{token:a.grant.token}),403);
    // Grant expiry is tested by isolated persisted-clock fault injection.
    const path=s.store+'/'+a.world+'.json',expired=JSON.parse(await checkpoint(s));expired.players[a.grant.playerId].auth.expiresMs=0;await writeFile(path,JSON.stringify(expired));
    await reject(()=>a.request('sync'),401);
    const renewed=await a.http.request('api/authority.php',envelope(a.world,'join'));assert.equal(renewed.status,200);assert.equal(renewed.body.playerId,a.grant.playerId);assert.equal(renewed.body.selfSeq,a.seq);
    await reject(()=>a.request('sync'),403);
    // OS process restart with identical private storage/session directory.
    directory=s.directory;await s.close({preserve:true});s=await authorityServer({directory});
    const recovered=authorityHttpClient(s.base);
    const response=await recovered.request('api/authority.php',envelope(a.world,'sync',{token:renewed.body.grant.token,epoch:a.epoch}),{headers:{Cookie:a.http.cookie()}});
    assert.equal(response.status,200);assert.equal(response.body.state.objective.complete,true);
    assert.equal(response.body.state.players[b.grant.playerId].credits,10);
    const signedOut=await recovered.request('api/session.php',undefined,{method:'DELETE',headers:{Cookie:a.http.cookie()}});assert.equal(signedOut.status,200);
    const denied=await recovered.request('api/authority.php',envelope(a.world,'sync',{token:renewed.body.grant.token,epoch:a.epoch}),{headers:{Cookie:a.http.cookie()}});assert.equal(denied.status,401);
  } finally {await s.close();if(directory) {const {rm}=await import('node:fs/promises');await rm(directory,{recursive:true,force:true});}}
});

test('deterministic PHP simulation enforces time, collision, bounds, retention and replay floors',async()=>{
  const source=`require 'api/authority/WorldAuthority.php';
  $w=WorldAuthority::create('test');WorldAuthority::join($w,'p','u','Pilot','s',1000);
  $before=$w;try{WorldAuthority::inputs($w,'p',[['seq'=>1,'kind'=>'move','x'=>1,'z'=>0]],1001);throw new Exception('accepted speedup');}catch(AuthorityFailure $e){if($e->status!==429)throw $e;}if($w!==$before)throw new Exception('rejected mutation');
  for($i=1;$i<=200;$i++)WorldAuthority::inputs($w,'p',[['seq'=>$i,'kind'=>'move','x'=>0,'z'=>1]],1000+$i*50);
  $collision=$w['players']['p'];if($collision['z']>1.55)throw new Exception('collision bypass');
  for($i=201;$i<=500;$i++)WorldAuthority::inputs($w,'p',[['seq'=>$i,'kind'=>'move','x'=>1,'z'=>0]],1000+$i*50);
  if($w['players']['p']['x']>11.55)throw new Exception('bounds bypass');
  $before=$w;try{WorldAuthority::inputs($w,'p',[['seq'=>1,'kind'=>'move','x'=>0,'z'=>1]],26050);throw new Exception('old replay accepted');}catch(AuthorityFailure $e){if($e->status!==409)throw $e;}if($w!==$before)throw new Exception('replay mutation');
  if(count($w['events'])!==128||count($w['players']['p']['receipts'])!==32)throw new Exception('unbounded retention');
  $full=WorldAuthority::replication($w,0);$delta=WorldAuthority::replication($w,$w['version']-2);
  echo json_encode(['collision'=>$collision['z'],'bounds'=>$w['players']['p']['x'],'full'=>$full['kind'],'delta'=>count($delta['updates'])]);`;
  const {stdout}=await run('php',['-r',source]);const r=JSON.parse(stdout);assert.ok(r.collision<=1.55);assert.ok(r.bounds<=11.55);assert.equal(r.full,'snapshot');assert.equal(r.delta,2);
});

test('prediction stays numerically aligned with the PHP integrator across sprint transitions, reversals and collisions',async()=>{
  const inputs=Array.from({length:400},(_,i)=>({x:i<80?0:i<180?1:-1,z:i<80?1:i<280?0:-1,sprint:i%48<24}));
  const script=`require 'api/authority/WorldAuthority.php';$p=['x'=>0,'z'=>0,'vx'=>0,'vz'=>0];$inputs=json_decode(stream_get_contents(STDIN),true);foreach($inputs as $i)$frames[]=$p=WorldAuthority::integrate($p,$i['x'],$i['z'],null,$i['sprint']);echo json_encode(['frames'=>$frames,'layout'=>WorldAuthority::layout()]);`;
  const result=await new Promise((resolve,reject)=>{const child=execFile('php',['-r',script],(error,stdout)=>error?reject(error):resolve(JSON.parse(stdout)));child.stdin.end(JSON.stringify(inputs));});
  let p={x:0,z:0,vx:0,vz:0};
  for(const [index,input] of inputs.entries()){
    p=predictAuthorityMove(p,input,result.layout);
    for(const key of ['x','z','vx','vz'])assert.ok(Math.abs(p[key]-result.frames[index][key])<1e-10);
  }
  assert.ok(result.frames.some(p=>Math.hypot(p.vx,p.vz)>result.layout.speed+1));
});

test('replica ignores duplicate/stale packets, detects gaps, and recovers atomically',()=>{
  const r=new AuthorityReplica();const base={protocol:AUTHORITY_PROTOCOL,worldId:'w',epoch:'e'};
  const snapshot={...base,kind:'snapshot',version:1,state:{players:{p:{x:0}},objective:{complete:false}},layout:{}};
  assert.equal(r.apply(snapshot,{joining:true}),true);
  assert.equal(r.apply({...base,kind:'delta',version:3,fromVersion:2,updates:[]}),false);assert.equal(r.version,1);assert.ok(r.needsSnapshot);
  assert.equal(r.apply(snapshot),true);assert.equal(r.needsSnapshot,false);
  assert.equal(r.apply({...base,kind:'delta',version:2,fromVersion:1,updates:[{version:2,players:{p:{x:4}},objective:{complete:true}}]}),true);
  assert.equal(r.apply(snapshot),false);assert.equal(r.state.players.p.x,4);
  assert.equal(r.apply({...base,epoch:'foreign',kind:'snapshot',version:9,state:{},layout:{}}),false);assert.equal(r.version,2);
  const before=structuredClone(r.state);
  assert.equal(r.apply({...base,kind:'delta',version:4,fromVersion:2,updates:[{version:3,players:{p:{x:90}},objective:{}},{version:5,players:{},objective:{}}]}),false);
  assert.deepEqual(r.state,before);
});

test('client retries lost acknowledgments without reissuing sequences and stops after disposal',async()=>{
  const s=await authorityServer();try {
    const p=await participant(s,'loss');let drop=true;
    const fetchImpl=async(url,options)=>{const response=await fetch(url,{...options,headers:{...options.headers,Cookie:p.http.cookie()}});if(drop && JSON.parse(options.body).action==='input'){drop=false;await response.text();throw new Error('lost response');}return response;};
    const c=new AuthorityClient({endpoint:s.base+'api/authority.php',worldId:p.world,fetchImpl});await c.join();
    await sleep(65);c.advance(.05,{x:1,z:0});await c.pump();assert.equal(c.state,'recovering');assert.equal(c.pending.length,1);
    const before=await checkpoint(s);c.retryAt=0;await c.pump();assert.equal(c.pending.length,0);assert.equal(await checkpoint(s),before);assert.equal(c.replica.state.players[c.playerId].seq,1);
    const requests=c.metrics.requests;c.dispose();await c.pump();assert.equal(c.metrics.requests,requests);
  } finally {await s.close();}
});

test('anonymous/malformed requests, lock backpressure, corrupt checkpoints and orphan writes fail closed',async()=>{
  const s=await authorityServer();try {
    const p=await participant(s,'durability'),path=s.store+'/'+p.world+'.json';
    const before=await checkpoint(s);
    const anonymous=authorityHttpClient(s.base);assert.equal((await anonymous.request('api/authority.php',envelope(p.world,'join'))).status,401);assert.equal(await checkpoint(s),before);
    for(const inputs of [[{seq:0,kind:'move',x:0,z:0}],[{seq:1.5,kind:'move',x:0,z:0}],[{seq:1,kind:'move',x:null,z:0}],{seq:1,kind:'move',x:0,z:0}]) {
      assert.equal((await p.request('input',{inputs})).status,422);assert.equal(await checkpoint(s),before);
    }
    const {spawn}=await import('node:child_process');
    const holder=spawn('php',['-r',"$f=fopen($argv[1],'c+');flock($f,LOCK_EX);echo 'locked';fflush(STDOUT);stream_get_contents(STDIN);",path+'.lock'],{stdio:['pipe','pipe','pipe']});
    await new Promise((resolve,reject)=>{holder.stdout.once('data',resolve);holder.once('error',reject);});
    try {const busy=await p.request('sync');assert.equal(busy.status,503);assert.equal(busy.body.error,'world-busy');assert.equal(await checkpoint(s),before);}finally{holder.stdin.end();await new Promise(resolve=>holder.once('exit',resolve));}
    await writeFile(path+'.pending','incomplete orphan');
    const poll=await p.request('sync');assert.equal(poll.status,200);assert.equal(poll.body.metrics.checkpointBytes,0);assert.equal(await checkpoint(s),before);
    await writeFile(path,'{corrupt checkpoint');const corrupt=await p.request('sync');assert.equal(corrupt.status,503);assert.equal(await checkpoint(s),'{corrupt checkpoint');
    await writeFile(path,before);const restored=await p.request('sync');assert.equal(restored.status,200);assert.equal(restored.body.selfSeq,0);
  }finally{await s.close();}
});

test('candidate batches are atomic, idle credit is capped, and world capacity is bounded',async()=>{
  const source=`require 'api/authority/WorldAuthority.php';$w=WorldAuthority::create('bounded');WorldAuthority::join($w,'p','u','Pilot','s',0);
  $before=$w;try{WorldAuthority::inputs($w,'p',[['seq'=>1,'kind'=>'move','x'=>1,'z'=>0],['seq'=>2,'kind'=>'damage']],1000);throw new Exception('accepted invalid batch');}catch(AuthorityFailure $e){}if($w!==$before)throw new Exception('partial candidate mutation');
  $batch=[];for($i=1;$i<=4;$i++)$batch[]=['seq'=>$i,'kind'=>'move','x'=>1,'z'=>0];WorldAuthority::inputs($w,'p',$batch,1000000);
  $before=$w;try{WorldAuthority::inputs($w,'p',[['seq'=>5,'kind'=>'move','x'=>1,'z'=>0]],1000000);throw new Exception('banked idle time');}catch(AuthorityFailure $e){if($e->status!==429)throw $e;}if($w!==$before)throw new Exception('failed time budget mutated state');
  for($i=1;$i<16;$i++)WorldAuthority::join($w,'p'.$i,'u'.$i,'Pilot','s'.$i,0);$before=$w;try{WorldAuthority::join($w,'overflow','u','Pilot','s',0);throw new Exception('capacity exceeded');}catch(AuthorityFailure $e){if($e->status!==429)throw $e;}if($w!==$before)throw new Exception('overflow mutated state');echo 'PASS';`;
  assert.equal((await run('php',['-r',source])).stdout,'PASS');
});

test('ZGE-27: the server owns sprint speed and rejects sprint exploits', async () => {
  const script = `require 'api/authority/WorldAuthority.php';$l=WorldAuthority::layout();
  $p=['x'=>0,'z'=>0,'vx'=>0,'vz'=>0];$peak=0;for($i=0;$i<120;$i++){$p=WorldAuthority::integrate($p,0,1,null,true);$p['x']=0;$p['z']=0;$peak=max($peak,hypot($p['vx'],$p['vz']));}
  $q=['x'=>0,'z'=>0,'vx'=>0,'vz'=>0];$huge=0;for($i=0;$i<120;$i++){$q=WorldAuthority::integrate($q,0,500,null,true);$q['x']=0;$q['z']=0;$huge=max($huge,hypot($q['vx'],$q['vz']));}
  $w=WorldAuthority::create('zge27-sprint');WorldAuthority::join($w,'p','u','Officer',str_repeat('a',64),1000);
  $codes=[];foreach([['seq'=>1,'kind'=>'move','x'=>0,'z'=>1,'sprint'=>'yes'],['seq'=>1,'kind'=>'move','x'=>0,'z'=>5,'sprint'=>true]] as $bad){$before=$w;try{WorldAuthority::inputs($w,'p',[$bad],1100);$codes[]='accepted';}catch(AuthorityFailure $e){$codes[]=$e->getMessage();}if($w!==$before)$codes[]='mutated';}
  echo json_encode(['peak'=>$peak,'huge'=>$huge,'sprintSpeed'=>$l['sprintSpeed'],'speed'=>$l['speed'],'codes'=>$codes]);`;
  const { stdout } = await run('php', ['-r', script]);
  const r = JSON.parse(stdout);
  assert.ok(Math.abs(r.peak - r.sprintSpeed) < 1e-9, `sprint peak ${r.peak}`);
  assert.ok(r.huge <= r.sprintSpeed + 1e-9, `an oversized direction reached ${r.huge}`);
  assert.ok(Math.abs(r.sprintSpeed / r.speed - 1.55) < 1e-9, 'server sprint ratio matches OFFICER_SPRINT_RATIO');
  assert.equal(r.codes.length, 2, JSON.stringify(r.codes));
  assert.match(r.codes[0], /invalid-sprint/);
  assert.match(r.codes[1], /invalid/);
});
