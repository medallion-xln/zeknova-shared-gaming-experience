import {installLegacyInteractionGuards} from './ui/LegacyInteractionGuards.js';
installLegacyInteractionGuards();
import { GameAudioEngine } from './game/audio/GameAudioEngine.js';
import { GameSound } from './game/audio/GameSound.js';
import { runLoginPage } from "./ui/LoginPage.js";
import { createEngine } from "../packages/core/src/index.js";
import { installZekNovaCompat, installLeakProbe } from "../packages/zeknova-compat/src/index.js";
import { createPresentationPlugin } from "../packages/neural-rendering/src/plugin.js";
import { createProjectSession } from './authoring/ProjectSession.js';

/* ZGE-01: ZekNova now boots through the ZekNova Engine kernel (@zge/core).
   The authoritative minified runtime (assets/index-02987539.js) is untouched and
   still owns time, physics, gameplay, persistence and rendering; the kernel hosts
   it through @zge/zeknova-compat, which wraps the install chain that used to live
   inline in this file as dependency-declared plugins (see
   packages/zeknova-compat/src/directors.js). Rollback: `git checkout src/main.js`. */

const params = new URLSearchParams(location.search);
const sentinelR0Diagnostics = params.get("sentinelR0Diagnostics") === "1"
  && ["localhost", "127.0.0.1", "[::1]"].includes(location.hostname);
const zgeFlags = new Set((params.get("zge") || "").split(",").filter(Boolean));
// Leak probe must wrap EventTarget/timers BEFORE the game loads (development only).
if (zgeFlags.has("probe")) installLeakProbe(globalThis);

document.documentElement.dataset.zeknovaSource = "boss-threat1";
document.documentElement.dataset.zgeKernel = "zge-core-0.1.0";

/* Sentinel Grid Stage 2F-Z runtime collector — now OPT-IN. It was two unguarded static
   imports that polled a hard-coded loopback endpoint every 5 s on every page load.
   Enable with ?sentinelCollector=1 or localStorage zeknova.sentinelCollector.v1 = "1". */
const sentinelCollector = !sentinelR0Diagnostics && (params.get("sentinelCollector") === "1" || (() => { try { return localStorage.getItem("zeknova.sentinelCollector.v1") === "1"; } catch { return false; } })());
if (sentinelCollector) {
  document.documentElement.dataset.sentinelCollector = "opt-in";
  Promise.all([import("../sentinel-grid/live-parity/runtime-collector/Stage2FExactProviderBridgeSafe.js"), import("./game/Stage2FRuntimeCollectorBinding.js")])
    .catch((error) => console.warn("[Sentinel Grid] Stage 2F-Z collector unavailable; gameplay is unchanged.", error));
} else document.documentElement.dataset.sentinelCollector = "disabled";

const FULL_PAGE_RESTART_KEY = "zge.compat.autoLaunch.v1";
function consumeRestartMarker() { try { const raw = sessionStorage.getItem(FULL_PAGE_RESTART_KEY); if (!raw) return null; sessionStorage.removeItem(FULL_PAGE_RESTART_KEY); return JSON.parse(raw); } catch { return null; } }
function armAutoLaunch(marker) {
  document.documentElement.dataset.zgeAutoLaunch = marker.reason || "restart";
  const started = Date.now();
  const timer = setInterval(() => { const button = document.getElementById("launch-game"); if (button && !button.disabled) { clearInterval(timer); document.documentElement.dataset.zgeAutoLaunchAt = String(Math.round(performance.now())); button.click(); } else if (Date.now() - started > 15000) clearInterval(timer); }, 100);
}

const audioEngine = new GameAudioEngine();
audioEngine.arm();

