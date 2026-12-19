import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, writeFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { execFile } from 'node:child_process';
import { localClient, localProjectServer } from './helpers/local-project-server.mjs';

const execute=promisify(execFile);
const sweep=async server=>JSON.parse((await execute('php',['scripts/forest-tick.php'],{
  env:{...process.env,ZEKNOVA_ENV:'local',ZEKNOVA_DATA_DIR:server.data},
})).stdout);
const pathFor=(server,team)=>join(server.data,'forest-'+createHash('sha256').update(team).digest('hex')+'.json');

async function officer(server,name,team='GREEN-01'){
  const client=localClient(server.base);
  const {body:{user}}=await client('api/session.php',{body:{
    displayName:name,email:name+'@example.invalid',teamName:'Rangers',teamCode:team,
  }});
  const identity={officerId:String(user.id),campaignTeam:team,campaignId:'initial'};
  const visit=(changes={})=>client('api/forest.php',{body:{...identity,...changes}});
  return {user,client,visit};
}
async function backdate(path,seconds){
  const record=JSON.parse(await readFile(path));
  record.state.epoch=Math.floor(Date.now()/1000)-seconds;
  await writeFile(path,JSON.stringify(record));
}

test('24 hours with no players, duplicate workers, officer-specific return reports and intact saves',async t=>{
  const server=await localProjectServer();
  t.after(server.close);
  const a=await officer(server,'June'),b=await officer(server,'Bea');
  const snapshot={version:4,user:a.user,player:{xp:733},resources:{minerals:185},
    missionStats:{bossDefeats:{grid:{grade:'A'}}},buildings:[
      {id:'well',type:'water',x:-72,z:26},{id:'link',type:'communications',x:0,z:22},
      {id:'house',type:'habitat',x:-67,z:6},{id:'lab',type:'research',x:-72,z:31,health:0},
    ],worldProgress:{minedRockIds:['iron']},persistence:{operationId:'build',baseRevision:0}};
  assert.equal((await a.client('api/save.php',{body:snapshot})).status,200);
  const saved=(await a.client('api/save.php')).body;
  const first=(await a.visit()).body;
  assert.equal(first.forest.tick,0);
  assert.match(first.forest.goal,/timber/);
  assert.equal(first.previous,null);
  assert.deepEqual(first.forest.support,{irrigation:true,housing:true,trade:false,nursery:false});
  assert.deepEqual((await b.visit()).body.forest,first.forest);
  const path=pathFor(server,'GREEN-01');
  await backdate(path,86400);
  // Nobody contacts the game. Race independent scheduler processes on disk.
  const results=await Promise.all([sweep(server),sweep(server),sweep(server)]);
  assert.equal(results.reduce((n,r)=>n+r.ticks,0),288);
  const {state}=JSON.parse(await readFile(path));
  assert.equal(state.tick,288);
  assert.equal(state.territory,6);
  assert.ok(state.population>8&&state.deliveries>0&&state.events.length>4);
  assert.equal((await sweep(server)).ticks,0);
  const one=(await a.visit()).body;
  assert.equal(one.forest.goal,'Welcome new settlers');
  assert.equal(one.previous.tick,0);
  const repeat=(await a.visit()).body;
  assert.equal(repeat.previous.tick,288);
  const two=(await b.visit()).body;
  assert.equal(two.previous.tick,0);
  assert.deepEqual(one.forest,two.forest);
  assert.deepEqual(one.regions,two.regions);
  for(const id of Object.keys(first.regions)){
    assert.equal(two.previous.regions[id].tick,0);
    assert.equal(repeat.previous.regions[id].tick,288);
  }
  assert.deepEqual((await a.client('api/save.php')).body,saved);
  assert.equal((await a.client('api/save.php',{body:snapshot})).body.duplicate,true);
});

test('only the current authenticated team generation can request a report',async t=>{
  const server=await localProjectServer();
  t.after(server.close);
  assert.equal((await localClient(server.base)('api/forest.php')).status,401);
  const a=await officer(server,'Ravi'),b=await officer(server,'Nina','BLUE-02');
  assert.equal((await a.visit({campaignTeam:'BLUE-02'})).status,403);
  assert.equal((await a.visit({officerId:'other'})).status,403);
  assert.equal((await a.visit({tick:3000})).status,422);
  assert.equal((await a.visit({now:9999999999})).status,422);
  assert.equal((await a.visit({population:800})).status,422);
  assert.equal((await a.visit()).status,200);
  await backdate(pathFor(server,'GREEN-01'),3600);
  assert.equal((await a.visit()).body.forest.tick,12);
  assert.equal((await b.visit()).body.forest.tick,0);
  const {body:{gameId}}=await a.client('api/reset.php',{body:{}});
  assert.ok(gameId);
  assert.equal((await a.visit()).status,409);
  await sweep(server);
  const fresh=(await a.visit({campaignId:gameId})).body;
  assert.equal(fresh.forest.campaignId,gameId);
  assert.equal(fresh.forest.tick,0);
  assert.equal(fresh.previous,null);
  assert.equal(fresh.forest.events.length,1);
  assert.equal(fresh.diplomacy.events.length,0);
  assert.ok(Object.values(fresh.diplomacy.agents).every(agent=>agent.last===null));
  for(const city of Object.values(fresh.regions)){
    assert.equal(city.tick,0);
    assert.equal(city.territory,1);
    assert.equal(city.events.length,1);
  }
});

