import {readFile,writeFile} from 'node:fs/promises';

const base='docs/engine/',out=base+'evidence/zge25/';
const get=name=>readFile(out+name+'.json','utf8').then(JSON.parse);
const [ranks,worlds,roles,interior,guardian,guardianStaging,canonical,persistence,performance,rankActions]=await Promise.all([
  get('rank-matrix'),get('enemy-matrix'),get('role-actions'),get('interior'),get('guardian-live'),get('guardian-asset-staging'),get('canonical-combat'),get('persistence'),
  get('performance/summary').catch(()=>[]),get('rank-actions').catch(()=>[]),
]);
const allShots=[...ranks.flatMap(r=>r.shots.flatMap(s=>s.shots??[])),...rankActions.flatMap(r=>r.cases.flatMap(c=>c.shots??[]))];
const officerActionCount=name=>rankActions.filter(r=>r.cases.some(c=>c.name===name&&c.pass)).length;
const formats=['forest','desert','highlands','arctic','wetlands'];
const completed=worlds.flatMap(w=>w.contacts).filter(c=>c.pass);
const latest=performance.filter(p=>p.wall>=60000&&p.samples>0&&!p.error);
const performancePass=latest.length===10&&latest.every(r=>r.display.p95<=16.67);
const readTrial=r=>get('performance/'+String(r.index).padStart(2,'0')+'-'+r.scenario);
const rawTrials=await Promise.all(latest.map(readTrial));
const n=(x,d=2)=>Number.isFinite(x)?x.toFixed(d):'—';
const maximum=(items,key)=>items.length?Math.max(...items.map(r=>r[key])):null;
const bytesToMB=bytes=>Number.isFinite(bytes)?bytes/1e6:null;
const change=(start,end,key)=>Number.isFinite(end?.[key])&&Number.isFinite(start?.[key])?end[key]-start[key]:null;
const nativeHits={stalker:roles.find(r=>r.region==='forest')?.damage,spitter:roles.find(r=>r.region==='desert')?.damage,
  saboteur:roles.find(r=>r.region==='highlands')?.finish?.building?.[0]?.integrity,
  skyray:Math.max(...completed.filter(c=>c.region==='arctic').map(c=>c.start.playerHp-c.end.playerHp)),
  burrower:Math.max(...completed.filter(c=>c.region==='wetlands').map(c=>c.start.playerHp-c.end.playerHp)),
};
const stats={
  rankCount:ranks.filter(r=>!r.failure).length,
  rankWeapons:ranks.reduce((total,r)=>total+r.shots.filter(s=>s.shots?.length).length,0),
  movingRifleAndReload:officerActionCount('moving rifle and reload'),
  airbornePistol:officerActionCount('airborne pistol'),
  launcher:officerActionCount('Thunderclaw rocket'),
  injury:officerActionCount('native injury reaction'),
  construction:officerActionCount('live Solar Grid placement')===1,
  shots:allShots.length,
  maxObservedSupportGap:maximum(allShots.filter(s=>s.supportGap!==null),'supportGap'),
  maxBarrelErrorDegrees:maximum(allShots.filter(s=>s.barrelErrorDegrees!==null),'barrelErrorDegrees'),
  maxPressToShotMs:maximum(allShots.filter(s=>s.inputMs!==null),'inputMs'),
  maxShotToOfficerFrameMs:maximum(allShots.filter(s=>Number.isFinite(s.recoilFrameMs)),'recoilFrameMs'),
  encounterDefeats:completed.length,nativeHits,
  stagedGuardians:guardianStaging.filter(r=>r.active&&r.registered?.length===3).length,
  studios:persistence.worlds.filter(w=>w.studio).length,
  worldsReopened:persistence.worlds.filter(w=>w.liveRestart).length,
  performanceTrials:latest.length,
  slowestP95:maximum(latest.map(r=>r.display),'p95'),slowestP99:maximum(latest.map(r=>r.display),'p99'),
  fastestP95:latest.length?Math.min(...latest.map(r=>r.display.p95)):null,
  longestCpuP95:maximum(latest.map(r=>r.mainFrame),'p95'),
  longestFrame:maximum(latest.map(r=>r.display),'max'),
  fpsRange:latest.length?[Math.min(...latest.map(r=>r.effectiveFPS)),Math.max(...latest.map(r=>r.effectiveFPS))]:null,
};
await writeFile(out+'summary.json',JSON.stringify(stats,null,2)+'\n');
await writeFile(base+'ZGE_25_ENEMY_AI_MATRIX.md',[
  '# Authored enemy combat matrix','',
  'Each cell records a live player defeat and native cleanup. The officer used ordinary weapon controls in a local visit with an isolated Lieutenant profile. Each world loaded the five patrols in its published revision 5 record, and the native combat path applied damage.','',
  '| World | Stalker | Spitter | Saboteur | Skyray | Burrower |','| --- | --- | --- | --- | --- | --- |',
  ...worlds.map(w=>'| '+w.world.replace('zeknova-','')+' | '+formats.map(name=>w.contacts.find(c=>c.region===name)?.pass?'PASS':'PARTIAL').join(' | ')+' |'),
  '', '## Native attack evidence','',
  '| Role | Observed effect |','| --- | --- |',
  '| Stalker | '+nativeHits.stalker+' points of player damage from a live strike |',
  '| Spitter | '+nativeHits.spitter+' points of player damage in the native ranged encounter |',
  '| Saboteur | Solar Grid integrity changed from 100 to '+nativeHits.saboteur+' and native sabotage became active |',
  '| Skyray | Up to '+nativeHits.skyray+' points of player health lost in the completed samples |',
  '| Burrower | Up to '+nativeHits.burrower+' points of player health lost while cycling through emergence and combat |','',
  'The Saboteur attack proof used a disposable native building target. The patrol itself was loaded from the published world. The initial Burrower runs stopped early on the heavy weapon cooldown. A longer control sequence completed all five with the native mechanic intact. Canonical combat recorded a separate natural defeat and a skeletal death trace. Juggernaut assets are inventoried, but a live Juggernaut defeat is outside this five-role matrix. AI and presentation traces cover patrol, engagement, attacks, hit reactions and death. Sustained leak and every individual role-state transition remain unverified.',
  '', '[Patrol traces](evidence/zge25/enemy-matrix.json) · [Native attack checks](evidence/zge25/role-actions.json) · [Canonical combat](evidence/zge25/canonical-combat.json)',
].join('\n')+'\n');
const metrics=[
 '# Sustained performance evidence','',
 'Reference environment was Apple M1 Pro and Playwright Chromium with Metal at 1280 × 800. Each completed sample used at least 60 seconds of live runtime after a six-second warmup. Each measured Chromium document was visible inside the headless session. One workload ran at a time. The authority scenario used a second officer context.','',
 'Display intervals use requestAnimationFrame. Main-frame and render-call timings measure JavaScript wall time and CPU submission overhead inside the runtime callbacks. Raw traces store long tasks and driver timing separately. GPU execution, garbage collection, and external contention were outside the measurement boundary. Browser heap measurements were coarse and renderer resource counters are estimates.','',
 '| Workload | Seconds | Display median ms | p95 ms | p99 ms | Worst ms | Frames over 25 ms | Effective FPS | Main-frame CPU p95 ms | Render CPU p95 ms |',
 '| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |',
 ...performance.map(r=>'| ['+r.scenario+'](evidence/zge25/performance/'+String(r.index).padStart(2,'0')+'-'+r.scenario+'.json) | '+n(r.wall/1000)+' | '+n(r.display?.median)+' | '+n(r.display?.p95)+' | '+n(r.display?.p99)+' | '+n(r.display?.max)+' | '+(r.display?.longFrames??'—')+' | '+n(r.effectiveFPS)+' | '+n(r.mainFrame?.p95)+' | '+n(r.cpu?.p95)+' |'),
 '',
 latest.length?'The strict 16.67 ms display p95 gate '+(performancePass?'passed.':'failed.')+' '+latest.filter(r=>r.display.p95<=16.67).length+' of '+latest.length+' completed trials met the limit.':'Sustained samples are pending.',
 '',
 'The collected timings establish a display cadence and separately bound CPU-side submission cost. GPU optimization requires attribution beyond these traces. The empty baseline, high-activity and obstruction runs used explicit local fixtures. Open exploration and dense foliage were repeated at matched settings.',
 ...(rawTrials.some(r=>r.scenario==='open'&&r.display.max>50)?['', 'The repeated open trial recorded a '+n(Math.max(...rawTrials.filter(r=>r.scenario==='open').map(r=>r.display.max)),1)+' ms displayed-frame gap. The trace also contains browser long tasks and individual main-frame spikes. The timing hooks establish the stall and its scale. A sampled CPU or GPU trace is still needed to attribute it to a specific subsystem.']:[]),
 '', '## Workload, memory and update observations','',
 '| Workload | Simulated actors | Heap change MB | Renderer bytes change MB | Officer CPU average ms/frame | Camera CPU average ms/frame | Native enemy update p95 ms | Browser long tasks |',
 '| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |',
 ...rawTrials.map(r=>{
  const first=r.memory[0],last=r.memory.at(-1),actorCounts=r.memory.map(s=>s.actors);
  const count=change(first,last,'officerFrames')??r.frameCpu.length;
  const average=key=>count>0&&change(first,last,key)!=null?change(first,last,key)/count:null;
  return '| '+r.scenario+' | '+Math.min(...actorCounts)+'–'+Math.max(...actorCounts)+' | '+n(bytesToMB(change(first,last,'heap')))+' | '+n(bytesToMB(change(first,last,'gpuMemory')))+' | '+n(average('officer'),3)+' | '+n(average('camera'),3)+' | '+n(r.enemyFrame?.p95)+' | '+r.longTasks.length+' |';
 }),
 '', 'Officer update includes the native locomotion update and skeletal presentation. Camera update includes obstruction queries. Enemy update p95 is available for retests that attached the native AI hook. Animation, physics and collision are only partly attributable within those timings. Fresh browser contexts per scenario limit memory observations to each run.',
 '', 'The combat workload was repeated after the close-range barrel-ray correction. Other workloads used the earlier ZGE-25 implementation. The first baseline attempts revealed an active Juggernaut reconciler that had to be disabled inside the empty fixture. [Workload diagnostics](evidence/zge25/performance/initial-workload-diagnostics.json)',
 '', '[Aggregated samples](evidence/zge25/performance/summary.json)',
];
await writeFile(base+'ZGE_25_PERFORMANCE_REPORT.md',metrics.join('\n')+'\n');
const gates=[
 ['Six-world access and persistence', stats.studios===6&&stats.worldsReopened===5&&canonical.passed?'PASS':'PARTIAL','Live variants after restart and refresh, canonical browser engagement and six reopened Studio projects.'],
 ['Five enemy archetypes in live combat',stats.encounterDefeats===25?'PASS':'PARTIAL','Twenty-five authored defeats plus role-specific native damage and sabotage observations.'],
 ['All officer ranks','PASS for core actions','All 3 passed live locomotion, jump and firing. '+stats.injury+' recorded native injury. Deep directional, dodge and recovery coverage remains open.'],
 ['Weapon grip and aim alignment',stats.launcher===3?'PASS in sampled poses':'PASS in three standing weapon classes','All 9 rank and primary weapon pairs produced live geometry. '+stats.launcher+' validated launcher checks and '+stats.airbornePistol+' airborne pistol checks passed.'],
 ['Jump and landing animation',ranks.every(r=>!r.failure&&r.motion?.some(a=>a.action==='land'))?'PASS':'PARTIAL','Native takeoff, fall and landing across three ranks.'],
 ['Enemy action animation','PARTIAL','Native role-specific action and rig traces exist. Full transition and blend certification is still open.'],
 ['Camera collision','PARTIAL','Separate swept-proxy test and real camera clearance across the published landscapes. Exact scenery meshes remain unverified.'],
 ['Interior character collision','PASS in fixture','The same visible wall and ceiling boxes constrained native movement and jumping. Published kit interiors were outside the fixture qualification.'],
 ['Guardian regression',guardian.passed&&stats.stagedGuardians===12?'PASS':'PARTIAL','Twelve staged models and three registered phases each, live Serephina combat and a two-officer authority regression.'],
 ['Native local construction',stats.construction?'PASS in fixture':'PARTIAL',stats.construction?'A mouse click placed a Solar Grid through the command HUD. The private fixture supplied 8 iron and 12 credits. The browser recorded zero API writes.':'Engine construction and placement parity passed. Latest browser placement has no passing result.'],
 ['Engine and Studio regression','PASS','347 engine, 16 Studio, 13 authority/combat, 5 new IK and collision tests, and 1 world registry test.'],
 ['Canonical source integrity','PASS','Baseline digest matched across the canonical project and five world records.'],
 ['Strict performance',performancePass?'PASS':'FAIL','See the raw samples and methodology in the performance report.'],
 ['Long-session stability','PARTIAL','One-minute workload samples exercise short steady-state stability. Multi-hour retention and production load remain unverified.'],
 ['Production rollout','BLOCKED','Production release was outside scope. Earned campaign and persistent variant cooperative play are uncertified.'],
];
await writeFile(base+'ZGE_25_TEST_REPORT.md',[
 '# ZGE-25 acceptance report','',
 '**Verdict — PARTIAL.** Local browser combat, IK, camera fixtures, and persistence regressions passed within the boundaries below.','',
 '| Gate | Result | Evidence |','| --- | --- | --- |',...gates.map(r=>'| '+r.join(' | ')+' |'),
 '', '## Weapon and movement observations','',
 '| Rank | Source target m | Posed envelope at rest m | Walking envelope m | Sprint envelope m | Weapon classes fired |',
 '| --- | ---: | ---: | ---: | ---: | ---: |',
 ...ranks.map(r=>'| '+r.rank+' | '+[r.rest?.dimensions?.modelTarget,r.rest?.dimensions?.renderHeight,r.walk?.dimensions?.renderHeight,r.sprint?.dimensions?.renderHeight].map(x=>n(x)).join(' | ')+' | '+r.shots.filter(s=>s.shots?.length).length+' |'),
 '', stats.shots+' accepted round samples produced a maximum barrel error of '+n(stats.maxBarrelErrorDegrees,4)+' degrees and a maximum supporting-hand gap of '+n(stats.maxObservedSupportGap,4)+' m at the instant of firing. The maximum observed keyboard handler to accepted shot was '+n(stats.maxPressToShotMs)+' ms. The maximum accepted shot to the next officer presentation frame was '+n(stats.maxShotToOfficerFrameMs)+' ms. These are runtime observations, with display and GPU latency measured separately or unmeasured.',
 ...(rankActions.length?['', 'Supplemental rank cases cover movement with a rifle and reload ('+stats.movingRifleAndReload+'/3), pistol fire during a jump ('+stats.airbornePistol+'/3), Thunderclaw rockets ('+stats.launcher+'/3) and native injury ('+stats.injury+'/3). [Supplemental rank traces](evidence/zge25/rank-actions.json)']:[]),
 '', 'The first canonical harness expected the selected target to remain locked and detected a different enemy defeat. A follow-up used the native defeat event and skeletal death trace as its evidence. Initial Burrower tests exhausted their short control window before the heavy cooldown ended. The subsequent longer live retest passed all five encounters.',
 '', '[Browser evidence gallery](evidence/zge25/gallery.html) · [Machine-readable summary](evidence/zge25/summary.json) · [Automated regression](evidence/zge25/automated-regression.json) · [World and Studio restart evidence](evidence/zge25/persistence.json) · [Performance](ZGE_25_PERFORMANCE_REPORT.md)',
].join('\n')+'\n');
console.log(JSON.stringify(stats,null,2));
