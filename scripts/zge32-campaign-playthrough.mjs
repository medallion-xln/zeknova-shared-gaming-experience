/**
 * ZGE-32 — the campaign, played end to end in regular mode.
 *
 * Not the QA demo states: this boots the shipping game, enlists, launches, and
 * then works through all twelve missions in campaign order the way the game
 * asks for them — travel to each AO, recover resources, clear hostiles, raise
 * the mission's project in every biome — and lets BossEncounterDirector start
 * each Guardian encounter on its own readiness check.
 *
 * This automated pilot uses assisted travel, staged enemies, replenished
 * construction supplies, health and ammunition, and shortened cooldowns.
 * --sentinel-v3 also tests the in-game approval button, adds native hit
 * events for faster combat, checks the finale and reloads the saved campaign.
 * The driver never writes defeat flags, readiness or mission completion.
 */
import { chromium } from 'playwright';
import { writeFile, mkdir } from 'node:fs/promises';
import { authorityServer } from '../tests/helpers/authority-server.mjs';
import { CAMPAIGN_TIERS, MISSION_OBJECTIVES, bossReadiness, objectiveComplete } from '../src/game/Missions.js';
import { bossEncounterDecision, activeCampaignMission } from '../src/game/BossEncounterDirector.js';
import { BOSS_CONFIGS } from '../src/game/BossSystem.js';

const ORDER = CAMPAIGN_TIERS.flatMap(tier => tier.missions.map(mission => mission.id));
const BOSS_FOR = Object.fromEntries(Object.values(BOSS_CONFIGS).map(config => [config.missionId, config]));
const LIMIT = Number(process.env.ZGE32_MISSIONS ?? ORDER.length);
const FIGHT_SECONDS = Number(process.env.ZGE32_FIGHT_SECONDS ?? 900);
const sentinel = process.argv.includes('--sentinel-v3');
const out = new URL(sentinel ? '../output/sentinel-v3/' : '../docs/engine/evidence/zge32/', import.meta.url);
await mkdir(out, { recursive: true });

const server = await authorityServer({ enabled: false });
const browser = await chromium.launch({ args: ['--use-angle=metal', '--autoplay-policy=no-user-gesture-required'] });
const page = await browser.newPage({ viewport: { width: 1000, height: 700 } });
const report = { mode: 'regular', missions: [], issues: [], errors: [], console: [] };
const save = () => writeFile(new URL('playthrough.json', out), JSON.stringify(report, null, 2) + '\n');
const issue = (where, what, detail) => { report.issues.push({ where, what, ...detail }); console.log('  ISSUE  ' + where + ': ' + what); };

page.on('pageerror', error => { report.errors.push(error.message); console.log('  PAGEERROR ' + error.message.slice(0, 160)); });
page.on('console', message => {
  if (message.type() !== 'error') return;
  const text = message.text().slice(0, 300);
  if (/THREE\.(WARNING|Clock)/.test(text)) return;
  report.console.push(text);
});

const context = () => page.evaluate(() => ZekNovaGame.getMissionContext());
const snapshot = () => page.evaluate(() => {
  const g = ZekNovaGame, m = g.bossManager;
  return {
    active: Boolean(m?.active), bossId: m?.config?.id ?? null, phase: m?.phase?.id ?? null,
    bossHealth: Number(m?.boss?.userData?.health ?? 0), maxHealth: Number(m?.maxHealth ?? 0),
    playerHealth: Number(g.player?.health ?? 0), mode: g.mode, paused: Boolean(g.paused),
    director: globalThis.ZekNovaBossEncounter ? { state: ZekNovaBossEncounter.state, reason: ZekNovaBossEncounter.reason } : null,
    defeats: { ...(g.missionStats?.bossDefeats ?? {}) },
  };
});