test('a corrupt checkpoint is preserved and other teams still advance',async t=>{
  const server=await localProjectServer();
  t.after(server.close);
  const a=await officer(server,'Ravi'),b=await officer(server,'Nina','BLUE-02');
  await a.visit();await b.visit();
  const path=pathFor(server,'GREEN-01');
  await writeFile(path,'{"state":');
  await backdate(pathFor(server,'BLUE-02'),900);
  await assert.rejects(sweep(server),error=>JSON.parse(error.stdout).failures===1);
  assert.equal((await a.visit()).status,503);
  assert.equal(await readFile(path,'utf8'),'{"state":');
  assert.equal(JSON.parse(await readFile(pathFor(server,'BLUE-02'))).state.tick,3);
  assert.equal((await readdir(server.data)).some(x=>x.endsWith('.tmp')),false);
});

test('restarts replay exactly, clock regression cannot undo a tick, long outages drain in bounded batches',async()=>{
  const {stdout}=await execute('php',['-r',`
    require 'api/forest/Simulation.php';
    $failures=[];
    foreach ([false,true] as $supported) for($seed=0;$seed<6;$seed++){
      $support=array_fill_keys(array_keys(ForestSimulation::support([])),$supported);
      $a=$b=ForestSimulation::create('test', 0, $seed, $support);
      for ($i=1;$i<=288;$i++) ForestSimulation::advance($a, $i*300);
      ForestSimulation::advance($b,86400);
      if ($a!==$b || ForestSimulation::advance($a,300)!==0) $failures[]='replay';
      if (ForestSimulation::advance($b,86400*90)!==8640) $failures[]='limit';
      while(ForestSimulation::advance($b,86400*90)){}
      if ($b['tick']!==90*288 || count($b['events'])>64 || $b['territory']>6 ||
        $b['population']>34 || $b['food']<0 || $b['water']<0 || $b['canopy']<20) $failures[]='bounds';
    }
    echo json_encode($failures);`]);
  assert.deepEqual(JSON.parse(stdout),[]);
});

test('existing Forest runs migrate once and preserve their settlement, clock and visit history',async t=>{
  const server=await localProjectServer();
  t.after(server.close);
  const a=await officer(server,'Kai'),path=pathFor(server,'GREEN-01');
  await a.visit();
  await backdate(path,12*3600);
  await a.visit();
  const {state,visits}=JSON.parse(await readFile(path));
  for(const v of Object.values(visits))delete v.regions;
  await writeFile(path,JSON.stringify({state,visits}));
  await sweep(server);
  const migrated=JSON.parse(await readFile(path));
  assert.deepEqual(migrated.state,state);
  assert.deepEqual(migrated.visits,visits);
  assert.equal(migrated.planetVersion,5);
  assert.deepEqual(Object.keys(migrated.regions),['desert','highlands','arctic','wetlands']);
  for(const city of Object.values(migrated.regions)){
    assert.equal(city.tick,144);
    assert.equal(city.founded,144);
    assert.equal(city.events.length,1);
  }
  await sweep(server);
  assert.deepEqual(JSON.parse(await readFile(path)),migrated);
  await backdate(path,36*3600);
  await sweep(server);
  const after=(await a.visit()).body;
  assert.equal(after.previous.tick,144);
  for(const city of Object.values(after.regions)){
    assert.equal(city.tick,432);
    assert.ok(city.territory>1);
  }
});

test('biome projects use standing physical locations and isolated regional support',async t=>{
  const server=await localProjectServer();
  t.after(server.close);
  const a=await officer(server,'Theo');
  const buildings=[['power',-36],['communications',0],['research',36],['boat',72],['habitat',36]]
    .map(([type,x],i)=>({id:'site-'+i,type,x,z:-38,biome:'forest',health:i===4?0:1000}));
  assert.equal((await a.client('api/save.php',{body:{version:4,user:a.user,buildings}})).status,200);
  const {forest,regions}= (await a.visit()).body;
  for(const [id,key] of Object.entries({desert:'mirrors',highlands:'repeaters',arctic:'library',wetlands:'ferries'})){
    const flags=regions[id].support;
    assert.deepEqual(Object.keys(flags).filter(k=>flags[k]),[key]);
  }
  assert.ok(Object.values(forest.support).every(v=>!v));
  assert.equal((await a.visit({regions:{desert:{water:100}}})).status,422);
});

