import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import sharp from 'sharp';
import {GAMEPLAY_STATES} from '../src/game/GameplayStates.js';
const docs='docs/engine/',root=docs+'evidence/zge23',json=async path=>JSON.parse(await readFile(path,'utf8'));
const releases=await json(root+'/release-restart.json'),play=await json(root+'/studio-playtests.json');
const canonical=createHash('sha256').update(await readFile('games/zeknova/project.json')).digest('hex');
assert.equal(canonical,releases.canonical);assert.equal(canonical,'94022ea0d61c7636ccbb3e7808fe84448545cfb1465cfb2f336be4d97fcc6503');
const shots=['overview','forest','desert','highlands','arctic','wetlands','settlement','landmark','arena','library','studio'];
const metrics=[],rows=[],ids=[],geometry=[],thumbs=[],checks=[];
const worlds=['verdant-reclamation','shattered-frontier','ashfall-meridian','ancient-convergence','eclipse-basin'];
for(const slug of worlds){
 const id='zeknova-'+slug,folder=root+'/'+id,r=await json(folder+'/runtime.json'),release=releases.worlds.find(w=>w.world===id);
 const w=JSON.parse((await readFile('games/zeknova/worlds/'+id+'.world.php','utf8')).split('\n').slice(1).join('\n'));
 assert.equal(w.published,release.release);assert.equal(new URLSearchParams(r.url).get('rev'),String(w.published));assert.equal(w.versions[w.published].digest,release.digest);
 assert.ok(release.refreshed&&release.studioReopened&&release.runtimeReopened);
 const p=play.worlds.find(p=>p.id===id);assert.ok(p?.teamSaveUnchanged&&p.playtest&&p.movementMeters>2);assert.equal(p.revision,w.published);
 assert.equal(r.guardians.length,12);assert.equal(r.geometry.arenas.length,12);
 assert.deepEqual(r.guardians.map(g=>g.id),GAMEPLAY_STATES.map(g=>g.bossId));assert.deepEqual(r.guardians.map(g=>g.biome),GAMEPLAY_STATES.map(g=>g.biome));
 assert.ok(r.guardians.every(g=>g.resolved&&g.rehearsalRewards===0&&g.phases.length===3&&g.phases.every(b=>b.recovery)));
 assert.equal(r.campaignStaging.mission,GAMEPLAY_STATES[0].missionId);
 assert.ok(r.campaignStaging.earnedReward&&r.campaignStaging.officerDistance<3);
 const clear=r.geometry.arenas.filter(a=>a.center&&a.reachable&&a.lanes>=4).length,plots=r.geometry.buildable.filter(a=>a.clear&&a.reachable).length,resources=r.geometry.resources.filter(a=>a.reachable).length;
 assert.ok(r.geometry.spawnDry);assert.equal(clear,12);assert.ok(plots>0);assert.equal(resources,r.geometry.resources.length);assert.ok(r.construction.placed.every(p=>p.placed));assert.ok(r.construction.collection.every(p=>p.credited&&p.consumed));
 assert.deepEqual(r.errors,[]);assert.deepEqual(r.mutations,[]);
 for(const key of shots){
  const path=folder+'/'+key+'.jpg',meta=await sharp(path).metadata(),stats=await sharp(path).stats();assert.ok(meta.width>220&&meta.height>120&&stats.entropy>3,id+' '+key+' empty/unreadable');
  checks.push({world:id,view:key,width:meta.width,height:meta.height,entropy:+stats.entropy.toFixed(2)});
 }
 const sub=await sharp(folder+'/overview.jpg').resize(40,25).removeAlpha().raw().toBuffer();thumbs.push(sub);
 for(const [region,s] of Object.entries(r.measurements)){assert.ok(s.n>=60&&s.median>0&&s.max>=s.p95);metrics.push({name:w.name,region,...s});}
 geometry.push(r.terrainDigest);ids.push(id);
 rows.push({name:w.name,id,revision:w.published,date:w.versions[w.published].saved,entities:w.versions[w.published].project.worlds.main.entities.length,digest:release.digest,terrain:r.terrainDigest,cells:r.geometry.cells,clear,plots,resources,lanes:Math.min(...r.geometry.arenas.map(a=>a.lanes)),movement:p.movementMeters,range:[r.geometry.minHeight,r.geometry.maxHeight],campaignStaging:r.campaignStaging});
}
assert.equal(new Set(geometry).size,5);assert.deepEqual(play.teamWrites,[]);assert.deepEqual(play.errors,[]);
const visualDistances=[];for(let i=0;i<5;i++)for(let j=0;j<i;j++){const a=thumbs[i],b=thumbs[j];visualDistances.push({worlds:[ids[i],ids[j]],meanPixelDifference:+(a.reduce((sum,v,k)=>sum+Math.abs(v-b[k]),0)/a.length).toFixed(2)});}
const review={canonical,captures:checks,worlds:rows,betweenWorldOverviews:visualDistances,performance:{scenes:metrics.length,intervals:metrics.reduce((sum,s)=>sum+s.n,0),withinBudget:metrics.filter(s=>s.p95<=16.67).length,worstP95:Math.max(...metrics.map(s=>s.p95)),worstInterval:Math.max(...metrics.map(s=>s.max))}};
await writeFile(root+'/review.json',JSON.stringify(review,null,2)+'\n');
const gen=(file,s)=>writeFile(docs+'ZGE_23_'+file+'.md',s+'\n');
const base='http://127.0.0.1:8790/';
await gen('WORLD_REGISTRY',`# Published world registry

Start the local PHP application with \`npm run dev\` and open the [World Library](${base}#worlds). Published definitions below are durable repository data. Each variation's complete history and Studio covers live at \`games/zeknova/worlds/<world-id>.world.php\`.

| Name | World ID | Published revision | Authored entities | Saved UTC | Access |
| --- | --- | ---: | ---: | --- | --- |
| ZekNova | zeknova | 0 | 2 project overrides | Baseline | [Campaign](${base}?game=zeknova) · [Studio](${base}examples/studio/) |
${rows.map(w=>`| ${w.name} | ${w.id} | ${w.revision} | ${w.entities} | ${w.date} | [Explore](${base}?game=zeknova&world=${w.id}&rev=${w.revision}) · [Studio](${base}examples/studio/?world=${w.id}) |`).join('\n')}

The canonical editor file is \`games/zeknova/project.json\`. World Library revision management permits access to older published snapshots and local restoration to a new draft. World definition and terrain digests are recorded in [the independent evidence readback](evidence/zge23/review.json).`);
await gen('PERFORMANCE_REPORT',`# Runtime frame intervals

Apple M1 Pro, Playwright Chromium, Metal and the native WebGPU renderer. The game ran at a 1280 × 800 CSS viewport with device scale factor 1. The survey first travels to the selected biome and then selects its survey camera. Each scene records 102 main-camera rendering calls. Discarding the leading warm-up gives 89 frame intervals. Quantiles use nearest rank. UI capture, image encoding and guardian health staging occur outside that interval window.

| World | Biome | Median ms | p95 ms | Worst ms | Renderer-reported memory MiB |
| --- | --- | ---: | ---: | ---: | ---: |
${metrics.map(m=>`| ${m.name} | ${m.region} | ${m.median.toFixed(2)} | ${m.p95.toFixed(2)} | ${m.max.toFixed(2)} | ${(m.memory.total/1048576).toFixed(1)} |`).join('\n')}

**60 FPS tail gate — ${review.performance.withinBudget===25?'PASS':'FAIL'}.** ${review.performance.withinBudget} of 25 scenes met p95 ≤ 16.67 ms over ${review.performance.intervals} measured intervals.

| World | Slowest sampled biome by p95 | p95 ms |
| --- | --- | ---: |
${rows.map(w=>{const m=metrics.filter(m=>m.name===w.name).sort((a,b)=>b.p95-a.p95)[0];return `| ${w.name} | ${m.region} | ${m.p95.toFixed(2)} |`;}).join('\n')}

ZGE-22 measured a 19.3 ms p95 for its full Forest combat scenario. These survey samples exercise different workloads. They establish absolute frame-time performance in the five variations. A like-for-like regression comparison and sustained combat/streaming profiles remain open. Memory values are reported by Three.js and exclude the browser process heap and untracked GPU driver allocations.`);
await gen('PERSISTENCE_CERTIFICATION',`# Local persistence certification

**PASS for world definitions, publication, reopening and isolation.** The original project SHA-256 before and after the milestone was \`${canonical}\`.

The first Verdant Reclamation publication and restart occurred before the other world recipes ran. PHP and Chromium were closed and relaunched. The new browser opened the released revision through the game and Studio. The original gate evidence records distinct local server addresses, content digest, object count and timestamp. [Verdant restart](evidence/zge23/zeknova-verdant-reclamation/restart.json)

All five worlds then underwent two controlled Studio edits. The first reserved a site for the player's stock exchange. The second added an obtainable credit reserve and increased the Highlands iron deposit. Ancient Convergence also gained its three-station alignment trail. After each draft save the previous published digest still matched. Studio reloaded the draft before it was published, and other world heads retained their previous revisions. Two full server/browser restart passes reopened all five releases. [Civic-site revision pass](evidence/zge23/civic-plaza-restart.json) · [Final release pass](evidence/zge23/release-restart.json)

| World | Published r | SDK project digest | Native height-grid digest after refresh |
| --- | ---: | --- | --- |
${rows.map(w=>`| ${w.name} | ${w.revision} | \`${w.digest}\` | \`${w.terrain}\` |`).join('\n')}

The registry suite covers create, duplicate, publish, historical read, restore, wrong world, unknown assets, wrong guardian biome, stale concurrent save, cross-world project rejection, corrupted stored content and a leftover incomplete temporary file at restart. Production reads exclude drafts and reject authoring. The test uses a disposable registry. A power-loss/filesystem durability experiment is outside this process-restart result.

Studio playtests were launched from five live editors under a nested application route while the browser held a real enrolled team session. The native resource collection changed the synthetic officer's balance. Comparing the real team save before and after each visit yielded identical results. No team mutation reached the network. [Playtest evidence](evidence/zge23/studio-playtests.json)`);
console.log(JSON.stringify(review.performance));