function install(accelerate) {
  const AO = { forest: -72, desert: -36, highlands: 0, arctic: 36, wetlands: 72 };
  const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
  const g = () => globalThis.ZekNovaGame;
  // zkAOAt bands the world by x alone, so an AO is a 36m-wide strip at any z.
  const inAO = (id, x) => Math.abs(x - AO[id]) < 18;
  const statOf = (id, key) => Number(g().missionStats.biomeStats?.[id]?.[key] ?? 0);

  async function frames(count = 3) { for (let i = 0; i < count; i += 1) await new Promise(r => requestAnimationFrame(r)); }

  async function travel(id) {
    const game = g(), spawn = game.terrain.findSafeSpawn(AO[id], 0);
    game.player.clearControls?.(); game.player.setMoveTarget?.(null); game.player.velocity.set(0, 0, 0);
    game.player.group.position.copy(spawn);
    game.paused = false; game.diplomacyShown = true; game.diplomacyOutcome = game.diplomacyOutcome || 'share';
    await frames(6); await wait(300);
    return { id, at: { x: Math.round(spawn.x), z: Math.round(spawn.z) }, visited: [...(game.missionStats.biomeVisited ?? [])] };
  }

  function economy() {
    Object.assign(g().simulation.resources, { energy: 1200, water: 1200, minerals: 1600, iron: 1200, biomass: 1200, timber: 1600, data: 900, credits: 2000, trust: 70 });
  }

  function stand(x, z) {
    const game = g(), spot = game.terrain.findSafeSpawn(x, z);
    game.player.group.position.copy(spot);
    game.player.velocity.set(0, 0, 0);
  }

  // The late-campaign types are gated on utility reach: corporate_hq wants a
  // Solar Grid within 30m and Water Works and a Comms Hub within 36m. When a
  // site cannot be found, the building manager says which connection is
  // missing, so repair the grid first — which is what a player does when a
  // raider levels the hub.
  const LABEL_TO_TYPE = { 'Solar Grid': 'power', 'Water Works': 'water', 'Communications Hub': 'communications' };

  async function place(id, type) {
    const game = g(), terrain = game.terrain, buildings = game.buildings;
    economy();
    game.zeknovanAidCooldownUntil = 0;
    game.selectBuild(type);
    for (let dx = -17; dx <= 17; dx += 1.5) {
      for (let dz = -34; dz <= 34; dz += 1.5) {
        const x = AO[id] + dx, z = dz;
        if (!inAO(id, x)) continue;
        if (!buildings.isValidSite(type, x, z, terrain)) continue;
        stand(x, z + 4);
        await frames(2);
        game.selectBuild(type);
        const placed = buildings.place({ x, z }, game.simulation.resources, terrain);
        if (placed) { await wait(380); return { type, biome: id, x, z }; }
      }
    }
    return null;
  }

  function missingConnection(id, type) {
    const game = g(), buildings = game.buildings, terrain = game.terrain;
    let label = '';
    for (let dx = -16; dx <= 16; dx += 4) {
      for (let dz = -16; dz <= 16; dz += 4) {
        buildings.isValidSite(type, AO[id] + dx, dz, terrain);
        const requirement = String(buildings.lastConnectionRequirement ?? '');
        if (!requirement) continue;
        for (const name of Object.keys(LABEL_TO_TYPE)) if (requirement.includes(name)) { label = name; return LABEL_TO_TYPE[label]; }
      }
    }
    return null;
  }

  async function build(id, type) {
    const repairs = [];
    for (let attempt = 0; attempt < 4; attempt += 1) {
      const placed = await place(id, type);
      if (placed) return repairs.length ? { ...placed, repairs } : placed;
      const utility = missingConnection(id, type);
      if (!utility || utility === type) break;
      const repair = await place(id, utility);
      repairs.push({ utility, placed: Boolean(repair), at: repair ? { x: repair.x, z: repair.z } : null });
      if (!repair) break;
    }
    return { type, biome: id, placed: false, repairs, requirement: missingConnection(id, type) };
  }

  // Mission resources come from terrain.resourceNodes via collectResource, not
  // from chopping: that is where aoResourceCollected is incremented. Missions 2
  // and 3 inject their own node kinds (filtrationUnit, relayUnit) while they are
  // the active mission, so prefer those when they exist.
  async function resources(id, count) {
    const game = g();
    await travel(id);
    for (let sweep = 0; sweep < 14; sweep += 1) {
      if (Number(game.aoResourceCollected?.[id] ?? 0) >= count) break;
      game.updateResourceInteraction?.();
      await wait(240);
      const nodes = (game.terrain.resourceNodes ?? []).filter(node => node.visible && inAO(id, node.position.x));
      const special = nodes.filter(node => node.userData.filtrationUnit || node.userData.relayUnit);
      const pick = (special.length ? special : nodes)[0];
      if (!pick) { await wait(400); continue; }
      stand(pick.position.x, pick.position.z + 1.6);
      await frames(2);
      game.collectResource(pick);
      await wait(320);
    }
    return { biome: id, collected: Number(game.aoResourceCollected?.[id] ?? 0), nodes: (g().terrain.resourceNodes ?? []).filter(n => n.visible && inAO(id, n.position.x)).length };
  }

  async function chop(id, count) {
    const game = g();
    while (statOf(id, 'treesChopped') < count) {
      const tree = game.terrain.harvestableTrees.find(item => item.visible && !item.userData.falling && inAO(id, item.position.x));
      if (!tree) break;
      stand(tree.position.x, tree.position.z + 2);
      for (let swing = 0; swing < 16 && tree.visible && !tree.userData.falling; swing += 1) { game.chopTree(tree); await wait(250); }
      await wait(500);
    }
    return { biome: id, treesChopped: statOf(id, 'treesChopped') };
  }

  async function mine(id, count) {
    const game = g();
    while (statOf(id, 'rocksMined') < count) {
      const rock = game.terrain.mineableRocks.find(item => item.visible && inAO(id, item.position.x));
      if (!rock) break;
      stand(rock.position.x, rock.position.z + 2);
      for (let strike = 0; strike < 10 && rock.visible; strike += 1) { game.miningCooldownRemaining = 0; game.mineRock(rock); await wait(300); }
      await wait(320);
    }
    return { biome: id, rocksMined: statOf(id, 'rocksMined') };
  }

  async function powerUps(id, count) {
    const game = g();
    for (let sweep = 0; sweep < 12 && statOf(id, 'powerUpsCollected') < count; sweep += 1) {
      const node = (game.powerUps ?? game.terrain.powerUps ?? []).find(item => item?.visible && inAO(id, item.position.x));
      if (!node) { await wait(500); continue; }
      stand(node.position.x, node.position.z + 1.4);
      await frames(2);
      game.collectPowerUp(node);
      await wait(320);
    }
    return { biome: id, powerUpsCollected: statOf(id, 'powerUpsCollected') };
  }

  // Credit is recorded in the updateEnemies wrapper, once per corpse, at the
  // corpse's own position. So the kill has to be a live hostile standing in the
  // AO, and the frame after it dies has to run.
  async function clear(id, count) {
    const game = g();
    const rounds = [];
    for (let round = 0; round < count * 3 + 4 && statOf(id, 'enemiesDefeated') < count; round += 1) {
      await travel(id);
      let enemy = game.enemies.find(item => item.visible && Number(item.userData.health) > 0 && inAO(id, item.position.x) && !item.userData.biomeDefeatRecorded);
      if (!enemy) enemy = game.spawnEnemy(true, 'stalker');
      if (!enemy || Number(enemy.userData.health) <= 0) { rounds.push({ spawn: 'failed' }); await wait(600); continue; }
      enemy.position.set(AO[id] + 3, game.terrain.heightAt(AO[id] + 3, 0), 0);
      enemy.userData.hostile = true;
      enemy.visible = true;
      await frames(2);
      const before = statOf(id, 'enemiesDefeated');
      for (let shot = 0; shot < 80 && Number(enemy.userData.health) > 0; shot += 1) {
        game.damageWeaponTarget(enemy, 24, 0xffffff, 'singularity');
        await wait(55);
      }
      // Let the frame that books the corpse actually run.
      await frames(6); await wait(420);
      rounds.push({ health: Number(enemy.userData.health), at: Math.round(enemy.position.x), credited: statOf(id, 'enemiesDefeated') - before });
    }
    return { biome: id, enemiesDefeated: statOf(id, 'enemiesDefeated'), rounds };
  }

  // Aid projects are ordinary buildings with zek_* types, gated by a cooldown.
  async function aid(id, keys) {
    const game = g();
    await travel(id);
    for (const key of keys) {
      game.zeknovanAidCooldownUntil = 0;
      const placed = await build(id, key);
      if (placed && placed.placed !== false) return { biome: id, project: key, ...placed };
    }
    return { biome: id, placed: false, tried: keys.length };
  }

  // One burst of real firing at the Guardian, from the player's own weapon path.
  async function fire(seconds) {
    const game = g(), manager = game.bossManager;
    const log = { phases: [], shots: 0, specials: 0, rescues: 0, from: Number(manager?.boss?.userData?.health ?? 0) };
    const until = performance.now() + seconds * 1000;
    let phase = manager?.phase?.id ?? null;
    while (performance.now() < until) {
      if (!manager.active || !manager.boss) break;
      const boss = manager.boss, player = game.player;
      const dx = boss.position.x - player.group.position.x, dz = boss.position.z - player.group.position.z;
      const span = Math.hypot(dx, dz) || 1;
      if (span > 11 || span < 5) {
        const target = 8;
        const x = boss.position.x - (dx / span) * target, z = boss.position.z - (dz / span) * target;
        player.group.position.set(x, game.terrain.heightAt(x, z), z);
      }
      player.group.rotation.y = Math.atan2(dx, dz);
      game.selectWeapon?.('thunderclaw');
      const weapons = game.weaponState;
      weapons.thunderMode = 'rocket';
      weapons.ammo.thunderclaw.rockets = Math.max(12, Number(weapons.ammo.thunderclaw.rockets ?? 0));
      weapons.ammo.thunderclaw.mag = 80;
      game.minigunCooldownUntil = 0; game.rocketCooldownUntil = 0; game.rifleCooldownUntil = 0;
      game.paused = false;
      game.attack();
      // Accelerated integration pass only. Preserve encounter logic, server
      // acknowledgements and phase changes, but inject extra native hits.
      if (accelerate && manager.active && manager.boss && manager.elapsed > 1) {
        game.damageWeaponTarget(boss, Math.min(220, manager.maxHealth / 36), 0x84ffee, 'voidsting');
      }
      log.shots += 1;
      if (Number(game.specialAttackGauge ?? 0) >= 100) { game.specialAttack?.(); log.specials += 1; }
      if (game.player.health < 30) { game.player.health = 100; log.rescues += 1; game.updateHud?.(true); }
      const now = manager.phase?.id ?? null;
      if (now !== phase) { log.phases.push({ id: now, bossHealth: Number(boss.userData.health) }); phase = now; }
      await wait(240);
    }
    log.to = Number(manager?.boss?.userData?.health ?? 0);
    log.active = Boolean(manager.active);
    return log;
  }

  globalThis.ZGE32 = { travel, build, place, resources, chop, mine, powerUps, clear, aid, fire, economy, AO };
  return Object.keys(globalThis.ZGE32);
}