test('four distinct economies exchange resources, survive 90 days and replay identically',async()=>{
  const {stdout}=await execute('php',['-r',`
    require 'api/forest/Store.php';
    function run($seed,$split,$supported) {
      $s=ForestSimulation::create('id',0,$seed,ForestSimulation::support([]));
      $links=Civilizations::support([]);
      if($supported)foreach($links as $id=>$values)$links[$id]=array_fill_keys(array_keys($values),true);
      $r=Civilizations::found($s,$links);
      $step=static function($s,$trade)use(&$r){Civilizations::step($r,$s,$trade);};
      if($split)for($i=1;$i<288;$i++){
        ForestSimulation::advance($s,$i*300,$step);
        if($i%73===0)$r=json_decode(json_encode($r),true);
      }
      ForestSimulation::advance($s,86400,$step);
      $first=$r;
      while(ForestSimulation::advance($s,90*86400,$step)){}
      Civilizations::validate($r,$s['tick']);
      return [$first,$r];
    }
    $normal=run(7,false,false);
    $supported=run(7,false,true);
    echo json_encode([$normal,$normal===run(7,true,false),$supported[0]]);
  `]);
  const [[first,later],same,supported]=JSON.parse(stdout);
  assert.ok(same);
  for(const [id,key] of Object.entries({desert:'shipments',highlands:'forecasts',arctic:'surveys',wetlands:'exports'})){
    assert.ok(first[id][key]>0);
    assert.ok(later[id][key]>first[id][key]);
    assert.equal(later[id].tick,90*288);
    assert.equal(later[id].events.length,64);
    assert.ok(later[id].territory<=6);
  }
  assert.ok(first.highlands.events.some(e=>e.text.includes('Sunvault glass')));
  assert.ok(first.wetlands.events.some(e=>e.text.includes('Mossreach')));
  assert.ok(supported.arctic.records>first.arctic.records);
  assert.ok(supported.wetlands.exports>first.wetlands.exports);
  assert.ok(supported.desert.ore>first.desert.ore);
});

test('severe weather changes production, repairs, heating and nursery expansion',async()=>{
  const {stdout}=await execute('php',['-r',`
    require 'api/forest/Store.php';
    $results=[];
    foreach(['desert'=>'Dust storm','highlands'=>'Thunderstorm','arctic'=>'Whiteout','wetlands'=>'Downpour'] as $id=>$weather){
      for($seed=1;$seed<=100;$seed++){
        $s=['tick'=>0,'seed'=>$seed];
        $r=Civilizations::found($s,Civilizations::support([]));
        $r['wetlands']['fish']=50;
        $r['wetlands']['flood']=66;
        $r['wetlands']['purity']=80;
        $aid=$r;
        $aid['highlands']['support']['bracing']=true;
        $aid['arctic']['warning']=12;
        $aid['wetlands']['charts']=24;
        $s['tick']=60;
        Civilizations::step($r,$s,false);
        if($r[$id]['weather']!==$weather)continue;
        Civilizations::step($aid,$s,false);
        $results[$id]=[$r[$id],$aid[$id],Civilizations::goal($id,$r[$id])];
        break;
      }
    }
    echo json_encode($results);
  `]);
  const {desert,highlands,arctic,wetlands}=JSON.parse(stdout);
  assert.equal(desert[0].glass,4);
  assert.match(desert[2],/sealed/);
  assert.equal(highlands[1].integrity-highlands[0].integrity,4);
  assert.equal(arctic[0].records,0);
  assert.ok(arctic[1].heat>arctic[0].heat);
  assert.equal(wetlands[0].territory,1);
  assert.equal(wetlands[1].territory,2);
  assert.match(wetlands[2],/next check/);
});

test('partial or skewed planetary checkpoints are preserved for recovery',async t=>{
  const server=await localProjectServer();
  t.after(server.close);
  const a=await officer(server,'Rosa'),path=pathFor(server,'GREEN-01');
  await a.visit();
  const old=JSON.parse(await readFile(path));
  for(const change of [record=>record.regions.arctic.tick++,record=>delete record.regions.wetlands]){
    const damaged=structuredClone(old);
    change(damaged);
    await writeFile(path,JSON.stringify(damaged));
    assert.equal((await a.visit()).status,503);
    assert.deepEqual(JSON.parse(await readFile(path)),damaged);
  }
});

test('phase 1 worlds enroll once, keep learning across disconnects, and reject damaged council data',async t=>{
  const server=await localProjectServer();
  t.after(server.close);
  const a=await officer(server,'Suri'),b=await officer(server,'Jade'),path=pathFor(server,'GREEN-01');
  await a.visit();
  await backdate(path,7200);
  await sweep(server);
  const legacy=JSON.parse(await readFile(path));
  delete legacy.ford;
  legacy.planetVersion=2;
  delete legacy.strategy;
  delete legacy.diplomacy;
  await writeFile(path,JSON.stringify(legacy));
  await sweep(server);
  const upgraded=JSON.parse(await readFile(path));
  assert.deepEqual(upgraded.state,legacy.state);
  assert.deepEqual(upgraded.regions,legacy.regions);
  assert.deepEqual(upgraded.visits,legacy.visits);
  assert.equal(upgraded.diplomacy.started,24);
  assert.equal(upgraded.diplomacy.events.length,0);
  await backdate(path,26*3600);
  const results=await Promise.all([sweep(server),sweep(server)]);
  assert.equal(results.reduce((n,r)=>n+r.ticks,0),288);
  const saved=JSON.parse(await readFile(path));
  assert.equal(saved.diplomacy.tick,312);
  for(const agent of Object.values(saved.diplomacy.agents))assert.ok(agent.last);
  assert.deepEqual((await a.visit()).body.diplomacy,saved.diplomacy);
  assert.deepEqual((await b.visit()).body.diplomacy,saved.diplomacy);
  assert.equal((await a.visit({diplomacy:{}})).status,422);
  for(const damage of [w=>delete w.diplomacy, w=>w.diplomacy.tick--,
    w=>w.diplomacy.agents.forest.strain.desert.value=999,
    w=>w.diplomacy.passes['Amber Ford'].owner='arctic',w=>delete w.diplomacy.bonds['forest/highlands']]){
    const broken=structuredClone(saved);
    damage(broken);
    await writeFile(path,JSON.stringify(broken));
    assert.equal((await a.visit()).status,503);
    assert.deepEqual(JSON.parse(await readFile(path)),broken);
  }
});

