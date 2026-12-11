// R0I-2 acceptance step 1: prove the opt-in R0 collection does not change the game.
// Runs the shipping runtime twice on loopback, with ?sentinelR0Diagnostics=1 and
// without it, steps both with the same fixed clock and random seed, and compares
// per-step authoritative state hashes (player, enemies, structures, resources,
// enemy attacks). Also records the per-step cost of collection.
//   node scripts/r0i2-noninterference-browser.mjs [steps=240]
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { chromium } from "playwright";
import { localProjectServer } from "../tests/helpers/local-project-server.mjs";

const STEPS = Number(process.argv[2]) || 240;
const metal = process.env.ZGE_BROWSER_BACKEND === "metal" && process.platform === "darwin";
const sha256 = (text) => createHash("sha256").update(text).digest("hex");

async function run(browser, server, diagnostics, teamCode) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 860 } });
  await context.addInitScript(() => { let n = 0; crypto.randomUUID = () => `00000000-0000-4000-8000-${String(++n).padStart(12, "0")}`; });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto(server.base + "?game=zeknova&webgl=1" + (diagnostics ? "&sentinelR0Diagnostics=1&sentinelCollector=1" : ""));
  await page.getByRole("textbox", { name: "Callsign", exact: true }).fill("R0 Noninterference");
  await page.getByRole("textbox", { name: "Email", exact: true }).fill("r0i2@example.invalid");
  await page.getByRole("textbox", { name: "New team name", exact: true }).fill("R0 Noninterference");
  // Local enlistment accepts a requested team code; pin it (and the client-side
  // fallback id) so every run gets the same team-derived world seed.
  await page.evaluate((code) => {
    const field = document.querySelector('#login-enrollment-form input[name="teamCode"]');
    if (field) field.value = code;
  }, teamCode);
  await page.getByRole("button", { name: "COMPLETE ENLISTMENT", exact: true }).click();
  await page.getByRole("button", { name: "LAUNCH ZEKNOVA", exact: true }).click({ timeout: 30000 });
  await page.waitForFunction(() => globalThis.ZekNovaGame?.planetArt?.ready && !document.querySelector("#zeknova-startup-cover"), null, { timeout: 900000 });
  const training = page.getByRole("complementary", { name: "Field training" });
  if (await training.count()) {
    await training.getByText("Leave training early", { exact: true }).click().catch(() => {});
    await training.getByRole("button", { name: "Skip training and begin patrol" }).click().catch(() => {});
  }
  const result = await page.evaluate(async ({ steps, diagnostics }) => {
    const game = globalThis.ZekNovaGame;
    // Take the frame loop over: drop scheduled frames, fix time and randomness.
    globalThis.requestAnimationFrame = () => 0;
    await new Promise((resolve) => setTimeout(resolve, 250));
    const realTime = Date.prototype.getTime;
    let now = 1_000_000, seed = 0x5eed1234;
    performance.now = () => now;
    Date.now = () => 1_765_000_000_000 + now;
    Math.random = () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    game.clock.getDelta = () => 1 / 30;
    game.paused = false;
    game.mode = "explore";
    game.save = () => {};
    // Reset state that drifted while the game ran on the real clock during load
    // and the training skip, so every run starts from the same canonical state.
    for (const enemy of [...game.enemies]) { game.scene.remove(enemy); }
    game.enemies.length = 0;
    for (const projectile of [...(game.enemyProjectiles || [])]) { if (projectile?.mesh) game.scene.remove(projectile.mesh); }
    if (game.enemyProjectiles) game.enemyProjectiles.length = 0;
    const p = game.player.group.position;
    p.copy(game.terrain.findSafeSpawn(0, 6));
    game.player.setMoveTarget?.(null);
    game.player.clearControls?.();
    game.player.health = 100;
    game.player.stamina = 100;
    game.player.xp = 0;
    for (const key of Object.keys(game.simulation.resources)) game.simulation.resources[key] = 50;
    const stats = game.missionStats;
    for (const [key, value] of Object.entries(stats)) { if (typeof value === "number") stats[key] = 0; }
    for (const key of Object.keys(stats.biomeStats || {})) delete stats.biomeStats[key];
    for (const key of Object.keys(stats.rockMinedAt || {})) delete stats.rockMinedAt[key];
    if (Array.isArray(stats.personalObjectiveIds)) stats.personalObjectiveIds.length = 0;
    delete stats.bossEncounterFlow;
    game.miningCooldownRemaining = 0;
    game.lastShotAt = 0;
    // The shipped runtime batches enemy AI into 1/15 s steps; its accumulator phase was
    // set on the real clock before the takeover.
    game.zkEnemyAiAccumulator = 0;
    // Colony production ticks once per accumulated second, with the same pre-takeover phase.
    game.simulation.productionAccumulator = 0;
    game.simulation.elapsed = 0;
    // Colony indicators (ecology etc.) feed production and drift before the takeover.
    for (const key of Object.keys(game.simulation.indicators || {})) { if (typeof game.simulation.indicators[key] === "number") game.simulation.indicators[key] = 50; }
    // Any other clock-phase field on the game, simulation or buildings: zero it and
    // report which ones, so remaining drift sources stay visible.
    const phaseField = /(Accumulator|Elapsed|lastTick|LastTick|nextAt|NextAt|Phase|At)$/;
    const phaseResets = [];
    for (const [label, owner] of [["game", game], ["simulation", game.simulation], ["buildings", game.buildings]]) {
      for (const key of Object.keys(owner || {})) {
        if (phaseField.test(key) && typeof owner[key] === "number" && Number.isFinite(owner[key])) { phaseResets.push(`${label}.${key}=${Math.round(owner[key] * 1000) / 1000}`); owner[key] = 0; }
      }
    }
    seed = 0x5eed1234;
    for (const [i, type] of ["sentinel", "brute", "flyer", "ranged"].entries()) {
      const enemy = game.spawnEnemy(true, type);
      if (enemy) { enemy.position.x = p.x + 6 + i * 3; enemy.position.z = p.z + 4; }
    }
    const round = (v) => Math.round(Number(v || 0) * 1e6) / 1e6;
    const state = () => JSON.stringify({
      player: [round(p.x), round(p.y), round(p.z), round(game.player.health), game.player.xp],
      enemies: game.enemies.map((e) => [e.userData.enemyType, round(e.position.x), round(e.position.y), round(e.position.z), round(e.userData.health), round(e.userData.attackCooldown)]),
      projectiles: game.enemyProjectiles?.length ?? 0,
      buildings: (game.buildings.records || []).map((r) => [r.id, r.type, round(r.health)]),
      resources: game.simulation.resources, missionStats: game.missionStats,
    });
    const startState = state();
    const hashes = [], timings = [];
    for (let i = 0; i < steps; i += 1) {
      now += 1000 / 30;
      const realStart = realTime.call(new Date());
      game.animate();
      timings.push(realTime.call(new Date()) - realStart);
      hashes.push(state());
    }
    return {
      startState, phaseResets, world: { teamCode: game.user?.teamCode ?? null, biomeSeed: game.biomeSeed ?? null }, hashes, timings, enemyCount: game.enemies.length,
      collectorInstalled: Boolean(globalThis.ZekNovaDecisionWindowExport), perceptionEvents: globalThis.ZekNovaPerceptionEventIntegration?.captureSnapshot().events.length ?? 0,
      scriptedActions: diagnostics ? (globalThis.ZGE?.compat?.engine?.world?.getResource?.("legacy.incumbentRecorder")?.snapshot().scriptedActions.length ?? null) : null,
    };
  }, { steps: STEPS, diagnostics });
  await context.close();
  return { ...result, raw: result.hashes, startStateHash: sha256(result.startState), hashes: result.hashes.map(sha256), errors };
}