// Fight whatever Guardian is standing until it dies, it stops taking damage, or
// the cap is hit. A fixed wall clock was wrong: the later Guardians carry twice
// the health of the first, and walking away from a live encounter leaves the
// next mission fighting the last one's Guardian.
async function fightUntilDone(label, row) {
  const bursts = [];
  const started = Date.now();
  let lowest = Infinity, stalledSeconds = 0;
  while (Date.now() - started < FIGHT_SECONDS * 1000) {
    const burst = await page.evaluate(seconds => ZGE32.fire(seconds), 10);
    bursts.push(burst);
    if (!burst.active) break;
    if (burst.to >= lowest) stalledSeconds += 10; else { stalledSeconds = 0; lowest = burst.to; }
    if (stalledSeconds >= 70) { issue(label, 'the Guardian stopped taking damage with ' + Math.round(burst.to) + ' hp left', { phase: (await snapshot()).phase, burst }); break; }
  }
  const summary = {
    bursts: bursts.length, seconds: Math.round((Date.now() - started) / 1000),
    phases: bursts.flatMap(b => b.phases), shots: bursts.reduce((n, b) => n + b.shots, 0),
    specials: bursts.reduce((n, b) => n + b.specials, 0), rescues: bursts.reduce((n, b) => n + b.rescues, 0),
    lastHealth: bursts.at(-1)?.to ?? null, stillActive: bursts.at(-1)?.active ?? false,
  };
  if (row) row.fight = summary;
  if (summary.stillActive) issue(label, 'the Guardian was still standing after ' + summary.seconds + 's', { fight: summary });
  return summary;
}