test('learned values change the next offer and a refused offer preserves stocks',async()=>{
  const {stdout}=await execute('php',['-r',`
    require 'api/forest/Store.php';
    function trial($preference,$stock) {
      $s=ForestSimulation::create('trial',0,5,ForestSimulation::support([]));
      $s['tick']=120;
      $s['weather']='Clear';
      $s['food']=50;
      $s['water']=60;
      $r=Civilizations::found($s,Civilizations::support([]));
      $r['highlands']['charge']=12;
      $r['wetlands']['fish']=$stock;
      $r['wetlands']['weather']='Clear';
      $w=Diplomacy::create(0);
      foreach($w['agents']['forest']['calm'] as $peer=>&$sample){
        $sample=['trials'=>2,'wins'=>1,'value'=>$peer===$preference?80:20];
      }
      unset($sample);
      Diplomacy::step($w,$s,$r);
      return [$w['agents']['forest'],$s['food'],$r['wetlands']['fish'],$s['water']];
    }
    echo json_encode([trial('wetlands',35),trial('wetlands',34),trial('desert',34)]);
  `]);
  const [[deal,food,fish,water],[declined,held,protectedFish],[other]]=JSON.parse(stdout);
  assert.equal(deal.last.partner,'wetlands');
  assert.equal(other.last.partner,'desert');
  assert.equal(deal.last.reward>0,true);
  assert.equal(food,49); // Reedhaven favors food and waives the scarcity premium.
  assert.equal(fish,34);
  assert.equal(water,64);
  assert.equal(declined.last.reward,0);
  assert.equal(held,50);
  assert.equal(protectedFish,34);
  assert.ok(declined.calm.wetlands.value<deal.calm.wetlands.value);
});

test('90 days of councils replay across restarts, including treaties, rival claims and learning',async()=>{
  const {stdout}=await execute('php',['-r',`
    require 'api/forest/Store.php';
    function simulate($restart) {
      $s=ForestSimulation::create('id',0,3,ForestSimulation::support([]));
      $r=Civilizations::found($s,Civilizations::support([]));
      $w=Diplomacy::create(0);
      $seen=[];
      $step=static function(&$forest,$sent)use(&$r,&$w,&$seen){
        Civilizations::step($r,$forest,$sent);
        Diplomacy::step($w,$forest,$r);
        if($forest['tick']%12!==0)return;
        foreach($w['events'] as $event)$seen[$event['kind']]=true;
        foreach($w['passes'] as $name=>$pass)if($pass['owner'])$seen[$name][$pass['owner']]=true;
      };
      for($day=($restart?1:30);$day<=90;$day+=($restart?1:30)){
        ForestSimulation::advance($s,$day*86400,$step);
        Diplomacy::validate($w,$s['tick']);
        if($restart)[$s,$r,$w]=json_decode(json_encode([$s,$r,$w]),true);
      }
      return [$s,$r,$w,$seen];
    }
    $a=simulate(false);
    echo json_encode([$a===simulate(true),$a[2],$a[3]]);
  `]);
  const [same,w,seen]=JSON.parse(stdout);
  assert.ok(same);
  assert.equal(w.tick,90*288);
  assert.equal(w.events.length,96);
  const meetings=w.events.filter(e=>['trade','counter','refusal'].includes(e.kind))
    .map(e=>[e.tick,...e.parties.slice().sort()].join('/'));
  assert.equal(new Set(meetings).size,meetings.length);
  for(const kind of ['trade','counter','refusal','alliance','split','border'])assert.ok(seen[kind],kind);
  for(const [name,pass] of Object.entries(w.passes))assert.deepEqual(Object.keys(seen[name]).sort(),pass.neighbors.slice().sort());
  for(const [id,agent] of Object.entries(w.agents)){
    assert.equal(Object.keys(agent.calm).length,4);
    assert.ok(Object.values(agent.calm).every(sample=>sample.trials>0));
    assert.ok(Object.values(agent.strain).some(sample=>sample.wins>0));
    assert.ok(Object.entries(w.bonds).filter(([pair,b])=>b.allied&&pair.split('/').includes(id)).length<=2);
  }
});

test('a pact protects a crossing, shares production and expires after eight hours without trade',async()=>{
  const {stdout}=await execute('php',['-r',`
    require 'api/forest/Store.php';
    $s=ForestSimulation::create('id',0,9,ForestSimulation::support([]));
    $r=Civilizations::found($s,Civilizations::support([]));
    $w=Diplomacy::create(0);
    $s['food']=40;
    $s['water']=$r['desert']['water']=20;
    $r['highlands']['charge']=12;
    $w['bonds']['desert/forest']=['trust'=>77,'allied'=>true,'lastDeal'=>24,'deals'=>3];
    $w['passes']['Amber Ford']['owner']='forest';
    $w['passes']['Amber Ford']['held']=1;
    $before=[];
    for($hour=3;$hour<=11;$hour++){
      $s['tick']=12*$hour;
      Diplomacy::step($w,$s,$r);
      if($hour===3)$before=[$s['water'],$r['desert']['water'],$w['passes']['Amber Ford']['held']];
    }
    echo json_encode([$before,$s['water'],$r['desert']['water'],$w['bonds']['desert/forest'],$w['events']]);
  `]);
  const [before,owner,neighbor,bond,events]=JSON.parse(stdout);
  assert.deepEqual(before,[23,23,1]);
  assert.equal(bond.allied,false);
  assert.equal(owner-neighbor,3);
  assert.equal(events.at(-1).kind,'split');
});