async function launch() {
  const root = document.getElementById("app");
  const projectSession = await createProjectSession({ params });
  const marker = consumeRestartMarker();
  if (marker) armAutoLaunch(marker);
  const { user } = projectSession.preview ? { user:projectSession.user } : await runLoginPage(root);
  if (!user) throw new Error("An authenticated officer is required to launch ZekNova.");

  // Explicit local opt-in; the PHP gate must grant access before any adapter runs.
  const authority = !projectSession.preview && params.get("authority") === "1"
    ? await (await import('./multiplayer/AuthorityGame.js')).prepareAuthorityGame(user, params.get('encounter')==='forest'?'forest':'calibration', projectSession.campaign) : null;

  const practice = !authority && !projectSession.preview && params.get("combat22") === "1"
    && ["localhost","127.0.0.1","[::1]"].includes(location.hostname);
  const restorePractice = practice ? (await import('./multiplayer/AuthorityGame.js')).isolatePracticeStorage(user) : null;
  if (!practice && !authority && !projectSession.preview && location.protocol !== 'file:') {
    const { openCampaign } = await import('./game/CampaignSession.js');
    await openCampaign(projectSession, user);
  }
  let sentinelCampaign=null, sentinelAdvisory=null;
  if (projectSession.checkpoint && !authority && !practice && !projectSession.preview && projectSession.mode!=='edit'
      && !sentinelCollector && !sentinelR0Diagnostics && !params.has('primeR1Canary') && params.get('sentinel')!=='off') {
    sentinelAdvisory={id:projectSession.checkpoint.campaignId,officerId:String(user.id),teamCode:user.teamCode};
    try {
      const { requestGridSession } = await import('./game/SentinelGrid.js');
      sentinelCampaign=await requestGridSession(user,projectSession.checkpoint.campaignId);
    } catch(error) {
      console.warn('Sentinel Grid is in observation mode.',error);
    }
  }
  const engine = createEngine({
    id: "zeknova", clock: { mode: "delegated" }, scheduler: "auto",
    config: { features: { construction: params.get("construction") === "shadow" ? "SHADOW" : "LEGACY", combat: "LEGACY", missions: "LEGACY", physics: "LEGACY" } },
    log: (level, message, detail) => (level === "warn" ? console.warn : console.info)(`[zge] ${message}`, detail ?? ""),
  });
  const { Game } = await import("./game/Game.js");
  const compat = installZekNovaCompat(engine, { user, Game, importModule: (specifier) => import(specifier), window, document, flags: {
    sentinelCollector,
    sentinelR0Diagnostics,
    sentinelCampaign,
    sentinelAdvisory,
    musicStorage: audioEngine.storage,
    campaignPlanet: !authority && !projectSession.preview,
    // Expeditions already pin the published release and mount their own
    // server-defined arena. Skip constructing the hidden companion landscape.
    projectSession: authority ? null : projectSession,
    constructionAuthority: params.get("construction") === "shadow" ? "SHADOW" : "LEGACY",
    persistenceTransport: !practice && !authority && !projectSession.preview && params.get("legacySave") !== "1", // previews use memory saves; campaign beacon transport must never run there
    assetConsolidation: params.get("assetCache") !== "0",            // ?assetCache=0 disables the fetch-level GLB cache/watchdog (diagnostics only)
    assetCacheBudgetBytes: Number(params.get("assetCacheMB")) * 1024 * 1024 || undefined,
  } });

  if (!authority && projectSession.mode !== "edit" && params.get("navigation") !== "0") {
    const { createEnemyNavigationPlugin } = await import("./game/navigation/EnemyNavigation.js");
    engine.use(createEnemyNavigationPlugin());
  }

  const presentMode = (params.get("present") || "native").toUpperCase();          // native | reference | neural
  const neuralBackend = params.get("neural") || "none";                             // none | mock | matrix-game-4
  engine.use(createPresentationPlugin({
    getRenderer: () => globalThis.ZekNovaGame?.renderer ?? null, getScene: () => globalThis.ZekNovaGame?.scene ?? null, getCamera: () => globalThis.ZekNovaGame?.camera ?? null,
    getSimulationTime: () => globalThis.ZekNovaGame?.clock?.elapsedTime ?? 0,
    mode: ["NATIVE", "REFERENCE", "NEURAL"].includes(presentMode) ? presentMode : "NATIVE", neuralBackend, endpoint: params.get("inference"), allowMock: true,
    config: { captureFps: Number(params.get("captureFps")) || 10, mockLatencyMs: Number(params.get("mockLatency")) || 60, captureProfile: params.get("captureProfile") || "native", rerender: params.get("rerender") || "always" },
    optional: ["legacy-runtime"],
  }));

  globalThis.ZGE = Object.freeze({
    version: "zge-01", engine, compat,
    diagnostics: () => engine.diagnostics(), ownership: () => compat.ownership(), inventory: () => compat.inventory(),
    presentation: () => engine.world.getResource("presentation")?.status?.() ?? null,
    persistence: () => engine.world.getResource("persistence")?.status?.() ?? null,
    construction: () => engine.world.getResource("construction.shadow")?.status?.() ?? { mode: "LEGACY" },
    assets: () => engine.world.getResource("assets")?.status?.() ?? null,
    restartDirectorLayer: () => compat.restartDirectorLayer(), requestFullPageRestart: (options) => compat.requestFullPageRestart(options),
  });
  engine.events.on("engine:lifecycle", ({ to }) => { document.documentElement.dataset.zgeLifecycle = to; }, { owner: "main" });
  try {
    await engine.start();
    // ZGE-29 D005: link new WebGL2 programs off the frame (no-op on WebGPU; ?shaderCompile=sync disables).
    { const { installWebGLParallelCompile } = await import('./game/WebGLParallelCompile.js');
      globalThis.ZekNovaShaderCompile = installWebGLParallelCompile(globalThis.ZekNovaGame?.renderer); }
    // ZGE-29 D006: drop destroyed bind groups from shared textures (three.js Bindings never removed them).
    { const { installBindGroupRelease } = await import('./game/RendererBindGroupRelease.js');
      globalThis.ZekNovaBindGroupRelease = installBindGroupRelease(globalThis.ZekNovaGame?.renderer); }
    if (authority) await authority.mount(globalThis.ZekNovaGame);
    if (practice || (projectSession.preview && projectSession.mode==='play' && projectSession.project.metadata.game.worldId)) {
      const { installCampaignPractice } = await import('./game/encounters/CampaignCombatDirector.js');
      installCampaignPractice(globalThis.ZekNovaGame, restorePractice??(()=>{}));
    }
    if (!authority && projectSession.mode !== 'edit') {
      const { installOfficerPresentation } = await import('./game/OfficerPresentation.js');
      installOfficerPresentation(globalThis.ZekNovaGame);
      const { installGuardianCounters } = await import('./game/encounters/GuardianCounters.js');
      installGuardianCounters(globalThis.ZekNovaGame);
    }
    if (globalThis.ZekNovaGame?.buildings && new URLSearchParams(location.search).get('buildingModels') !== '0') {
      // Blender-built construction models; the procedural set remains the fallback (?buildingModels=0).
      const { installBuildingModels } = await import('./game/construction/BuildingModels.js');
      installBuildingModels(globalThis.ZekNovaGame);
    }
    const game = globalThis.ZekNovaGame;
    if (projectSession.checkpoint && game) {
      game.campaignId = projectSession.checkpoint.campaignId;
      if (projectSession.recoveredConflict) game.ui?.showToast?.('Newer campaign loaded', 'An older offline copy was kept separately on this device.', 'warning');
      else if (projectSession.hasSavedGame) game.ui?.showToast?.('Campaign resumed', 'Your officer and team world are loaded.', 'success');
    }
    if (projectSession.mode !== 'edit') new GameSound(game, audioEngine, projectSession.project?.metadata?.game?.worldId ?? params.get('world'), authority ? globalThis.ZekNovaAuthority : null).install();
    else audioEngine.dispose();
    // ZGE-30: proportionate companion, bounded rotation, straight companion cannon (?companion=native disables).
    if (!authority && projectSession.mode !== 'edit' && params.get('companion') !== 'native') {
      const { installCompanionDrone } = await import('./game/companion/CompanionDrone.js');
      installCompanionDrone(game);
    }
    // Respawn / Position reset never leave the officer within 8 m of water (?safeRespawn=0 disables).
    if (!authority && projectSession.mode !== 'edit' && params.get('safeRespawn') !== '0') {
      const { installSafeRespawn } = await import('./game/SafeRespawn.js');
      installSafeRespawn(game);
    }
    compat.runtime.instance.completeStartup();
  } catch (error) {
    restorePractice?.();
    authority?.dispose();
    compat.runtime.instance?.cancelStartup();
    throw error;
  }
  document.documentElement.dataset.zgeLifecycle = engine.lifecycle.state;
  document.documentElement.dataset.zgePresentation = globalThis.ZGE.presentation()?.presentation?.mode ?? "NATIVE";
  if (zgeFlags.has("overlay")) {
    try { const { mountDevPanel } = await import("../packages/devtools/src/DevPanel.js"); mountDevPanel({ engine, compat, document }); }
    catch (error) { console.warn("[zge] dev panel unavailable", error); }
  }
}