// Use the player-facing R1 control when the local service plan matches this mission.
// Already served sites may still need a local structure for the five-biome checklist.
async function tryUtility({biome,key}) {
  if(!['power','water','communications'].includes(key)) return null;
  await page.evaluate(async id=>{
    await ZGE32.travel(id);
    ZGE32.economy();
    if(!ZekNovaGame.paused) ZekNovaGame.togglePause();
  },biome);
  await page.locator('[data-tab=overview]').click();
  await page.locator('[data-tab=sentinel]').click();
  await page.waitForFunction(()=>ZekNovaSentinelV3.status().phase==='ready');
  const status=()=>page.evaluate(()=>ZekNovaSentinelV3.status());
  const before=await status();
  report.plans.push({biome,key,offer:before.offer?.type,coverageGaps:before.review.missing,projects:before.review.projects});
  if(before.offer?.type!==key) {
    console.log('  manual build',biome,key,await page.locator('[data-sentinel-version]').innerText());
    await page.evaluate(()=>ZekNovaGame.togglePause());
    return null;
  }
  if(!report.orders.length) await page.screenshot({path:new URL('approval.png',out).pathname});
  await page.locator('[data-v3-build]').click();
  const after=await status();
  if(after.completed!==before.completed+1 || after.lastOrder.type!==key) throw Error('V3 did not execute '+key+' in '+biome);
  report.orders.push(after.lastOrder);
  console.log('  V3 built',biome,key);
  return {...after.lastOrder,biome,via:'v3'};
}

