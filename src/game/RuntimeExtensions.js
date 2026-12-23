import { RuntimeTelemetry } from "./RuntimeTelemetry.js";

function toDisposer(handle) {
  if (typeof handle === "function") return handle;
  if (handle && typeof handle.dispose === "function") return () => handle.dispose();
  if (handle && typeof handle.teardown === "function") return () => handle.teardown();
  return null;
}

/**
 * Installs post-runtime gameplay extensions in deterministic order and guarantees
 * idempotent, error-isolated LIFO disposal on shutdown or startup failure.
 *
 * @param {object} [options]
 * @param {any} [options.game]
 * @param {any} [options.user]
 * @param {any} [options.authority]
 * @param {boolean} [options.practice]
 * @param {(() => void) | null} [options.restorePractice]
 * @param {any} [options.projectSession]
 * @param {URLSearchParams} [options.params]
 * @param {boolean} [options.sentinelCollector]
 * @param {boolean} [options.sentinelR0Diagnostics]
 * @param {any} [options.audioEngine]
 * @param {string | null} [options.worldId]
 * @param {(specifier: string) => Promise<any>} [options.importModule]
 * @param {(level: string, message: string, detail?: any) => void} [options.log]
 * @param {any} [options.telemetryTarget]
 */
export async function installGameplayExtensions({
  game = null,
  user = null,
  authority = null,
  practice = false,
  restorePractice = null,
  projectSession = null,
  params = new URLSearchParams(),
  sentinelCollector = params.get("sentinelCollector") === "1",
  sentinelR0Diagnostics = params.get("sentinelR0Diagnostics") === "1",
  audioEngine = null,
  worldId = null,
  importModule = (specifier) => import(specifier),
  log = (level, message, detail) => (level === "warn" ? console.warn : console.info)(`[zge] ${message}`, detail ?? ""),
  telemetryTarget = globalThis.window ?? null,
} = {}) {
  /** @type {Array<{ id: string, dispose: () => void }>} */
  const stack = [];
  const activeIds = [];
  let disposed = false;

  const track = (id, handle) => {
    activeIds.push(id);
    const fn = toDisposer(handle);
    if (fn) stack.push({ id, dispose: fn });
    return handle;
  };

  const dispose = () => {
    if (disposed) return;
    disposed = true;
    while (stack.length > 0) {
      const entry = stack.pop();
      try {
        entry.dispose();
      } catch (error) {
        log("warn", `extension "${entry.id}" failed during disposal`, error);
      }
    }
  };

  const telemetry = new RuntimeTelemetry({ game, target: telemetryTarget }).install();
  track("runtime-telemetry", telemetry);

  try {
    // WebGL2 parallel shader compile (no-op on WebGPU; ?shaderCompile=sync disables).
    {
      const { installWebGLParallelCompile } = await importModule("./WebGLParallelCompile.js");
      const handle = installWebGLParallelCompile(game?.renderer);
      globalThis.ZekNovaShaderCompile = handle;
      track("webgl-parallel-compile", () => {
        if (typeof handle === "function") handle();
        else if (handle?.dispose) handle.dispose();
        if (globalThis.ZekNovaShaderCompile === handle) delete globalThis.ZekNovaShaderCompile;
      });
    }

    // Bind-group release for shared textures.
    {
      const { installBindGroupRelease } = await importModule("./RendererBindGroupRelease.js");
      const handle = installBindGroupRelease(game?.renderer);
      globalThis.ZekNovaBindGroupRelease = handle;
      track("bind-group-release", () => {
        if (typeof handle === "function") handle();
        else if (handle?.dispose) handle.dispose();
        if (globalThis.ZekNovaBindGroupRelease === handle) delete globalThis.ZekNovaBindGroupRelease;
      });
    }

    if (authority) {
      await authority.mount(game);
      track("authority-mount", () => authority.dispose?.());
    }

    if (practice || (projectSession?.preview && projectSession.mode === "play" && projectSession.project?.metadata?.game?.worldId)) {
      const { installCampaignPractice } = await importModule("./encounters/CampaignCombatDirector.js");
      const handle = installCampaignPractice(game, restorePractice ?? (() => {}));
      track("campaign-practice", handle);
    }

    if (!authority && projectSession?.mode !== "edit") {
      const { installOfficerPresentation } = await importModule("./OfficerPresentation.js");
      track("officer-presentation", installOfficerPresentation(game));
      const { installGuardianCounters } = await importModule("./encounters/GuardianCounters.js");
      track("guardian-counters", installGuardianCounters(game));
    }

    if (game?.buildings && params.get("buildingModels") !== "0") {
      const { installBuildingModels } = await importModule("./construction/BuildingModels.js");
      track("building-models", installBuildingModels(game));
    }

    if (projectSession?.checkpoint && game) {
      game.campaignId = projectSession.checkpoint.campaignId;
      if (projectSession.mode !== "edit" && !sentinelCollector && !sentinelR0Diagnostics && !params.has("primeR1Canary")) {
        const { installForestWorld } = await importModule("./ForestWorld.js");
        track("forest-world", installForestWorld(game, user));
      }
      if (projectSession.recoveredConflict) {
        game.ui?.showToast?.("Newer campaign loaded", "An older offline copy was kept separately on this device.", "warning");
      } else if (projectSession.hasSavedGame) {
        game.ui?.showToast?.("Campaign resumed", "Your officer and team world are loaded.", "success");
      }
    }

    if (projectSession?.mode !== "edit" && audioEngine) {
      const { GameSound } = await importModule("./audio/GameSound.js");
      const sound = new GameSound(game, audioEngine, worldId ?? params.get("world"), authority ? globalThis.ZekNovaAuthority : null);
      sound.install();
      track("game-sound", sound);
    } else if (audioEngine) {
      audioEngine.dispose?.();
    }

    if (!authority && projectSession?.mode !== "edit" && params.get("companion") !== "native") {
      const { installCompanionDrone } = await importModule("./companion/CompanionDrone.js");
      track("companion-drone", installCompanionDrone(game));
    }

    if (!authority && projectSession?.mode !== "edit" && params.get("safeRespawn") !== "0") {
      const { installSafeRespawn } = await importModule("./SafeRespawn.js");
      track("safe-respawn", installSafeRespawn(game));
    }

    if (!authority && projectSession?.mode !== "edit" && params.get("graphics") !== "basic") {
      const worldGraphicsMod = await importModule("./WorldGraphicsDirector.js");
      if (worldGraphicsMod?.WorldGraphicsDirector) {
        track("world-graphics", new worldGraphicsMod.WorldGraphicsDirector({ game }).install());
      }
    }

    if (!authority && projectSession?.mode !== "edit" && params.get("weight") !== "0" && params.get("physics") !== "legacy") {
      const weightMod = await importModule("./physics/WeightPhysicsDirector.js");
      if (weightMod?.WeightPhysicsDirector) {
        track("weight-physics", new weightMod.WeightPhysicsDirector({ game }).install());
      }
    }

    if (!authority && projectSession?.mode !== "edit" && params.get("introBriefing") !== "0") {
      const introMod = await importModule("./IntroBriefing.js");
      if (introMod?.installIntroBriefing) {
        track("intro-briefing", introMod.installIntroBriefing({ game, projectSession, params }));
      }
    }

    if (!authority && projectSession?.mode !== "edit" && game?.multiplayerRoom && user?.teamCode && params.get("sse") !== "0") {
      const { installLiveMultiplayerStream } = await importModule("../multiplayer/MultiplayerRoomBridge.js");
      track("multiplayer-stream", installLiveMultiplayerStream(game, user, { params }));
    }

    telemetry.setExtensions(activeIds);
    return { ids: Object.freeze([...activeIds]), telemetry, dispose };
  } catch (error) {
    dispose();
    throw error;
  }
}

/**
 * Wraps the post-runtime extension bundle as an @zge/core-compatible plugin.
 */
export function createGameplayExtensionsPlugin(optionsFactory) {
  let handle = null;
  return {
    id: "gameplay-extensions",
    phase: "post-runtime",
    restart: "disposable",
    async install(ctx) {
      const options = typeof optionsFactory === "function" ? optionsFactory(ctx) : optionsFactory;
      handle = await installGameplayExtensions(options);
      return handle;
    },
    dispose() {
      handle?.dispose();
      handle = null;
    },
  };
}