test('reliable suppliers earn repeat orders from an untrained settlement',async()=>{
  const {stdout}=await execute('php',['-r',`
    require 'api/forest/Store.php';
    function learn($supplier){
      $s=ForestSimulation::create('id',0,23,ForestSimulation::support([]));
      $r=Civilizations::found($s,Civilizations::support([]));
      $w=Diplomacy::create(0);
      // Sample the meetings where Mossreach opens so a supplier cannot
      // initiate the same deal first and remove itself from the choices.
      for($meeting=1;$meeting<=72;$meeting++){
        $s['tick']=$meeting*5*12;
        $s['weather']='Clear';
        $s['food']=90;
        $s['water']=60;
        $r['desert']['glass']=$supplier==='desert'?35:12;
        $r['highlands']['charge']=12;
        $r['arctic']['cores']=4;
        $r['wetlands']['fish']=$supplier==='wetlands'?65:34;
        Diplomacy::step($w,$s,$r);
      }
      return $w['agents']['forest']['calm'];
    }
    echo json_encode([learn('desert'),learn('wetlands')]);
  `]);
  const markets=JSON.parse(stdout);
  for(const [i,supplier] of ['desert','wetlands'].entries()){
    const memory=markets[i];
    assert.ok(Object.values(memory).every(sample=>sample.trials>0));
    assert.ok(memory[supplier].trials>36);
    assert.equal(memory[supplier].wins,memory[supplier].trials);
  }
});

async function signal(player,clientId,x,relationEvents=[],buildings=[]){
  const response=await player.client('api/multiplayer.php',{body:{
    teamCode:player.user.teamCode,clientId,player:{x,z:0},world:{relationEvents,buildings},
  }});
  assert.equal(response.status,200);
  assert.equal(response.body.fieldSignals,undefined);
  assert.equal(response.body.world.fieldSignals,undefined);
  return response.body;
}

test('officers earn private, reversible standings in all five regions without replaying room events',async t=>{
  const server=await localProjectServer();
  t.after(server.close);
  const a=await officer(server,'Asha'),b=await officer(server,'Bran');
  await a.visit();
  const ally=(id)=>({id,trustDelta:3,tensionDelta:-4,reason:'clean water'});
  const rival=(id)=>({id,trustDelta:-2,tensionDelta:3,actor:a.user.id});
  for(const x of [-72,-36,0,36,72]){
    const events=[ally('a'+x),ally('z'+x)];
    await signal(a,'teamA',x,events);
    await signal(a,'teamA',x,events);
    await signal(b,'teamB',x,[rival('b'+x),rival('c'+x)]);
  }
  const path=pathFor(server,'GREEN-01');
  await sweep(server);
  const first=(await a.visit()).body.strategy,second=(await b.visit()).body.strategy;
  assert.deepEqual(first.plans,second.plans);
  for(const id of Object.keys(first.plans)){
    const friendly=first.contacts[id],hostile=second.contacts[id];
    assert.equal(friendly.standing,'ally');
    assert.equal(friendly.trust,74);
    assert.equal(friendly.count,2);
    assert.equal(friendly.prediction,'aid');
    assert.equal(friendly.forecast.length,3);
    assert.equal(hostile.standing,'rival');
    assert.equal(hostile.prediction,'conflict');
    assert.equal(hostile.forecast.length,0);
    assert.equal(first.plans[id].rivals,1);
    assert.equal(first.plans[id].allies,1);
  }
  assert.equal(first.officers,undefined);
  assert.ok(!JSON.stringify(first).includes(createHash('sha256').update(String(b.user.id)).digest('hex')));
  assert.equal((await a.visit({strategy:{trust:100}})).status,422);
  await backdate(path,3600);
  await sweep(server);
  const hour=(await a.visit()).body;
  for(const [id,m] of Object.entries(first.contacts)){
    assert.equal(m.forecast[0].weather,(id==='forest'?hour.forest:hour.regions[id]).weather);
  }
  await signal(b,'teamB',-72,[1,2,3,4].map(i=>ally('recover'+i)));
  const renewed=(await b.visit()).body.strategy.contacts;
  assert.equal(renewed.forest.standing,'ally');
  assert.equal(renewed.forest.prediction,'aid');
  assert.equal(renewed.desert.standing,'rival');
  const {body:{gameId}}=await a.client('api/reset.php',{body:{}});
  assert.equal((await a.visit()).status,409);
  const fresh=(await a.visit({campaignId:gameId})).body.strategy;
  assert.ok(Object.values(fresh.contacts).every(m=>m.count===0 && m.standing==='neutral'));
  assert.ok(Object.values(fresh.plans).every(p=>p.allies===0 && p.rivals===0));
});

