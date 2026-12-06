import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { chromium } from "playwright";
import { localProjectServer } from "../tests/helpers/local-project-server.mjs";
import { decideForestDefensiveBaseline } from "../src/game/ForestDefensiveBaseline.js";
import { forestDefensiveActionContract } from "../src/world/ForestDefensiveActions.js";
import { compareForestWithPrime, forestMineralCostPoints } from "./forest-prime-comparison.mjs";
import { captureDetachedForestReserves, compareDetachedForestCommands, sweepDetachedForestFollowUp } from "./forest-repair-vs-hold.mjs";
import { scoreSolarGridAtDamage, sweepSolarGridDamage, sweepSolarGridReserves } from "./forest-solar-grid-sweep.mjs";

const metal = process.env.ZGE_BROWSER_BACKEND === "metal" && process.platform === "darwin";
const r0Diagnostics = process.env.ZGE_SENTINEL_R0 === "1";
const sweepGrid = process.env.ZGE_SWEEP_SOLAR_GRID === "1";
const sweepReserves = process.env.ZGE_SWEEP_SOLAR_GRID_RESERVES === "1";
const testFollowUp = process.env.ZGE_SOLAR_GRID_FOLLOW_UP === "1";
const sentinelRoot = process.env.ZGE_SENTINEL_ROOT;
if (sweepGrid || sweepReserves || testFollowUp) assert.ok(r0Diagnostics && sentinelRoot, "Solar Grid comparisons require the local Sentinel R0 fixture");
const browser = await chromium.launch({
  args: metal ? ["--use-angle=metal"] : ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
});
try {
  const server = await localProjectServer();
  try {
    const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    const launchUrl = server.base + "?game=zeknova&webgl=1" +
      (r0Diagnostics ? "&sentinelR0Diagnostics=1&sentinelCollector=1" : "");
    const collectorRequests = [];
    const requests = new Map();
    page.on("request", (request) => {
      if (/runtime-collector|Stage2FRuntimeCollector/.test(request.url())) collectorRequests.push(request.url());
      if (request.url().startsWith(server.base)) requests.set(new URL(request.url()).pathname.slice(1), request.url());
    });
    const recovery = page.locator(".zk-next-actions [data-recovery] article");
    const instructions = recovery.getByText(/press E to rebuild it for half cost/);
    const waypoint = page.locator(".zk-guide-waypoint");
    const hubId = "zge33-forest-hub";
    const defenseId = "zge33-forest-defense";
    const gridId = "zge33-forest-grid";
    const stormbackReward = "zge33-tower-one-reward";
    const sha256 = (bytes) => createHash("sha256").update(bytes).digest("hex");
    const commandPoints = ({ before, after, duration }) =>
      after.readiness - before.readiness - forestMineralCostPoints(before.minerals - after.minerals, after.minerals) - duration;

    async function bindFixtureSources() {
      const paths = [
        "assets/index-02987539.js", "src/main.js", "packages/zeknova-compat/src/directors.js",
        "src/game/ForestDecisionMenu.js", "src/game/ForestDefensiveCommandIntegrationV2.js",
        "src/game/ForestDefensiveBaseline.js",
        "src/world/ForestStructureRepair.js",
        "src/game/ForestIncumbentRecorder.js", "src/game/NativePerceptionProducers.js",
        "azl/zeknova-forest-defensive-action-contract-v1.js", "azl/zeknova-forest-defensive-command-contract-v2.js",
        "azl/zeknova-observation-legality-contract-v2.js", "azl/zeknova-strategic-action-catalog-v2.js",
      ].sort();
      const inventory = await Promise.all(paths.map(async (path) => {
        assert.ok(requests.has(path), `browser loaded ${path}`);
        const response = await context.request.get(requests.get(path));
        assert.ok(response.ok(), `served source is available for ${path}`);
        const served = sha256(await response.body());
        assert.equal(served, sha256(await readFile(new URL(`../${path}`, import.meta.url))), path);
        return [path, served];
      }));
      return sha256(JSON.stringify(inventory));
    }

    async function verifySentinelReplay(evidence, runtimeHash, sequence, { announce = true } = {}) {
      const replay = JSON.parse(JSON.stringify(evidence));
      assert.deepEqual(decideForestDefensiveBaseline(replay), evidence.baseline);
      assert.ok(evidence.menu.actions.some(({ legal, actionKey }) => legal && actionKey === evidence.baseline.selectedActionKey));
      if (!sentinelRoot) return;
      const importSentinel = (path) => import(pathToFileURL(resolve(sentinelRoot, "platform/game-agnostic/stage3h-r0i-observatory-v1", path)).href);
      const { recommend } = await import(pathToFileURL(resolve(sentinelRoot, "platform/game-agnostic/src/prime/root-puct.js")).href);
      const { digest } = await importSentinel("contract/record-contract.mjs");
      const { buildWindowRecord, WINDOW_EXT_ID } = await importSentinel("adapters/native-window.mjs");
      const { observation, menu } = evidence;
      const pair = compareForestWithPrime(evidence, recommend, { repairFixture: evidence.repairFixture });
      assert.deepEqual(pair.baseline, evidence.baseline);
      assert.equal(pair.comparison.computed, true);
      assert.deepEqual(pair.comparison.authority, { tier: "R0", canDispatch: false, canMutateLiveWorld: false });
      assert.equal(pair.prime.observationId, observation.observationId);
      assert.equal(pair.prime.observationQuantum, observation.quantum);
      const legalHandles = menu.actions.filter(({ legal }) => legal).map(({ actionKey }) => actionKey).sort();
      assert.deepEqual(pair.prime.ranking.map(({ actionKey }) => actionKey).sort(), legalHandles);
      assert.ok(legalHandles.includes(pair.prime.selectedActionKey));
      if (sequence === 1) {
        const hub = pair.repairOutcomes.find(({ subjectId }) => subjectId === evidence.baseline.subjectId);
        assert.ok(hub);
        assert.equal(hub.maxHealth, 1000);
        assert.equal(hub.after, hub.maxHealth);
        assert.ok(hub.healthGainPercent > 90);
        assert.equal(hub.utilitiesOnline, true);
        assert.equal(pair.prime.selectedActionKey, hub.actionKey);
        const other = pair.repairOutcomes.find((repair) => repair.subjectId !== hub.subjectId &&
          repair.after === repair.maxHealth && repair.healthGainPercent > 0 && repair.healthGainPercent < hub.healthGainPercent);
        assert.ok(other, "the model fully repairs a second target and credits its smaller health gain");
        assert.equal(other.utilitiesOnline, true);
        assert.ok(pair.prime.ranking.find(({ actionKey }) => actionKey === other.actionKey).meanValue > 0);
        console.log(`Detached repair outcomes · hub ${hub.before} → ${hub.after}/${hub.maxHealth} · other repair ${other.before} → ${other.after}/${other.maxHealth}.`);
      }
      if (sequence === 2) {
        const { structures } = evidence.detachedFixture;
        const repairFor = (id) => {
          const target = structures.find(({ recordId }) => recordId === id);
          const repair = pair.repairOutcomes.find(({ subjectId }) => subjectId === target?.subjectId);
          assert.ok(repair, `${id} remains a legal repair target`);
          assert.ok(repair.healthGainPercent > 0);
          return repair;
        };
        const defense = repairFor(defenseId);
        const grid = repairFor(gridId);
        assert.equal(defense.utilitiesOnline, false);
        assert.equal(grid.utilitiesOnline, true);
        const holdKey = pair.baseline.selectedActionKey;
        const score = (key) => pair.prime.ranking.find(({ actionKey }) => actionKey === key).meanValue;
        for (const repair of [grid, defense]) {
          const result = compareDetachedForestCommands(evidence, repair, holdKey);
          assert.deepEqual(compareDetachedForestCommands(replay, repair, holdKey), result, "detached command outcomes replay exactly");
          assert.equal(result.repair.before.defensePowerSourceId, gridId);
          const hullPoints = repair.utilitiesOnline ? repair.healthGainPercent : 0;
          assert.ok(Math.abs(score(repair.actionKey) * 200 - hullPoints - commandPoints(result.repair)) < 1e-9,
            "repair score accounts for the detached command's costs, readiness and time");
          assert.ok(Math.abs(score(holdKey) * 200 - 2 - commandPoints(result.hold)) < 1e-9,
            "hold score accounts for its authored security and detached command effects");
          console.log(`Detached native commands · ${JSON.stringify(result)}`);
        }
        assert.ok(score(defense.actionKey) < score(grid.actionKey));
        assert.ok(score(grid.actionKey) < score(holdKey));
        assert.equal(pair.prime.selectedActionKey, holdKey);
        console.log(`Destroyed hub scores · Solar Grid repair ${score(grid.actionKey).toFixed(3)} · perimeter hold ${score(holdKey).toFixed(3)} · offline defense repair ${score(defense.actionKey).toFixed(3)}.`);
      }
      assert.deepEqual(compareForestWithPrime(replay, recommend, { repairFixture: replay.repairFixture }), pair,
        "local comparison and recommendation replay exactly");
      const payload = {
        contract: "SENTINEL_ZEKNOVA_NATIVE_DECISION_WINDOW_INPUT_V1",
        contractVersion: 1,
        provenance: { kind: "synthetic-fixture", productionEligible: false, authority: "R0", runtimeBuildHash: runtimeHash },
        session: { sessionId: "zge33-local-menu-regression", sequence },
        observation: {
          observationId: observation.observationId, factionId: observation.factionId,
          quantum: observation.quantum, observationHash: digest(observation),
        },
        menu,
        prime: pair.prime,
      };
      const input = { ...payload, integrity: { inputDigest: digest(payload) } };
      const record = buildWindowRecord(input);
      assert.equal(record.extensions[WINDOW_EXT_ID].menuAssessment.ACTUAL_DECISION_OPPORTUNITY, true);
      assert.equal(record.extensions[WINDOW_EXT_ID].menuAssessment.PRIME_SELECTED_ACTION.actionKey, pair.prime.selectedActionKey);
      assert.equal(record.extensions[WINDOW_EXT_ID].incumbent.status, "INCUMBENT_ACTION_UNAVAILABLE");
      assert.equal(record.extensions[WINDOW_EXT_ID].primeIncumbentComparison.computed, false);
      assert.equal(buildWindowRecord(JSON.parse(JSON.stringify(input))).recordHash, record.recordHash);
      const primeType = menu.actions.find(({ actionKey }) => actionKey === pair.prime.selectedActionKey).actionType;
      if (announce) {
        console.log(`Local R0 decision ${sequence} · Prime ${primeType} · baseline ${pair.baseline.actionType} · exact action agreement ${pair.comparison.sameAction}.`);
        console.log(`Sentinel offline replay reproduced the local R0 menu record ${record.recordHash}.`);
      }
      return pair;
    }

    async function verifySolarGridCutoff(evidence, runtimeHash) {
      const { recommend } = await import(pathToFileURL(resolve(sentinelRoot, "platform/game-agnostic/src/prime/root-puct.js")).href);
      console.log("Sweeping each integer damage level of the living Solar Grid in the detached destroyed-hub fixture.");
      const { samples, switches, ties, boundary } = sweepSolarGridDamage(evidence, recommend, gridId);
      assert.equal(switches.length, 1, "Prime should switch exactly once as damage increases in this fixture");
      assert.equal(switches[0].selectedActionKey, switches[0].repair.actionKey);
      assert.equal(ties.length, 1, "the fixture should have a single score crossover");
      console.log(`Solar Grid sweep · ${samples} damage levels · score tie at ${ties[0].damage} · first repair at ${switches[0].damage}.`);
      for (const [index, row] of boundary.entries()) {
        const native = compareDetachedForestCommands(row.evidence, row.repair, row.holdRank.actionKey);
        assert.equal(native.repair.before.targetHealth, row.health);
        assert.equal(native.repair.before.defensePowerSourceId, gridId);
        const replay = JSON.parse(JSON.stringify(row.evidence));
        const pair = await verifySentinelReplay(replay, runtimeHash, 3 + index);
        assert.equal(pair.prime.selectedActionKey, row.selectedActionKey);
        assert.deepEqual(pair.prime.ranking.find(({ actionKey }) => actionKey === row.repair.actionKey), row.repairRank);
        assert.deepEqual(pair.prime.ranking.find(({ actionKey }) => actionKey === row.holdRank.actionKey), row.holdRank);
        const selected = pair.prime.selectedActionKey === row.repair.actionKey ? "repair" : "hold";
        console.log(`R0 cutoff · ${row.damage} damage · ${selected} · hold ${row.holdRank.meanValue.toFixed(4)} (${row.holdRank.visits} visits) · repair ${row.repairRank.meanValue.toFixed(4)} (${row.repairRank.visits} visits).`);
      }
    }

    async function verifySolarGridReserveCutoffs(evidence, runtimeHash) {
      const { recommend } = await import(pathToFileURL(resolve(sentinelRoot, "platform/game-agnostic/src/prime/root-puct.js")).href);
      console.log("Sweeping starting readiness and mineral reserves on detached copies of the destroyed-hub fixture.");
      const { summary, verification } = sweepSolarGridReserves(evidence, recommend, gridId);
      console.log(`Solar Grid reserves · ${summary.length} combinations · ${summary.filter(({ cutoff }) => cutoff === null).length} blocked.`);
      const readinessSamples = summary.filter(({ readiness, minerals }) => (readiness === 3 || readiness >= 94) && [12, 100].includes(minerals));
      const mineralSamples = summary.filter(({ readiness, minerals }) => readiness === 60 && [11, 12, 13, 18, 24, 36, 47, 48, 100, 145].includes(minerals));
      console.log(`Readiness cutoffs at 12 and 100 minerals · ${JSON.stringify(readinessSamples)}`);
      console.log(`Mineral cutoffs at readiness 60 · ${JSON.stringify(mineralSamples)}`);
      for (const [index, row] of verification.entries()) {
        if (row.repair) {
          const native = compareDetachedForestCommands(row.evidence, row.repair, row.holdRank.actionKey);
          assert.equal(native.repair.before.readiness, row.readiness);
          assert.equal(native.repair.before.minerals, row.minerals);
          assert.ok(Math.abs(row.repairRank.meanValue * 200 - row.repair.healthGainPercent - commandPoints(native.repair)) < 1e-9);
          assert.ok(Math.abs(row.holdRank.meanValue * 200 - 2 - commandPoints(native.hold)) < 1e-9);
        }
        const replay = JSON.parse(JSON.stringify(row.evidence));
        const pair = await verifySentinelReplay(replay, runtimeHash, 100 + index, { announce: false });
        assert.equal(pair.prime.selectedActionKey, row.selectedActionKey);
        assert.deepEqual(pair.prime.ranking.find(({ actionKey }) => actionKey === row.holdRank.actionKey), row.holdRank);
        if (row.repair) {
          assert.deepEqual(pair.prime.ranking.find(({ actionKey }) => actionKey === row.repair.actionKey), row.repairRank);
        } else {
          assert.deepEqual(pair.repairOutcomes, []);
          assert.equal(replay.menu.actions.find(({ actionType }) => actionType === "repair_known_structure").legalityReason, row.reason);
        }
        const selected = pair.prime.selectedActionKey === row.repair?.actionKey ? "repair" : "hold";
        console.log(`R0 reserves · readiness ${row.readiness} · minerals ${row.minerals} · damage ${row.damage} · ${selected} · hold ${row.holdRank.meanValue.toFixed(4)} · repair ${row.repairRank?.meanValue.toFixed(4) ?? row.reason}.`);
      }
    }

    async function verifySolarGridFollowUp(evidence, runtimeHash, damage) {
      const { recommend } = await import(pathToFileURL(resolve(sentinelRoot, "platform/game-agnostic/src/prime/root-puct.js")).href);
      const fixture = captureDetachedForestReserves(evidence, 60, 12);
      const below = scoreSolarGridAtDamage(fixture, recommend, gridId, 220);
      const cutoff = scoreSolarGridAtDamage(fixture, recommend, gridId, 221);
      assert.equal(below.selectedActionKey, below.holdRank.actionKey);
      assert.equal(cutoff.selectedActionKey, cutoff.repair.actionKey);
      assert.equal(cutoff.repair.before, 779);
      assert.equal(cutoff.repair.utilitiesOnline, true);
      const replayEvidence = JSON.parse(JSON.stringify(cutoff.evidence));
      for (const at of [2, 4]) {
        const options = { hit: { at, damage } };
        const outcome = compareDetachedForestCommands(cutoff.evidence, cutoff.repair, cutoff.holdRank.actionKey, options);
        assert.deepEqual(compareDetachedForestCommands(replayEvidence, cutoff.repair, cutoff.holdRank.actionKey, options), outcome);
        assert.equal(outcome.repair.impact.commandStatus, at === 2 ? "active" : "completed");
        assert.equal(outcome.hold.impact.commandStatus, "completed");
        assert.equal(outcome.repair.before.minerals, 12);
        assert.equal(outcome.repair.before.readiness, 60);
        assert.ok(outcome.hold.after.operationalStructureIds.includes(gridId));
        console.log(`Detached Solar Grid follow-up at quantum +${at} · ${JSON.stringify(outcome)}`);
      }
      console.log("Sweeping follow-up hit damage before and after Solar Grid repair completes.");
      const sweep = sweepDetachedForestFollowUp(cutoff.evidence, cutoff.repair, cutoff.holdRank.actionKey);
      console.log(`Solar Grid follow-up sweep · ${sweep.samples} timing and damage pairs · ${JSON.stringify(sweep.ranges)}`);
      const holdReplay = await verifySentinelReplay(below.evidence, runtimeHash, 200);
      const repairReplay = await verifySentinelReplay(replayEvidence, runtimeHash, 201);
      assert.equal(holdReplay.prime.selectedActionKey, below.selectedActionKey);
      assert.equal(repairReplay.prime.selectedActionKey, cutoff.selectedActionKey);
      assert.deepEqual(repairReplay.prime.ranking.find(({ actionKey }) => actionKey === cutoff.repair.actionKey), cutoff.repairRank);
      const replayRepair = repairReplay.repairOutcomes.find(({ actionKey }) => actionKey === repairReplay.prime.selectedActionKey);
      for (const { hit, outcome } of sweep.boundaries) {
        const replayOutcome = compareDetachedForestCommands(replayEvidence, replayRepair, repairReplay.baseline.selectedActionKey, { hit });
        assert.deepEqual(replayOutcome, outcome);
        const { repair, hold } = replayOutcome;
        console.log(`R0 follow-up boundary · quantum +${hit.at} · ${hit.damage} damage · repair ${repair.impact.after} at hit, ${repair.after.targetHealth} at end · hold ${hold.impact.after} at hit, ${hold.after.targetHealth} at end.`);
      }
      console.log(`R0 follow-up fixture · repair ${cutoff.repairRank.meanValue.toFixed(4)} · hold ${cutoff.holdRank.meanValue.toFixed(4)}.`);
    }

    async function registerTestRepairCrew() {
      return page.evaluate((id) => {
        const game = ZekNovaGame;
        const hub = game.buildings.records.find((record) => record.id === id);
        // The fixture supplies a crew so the native rules can expose a repair.
        ZGE.engine.world.getResource("legacy.forestCommands").registerRepairCrew({
          object: { position: { x: hub.x, y: hub.y, z: hub.z } },
        });
        return ZekNovaIdentityIntegration.registerStructure(hub).entityId;
      }, hubId);
    }

    async function observeFixtureStructure(id, statusBands) {
      await page.waitForFunction(({ id, statusBands }) => {
        const game = ZekNovaGame;
        const record = game.buildings.records.find((building) => building.id === id);
        const { entityId } = ZekNovaIdentityIntegration.registerStructure(record);
        const observer = game.player.group;
        // Let the native proximity scan sample the fixture before the terrain
        // update can push the officer away from a building near the map edge.
        observer.position.set(record.x + 2, record.y, record.z);
        game.updateResourceInteraction();
        return ZekNovaPerceptionEventIntegration.captureSnapshot().events.some((event) =>
          event.subjectId === entityId && event.eventType === "structure_observed" &&
          event.observerFactionId === observer.userData.ownerFactionId && event.sourceEntityId === observer.userData.entityId &&
          event.sourceType === "proximity_sensor" && statusBands.includes(event.payload.statusBand));
      }, { id, statusBands }, { timeout: 15000 }).catch(async (error) => {
        const detail = await page.evaluate((id) => {
          const game = ZekNovaGame;
          const record = game.buildings.records.find((building) => building.id === id);
          const { entityId } = ZekNovaIdentityIntegration.registerStructure(record);
          return {
            health: record.health, paused: game.paused, mode: game.mode,
            statuses: ZekNovaPerceptionEventIntegration.captureSnapshot().events
              .filter(({ subjectId }) => subjectId === entityId).map(({ payload }) => payload.statusBand),
          };
        }, id);
        throw new Error(`Fixture did not observe ${id} as ${statusBands.join(" or ")}: ${JSON.stringify(detail)}`, { cause: error });
      });
    }

    async function captureBaseline(includeDetachedFixture = false) {
      return page.evaluate(({ includeDetachedFixture, hubId, defenseId }) => {
        const recorder = ZGE.engine.world.getResource("legacy.incumbentRecorder");
        const game = ZekNovaGame;
        const minerals = game.simulation.resources.minerals;
        const evidence = ZGE.engine.world.getResource("legacy.forestDecisionMenu").capture();
        const { observation, menu, candidateSet } = evidence;
        const repair = candidateSet.entries.find(({ actionKey }) => actionKey === "repair_known_structure");
        const legalTargets = new Set(menu.actions.filter((action) => action.legal && action.actionType === repair.actionKey)
          .map(({ targetId }) => targetId));
        const offlineIds = new Set(game.buildings.utilityNetworkStatus().records.map(({ id }) => id));
        const structures = repair.targets.filter(({ targetId }) => legalTargets.has(targetId)).map(({ subjectId }) => {
          // Read only the legal, observed targets from the isolated test world.
          const entity = ZekNovaIdentityIntegration.registry.getEntity(subjectId);
          const recordId = entity?.sourceKey.replace(/^structure:/, "");
          const record = game.buildings.records.find(({ id }) => id === recordId);
          return { subjectId, health: record?.health, maxHealth: record?.maxHealth,
            utilitiesOnline: record ? !offlineIds.has(recordId) : undefined };
        });
        const repairFixture = { observationId: observation.observationId, legalityId: menu.legalityId, structures };
        const fixture = { ...evidence, repairFixture, commandsRecorded: recorder.snapshot().records.length,
          spentMaterials: minerals !== game.simulation.resources.minerals };
        if (includeDetachedFixture) {
          const runtime = ZGE.engine.world.getResource("legacy.forestCommands");
          const { factionId } = observation;
          const slots = observation.sections.find(({ topic }) => topic === "structure_status").slots;
          fixture.detachedFixture = {
            hubId, defenseId,
            minerals: runtime.materials.get(factionId) ?? runtime.initialMaterialsForWorld(),
            buildings: game.buildings.records.map(({ id, type, x, y, z, health, maxHealth }) =>
              ({ id, type, x, y, z, health, maxHealth })),
            factions: ZekNovaIdentityIntegration.registry.snapshot().factions.map(({ factionId }) => ({ factionId })),
            patrols: runtime.patrolsFor(factionId).map((entry) => runtime.publicAssignment(entry, "patrol")),
            crews: runtime.crewsFor(factionId).map((entry) => runtime.publicAssignment(entry, "repair")),
            structures: slots.filter(Boolean).map(({ subjectId, facts }) => ({
              subjectId,
              recordId: ZekNovaIdentityIntegration.registry.getEntity(subjectId)?.sourceKey.replace(/^structure:/, ""),
              status: facts.statusBand,
            })).filter(({ recordId }) => game.buildings.records.some(({ id }) => id === recordId)),
          };
        }
        return fixture;
      }, { includeDetachedFixture, hubId, defenseId });
    }

    async function launch() {
      await page.getByRole("button", { name: "LAUNCH ZEKNOVA", exact: true }).click({ timeout: 30000 });
      await page.waitForFunction(() => globalThis.ZekNovaGame?.planetArt?.ready &&
        globalThis.ZekNovaMissionClarity && !document.querySelector("#zeknova-startup-cover"), null, { timeout: 120000 });
    }

    function savedWithHubHealth(health) {
      return page.waitForResponse((response) => {
        const request = response.request();
        return response.url() === server.base + "api/save.php" && request.method() === "POST" &&
          request.postDataJSON()?.buildings?.some((record) => record.id === hubId && record.health === health);
      }, { timeout: 15000 });
    }

    async function assertServerSave(health) {
      const response = await context.request.get(server.base + "api/save.php");
      assert.ok(response.ok(), "authenticated save is readable on the server");
      const { save } = await response.json();
      assert.equal(save.buildings.find(({ id }) => id === hubId).health, health);
      assert.equal(save.missionStats.bossDefeats["tower-one"].rewardId, stormbackReward);
    }

    async function reloadFromServer() {
      await page.evaluate(() => localStorage.removeItem(ZekNovaGame.saves.key(ZekNovaGame.user.teamCode)));
      await page.reload();
      await launch();
    }

    async function assertWorld(health, linked) {
      const state = await page.evaluate(async ({ hubId, defenseId }) => {
        const game = globalThis.ZekNovaGame;
        const { activeCampaignMission } = await import("/src/game/BossEncounterDirector.js");
        return {
          health: game.buildings.records.find(({ id }) => id === hubId)?.health,
          linked: game.buildings.utilityGraph.get(defenseId)?.has(hubId),
          reward: game.missionStats.bossDefeats["tower-one"]?.rewardId,
          mission: activeCampaignMission(game.getMissionContext())?.id,
        };
      }, { hubId, defenseId });
      if (health === "living") {
        assert.ok(state.health > 0, "the repaired hub loads alive even if ambient combat hits it afterward");
        health = state.health;
      }
      assert.deepEqual(state, { health, linked, reward: stormbackReward, mission: "habitat" });
    }

    await page.goto(launchUrl);
    await page.getByRole("textbox", { name: "Callsign", exact: true }).fill("Recovery QA");
    await page.getByRole("textbox", { name: "Email", exact: true }).fill("zge33@example.invalid");
    await page.getByRole("textbox", { name: "New team name", exact: true }).fill("Recovery QA");
    await page.getByRole("button", { name: "COMPLETE ENLISTMENT", exact: true }).click();
    await launch();
    const runtimeHash = r0Diagnostics ? await bindFixtureSources() : null;
    if (runtimeHash) console.log(`Local fixture source inventory SHA-256 ${runtimeHash}.`);
    const training = page.getByRole("complementary", { name: "Field training" });
    await training.getByText("Leave training early", { exact: true }).click();
    await training.getByRole("button", { name: "Skip training and begin patrol" }).click();
    await page.getByRole("button", { name: /Force Access/ }).click();

    // Arrange a late campaign save with a powered, nearly destroyed hub. The
    // sabotage, save, HUD, reload and field repair use the shipping runtime.
    const connected = await page.evaluate(({ hubId, defenseId, gridId, r0Diagnostics }) => {
      const game = globalThis.ZekNovaGame;
      if (r0Diagnostics) {
        // Keep ambient enemies from destroying the 25-health fixture before
        // the comparison. The scripted steps still call native updateEnemyUnit.
        game.enemySpawnDelay = Infinity;
        game.updateEnemies = () => {};
      }
      const site = game.terrain.findSafeSpawn(-72, -20);
      const add = (id, type, x, health = 1000) => game.buildings.addRecord({
        id, type, x, y: game.terrain.heightAt(x, site.z), z: site.z, rotation: 0, level: 1,
        health, healthSchemaVersion: 1,
      });
      add(gridId, "power", site.x + 8);
      add(hubId, "communications", site.x, 25);
      add(defenseId, "defense", site.x - 8, r0Diagnostics ? 900 : 1000);
      const rewardIds = ["grid", "water", "tower-one"].map((missionId) => {
        const rewardId = `zge33-${missionId}-reward`;
        game.missionStats.bossDefeats[missionId] = { missionId, rewardId, at: Date.now() };
        return rewardId;
      });
      game.missionStats.claimedBossRewards = rewardIds;
      Object.assign(game.simulation.resources, { minerals: 100, iron: 100, energy: 100, credits: 100 });
      return game.buildings.utilityGraph.get(defenseId)?.has(hubId);
    }, { hubId, defenseId, gridId, r0Diagnostics });
    assert.equal(connected, true, "Forest defense starts connected to the hub");
    assert.equal(await recovery.isVisible(), false);

    if (r0Diagnostics) {
      await observeFixtureStructure(defenseId, ["damaged", "disabled"]);
      const entityId = await registerTestRepairCrew();
      await observeFixtureStructure(hubId, ["damaged", "disabled"]);
      const damaged = await captureBaseline();
      assert.equal(damaged.baseline.actionType, "repair_known_structure");
      assert.equal(damaged.baseline.subjectId, entityId);
      assert.equal(damaged.commandsRecorded, 0);
      assert.equal(damaged.spentMaterials, false);
      await verifySentinelReplay(damaged, runtimeHash, 1);
      console.log("The R0 Forest baseline recommended the damaged hub's native repair.");
    }

    const [damageResponse] = await Promise.all([savedWithHubHealth(0), page.evaluate((id) => {
      const game = globalThis.ZekNovaGame;
      const hub = game.buildings.records.find((record) => record.id === id);
      // Within the full AI update radius, while outside the saboteur's flee radius.
      game.player.group.position.set(hub.x + 12, hub.y, hub.z);
      const enemy = game.spawnEnemy(true, "saboteur");
      enemy.position.set(hub.x, hub.y, hub.z);
      enemy.userData.attackCooldown = 0;
      game.updateEnemyUnit(enemy, 0.05);
      game.enemies.splice(game.enemies.indexOf(enemy), 1);
      enemy.removeFromParent();
      return { health: hub.health, role: enemy.userData.enemyType, guardian: enemy.userData.guardian, mode: game.gameMode };
    }, hubId).then((hit) => assert.equal(hit.health, 0, `sabotage destroys the fixture hub (${JSON.stringify(hit)})`))]);
    assert.ok(damageResponse.ok(), "sabotage autosaves the destroyed hub");
    await recovery.getByText("Communications Hub destroyed · FOREST AO").waitFor();
    await recovery.getByText(/Missing data link for .*Defense/).waitFor();
    await instructions.waitFor();
    await assertServerSave(0);
    await assertWorld(0, false);
    console.log("Sabotage disconnected Forest defense and autosaved the wreck.");

    let spitterGridDamage;
    if (r0Diagnostics) {
      const native = await page.evaluate(({ hubId, gridId }) => {
        const game = ZekNovaGame;
        const hub = game.buildings.records.find((record) => record.id === hubId);
        const grid = game.buildings.records.find((record) => record.id === gridId);
        const spitter = game.spawnEnemy(true, "spitter");
        spitter.position.set(hub.x, hub.y, hub.z);
        Object.assign(spitter.userData, { attackCooldown: 0, volleyCooldown: 8, volleyShots: 0, burrowTimer: 0, markCooldown: 10, repositionCooldown: 10 });
        const count = game.enemyProjectiles.length;
        const gridHealth = grid.health;
        game.updateEnemyUnit(spitter, 0.05);
        const snapshot = ZGE.engine.world.getResource("legacy.incumbentRecorder").snapshot();
        const entry = snapshot.scriptedActions.find((event) => event.actorId === spitter.userData.entityId);
        while (game.enemyProjectiles.length > count) game.removeEnemyProjectile(game.enemyProjectiles.length - 1);
        game.enemies.splice(game.enemies.indexOf(spitter), 1);
        spitter.removeFromParent();
        return { entry, targetId: game.player.group.userData.entityId, provenance: snapshot.provenance, gridDamage: gridHealth - grid.health };
      }, { hubId, gridId });
      assert.equal(native.entry?.action, "fireEnemyProjectile", "the native Forest Spitter chose to fire");
      assert.equal(native.entry.status, "projectile-created");
      assert.equal(native.entry.targetId, native.targetId);
      assert.equal(native.provenance, "INCUMBENT_ACTION_UNAVAILABLE", "a tactical shot is outside the Forest command vocabulary");
      spitterGridDamage = native.gridDamage;
      if (testFollowUp) assert.ok(spitterGridDamage > 0, "the native Spitter update damaged the Solar Grid");
      console.log("Native Forest Spitter decision executed a projectile against the recorded officer.");
    }

    await reloadFromServer();
    await instructions.waitFor();
    await assertWorld(0, false);
    if (r0Diagnostics) {
      const hubIdentity = await page.evaluate((id) => {
        ZekNovaGame.enemySpawnDelay = Infinity;
        ZekNovaGame.updateEnemies = () => {};
        const identity = ZekNovaIdentityIntegration;
        const hub = ZekNovaGame.buildings.records.find((record) => record.id === id);
        const entity = identity.registerStructure(hub);
        return { entityId: entity.entityId, factionId: identity.humanFactionId };
      }, hubId);
      const distantState = await page.evaluate(({ entityId, factionId, id }) => {
        const game = ZekNovaGame;
        const hub = game.buildings.records.find((record) => record.id === id);
        return {
          separation: Math.hypot(game.player.group.position.x - hub.x, game.player.group.position.z - hub.z),
          observed: ZekNovaFactionKnowledgeIntegration.getRecord(factionId, entityId, "structure_status") != null,
        };
      }, { ...hubIdentity, id: hubId });
      assert.ok(distantState.separation > 5.5, "the restored officer starts outside the wreck sensor range");
      assert.equal(distantState.observed, false, "the saved wreck is not faction knowledge from afar");
      assert.equal(await registerTestRepairCrew(), hubIdentity.entityId);
      await observeFixtureStructure(defenseId, ["damaged", "disabled"]);
      await observeFixtureStructure(gridId, ["damaged"]);
      await observeFixtureStructure(hubId, ["destroyed"]);
      const observed = await page.evaluate(({ entityId, factionId }) => {
        const observation = ZekNovaFactionObservationIntegration.captureForFaction(factionId);
        const slot = observation.sections.find(({ topic }) => topic === "structure_status").slots
          .find((entry) => entry?.subjectId === entityId);
        const settlement = ZekNovaIdentityIntegration.settlements[0].factionId;
        return {
          slotStatus: slot?.facts?.statusBand,
          settlementKnows: ZekNovaFactionKnowledgeIntegration.getRecord(settlement, entityId, "structure_status") != null,
          recorder: ZGE.engine.world.getResource("legacy.incumbentRecorder").snapshot(),
          prime: ZekNovaSentinelPrimeR1.status(),
          collector: document.documentElement.dataset.sentinelCollector,
        };
      }, hubIdentity);
      assert.equal(observed.slotStatus, "destroyed", "the native event reaches the faction's structure target slot");
      assert.equal(observed.settlementKnows, false, "the officer observation stays with the observing faction");
      assert.equal(observed.recorder.provenance, "INCUMBENT_ACTION_UNAVAILABLE");
      assert.deepEqual(observed.recorder.records, []);
      assert.deepEqual(observed.prime.authority, { tier: "R0", canDispatch: false, canMutateLiveWorld: false });
      assert.equal(observed.prime.executionCount, 0);
      assert.equal(observed.collector, "disabled");
      const menuEvidence = await captureBaseline(true);
      assert.equal(menuEvidence.menu.observationId, menuEvidence.observation.observationId);
      const legalTypes = new Set(menuEvidence.menu.actions.filter(({ legal }) => legal).map(({ actionType }) => actionType));
      assert.ok(legalTypes.has("hold_settlement_perimeter") && legalTypes.has("open_defensive_channel"));
      assert.ok(legalTypes.has("share_direct_intelligence"), "the observed wreck supplies a native sharing target");
      const wreck = menuEvidence.observation.sections.find(({ topic }) => topic === "structure_status").slots
        .find((slot) => slot?.subjectId === hubIdentity.entityId);
      const contract = forestDefensiveActionContract();
      const repairIndex = contract.ACTIONS.find(({ key }) => key === "repair_known_structure").index;
      const wreckRepairTarget = contract.targetIdFor(menuEvidence.observation.observationId, repairIndex, wreck.recordId);
      assert.ok(!menuEvidence.menu.actions.some(({ legal, targetId }) => legal && targetId === wreckRepairTarget),
        "the destroyed hub is outside the Forest repair rule even if other structures can be repaired");
      assert.equal(menuEvidence.baseline.actionType, "hold_settlement_perimeter");
      assert.equal(menuEvidence.commandsRecorded, 0);
      assert.equal(menuEvidence.spentMaterials, false);
      await verifySentinelReplay(menuEvidence, runtimeHash, 2);
      if (sweepGrid) await verifySolarGridCutoff(menuEvidence, runtimeHash);
      if (sweepReserves) await verifySolarGridReserveCutoffs(menuEvidence, runtimeHash);
      if (testFollowUp) await verifySolarGridFollowUp(menuEvidence, runtimeHash, spitterGridDamage);
      const fixtureIds = [hubId, defenseId, gridId];
      const afterComparison = await page.evaluate((ids) => ({
        commands: ZGE.engine.world.getResource("legacy.incumbentRecorder").snapshot().records,
        executionCount: ZekNovaSentinelPrimeR1.status().executionCount,
        health: ids.map((id) => ZekNovaGame.buildings.records.find((record) => record.id === id).health),
      }), fixtureIds);
      const initialHealth = fixtureIds.map((id) =>
        menuEvidence.detachedFixture.buildings.find((record) => record.id === id).health);
      assert.deepEqual(afterComparison, { commands: [], executionCount: 0, health: initialHealth });
      console.log("The R0 Forest baseline chose the perimeter fallback for the destroyed hub.");
      console.log("R0 perception observed the destroyed hub only in range and populated the officer faction's structure slot.");
    }
    await recovery.getByRole("button", { name: "Locate wreck" }).click();
    await waypoint.getByText("Communications Hub · FOREST AO").waitFor();
    assert.equal(await page.evaluate((id) => {
      const game = globalThis.ZekNovaGame;
      const hub = game.buildings.records.find((record) => record.id === id);
      const { x, z } = ZekNovaMissionClarity.guide.position;
      return x === hub.x && z === hub.z;
    }, hubId), true);
    console.log("Reload restored the outage, exact wreck waypoint and prior Guardian win.");

    // Position the officer and send E in the same frame so recovery targets
    // the wreck even when collision resolves the fixture position afterward.
    const [repairResponse] = await Promise.all([savedWithHubHealth(1000), page.evaluate(async ({ id, r0Diagnostics }) => {
      const game = globalThis.ZekNovaGame;
      const hub = game.buildings.records.find((record) => record.id === id);
      if (r0Diagnostics) game.updateEnemies = () => {};
      game.player.group.position.set(hub.x, hub.y, hub.z);
      const canvas = game.renderer.domElement;
      canvas.focus({ preventScroll: true });
      canvas.dispatchEvent(new KeyboardEvent("keydown", { key: "e", code: "KeyE", bubbles: true, cancelable: true }));
      const result = { health: hub.health, paused: game.paused, mode: game.mode };
      if (result.health === 1000) await game.flushAdaptiveSave?.();
      return result;
    }, { id: hubId, r0Diagnostics }).then((state) => assert.equal(state.health, 1000, `field repair via E (${JSON.stringify(state)})`))]);
    assert.ok(repairResponse.ok(), "field repair autosaves the rebuilt hub");
    await recovery.waitFor({ state: "hidden" });
    await waypoint.waitFor({ state: "hidden" });
    await assertServerSave(1000);
    await assertWorld("living", true);
    if (r0Diagnostics) {
      assert.deepEqual(await page.evaluate(() => ZGE.engine.world.getResource("legacy.incumbentRecorder").snapshot().records), [],
        "the player's field repair is not an incumbent command");
    }
    await reloadFromServer();
    await assertWorld("living", true);
    assert.equal(await recovery.isVisible(), false);
    if (r0Diagnostics) {
      assert.deepEqual(collectorRequests, []);
    } else {
      assert.equal(await page.evaluate(() => ZGE.engine.world.getResource("legacy.incumbentRecorder") == null), true);
    }
    assert.deepEqual(errors, []);
    console.log("Field repair restored the link, cleared the HUD and survived a second reload.");
  } finally {
    await server.close();
  }
} finally {
  await browser.close();
}
