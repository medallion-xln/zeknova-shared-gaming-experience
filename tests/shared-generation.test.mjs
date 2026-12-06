import assert from 'node:assert/strict';
import { authorityServer, authorityHttpClient } from './helpers/authority-server.mjs';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtemp, rm, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const directory = await mkdtemp(join(tmpdir(),'zeknova-generation-'));
let server = await authorityServer({directory});
const a = authorityHttpClient(server.base), b = authorityHttpClient(server.base);
try {
  const ua = await a.enroll('Alpha','GENERATION'), ub = await b.enroll('Bravo','GENERATION');
  const read = client => client.request('api/save.php',undefined,{method:'GET'});
  const {generation} = (await read(a)).body;
  const snapshot = (user,id,score) => ({expectedGeneration:generation, version:4,user,
    zge:{schema:'zge.save-extension.v1',player:{xp:score+1}},buildings:[{id,type:'power',x:4,z:0,health:1000}],civilizationScore:score,
    resources:{minerals:713},missionStats:{claimedBossRewards:['old-reward']},persistence:{operationId:id},worldProgress:{minedRockIds:['rock-1']}});
  const old = snapshot(ub,'bravo-grid',400);
  const save = (client,body) => client.request('api/save.php',body);
  assert.equal((await save(a,snapshot(ua,'alpha-grid',150))).status,200);
  assert.equal((await save(b,old)).status,200);
  // Recreate the exact on-disk state after the journal rename and before
  // publication. Restart the PHP workers and recover through a normal GET.
  const port = Number(new URL(server.base).port);
  await server.close();
  const hash = key => createHash('sha256').update(key).digest('hex');
  const teamPath = join(directory,'data','team-'+hash('GENERATION')+'.json');
  const privatePath = join(directory,'data','save-'+hash('GENERATION:'+ub.id)+'.json');
  const personal = JSON.parse(await readFile(privatePath));
  const shared = JSON.parse(await readFile(teamPath));
  personal.persistence.operationId = 'recovered';
  personal.persistence.revision++;
  shared.revision++;
  await writeFile(teamPath+'.pending',JSON.stringify({personal,shared}));
  server = await authorityServer({directory,port});
  assert.equal((await read(b)).body.save.persistence.operationId,'recovered');
  assert.equal(JSON.parse(await readFile(teamPath)).revision,shared.revision);
  await assert.rejects(readFile(teamPath+'.pending'),{code:'ENOENT'});
  const room = {clientId:'bravo',teamCode:'GENERATION',expectedGeneration:generation,world:{buildings:old.buildings,
    collectedPowerUpIds:['old-pickup'],bossEncounter:{encounterId:'old-fight',bossId:'stormback',missionId:'tower-one',health:12,maxHealth:100},
    bossDefeats:{grid:{rewardId:'old-reward',grade:'C'}}}};
  const previousRoom=await b.request('api/multiplayer.php',room);
  assert.equal(previousRoom.status,200);
  assert.equal(previousRoom.body.world.bossEncounter.encounterId,'old-fight');
  assert.equal(previousRoom.body.world.bossDefeats.grid.rewardId,'old-reward');
  assert.deepEqual(previousRoom.body.world.collectedPowerUpIds,['old-pickup']);
  assert.equal((await b.request('api/progression.php',{expectedGeneration:generation,personalObjectives:['first-gather'],teamCompleted:5,deployed:true})).status,200);
  const reset = {expectedGeneration:generation,operationId:'reset-once'};
  const [result,racingSave] = await Promise.all([a.request('api/reset.php',reset), save(b,{...old,persistence:{operationId:'race'}})]);
  assert.equal(result.status,200);
  assert.ok([200,412].includes(racingSave.status));
  await server.close();
  server = await authorityServer({directory,port});
  assert.deepEqual((await a.request('api/reset.php',reset)).body,result.body);
  const receipts = {};
  for(const [path,body] of Object.entries({'ai-advisor.php':{expectedGeneration:generation,question:'World status?'},'save.php':old,'multiplayer.php':room,'reset.php':{...reset,operationId:'different'},'progression.php':{expectedGeneration:generation,teamCompleted:12}})){
    const stale=await b.request('api/'+path,body);
    assert.equal(stale.status,412,path);
    const legacy={...body};delete legacy.expectedGeneration;
    assert.equal((await b.request('api/'+path,legacy)).status,428,path);
    receipts[path]={stale:stale.status,legacy:428};
  }
  // Simulate an advisor that started in the old world and finished after reset.
  // Exercise only the existing room append helper, without contacting a provider.
  const lateReply=execFileSync('php',['-r',`
    require 'api/bootstrap.php';
    zeknova_team_chat_post('GENERATION','qa','Observer','old advisor reply',$argv[1]);
    echo 'accepted';
  `, generation],{env:{...process.env,ZEKNOVA_ENV:'local',ZEKNOVA_DATA_DIR:join(directory,'data')}}).toString();
  assert.match(JSON.parse(lateReply).error,/generation closed/i);
  for (const client of [a,b]){
    const current=await read(client);
    assert.equal(current.body.generation,result.body.generation);assert.deepEqual(current.body.save.buildings,[]);
    assert.equal(current.body.save.zge.player.xp,client===a?151:401);
    assert.equal(current.body.save.player,undefined);
    assert.equal(current.body.save.resources,undefined);
    assert.equal(current.body.save.civilizationScore,0);
    assert.equal(current.body.save.missionStats.claimedBossRewards,undefined);
    const profile=(await client.request('api/progression.php',undefined,{method:'GET'})).body;
    assert.equal(profile.rank,'ensign');assert.equal(profile.teamCompleted,0);
    if(client===b){assert.deepEqual(profile.personalObjectives,['first-gather']);assert.equal(profile.deployed,true);}
    const response=await client.request('api/multiplayer.php',{...room,expectedGeneration:current.body.generation,world:{}});
    assert.equal(response.status,200);assert.deepEqual(response.body.world.buildings,[]);
    assert.equal(response.body.world.bossEncounter,null);
    assert.deepEqual(Object.keys(response.body.world.bossDefeats),[]);
    assert.deepEqual(response.body.world.collectedPowerUpIds,[]);
  }
  const scores=(await b.request('api/leaderboard.php',undefined,{method:'GET'})).body.leaderboard;
  assert.deepEqual(scores.map(row=>[row.archived,row.score]),[[true,400],[false,0]]);
  const firstArchive = join(directory,'data','archive-'+result.body.generation+'.json');
  const originalArchive = await readFile(firstArchive);
  const second = await b.request('api/reset.php',{expectedGeneration:result.body.generation,operationId:'second-reset'});
  assert.equal(second.status,200);
  assert.deepEqual((await a.request('api/reset.php',reset)).body,result.body);
  assert.equal((await read(b)).body.generation,second.body.generation);
  assert.deepEqual(await readFile(firstArchive),originalArchive);
  console.log(JSON.stringify({status:'PASS',generation,next:result.body.generation,expiredWorldFieldsCleared:['buildings','score','resources','pickups','bossEncounter','bossDefeats','rewardClaims'],lateAdvisorAppendRejected:true,earlierReceiptAfterSecondReset:true,archiveBytesPreserved:true,journalRecovery:true,personalXpAndObjectives:true,racingSave:racingSave.status,receipts,scores},null,2));
} finally {await server.close();await rm(directory,{recursive:true,force:true});}