test('shared projects credit the original room builder once, even if a teammate saves first',async t=>{
  const server=await localProjectServer();
  t.after(server.close);
  const a=await officer(server,'Mira'),b=await officer(server,'Bryn');
  await a.visit();
  const sites=[{id:'a1',type:'water',x:-72,placedBy:b.user.id},{id:'a2',type:'power',x:-72}];
  await signal(a,'builder',-72,[],sites);
  const snapshot={version:4,user:b.user,buildings:[...sites,{id:'ruin',type:'research',x:36,health:0}],
    persistence:{operationId:'project'}};
  for(let i=0;i<2;i++)assert.equal((await b.client('api/save.php',{body:snapshot})).status,200);
  await sweep(server);
  assert.equal((await b.visit()).body.strategy.contacts.forest.count,0);
  const {contacts}= (await a.visit()).body.strategy;
  assert.equal(contacts.forest.count,2);
  assert.equal(contacts.forest.trust,74);
  assert.equal(contacts.forest.prediction,'build');
  assert.equal(contacts.arctic.count,0);
});

test('phase 2 migration preserves diplomacy and a damaged strategy never erases officer history',async t=>{
  const server=await localProjectServer();
  t.after(server.close);
  const a=await officer(server,'Noa'),path=pathFor(server,'GREEN-01');
  await a.visit();
  await backdate(path,14400);
  await sweep(server);
  const old=JSON.parse(await readFile(path));
  delete old.strategy;
  delete old.ford;
  old.planetVersion=3;
  await writeFile(path,JSON.stringify(old));
  await sweep(server);
  const migrated=JSON.parse(await readFile(path));
  for(const key of ['state','regions','visits','diplomacy'])assert.deepEqual(migrated[key],old[key]);
  assert.equal(migrated.strategy.started,48);
  for(const damage of [s=>delete s.strategy,s=>s.strategy.tick--,s=>s.strategy.plans.arctic.target='invalid',
    s=>s.strategy.plans.desert.influence.forest=200]){
    const bad=structuredClone(migrated);
    damage(bad);
    await writeFile(path,JSON.stringify(bad));
    assert.equal((await a.visit()).status,503);
    assert.deepEqual(JSON.parse(await readFile(path)),bad);
  }
});

test('officer predictions change policy and 90 offline days replay with the same leaders and decisions',async()=>{
  const {stdout}=await execute('php',['-r',`
    require 'api/forest/Store.php';
    function play($action,$daily){
      $s=ForestSimulation::create('id',0,2,ForestSimulation::support([]));
      $r=Civilizations::found($s,Civilizations::support([]));
      $w=Diplomacy::create(0);
      $v=Strategy::create(0);
      foreach([1,2] as $seq){
        Strategy::observe($v,['key'=>hash('sha256','pilot'),'seq'=>$seq,'source'=>'field','biome'=>'forest','kind'=>$action]);
      }
      $step=static function(&$forest,$sent)use(&$r,&$w,&$v){
        Civilizations::step($r,$forest,$sent);
        Diplomacy::step($w,$forest,$r,$v);
        Strategy::step($v,$w,$forest,$r);
      };
      ForestSimulation::advance($s,86400,$step);
      $first=$v['plans']['forest'];
      if($action==='conflict')return $first;
      for($day=1;$day<90;){
        $day=min(90,$day+($daily?1:30));
        ForestSimulation::advance($s,$day*86400,$step);
        Strategy::validate($v,$s['tick']);
        if($daily)[$s,$r,$w,$v]=json_decode(json_encode([$s,$r,$w,$v]),true);
      }
      return [$first,$v,hash('sha256',json_encode([$s,$r,$w]))];
    }
    $aid=play('aid',true);
    echo json_encode([$aid===play('aid',false),$aid[0],play('conflict',false),$aid[1]]);
  `]);
  const [same,ally,rival,last]=JSON.parse(stdout);
  assert.ok(same);
  assert.equal(ally.outlook,'aid');
  assert.equal(rival.outlook,'conflict');
  assert.notEqual(ally.policy,rival.policy);
  assert.equal(last.tick,90*288);
  for(const [id,plan] of Object.entries(last.plans)){
    assert.notEqual(plan.target,id);
    assert.equal(plan.history.length,7);
    assert.ok(new Set(plan.history.map(r=>r.target)).size>1);
    assert.equal(plan.review,91*288);
    assert.ok(Object.values(plan.influence).every(v=>v>=0&&v<=100));
    assert.equal(last.plans[last.leaders[id]].influence[id],Math.max(...Object.values(last.plans).map(p=>p.influence[id])));
  }
});

test('routine logging has a smaller cost and automatic rewards do not count as player aid',async t=>{
  const server=await localProjectServer();
  t.after(server.close);
  const a=await officer(server,'Rui');
  const events=[1,2].map(i=>({id:'tree-'+i,tensionDelta:1,reason:'Officer harvested timber'}));
  events.push({id:'scout',tensionDelta:1,reason:'A sacred ZekNovan tree was felled'},
    {id:'bonus',tensionDelta:-25,reason:'Guardian defeated'},
    {id:'building',tensionDelta:-5,trustDelta:2,reason:'Sacred Grove completed'});
  await signal(a,'crew',-72,events);
  const m=(await a.visit()).body.strategy.contacts.forest;
  assert.equal(m.standing,'neutral');
  assert.equal(m.count,2);
  assert.equal(m.trust,46);
  assert.equal(m.prediction,'harvest');
});