const browser = await chromium.launch({ args: metal ? ["--use-angle=metal"] : ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
// Each run gets its own fresh loopback server and data directory and enlists with the
// same fixed team code: the world seed is derived from the team, so the terrain matches.
const TEST_TEAM_KEY = "R0NI-5EED";
const isolatedRun = async (diagnostics) => {
  const server = await localProjectServer();
  try { return await run(browser, server, diagnostics, TEST_TEAM_KEY); } finally { await server.close?.(); }
};
try {
  const off = await isolatedRun(false);
  const off2 = await isolatedRun(false);
  const on = await isolatedRun(true);
  const firstDiff = (a, b) => a.findIndex((h, i) => h !== b[i]);
  const baselineRepeatable = firstDiff(off.hashes, off2.hashes) === -1;
  const divergence = firstDiff(off.hashes, on.hashes);
  const mean = (xs) => xs.reduce((a, b) => a + b, 0) / xs.length;
  // On divergence, name the first differing state fields (raw states are kept in memory only).
  const fieldDiff = (a, b, path = "", out = []) => {
    if (JSON.stringify(a) === JSON.stringify(b) || out.length >= 12) return out;
    if (a && b && typeof a === "object" && typeof b === "object") { for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) fieldDiff(a[k], b[k], path ? `${path}.${k}` : k, out); }
    else out.push({ field: path, a, b });
    return out;
  };
  const describe = (x, y, step) => step < 0 ? null : { step, fields: fieldDiff(JSON.parse(x.raw[step]), JSON.parse(y.raw[step])) };
  const report = {
    contract: "ZEKNOVA_R0I2_NONINTERFERENCE_V1", steps: STEPS, authority: { tier: "R0", canDispatch: false, canMutateLiveWorld: false },
    world: { off: off.world, off2: off2.world, on: on.world },
    startStateHash: { off: off.startStateHash, off2: off2.startStateHash, on: on.startStateHash },
    phaseResets: { off: off.phaseResets, off2: off2.phaseResets, on: on.phaseResets },
    baselineRepeatable, firstBaselineDivergence: firstDiff(off.hashes, off2.hashes),
    noninterference: baselineRepeatable && divergence === -1, firstDivergenceStep: divergence,
    baselineDivergenceFields: describe(off, off2, firstDiff(off.hashes, off2.hashes)),
    onDivergenceFields: describe(off, on, divergence),
    finalStateHash: { off: off.hashes.at(-1), on: on.hashes.at(-1) },
    collection: { installed: on.collectorInstalled, perceptionEvents: on.perceptionEvents, scriptedActions: on.scriptedActions, offInstalled: off.collectorInstalled },
    costMsPerStep: { off: mean(off.timings), on: mean(on.timings) },
    enemiesAtEnd: { off: off.enemyCount, on: on.enemyCount },
    pageErrors: { off: off.errors, on: on.errors },
  };
  await mkdir("artifacts/r0i2", { recursive: true });
  await writeFile("artifacts/r0i2/noninterference.json", JSON.stringify(report, null, 2) + "\n");
  console.log(JSON.stringify(report, null, 2));
  assert.equal(off.startStateHash, off2.startStateHash, "the two control runs start from the same state");
  assert.ok(baselineRepeatable, `baseline is not repeatable (first divergence at step ${report.firstBaselineDivergence})`);
  assert.equal(on.collectorInstalled, true, "diagnostics run installed the R0 export");
  assert.equal(off.collectorInstalled, false, "control run has no R0 export");
  assert.equal(divergence, -1, `collection changed authoritative state at step ${divergence}`);
} finally {
  await browser.close();
}
