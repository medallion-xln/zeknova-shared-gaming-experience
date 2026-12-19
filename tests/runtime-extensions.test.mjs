import test from "node:test";
import assert from "node:assert/strict";
import { RuntimeTelemetry } from "../src/game/RuntimeTelemetry.js";
import { installGameplayExtensions, createGameplayExtensionsPlugin } from "../src/game/RuntimeExtensions.js";

function fakeWindow() {
  const listeners = new Map();
  return {
    addEventListener(type, fn) {
      if (!listeners.has(type)) listeners.set(type, new Set());
      listeners.get(type).add(fn);
    },
    removeEventListener(type, fn) {
      listeners.get(type)?.delete(fn);
    },
    emit(type, event) {
      for (const fn of listeners.get(type) ?? []) fn(event);
    },
    listenerCount(type) {
      return listeners.get(type)?.size ?? 0;
    },
  };
}

test("RuntimeTelemetry bounds error ring buffer, detects renderer backend, and cleans listeners idempotently", () => {
  const win = fakeWindow();
  const game = { renderer: { backend: { isWebGPUBackend: true } } };
  const telemetry = new RuntimeTelemetry({ game, target: win, maxErrors: 3, now: () => 1234 }).install();

  assert.equal(win.listenerCount("error"), 1);
  assert.equal(win.listenerCount("unhandledrejection"), 1);
  telemetry.recordStartup(42.567);
  telemetry.setExtensions(["alpha", "beta"]);
  for (let i = 1; i <= 5; i++) win.emit("error", { error: new Error(`boom-${i}`) });

  const snap = telemetry.snapshot();
  assert.equal(snap.renderer, "webgpu");
  assert.equal(snap.startupMs, 42.57);
  assert.deepEqual(snap.extensions, ["alpha", "beta"]);
  assert.equal(snap.errorCount, 3);
  assert.deepEqual(snap.errors.map((e) => e.message), ["Error: boom-3", "Error: boom-4", "Error: boom-5"]);

  telemetry.dispose();
  telemetry.dispose(); // idempotent
  assert.equal(win.listenerCount("error"), 0);
  assert.equal(win.listenerCount("unhandledrejection"), 0);
  assert.equal(telemetry.snapshot().disposed, true);
});

test("installGameplayExtensions disposes in LIFO order, isolates disposal errors, and is idempotent", async () => {
  const order = [];
  const win = fakeWindow();
  const warnings = [];
  const mockModules = {
    "./WebGLParallelCompile.js": { installWebGLParallelCompile: () => () => order.push("shader-compile") },
    "./RendererBindGroupRelease.js": { installBindGroupRelease: () => ({ dispose: () => { order.push("bind-group"); throw new Error("ignored"); } }) },
    "./OfficerPresentation.js": { installOfficerPresentation: () => ({ dispose: () => order.push("officer") }) },
    "./encounters/GuardianCounters.js": { installGuardianCounters: () => ({ dispose: () => order.push("guardian") }) },
    "./construction/BuildingModels.js": { installBuildingModels: () => ({ dispose: () => order.push("buildings") }) },
    "./ForestWorld.js": { installForestWorld: () => ({ dispose: () => order.push("forest") }) },
    "./companion/CompanionDrone.js": { installCompanionDrone: () => ({ dispose: () => order.push("companion") }) },
    "./SafeRespawn.js": { installSafeRespawn: () => ({ dispose: () => order.push("respawn") }) },
  };
  const game = { renderer: {}, buildings: {} };
  const handle = await installGameplayExtensions({
    game,
    user: { id: "u1", teamCode: "T1" },
    projectSession: { checkpoint: { campaignId: "c1" }, mode: "play" },
    params: new URLSearchParams(),
    sentinelCollector: false,
    sentinelR0Diagnostics: false,
    importModule: async (spec) => mockModules[spec],
    telemetryTarget: win,
    log: (level, message) => { if (level === "warn") warnings.push(message); },
  });

  assert.equal(handle.ids.includes("forest-world"), true);
  assert.equal(handle.ids.includes("runtime-telemetry"), true);
  handle.dispose();
  handle.dispose(); // idempotent

  assert.deepEqual(order, [
    "respawn",
    "companion",
    "forest",
    "buildings",
    "guardian",
    "officer",
    "bind-group",
    "shader-compile",
  ]);
  assert.equal(warnings.length, 1);
  assert.equal(win.listenerCount("error"), 0);
  delete globalThis.ZekNovaShaderCompile;
  delete globalThis.ZekNovaBindGroupRelease;
});

test("createGameplayExtensionsPlugin exposes a disposable @zge/core plugin and rolls back on failure", async () => {
  const cleaned = [];
  const plugin = createGameplayExtensionsPlugin(() => ({
    game: { renderer: {} },
    user: { id: "u1", teamCode: "T1" },
    params: new URLSearchParams("companion=native&safeRespawn=0"),
    telemetryTarget: fakeWindow(),
    importModule: async (spec) => {
      if (spec === "./WebGLParallelCompile.js") return { installWebGLParallelCompile: () => () => cleaned.push("shader") };
      if (spec === "./RendererBindGroupRelease.js") return { installBindGroupRelease: () => { throw new Error("boom"); } };
      return {};
    },
  }));
  assert.equal(plugin.id, "gameplay-extensions");
  assert.equal(plugin.restart, "disposable");
  await assert.rejects(() => plugin.install({}), /boom/);
  assert.deepEqual(cleaned, ["shader"]);
  delete globalThis.ZekNovaShaderCompile;
});