launch().catch((error) => {
  audioEngine.dispose();
  console.error("ZekNova failed to start.", error);
  const root = document.getElementById("app");
  if (!root) return;
  root.innerHTML = '<main class="fatal-error"><h1>ZekNova could not start</h1><p>Reload the page or contact mission control.</p></main>';
  if (error.message === 'campaign-unavailable') {
    root.querySelector('.fatal-error p').textContent = 'Could not verify your campaign. Reconnect or sign back in to load your saved world.';
    const retry = document.createElement('button');
    retry.textContent = 'Retry campaign';
    retry.onclick = () => location.reload();
    root.querySelector('.fatal-error').append(retry);
  }
  if(params.has('run')&&params.get('authority')==='1'){
    const message={
      'run-release-mismatch':'This expedition is pinned to another published revision. Select its original revision or enter a new run name.',
      'persistent-coop-disabled':'Enable persistent co-op on the local development server to launch this expedition.',
      'authority-disabled':'Enable server authority on the local development server to launch this expedition.',
      'release-unavailable':'Choose an available world release in the World Library.',
    }[error.message];
    if(message)root.querySelector('.fatal-error p').textContent=message;
    const back=document.createElement('a');back.href=new URL('../#worlds',import.meta.url);back.textContent='World Library';
    root.querySelector('.fatal-error').append(back);
  }
});
