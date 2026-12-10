import { readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { GAMEPLAY_STATES } from '../src/game/GameplayStates.js';

const base='docs/engine/',dir=base+'evidence/zge26/';
const read=name=>readFile(dir+name+'.json','utf8').then(JSON.parse).catch(()=>null);
const worldIds=['zeknova','zeknova-verdant-reclamation','zeknova-shattered-frontier','zeknova-ashfall-meridian','zeknova-ancient-convergence','zeknova-eclipse-basin'];
const [testResults,worlds,coop,initialOpening,gates,enemy,officers,staged,profiles,long,switches,latestMission,finalProfiles,dialogueAttempt]=await Promise.all([
  read('automated-tests'),read('world-reopen'),read('forest-expedition'),read('earned-opening'),read('published-gate'),
  read('juggernaut'),read('rank-actions'),read('guardian-asset-staging'),read('open-reproduction-summary'),read('long-patrol-0'),read('world-switches'),
  read('earned-first-mission'),read('open-final-summary'),read('earned-sunscar-before-dialogue-fix'),
]);
const firstMission=latestMission?.firstMission?.guardianEntered||latestMission?.firstMission?.durable?latestMission:dialogueAttempt??latestMission;
const opening=firstMission?.afterReload?firstMission:initialOpening;
const openingStatus=opening?.persisted&&opening.afterReload?.structures?.some(r=>r.type==='power')?'PASS for earned opening and reload':opening?.status;
const expeditions=(await Promise.all(worldIds.map(id=>id==='zeknova-verdant-reclamation'?coop:read('forest-expedition-'+id)))).filter(Boolean);
const completeExpeditions=expeditions.filter(r=>r.status==='PASS').length;
const completeWorlds=worlds?.worlds.filter(w=>w.status==='PASS').length??0;
const completeGate=gates?.ranks.filter(r=>r.status==='PASS').length??0;
const closeCamera=gates?.ranks.filter(r=>r.liveCamera?.pass&&Math.abs(r.liveCamera.after.shoulderOffset)>.65).length??0;
const guardianStaging=staged?.filter(row=>row.active&&row.registered?.length===3).length??0;
const trials=profiles?.filter(r=>r.wall>=60000&&!r.failure)??[];
const validLong=long?.wall>=1800000&&!long.failure;
const forestPassed=coop?.status==='PASS';
const fullOfficers=officers?.filter(row=>!row.failure&&!row.errors.length&&row.cases.every(c=>c.pass)).length??0;
const format=(n,d=2)=>Number.isFinite(n)?n.toFixed(d):'—';
const report=(name,lines)=>writeFile(base+'ZGE_26_'+name+'.md',lines.join('\n')+'\n');
const baseline=await readFile(dir+'source-before.sha256','utf8');
const source=await Promise.all(baseline.trim().split('\n').map(async line=>{
  const [before,path]=line.split(/\s+/);
  const after=createHash('sha256').update(await readFile(path)).digest('hex');
  return {path,before,after,match:before===after};
}));
await writeFile(dir+'source-integrity.json',JSON.stringify(source,null,2)+'\n');

const campaign=worldIds.map(world=>({world,completed:false,opening:world==='zeknova'?openingStatus??'pending':'unverified',missions:GAMEPLAY_STATES.map(mission=>({
  mission:mission.missionId,guardian:mission.bossId,earned:world==='zeknova'&&(opening?.earnedGuardians??[]).includes(mission.missionId),
}))}));
await writeFile(dir+'earned-mission-matrix.json',JSON.stringify(campaign,null,2)+'\n');

await report('CAMPAIGN_INTEGRATION_REPORT',[
  '# ZGE-26 campaign integration','',
  'The native campaign uses the current twelve entries in CampaignPlan, mission objectives from Missions.js, and the native BossEncounterDirector. A genuine run has to satisfy each authored objective before its guardian can unlock. The current campaign saves its progress through the legacy save path, which still accepts snapshots from the player client. The authority service owns the separate Forest expedition.', '',
  'A fresh canonical officer was unable to move from the authored spawn on a low river seed. The game adapter now checks the authored grounded entry against water and terrain obstructions and uses the existing safe-spawn search when necessary. The source project, Studio position and previously saved player positions retain their recorded values. [Initial failure](evidence/zge26/earned-opening-before-spawn-fix.json) · [Live shoreline recovery](evidence/zge26/canonical-spawn-recovery.json) · [Spawn regression](evidence/zge26/automated-tests.json)', '',
  '## Earned browser progression','',
  opening ? `The canonical opening ran with normal enlistment, keyboard movement and harvesting, and mouse construction. Status is **${openingStatus}**.` : 'The earned canonical opening has no completed trace yet.',
  firstMission?.failure ? `The first mission attempt stopped at this observed condition. ${firstMission.failure.split('\n')[0]}` : '',
  opening?.persisted ? 'The ordinary save endpoint persisted the constructed Solar Grid. Reload verification is recorded in the trace.' : '',
  firstMission?.firstMission ? `First mission attempt recorded ${new Set(firstMission.firstMission.visits.filter(v=>v.placed).map(v=>v.name)).size}/5 regional Solar Grid checks. Guardian entry was ${firstMission.firstMission.guardianEntered?'observed':'unverified'} and durable victory was ${firstMission.firstMission.durable?'verified':'unverified'}.` : '',
  'The earned Sunscar entry exposed a first-contact modal that could intercept combat input. Automatic routing now waits for an already-visible first-contact decision. When the first-contact request arrives during a guardian fight, the game defers it until the encounter concludes. [Original live encounter failure](evidence/zge26/earned-sunscar-before-dialogue-fix.json)',
  '', '| World | Completed earned campaign | Earned guardian victories recorded |','| --- | --- | --- |',
  ...campaign.map(row=>`| ${row.world} | Open | ${row.missions.filter(m=>m.earned).length}/12 |`),
  '',`The separate staged asset regression qualified ${guardianStaging}/12 guardian registrations with three phase definitions. The persistent Forest expedition has a direct entry in the World Library and its own reward settlement. Main-campaign objective and guardian sequencing remain open in all six worlds.`,
  '', '[Earned opening trace](evidence/zge26/earned-opening.json) · [First mission attempt](evidence/zge26/earned-first-mission.json) · [Mission-by-world evidence](evidence/zge26/earned-mission-matrix.json) · [Staged guardian registrations](evidence/zge26/guardian-asset-staging.json)',
]);

await report('MULTIPLAYER_AUTHORITY_REPORT',[
  '# ZGE-26 multiplayer authority','',
  'The local World Library offers **Co-op Forest expedition** when PHP authority and the persistent co-op flag are enabled. The launch command is `npm run dev:authority -- --persistent-coop`. Two independently authenticated officers select the same team, published release and shared run name.', '',
  'The server identifies a run by team, base world and run name. The first join pins its revision and verified digest in the durable checkpoint. Later joins verify the published digest. Input and sync requests must match the pinned revision. Opening a different release under the same run name is rejected. The archive release remains eligible for an independently named run.', '',
  'The existing PHP Forest score owns officer movement, cooldowns, hit validation, guardian health, all three phases and completion. Accepted shots become visible to the other officer through replicated tracers. The original input transaction commits the completed objective and awards once to participants with accepted hits. Each participant receives 100 credits, 25 timber and 15 iron in the expedition ledger. Failed rounds can retry. A completed run stays sealed, including through a simultaneous retry.', '',
  `${completeExpeditions}/6 named world releases passed the browser expedition. Each passing pair disconnected and reconnected, restarted PHP during combat, and confirmed reward balances after fresh authentication. Their traces record the legacy endpoint write counts.`, '',
  '| Run release | Browser outcome | Evidence |','| --- | --- | --- |',
  ...expeditions.map(r=>`| ${r.world} r${r.revision} | ${r.status} | [Trace](evidence/zge26/forest-expedition${r.world==='zeknova-verdant-reclamation'?'':'-'+r.world}.json) |`),'',
  'The Forest expedition uses the bounded Choir Garden scene. Its world release identifies the durable run. Shared harvesting, construction, ordinary enemies and the remaining mission guardians still use legacy gameplay ownership or are outside this expedition. Full campaign authority remains a release blocker.', '',
  'The locally held campaign checkpoints use the existing exclusive lock, atomic rename and request sequence receipts. Tokens remain bound to the authenticated session. Officer persistence uses stable run-scoped identity and issues a new token on rejoin. The real HTTP tests cover default and production gate behavior, other-team access, stale revision, invalid movement and fire data, completion and reward claim rejection, token mismatch and replay conflicts.', '',
  '[Two-officer browser evidence](evidence/zge26/forest-expedition.json) · [Verdant browser recording](evidence/zge26/forest-expedition.webm) · [Pinned revision rejection](evidence/zge26/archived-run-browser.json) · [Automated test results](evidence/zge26/automated-tests.json)',
]);

await report('PERFORMANCE_ROOT_CAUSE',[
  '# ZGE-26 performance investigation','',
  'The original ZGE-25 open-terrain sample recorded a 383.3 ms presented-frame gap, a 283 ms browser long task, and individual native frame work up to 124.4 ms. The long task lacked a call stack. The largest driver command included a deliberate movement hold and also overlapped activity in the browser. These observations identify a time window. The subsystem responsible remains unresolved. [Original trace](evidence/zge25/performance/08-open.json)', '',
  'The reproduction used the same Verdant Highlands survey entry, default officer, 1280 × 800 viewport, Metal WebGPU, a visible headless Chromium document, six seconds of warmup and 65-second matched trials. Each run recorded rAF cadence, main callback and renderer submission timing, browser long tasks and long-frame script attribution, resource fetches, input driver timing, CPU samples, actor count and memory. Reported cadence was approximately 60 Hz. Browser intervals were quantized at approximately 0.1 ms. GPU execution times were unavailable.', '',
  '| Trial | Wall s | Display p95 ms | Display p99 ms | Worst display ms | Main CPU p95 ms | Render CPU p95 ms |','| --- | ---: | ---: | ---: | ---: | ---: | ---: |',
  ...trials.map(r=>`| [${r.index+1}](evidence/zge26/open-reproduction-${r.index}.json) | ${format(r.wall/1000)} | ${format(r.display.p95)} | ${format(r.display.p99)} | ${format(r.display.max)} | ${format(r.frameCpu.p95)} | ${format(r.renderCpu.p95)} |`),
  ...(finalProfiles??[]).filter(r=>r.wall>=60000&&!r.failure).map(r=>`| [Final ${r.index+1}](evidence/zge26/open-final-${r.index}.json) | ${format(r.wall/1000)} | ${format(r.display.p95)} | ${format(r.display.p99)} | ${format(r.display.max)} | ${format(r.frameCpu.p95)} | ${format(r.renderCpu.p95)} |`),
  '', 'The strict 16.67 ms displayed p95 gate stays in force. These profiles reproduced short missed frames. The original 383.3 ms hitch remains unattributed, and its mitigation gate remains open. [CPU sample analysis](evidence/zge26/profile-analysis.json)',
  ...(validLong?['',`The concurrent 30-minute stress sample had p95 ${format(long.display.p95)} ms, p99 ${format(long.display.p99)} ms and worst interval ${format(long.display.max)} ms. Its longest browser long task was ${Math.max(0,...long.longTasks.map(t=>t.ms))} ms and its longest hooked native frame was ${format(long.frameCpu.max)} ms. Browser regressions and test suites ran alongside it. The significantly longer displayed gap remains open for browser or system-level tracing. [Long raw trace](evidence/zge26/long-patrol-0.json)`]:[]),
  ...(validLong?['','In the approximate CPU alignment for the largest gap, V8 idle was the dominant sampled state and the Long Tasks API recorded zero overlapping entries. This narrows the investigation to work outside a single continuously executing JavaScript callback. The original outlier and this later sample still need compositor, OS scheduling and GPU attribution. [Timeline correlation](evidence/zge26/profile-analysis.json)']:[]),
]);

await report('WORLD_PERSISTENCE_REPORT',[
  '# ZGE-26 world persistence','',
  `The normal World Library and Studio paths reopened ${completeWorlds}/6 worlds in isolated browser contexts after restarting the test server. All authored source digests were compared against the ZGE-25 world baseline. Variant releases continue to be visit-only through the original Explore / Play link.`, '',
  '| World | Release | Retained release list | Game and Studio |', '| --- | --- | --- | --- |',
  ...(worlds?.worlds??[]).map(w=>`| ${w.world} | r${w.revision} | ${w.retainedReleases?.join(', ')??'Canonical source'} | ${w.status} |`), '',
  'A separate feature gate exposes a private team expedition. Its records are keyed by team, world and run name and build a durable scope around the exact revision. The real HTTP matrix tested all six identities, an independent archived r4 run, a stale-revision rejection, a cross-team denial and restart recovery. Ordinary visit sessions recorded zero persistent writes in the reopening matrix.', '',
  `Published Sun Gate asset instances derive separate world-transformed support and arch bounds from the visible meshes. Each officer rank traversed the opening. The tight-camera fallback kept more than 0.65 m of lateral clearance in ${closeCamera} live close-up checks. Crowded near-camera views, other architectural kits and authoritative indoor movement remain open.`, '',
  '[World and Studio restart evidence](evidence/zge26/world-reopen.json) · [Source checksums](evidence/zge26/source-integrity.json) · [Published gate measurements](evidence/zge26/published-gate.json)',
]);

const memory=long?.memory??[];
const limits=(rows,key)=>rows.length?[Math.min(...rows.map(row=>row[key])),Math.max(...rows.map(row=>row[key]))]:[];
const heapLimits=limits(memory,'usedSize').map(bytes=>format(bytes/1e6));
await report('LONG_SESSION_STABILITY',[
  '# ZGE-26 long-session stability','',
  validLong?`The browser ran the marked Verdant patrol stress workload for ${format(long.wall/60000)} minutes. Native AI, periodic movement, firing, officer animation, terrain and camera stayed enabled. The harness sampled the Chromium renderer using the DevTools Protocol.`:'The complete 30-minute stress results are pending.', '',
  ...(validLong?[
    `The main renderer stayed ${long.visibility.map(v=>v.state).join(', ')}. It recorded ${long.frames.length} frame intervals and ${long.longTasks.length} browser long tasks. Headless WebGPU ran at ${format(long.fps)} FPS on average. Its timing incorporates parallel repository and browser regression load.`, '',
    `Sampled JS heap ranged from ${heapLimits.join(' to ')} MB. The browser reported ${limits(memory,'documents').join('–')} live documents and ${limits(memory,'jsEventListeners').join('–')} JS event listeners. The raw trace includes entity counts and the number of enemies with loaded skeletal models. Per-controller lifetime and garbage-collection attribution remain open.`, '',
    `The CDP heap moved from ${format(memory[0]?.usedSize/1e6)} MB at startup to ${format(memory.at(-1)?.usedSize/1e6)} MB at the last sample and fell repeatedly between those times. Active actors ranged from ${limits(long.snapshots,'actors').join('–')}. The native defeat count increased by ${long.snapshots.at(-1).defeats-long.snapshots[0].defeats}.`, '',
  ]:[]),
  `Consecutive visit navigation recorded ${switches?.entries.length??0}/6 entries in the same browser tab. The separate two-officer expedition exercised disconnect, reconnect and PHP restart mid-fight. Independent 30-minute guardian and two-officer stress cycles, per-controller lifetime attribution and broader leak qualification remain open.`, '',
  '[Sustained raw patrol results](evidence/zge26/long-patrol-0.json) · [World switches](evidence/zge26/world-switches.json) · [Reconnect evidence](evidence/zge26/forest-expedition.json)',
]);

const testRows=[
  ['Existing six worlds',completeWorlds===6?'PASS':'PARTIAL',`${completeWorlds}/6 game and Studio reopen checks`],
  ['Canonical and variant earned campaigns','OPEN','Full earned campaign count is 0/6'],
  ['Twelve guardian progression routes','PARTIAL',`${guardianStaging}/12 staged registrations and an independently earned Forest expedition`],
  ['Server-authoritative mission completion','PARTIAL','Server owned only for the expedition and calibration scopes'],
  ['Shared cooperative combat',forestPassed?'PASS for expedition':'PARTIAL','Two officers with three agreeing guardian phases and resolved health'],
  ['Persistent variant campaign recovery',completeExpeditions?'PARTIAL':'OPEN',`${completeExpeditions}/6 pinned Forest expeditions passed recovery. Full campaigns remain open.`],
  ['Team, world and save isolation','PASS','Six-world scope tests and zero legacy expedition writes'],
  ['Exactly-once reward settlement',forestPassed?'PASS for expedition':'OPEN','Shared completion, simultaneous retry, restart, and reauthentication'],
  ['Published interior collision','PARTIAL',`${completeGate}/3 ranks traversed a published Sun Gate. Further interiors and authoritative movement remain open.`],
  ['Officer gameplay regression',fullOfficers===3?'PASS for sampled actions':'PARTIAL',`${fullOfficers}/3 rank rows passed every supplemental check`],
  ['Enemy archetype regression',enemy?.status==='PASS'?'PASS for core combat':'PARTIAL',enemy?.status==='PASS'?'Native Juggernaut defeat and five earlier certified roles. Additional state coverage is open.':'Juggernaut defeat and full behavior coverage remain open.'],
  ['Long-session stability','PARTIAL',validLong?'One 30-minute mixed patrol run completed':'Thirty-minute run pending'],
  ['383.3 ms hitch diagnosis','OPEN','The same-length spikes have yet to recur with stack attribution'],
  ['Strict displayed p95','FAIL','60 Hz pacing at observed timer precision regularly exceeded 16.67 ms'],
  ['Engine, SDK and Studio',testResults?.suites?.every(s=>s.success)?'PASS':'PARTIAL','See the test command results'],
  ['Canonical and variant revision integrity',source.filter(row=>row.path.startsWith('games/')).every(row=>row.match)?'PASS':'FAIL','SHA-256 checks and historical revision reads'],
  ['Production deployment','LOCAL ONLY','Production authorization is outside this milestone'],
];
const scored=testRows.filter(row=>row[0]!=='Production deployment');
const roadmap=Math.round(100*scored.reduce((n,[,status])=>n+(status==='PASS'?1:status==='PARTIAL'||status.startsWith('PASS for')?.5:0),0)/scored.length);
await report('TEST_REPORT',[
  '# ZGE-26 test report','', '**Release verdict — PARTIAL.** The revision-pinned Forest expedition passed independent browser recovery. Full earned campaigns, wider authority, broad interior and stability gates remain open.', '',
  '| Gate | Status | Evidence |','| --- | --- | --- |',...testRows.map(row=>'| '+row.join(' | ')+' |'),'',
  `The scoped roadmap estimate is ${roadmap}% using equal weight per row and half credit for partial or explicitly limited passes. It measures this report's evidence coverage.`, '',
  'The reports describe the scope of native gameplay controls, staged guardian checks, isolated fixtures and recovered server checkpoints. Earlier ZGE-25 results supply comparison data. The separate World Library launch confirms that the co-op flag is off by default and the original visit behavior remains available.', '',
  '[Automated results](evidence/zge26/automated-tests.json) · [Campaign](ZGE_26_CAMPAIGN_INTEGRATION_REPORT.md) · [Authority](ZGE_26_MULTIPLAYER_AUTHORITY_REPORT.md) · [Persistence](ZGE_26_WORLD_PERSISTENCE_REPORT.md) · [Performance](ZGE_26_PERFORMANCE_ROOT_CAUSE.md) · [Stability](ZGE_26_LONG_SESSION_STABILITY.md)',
]);
await writeFile(dir+'summary.json',JSON.stringify({roadmap,completeWorlds,completeGate,guardianStaging,forestPassed,completeExpeditions,fullOfficers,validLong,
  nativeJuggernaut:enemy?.status,opening:openingStatus,switches:switches?.entries.length,tests:testRows},null,2)+'\n');