test('automatic SCOUT harvesting preserves team tension without impersonating the officer',async()=>{
  const {attributeOfficerHarvest}=await import('../src/game/ForestWorld.js');
  const sent=[],harvest={reason:'A sacred ZekNovan tree was felled',tensionDelta:1};
  const room={queueRelationEvent:e=>sent.push(e)};
  const game={multiplayerRoom:room,harvestNearest(){room.queueRelationEvent(harvest);}};
  const original=game.harvestNearest,send=room.queueRelationEvent;
  const stop=attributeOfficerHarvest(game);
  game.harvestNearest();
  room.queueRelationEvent(harvest);
  assert.deepEqual(sent,[{...harvest,reason:'Officer harvested timber'},harvest]);
  stop();
  assert.equal(room.queueRelationEvent,send);
  assert.equal(game.harvestNearest,original);
});

test('a new incident cannot rewrite an earlier offline council while the server is catching up',async t=>{
  const server=await localProjectServer();
  t.after(server.close);
  const player=await officer(server,'Alba'),path=pathFor(server,'GREEN-01');
  await player.visit();
  await backdate(path,86400);
  await signal(player,'late',-72,[{id:'late-one',tensionDelta:4},{id:'late-two',tensionDelta:3}]);
  await sweep(server);
  const actual=JSON.parse(await readFile(path));
  const s=actual.strategy;
  assert.equal(s.plans.forest.rivals,1);
  assert.equal(Object.values(s.officers)[0].forest.recent[0].tick,288);
  const {stdout}=await execute('php',['-r',`
    require 'api/forest/Store.php';
    $f=ForestSimulation::create('initial',0,${actual.state.seed},ForestSimulation::support([]));
    $r=Civilizations::found($f,Civilizations::support([]));
    $w=Diplomacy::create(0);
    $v=Strategy::create(0);
    ForestSimulation::advance($f,86400,static function(&$city,$trade) use (&$r,&$w,&$v){
      Civilizations::step($r,$city,$trade);
      Diplomacy::step($w,$city,$r,$v);
      Strategy::step($v,$w,$city,$r);
    });
    echo json_encode([$v['plans']['forest']['policy'],$w]);
  `]);
  const [policy,world]=JSON.parse(stdout);
  assert.equal(s.plans.forest.policy,policy);
  assert.deepEqual(actual.diplomacy,world);
});

async function fordScenario(t){
  const server=await localProjectServer();
  t.after(server.close);
  const team='MOSS-TRIAL',path=pathFor(server,team);
  const a=await officer(server,'Syl',team),b=await officer(server,'Rae',team);
  await a.visit();
  await backdate(path,7200);
  await sweep(server);
  const {ford}= (await a.visit()).body;
  assert.ok(ford.active);
  const action=async(who,clientId,route,step,id=ford.active.id)=>{
    const [x,z]=ford.routes[route][step];
    const sync=await who.client('api/multiplayer.php',{body:{clientId,teamCode:team,player:{x,z},world:{}}});
    assert.equal(sync.status,200);
    const res=await who.visit({ford:{route,id,clientId,step}});
    assert.equal(res.status,200);
    return res.body;
  };
  return {server,a,b,ford,path,action};
}

test('Amber Ford saves opposing contributions exactly once, verifies location and replays the same vote for both officers',async t=>{
  const {server,a,b,ford,path,action}=await fordScenario(t);
  const {id,deadline}=ford.active;
  assert.equal(ford.active.players,undefined);
  const cmd={id,clientId:'pilot-a',route:'forest',step:0};
  assert.equal((await a.visit({ford:{...cmd,bonus:900}})).status,422);
  assert.equal((await a.visit({ford:cmd})).body.action,'sync');
  assert.equal((await action(a,'pilot-a','forest',1)).action,'order');
  assert.equal((await a.visit({ford:cmd})).body.action,'distance');
  assert.equal((await b.visit({ford:cmd})).body.action,'sync');
  assert.equal((await action(a,'pilot-a','forest',0)).action,'saved');
  assert.equal((await a.visit({ford:cmd})).body.action,'duplicate');
  assert.equal((await a.visit({ford:{...cmd,route:'share'}})).body.action,'committed');
  assert.equal((await b.visit()).body.ford.active.mine,null);
  assert.equal((await action(b,'pilot-b','desert',0)).action,'saved');
  assert.equal((await action(b,'pilot-b','desert',1)).action,'saved');
  await sweep(server);
  const resumed=await officer(server,'Syl','MOSS-TRIAL');
  assert.equal((await resumed.visit()).body.ford.active.mine.step,1);
  const [green,gold]=await Promise.all([action(resumed,'pilot-c','forest',1),action(b,'pilot-b','desert',2)]);
  assert.equal(green.action,'completed');
  assert.equal(gold.action,'completed');
  assert.equal((await action(b,'pilot-b','desert',2)).action,'duplicate');
  const pre=JSON.parse(await readFile(path));
  assert.deepEqual(pre.ford.active.totals,{forest:1,desert:1,share:0});
  assert.equal(pre.ford.cistern,Math.min(ford.cistern+25,100));
  assert.ok(pre.ford.works.pump && pre.ford.works.grove);
  await backdate(path,deadline*300);
  await Promise.all([sweep(server),sweep(server)]);
  const saved=JSON.parse(await readFile(path));
  assert.equal(saved.ford.active,null);
  assert.equal(saved.ford.history.length,1);
  const home=(await a.visit({ford:cmd})).body,away=(await b.visit()).body;
  assert.equal(home.action,'expired');
  assert.deepEqual(home.ford.last,away.ford.last);
  assert.equal(home.ford.last.owner,home.diplomacy.passes['Amber Ford'].owner);
  assert.equal(home.ford.personal.route,'forest');
  assert.equal(away.ford.personal.route,'desert');
  assert.equal(away.strategy.contacts.desert.trust,56);
  assert.equal(home.strategy.contacts.desert.trust,50);
  assert.equal(home.strategy.contacts.forest.trust,56);
});