try {
  await page.goto(server.base + '?game=zeknova&webgl=1');
  await page.getByRole('textbox', { name: 'Callsign', exact: true }).fill('ZGE32 Pilot');
  await page.getByRole('textbox', { name: 'Email', exact: true }).fill('zge32@example.invalid');
  await page.getByRole('textbox', { name: 'New team name', exact: true }).fill('Playthrough');
  await page.getByRole('button', { name: 'COMPLETE ENLISTMENT', exact: true }).click();
  await page.getByRole('button', { name: 'LAUNCH ZEKNOVA', exact: true }).click();
  await page.waitForFunction(() => !!globalThis.ZekNovaGame?.sound && !document.querySelector('#zeknova-startup-cover'), null, { timeout: 180000 });
  await page.locator('#viewport canvas').focus();
  if(!sentinel) await page.keyboard.press('j');
  await page.waitForFunction(() => !!globalThis.ZekNovaBossEncounter, null, { timeout: 60000 });
  if (sentinel) {
    const training=page.getByRole('complementary',{name:'Field training'});
    if(await training.isVisible()){
      await training.getByText('Leave training early').click();
      await training.getByRole('button',{name:'Skip training and begin patrol'}).click();
    }
    const share=page.locator('[data-diplomacy="share"]');
    if(await share.isVisible()) await share.click();
    report.assists=['travel and positioning','construction resources and cooldowns','enemy staging','health and ammunition refills','extra native damage events'];
    report.orders=[];
    report.plans=[];
  }
  await page.evaluate(install,sentinel);
  await page.evaluate(() => { const g = ZekNovaGame; g.diplomacyShown = true; g.diplomacyOutcome = 'share'; g.paused = false; ZGE32.economy(); });
  report.boot = await snapshot();
  if(sentinel) await page.waitForFunction(()=>ZekNovaSentinelV3.status().tier==='R1_LIMITED');
  console.log('booted:', JSON.stringify(report.boot.director));

  for (const missionId of ORDER.slice(0, LIMIT)) {
    const config = BOSS_FOR[missionId];
    const row = { missionId, boss: config?.id ?? null, bossName: config?.name ?? null, biome: config?.biome ?? null, steps: [], startedAt: Date.now() };
    report.missions.push(row);
    console.log('\n=== ' + missionId + ' — ' + (config?.name ?? 'no Guardian'));

    // Never start a mission with the previous Guardian still alive.
    const standing = await snapshot();
    if (standing.active) {
      issue(missionId, 'an earlier encounter was still live at the start of this mission', { bossId: standing.bossId, health: standing.bossHealth });
      row.inherited = await fightUntilDone(missionId + ' (inherited ' + standing.bossId + ')', null);
    }

    for (let pass = 0; pass < 3; pass += 1) {
      const readiness = bossReadiness(missionId, await context());
      row.readiness = { ready: readiness.ready, missing: readiness.missing.map(item => item.label + ' ' + item.value + '/' + item.target) };
      if (readiness.ready) break;
      for (const objective of MISSION_OBJECTIVES[missionId] ?? []) {
        const live = bossReadiness(missionId, await context());
        if (!live.missing.some(item => item.label === objective.label)) continue;
        if (objective.kind === 'biomeVisit') row.steps.push({ visit: await page.evaluate(id => ZGE32.travel(id), objective.biome) });
        else if (objective.kind === 'biomeResource') row.steps.push({ resources: await page.evaluate(([id, n]) => ZGE32.resources(id, n), [objective.biome, objective.target]) });
        else if (objective.kind === 'biomeStat' && objective.key === 'enemiesDefeated') row.steps.push({ clear: await page.evaluate(([id, n]) => ZGE32.clear(id, n), [objective.biome, objective.target]) });
        else if (objective.kind === 'biomeStat' && objective.key === 'treesChopped') row.steps.push({ chop: await page.evaluate(([id, n]) => ZGE32.chop(id, n), [objective.biome, objective.target]) });
        else if (objective.kind === 'biomeStat' && objective.key === 'rocksMined') row.steps.push({ mine: await page.evaluate(([id, n]) => ZGE32.mine(id, n), [objective.biome, objective.target]) });
        else if (objective.kind === 'biomeStat' && objective.key === 'powerUpsCollected') row.steps.push({ powerUps: await page.evaluate(([id, n]) => ZGE32.powerUps(id, n), [objective.biome, objective.target]) });
        else if (objective.kind === 'biomeBuilding') {
          const placed = (sentinel && await tryUtility(objective)) || await page.evaluate(([id, type]) => ZGE32.build(id, type), [objective.biome, objective.key]);
          row.steps.push({ build: placed });
          if (placed?.placed === false) issue(missionId, 'no valid site for ' + objective.key + ' in the ' + objective.biome + ' AO', { objective: objective.label, requirement: placed.requirement, repairs: placed.repairs });
        } else if (objective.kind === 'biomeEither') {
          const project = await page.evaluate(([id, keys]) => ZGE32.aid(id, keys), [objective.biome, objective.keys]);
          row.steps.push({ aid: project });
          if (project?.placed === false) issue(missionId, 'no aid project could be placed in the ' + objective.biome + ' AO', { objective: objective.label, tried: objective.keys });
        }
      }
    }

    const readiness = bossReadiness(missionId, await context());
    row.readiness = { ready: readiness.ready, missing: readiness.missing.map(item => item.label + ' ' + item.value + '/' + item.target) };
    if (!readiness.ready) { issue(missionId, 'prerequisites could not be satisfied', { missing: row.readiness.missing }); await save(); break; }
    console.log('  prerequisites complete');

    if (!config) { await save(); continue; }
    await page.evaluate(id => ZGE32.travel(id), config.biome);
    try {
      await page.waitForFunction(() => ZekNovaGame.bossManager?.active === true, null, { timeout: 45000 });
    } catch {
      row.directorAtStall = (await snapshot()).director;
      // Why the director disagrees: recompute its own decision here, and list
      // which objective of which mission it thinks is outstanding.
      const live = await context();
      const decision = bossEncounterDecision(live);
      const active = activeCampaignMission(live);
      row.decision = { state: decision.state, reason: decision.reason, mission: decision.mission?.id ?? null };
      row.activeMission = active?.id ?? null;
      row.outstanding = active ? (active.subObjectives ?? []).filter(objective => !objectiveComplete(objective, live)).map(objective => objective.label) : [];
      row.buildings = await page.evaluate(() => (ZekNovaGame.buildings?.records ?? []).map(record => ({ type: record.type, x: Math.round(record.x), z: Math.round(record.z), health: Number(record.health ?? 1000) })));
      issue(missionId, 'the encounter never started with prerequisites complete', { director: row.directorAtStall, decision: row.decision, activeMission: row.activeMission, outstanding: row.outstanding });
      await save(); continue;
    }
    row.encounter = await snapshot();
    if(sentinel && ['grid','population','tower-ring'].includes(missionId)) {
      await page.waitForTimeout(1100);
      await page.screenshot({path:new URL(missionId+'.png',out).pathname});
    }
    console.log('  encounter active: ' + row.encounter.bossId + ' at ' + row.encounter.maxHealth + ' hp');

    await fightUntilDone(missionId, row);
    if (row.fight.stillActive) {
      await save();
      throw Error('Encounter timed out at ' + missionId + '. Stopped before advancing with an active Guardian.');
    }
    row.after = await snapshot();
    if(sentinel) {
      row.v3=await page.evaluate(()=>ZekNovaSentinelV3.status().tier);
      if(row.v3!=='R1_LIMITED') throw Error('Sentinel authority lost at '+missionId);
    }
    row.defeated = Object.prototype.hasOwnProperty.call(row.after.defeats ?? {}, missionId);
    if (row.defeated) {
      // The director ticks every 200ms; give it a few ticks to notice, then
      // make sure the campaign actually moved on rather than sitting on a
      // defeated Guardian.
      await page.waitForTimeout(2500);
      row.settled = (await snapshot()).director;
      if (row.settled?.state === 'BOSS_ACTIVE') issue(missionId, 'the director still reports the Guardian active after its defeat', { director: row.settled });
      row.grade = row.after.defeats[missionId]?.grade ?? null;
      row.telemetry = row.after.defeats[missionId]?.telemetry ?? null;
    }
    row.seconds = Math.round((Date.now() - row.startedAt) / 1000);
    if (!row.defeated) issue(missionId, 'the Guardian was not registered as defeated', { fight: row.fight, after: row.after });
    else console.log('  defeated in ' + row.seconds + 's, grade ' + row.grade + ', ' + row.fight.phases.length + ' phase changes, ' + row.fight.shots + ' shots, ' + row.fight.specials + ' specials');
    await save();
  }

  if(sentinel && LIMIT===ORDER.length) {
    const required = new Set(Object.values(MISSION_OBJECTIVES).flat()
      .filter(o=>o.kind==='biomeBuilding' && ['power','water','communications'].includes(o.key))
      .map(o=>o.biome+'/'+o.key));
    for(const row of report.missions) for(const {build} of row.steps) {
      if(build?.via==='v3') required.delete(build.biome+'/'+build.type);
    }
    if(required.size) issue('utilities','Regional builds bypassed Sentinel Grid',{missing:[...required]});
    const finale=page.locator('.zk-finale');
    await finale.waitFor({timeout:30000});
    const arrival=finale.locator('.zk-arrival-film');
    await arrival.waitFor();
    await page.waitForFunction(()=>document.querySelector('.zk-arrival-film')?.currentTime>=17);
    await page.screenshot({path:new URL('arrival.png',out).pathname});
    await finale.locator('.zk-finale-close').waitFor({timeout:16000});
    report.ending=await finale.innerText();
    await page.screenshot({path:new URL('finale.png',out).pathname});
    await page.evaluate(()=>ZekNovaGame.save());
    await page.waitForFunction(()=>ZGE.persistence().state==='saved');
    // A same-profile reload used to hide missing server-side objective counts.
    // Keep the session cookie but remove browser storage in this isolated fixture.
    const regions = () => page.evaluate(()=>({
      counts:{...ZekNovaGame.aoResourceCollected}, secured:[...ZekNovaGame.completedAOs].sort(),
    }));
    report.beforeReturn=await regions();
    await page.evaluate(()=>{localStorage.clear();sessionStorage.clear();});
    await page.reload();
    const launch=page.getByRole('button',{name:'LAUNCH ZEKNOVA'});
    await page.waitForFunction(()=>!!globalThis.ZekNovaGame || [...document.querySelectorAll('button')].some(b=>b.textContent.includes('LAUNCH ZEKNOVA')));
    if(await launch.isVisible()) await launch.click();
    await page.waitForFunction(()=>globalThis.ZekNovaGame?.planetArt?.ready&&!document.querySelector('#zeknova-startup-cover'),null,{timeout:120000});
    await page.waitForFunction(n=>Object.keys(ZekNovaGame.missionStats.bossDefeats??{}).length===n,ORDER.length);
    report.afterReturn=await regions();
    const ctx=await context();
    const outstanding=Object.values(MISSION_OBJECTIVES).flat().filter(o=>!objectiveComplete(o,ctx));
    if(outstanding.length || Object.entries(report.beforeReturn.counts).some(([k,n])=>!(report.afterReturn.counts[k]>=n)) ||
        report.beforeReturn.secured.some(k=>!report.afterReturn.secured.includes(k)))
      issue('return','Campaign lost regional progress',{outstanding});
    report.restored=await page.evaluate(orders=>({
      tier:ZekNovaSentinelV3.status().tier, revision:ZGE.persistence().revision,
      utilities:orders.filter(o=>ZekNovaGame.buildings.records.some(b=>b.id===o.id && b.type===o.type)).length
    }),report.orders);
    if(report.restored.tier!=='R1_LIMITED'||report.restored.utilities!==report.orders.length||activeCampaignMission(await context())) throw Error('Campaign did not fully restore');
    console.log('Finale and return verified',report.restored);
  }
  report.finished = await snapshot();
  report.defeated = Object.keys(report.finished.defeats ?? {}).length;
  console.log('\nGuardians defeated: ' + report.defeated + '/' + ORDER.slice(0, LIMIT).length);
  if (report.issues.length || report.errors.length || report.defeated !== ORDER.slice(0, LIMIT).length) process.exitCode = 1;
  console.log('issues: ' + report.issues.length + ', page errors: ' + report.errors.length);
} catch (error) {
  if(sentinel) await page.screenshot({path:new URL('failure.png',out).pathname}).catch(()=>{});
  report.failure = error.message;
  console.error('FAILURE ' + error.message);
  process.exitCode = 1;
} finally {
  await save();
  await browser.close();
  await server.close();
}