test('unfinished Amber Ford work rolls forward once without double counting or reopening the vote',async t=>{
  const {server,a,b,ford,path,action}=await fordScenario(t);
  await action(a,'x','forest',0);
  const {id,deadline}=ford.active;
  const pass=(await b.visit({ford:{id,clientId:'y',route:'pass',step:0}})).body;
  assert.equal(pass.action,'passed');
  await backdate(path,deadline*300);
  await sweep(server);
  const resumed=(await a.visit()).body.ford;
  assert.equal(resumed.active.extension,true);
  assert.equal(resumed.active.deadline,deadline+36);
  assert.equal(resumed.active.mine.step,1);
  assert.equal(resumed.personal.partial,true);
  assert.equal((await action(a,'x','forest',1)).action,'expired');
  assert.equal((await action(b,'y','desert',0,deadline)).action,'expired');
  assert.equal((await action(a,'x','forest',1,deadline)).action,'completed');
  await backdate(path,(deadline+36)*300);
  await sweep(server);
  const resolved=(await a.visit()).body.ford;
  assert.equal(resolved.active,null);
  assert.equal(resolved.personal.totals.forest,1);
  assert.equal((await b.visit()).body.strategy.contacts.forest.count,0);
});

test('Amber Ford mediation evaluates each council and expires after three hours',async t=>{
  const {server,a,ford,path,action}=await fordScenario(t);
  for(const i of [0,1,2])await action(a,'mediator','share',i);
  const {deadline}=ford.active;
  await backdate(path,deadline*300);
  await sweep(server);
  const result=(await a.visit()).body;
  assert.equal(result.ford.last.shared,true);
  assert.equal(result.ford.sharedUntil,deadline+36);
  assert.equal(result.strategy.contacts.forest.trust,56);
  assert.equal(result.strategy.contacts.desert.trust,56);
  assert.ok(result.ford.works.sluice);
  await backdate(path,(deadline+36)*300);
  await sweep(server);
  assert.equal((await a.visit()).body.ford.tick,deadline+36);
});

test('Amber Ford migrates v4 without changing progress, ignores interrupted writes and restores a backup',async t=>{
  const server=await localProjectServer();
  t.after(server.close);
  const a=await officer(server,'Ines','MOSS-TRIAL'),path=pathFor(server,'MOSS-TRIAL');
  await a.visit();
  const original=JSON.parse(await readFile(path));
  const legacy=structuredClone(original);
  legacy.planetVersion=4;
  delete legacy.ford;
  await writeFile(path,JSON.stringify(legacy));
  await writeFile(path+'.interrupted.tmp','{"state":');
  await sweep(server);
  assert.deepEqual(JSON.parse(await readFile(path)),original);
  await backdate(path,7200);
  await sweep(server);
  const backup=await readFile(path);
  const corrupted=JSON.parse(backup);
  corrupted.ford.active.totals.forest++;
  await writeFile(path,JSON.stringify(corrupted));
  await assert.rejects(sweep(server));
  assert.deepEqual(JSON.parse(await readFile(path)),corrupted);
  const restored=await localProjectServer();
  t.after(restored.close);
  const copy=pathFor(restored,'MOSS-TRIAL');
  await writeFile(copy,backup);
  await sweep(restored);
  assert.deepEqual(JSON.parse(await readFile(copy)),JSON.parse(backup));
});

test('Amber Ford launch switch pauses new cases while the shared clock advances',async t=>{
  const server=await localProjectServer();
  t.after(server.close);
  const a=await officer(server,'Riley','MOSS-TRIAL'),path=pathFor(server,'MOSS-TRIAL');
  await a.visit();
  await backdate(path,7200);
  const {stdout}=await execute('php',['scripts/forest-tick.php'],{env:{...process.env,ZEKNOVA_ENV:'local',
    ZEKNOVA_DATA_DIR:server.data,ZK_AMBER_FORD:'0'}});
  assert.equal(JSON.parse(stdout).ticks,24);
  const record=JSON.parse(await readFile(path));
  assert.equal(record.ford.active,null);
  assert.equal(record.ford.tick,record.strategy.tick);
  assert.equal(record.ford.history.length,0);
});

test('Amber Ford mediation can fail on a real shortage or on council distrust',async()=>{
  const {stdout}=await execute('php',['-r',`
    require 'api/forest/Store.php';
    $f=AmberFord::create(0);
    $f['active']=['players'=>['o'=>['route'=>'share','step'=>3]],'totals'=>['forest'=>0,'desert'=>0,'share'=>1]];
    $cities=['forest'=>['water'=>32],'desert'=>['glass'=>0]];
    $first=AmberFord::ballot($f,$cities,['trust'=>60],[]);
    $cities['desert']['glass']=10;
    $second=AmberFord::ballot($f,$cities,['trust'=>20],[]);
    echo json_encode([$first,$second]);
  `]);
  const [shortage,distrust]=JSON.parse(stdout);
  assert.equal(shortage.shared,false);
  assert.match(shortage.why.join(' '),/Sunvault.*glass/);
  assert.equal(distrust.shared,false);
  assert.equal(distrust.why.length,2);
});
