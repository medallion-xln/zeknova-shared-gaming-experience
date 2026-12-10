import { games, flagship, byId, validateRegistry, PORTAL_SCHEMA } from "./games.js";
import { applicationPath } from './paths.js';

/**
 * ZGE Platform shell. Renders the engine-first homepage and the Game Portal.
 * It imports ONLY the data registry — never the engine kernel, the SDK, or the
 * ZekNova game runtime — so the platform never auto-initializes the game.
 */
const root = document.getElementById("platform");
const esc = (v = "") => String(v).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "'": "&#39;", '"': "&quot;" }[c]));

function nav(routes, current) {
  return `<nav class="nav" aria-label="Platform">
    ${routes.map(([hash, label]) => `<a href="#${hash}" ${current === hash ? 'aria-current="page"' : ""}>${label}</a>`).join("")}
  </nav>`;
}

const ROUTES = [["home", "Home"], ["engine", "Engine"], ["studio", "Studio"], ["sdk", "SDK & Docs"], ["portal", "Game Portal"], ["worlds", "World Library"]];

function masthead(current) {
  return `<header class="masthead">
    <div class="wordmark"><span class="brand">ZGE <small>GAME ENGINE</small></span><span class="sub">Engine-first development platform</span></div>
    ${nav(ROUTES, current)}
  </header>`;
}

function homeView() {
  const f = flagship();
  return `<section class="hero">
      <div class="eyebrow">ZekNova Game Engine · Platform</div>
      <h1>Build worlds. Ship games.</h1>
      <p>The ZekNova Game Engine (ZGE) is the reusable runtime, authoring Studio and developer SDK that powers
      <strong>ZekNova</strong> — its flagship playable game. Discover the engine, author in Studio, build with the SDK,
      and launch games through the portal.</p>
      <div class="cta">
        <a class="btn primary" href="#engine">Explore the engine</a>
        <a class="btn" href="#portal">Open the Game Portal</a>
        <a class="btn ghost" href="${applicationPath('examples/studio/')}" target="_blank" rel="noopener">Launch Studio ↗</a>
      </div>
    </section>
    <section class="block">
      <h2>Platform sections <span class="rule"></span></h2>
      <div class="grid">
        <div class="card"><h3>Engine overview</h3><p>Kernel, lifecycle, plugins, clock, world and metrics — the reusable runtime foundation.</p></div>
        <div class="card"><h3>ZekNova Studio</h3><p>Local authoring: hierarchy, inspector, transform tools, play mode, undo/redo and project export.</p></div>
        <div class="card"><h3>Developer SDK</h3><p><code>@zge/sdk</code> public packages with typed declarations and a clean external-consumer install path.</p></div>
        <div class="card"><h3>Game Portal</h3><p>Discover and launch registered games. ${f ? `<strong>${esc(f.name)}</strong> is the flagship.` : ""}</p></div>
      </div>
    </section>
    <section class="block">
      <h2>Flagship game <span class="rule"></span></h2>
      ${f ? gameCard(f) : ""}
    </section>`;
}

function engineView() {
  return `<section class="hero">
      <div class="eyebrow">Engine overview</div>
      <h1>The ZGE runtime</h1>
      <p>A game-agnostic kernel (<code>@zge/core</code>) plus layered packages for rendering, assets, persistence,
      gameplay systems, and the authoring SDK. ZekNova consumes the engine through a compatibility adapter — the engine
      never depends on ZekNova gameplay.</p>
    </section>
    <section class="block"><h2>Runtime foundation <span class="rule"></span></h2>
      <div class="grid">
        <div class="card"><h3>Kernel</h3><p><code>EngineKernel</code>, <code>createEngine</code>, lifecycle states and system phases.</p><div class="meta">packages/core/src/EngineKernel.js</div></div>
        <div class="card"><h3>Clock &amp; scheduler</h3><p>Delegated or manual time sources and a deterministic engine clock.</p><div class="meta">packages/core/src/EngineClock.js</div></div>
        <div class="card"><h3>Plugins</h3><p>Dependency-declared plugin lifecycle with install/dispose and ownership guards.</p><div class="meta">packages/core/src/PluginManager.js</div></div>
        <div class="card"><h3>World &amp; events</h3><p>Minimal world resource graph, authoritative event journal and engine events.</p><div class="meta">packages/core/src/World.js · EngineEvents.js</div></div>
        <div class="card"><h3>Metrics</h3><p>Runtime instrumentation and diagnostics.</p><div class="meta">packages/core/src/EngineMetrics.js</div></div>
        <div class="card"><h3>Authority</h3><p>Authority domains, command queue and world-state schema for server authority.</p><div class="meta">packages/core/src/Authority.js · WorldState.js</div></div>
      </div>
    </section>
    <section class="block"><h2>Layered packages <span class="rule"></span></h2>
      <div class="grid">
        <div class="card"><h3>Rendering / assets</h3><p>Presentation backends, capture, asset service, cache and loader watchdogs.</p><div class="meta">packages/rendering · packages/assets</div></div>
        <div class="card"><h3>Persistence</h3><p>World state, checkpoints, history and save transport.</p><div class="meta">packages/persistence</div></div>
        <div class="card"><h3>Gameplay systems</h3><p>Construction, missions and combat as reusable systems driven by game data.</p><div class="meta">packages/gameplay-construction · missions · combat</div></div>
        <div class="card"><h3>SDK</h3><p>Public authoring + simulation SDK with typed exports.</p><div class="meta">packages/sdk</div></div>
      </div>
    </section>
    <section class="block"><h2>Dependency direction <span class="rule"></span></h2>
      <div class="detail"><code>Game → Engine API (SDK / kernel) → Engine Runtime</code>
      <p style="margin-top:8px">Engine packages import only <code>@zge/core</code> and sibling packages. The flagship game plugs in through
      <code>@zge/zeknova-compat</code>, which is the only package allowed to reach into ZekNova-specific modules.</p></div>
    </section>`;
}

function studioView() {
  return `<section class="hero">
      <div class="eyebrow">ZekNova Studio</div>
      <h1>Author worlds visually</h1>
      <p>Open a project, place and transform entities, edit components, simulate in an isolated preview, enter immersive
      play mode, and export a portable project — all local authoring, no multiplayer authority.</p>
      <div class="cta"><a class="btn primary" href="${applicationPath('examples/studio/')}" target="_blank" rel="noopener">Launch Studio ↗</a></div>
    </section>
    <section class="block"><h2>Capabilities <span class="rule"></span></h2>
      <div class="grid">
        <div class="card"><h3>Hierarchy &amp; inspector</h3><p>Scene hierarchy, search, entity inspector and component editors.</p></div>
        <div class="card"><h3>Transform tools</h3><p>Move/rotate/scale with world/local space, snapping and multi-select offsets.</p></div>
        <div class="card"><h3>Simulation</h3><p>Isolated preview with play/pause/step and an event timeline.</p></div>
        <div class="card"><h3>Play mode</h3><p>Immersive fullscreen preview with camera rigs and pause, without mutating the authored scene.</p></div>
        <div class="card"><h3>Projects</h3><p>Portable JSON projects with assets, prefabs, rules and provenance.</p></div>
        <div class="card"><h3>Undo / redo</h3><p>Atomic scene transactions with bounded history and monotonic revisions.</p></div>
      </div>
    </section>`;
}

function sdkView() {
  return `<section class="hero">
      <div class="eyebrow">Developer SDK &amp; documentation</div>
      <h1>Build with <code>@zge/sdk</code></h1>
      <p>A public, versioned SDK with TypeScript declarations and a clean external-consumer install path. Create an engine,
      register components, author entities, import assets, preview a scene, and export a portable project.</p>
    </section>
    <section class="block"><h2>Getting started <span class="rule"></span></h2>
      <div class="detail"><pre><code>import { createEngine, createProject, transform } from '@zge/sdk';
const engine = await createEngine({ project: createProject({ id: 'quickstart', name: 'My world' }) });
const world = await engine.loadWorld('main');
world.createEntity({ name: 'Explorer', components: { transform: transform({ position: [0, .5, 0] }) } });
await engine.start();</code></pre>
      <p style="margin-top:10px">See <a href="${applicationPath('packages/sdk/README.md')}">packages/sdk/README.md</a> for the full quickstart,
      project schema and public exports.</p></div>
    </section>
    <section class="block"><h2>Documentation <span class="rule"></span></h2>
      <div class="grid">
        <div class="card"><h3>Engine docs</h3><p>Architecture, lifecycle, authority, migration roadmap and certification reports.</p><div class="meta">docs/engine/ (167 files)</div></div>
        <div class="card"><h3>SDK reference</h3><p>Public exports, project/schema contracts and TypeScript declarations.</p><div class="meta">packages/sdk/README.md · dist/index.d.ts</div></div>
        <div class="card"><h3>Build &amp; verify</h3><p><code>npm run build:sdk</code> · <code>npm run verify:sdk:release</code> · <code>npm run verify:reproducible</code></p><div class="meta">scripts/zge10-build.mjs</div></div>
      </div>
    </section>`;
}

function gameCard(g) {
  const cls = g.kind === "flagship" ? "flagship" : "sample";
  return `<div class="game-card card ${cls}">
      <div class="preview" aria-hidden="true">${esc(g.artwork?.glyph || "◆")}</div>
      <div><span class="badge ${cls}">${g.kind === "flagship" ? "Flagship" : "Engine sample"}</span>
      ${g.status === "playable" ? '<span class="badge ok">Playable</span>' : ""}</div>
      <h3>${esc(g.name)}</h3>
      <p>${esc(g.tagline)}</p>
      <p>${esc(g.description)}</p>
      <div class="meta">${esc(g.engine?.runtime)} · ${esc(g.engine?.rendering)}</div>
      <div><a class="btn primary" href="${esc(g.launch.url)}" ${g.launch.target ? `target="${esc(g.launch.target)}"` : ""} ${g.launch.rel ? `rel="${esc(g.launch.rel)}"` : ""}>Launch ${esc(g.name)}</a>${g.kind==='flagship'?` <a class="btn" href="${applicationPath('examples/studio/')}">Edit ZekNova in Studio</a>`:''}</div>
    </div>`;
}

function portalView() {
  return `<section class="hero">
      <div class="eyebrow">Game Portal</div>
      <h1>Discover and launch games</h1>
      <p>${games.length} registered entr${games.length === 1 ? "y" : "ies"} under schema <code>${esc(PORTAL_SCHEMA)}</code>.
      Each game carries a stable identifier, engine compatibility, launch configuration, save integration and lifecycle
      handling. Adding a game is a data entry — no engine-internal change.</p>
    </section>
    <section class="block"><h2>All games <span class="rule"></span></h2>
      <div class="grid">${games.map(gameCard).join("")}</div>
    </section>`;
}

function gameDetailView(id) {
  const g = byId(id);
  if (!g) return `<section class="hero"><h1>Game not found</h1><p>No registered game matches <code>${esc(id)}</code>.</p><p><a href="#portal">Back to the Game Portal</a></p></section>`;
  const cls = g.kind === "flagship" ? "flagship" : "sample";
  return `<section class="hero">
      <div class="eyebrow">${g.kind === "flagship" ? "Flagship game" : "Engine sample"}</div>
      <h1>${esc(g.name)}</h1>
      <p>${esc(g.description)}</p>
      <div class="cta"><a class="btn primary" href="${esc(g.launch.url)}" ${g.launch.target ? `target="${esc(g.launch.target)}"` : ""} ${g.launch.rel ? `rel="${esc(g.launch.rel)}"` : ""}>Launch ↗</a><a class="btn ghost" href="#portal">Back to portal</a></div>
    </section>
    <section class="block"><h2>Details <span class="rule"></span></h2>
      <div class="detail"><div class="row">
        <div class="col"><h3>Engine compatibility</h3><dl class="meta">
          <dt>Compatible</dt><dd>${g.engine.compatible ? "Yes" : "No"}</dd>
          <dt>Minimum</dt><dd><code>${esc(g.engine.minimum)}</code></dd>
          <dt>Runtime</dt><dd><code>${esc(g.engine.runtime)}</code></dd>
          <dt>Rendering</dt><dd>${esc(g.engine.rendering)}</dd>
        </dl></div>
        <div class="col"><h3>Launch configuration</h3><dl class="meta">
          <dt>URL</dt><dd><code>${esc(g.launch.url)}</code></dd>
          <dt>Mode</dt><dd>${esc(g.launch.mode)}</dd>
          <dt>Target</dt><dd>${esc(g.launch.target)}</dd>
        </dl></div>
        <div class="col"><h3>Save &amp; session</h3><dl class="meta">
          <dt>Integration</dt><dd>${esc(g.save.integration)}</dd>
          <dt>Transport</dt><dd>${esc(g.save.transport)}</dd>
          <dt>Schema</dt><dd>v${g.save.schemaVersions.join(", v")}</dd>
        </dl></div>
      </div></div>
    </section>
    ${g.deepLinks?.length ? `<section class="block"><h2>Compatible deep links <span class="rule"></span></h2>
      <div class="detail"><p style="margin:0">${g.deepLinks.map((l) => `<code>${esc(l)}</code>`).join(" ")}</p></div></section>` : ""}
    <section class="block"><h2>Lifecycle <span class="rule"></span></h2>
      <div class="detail"><p style="margin:0 0 8px">${g.lifecycle.entryStates.map((s) => `<span class="badge ${cls}">${esc(s)}</span>`).join(" ")}</p>
      <p style="margin:0;color:var(--zge-text-dim)">${esc(g.lifecycle.errorHandling)}</p></div>
    </section>`;
}

function statusStrip() {
  const pills = [];
  try { validateRegistry(games); pills.push('<span class="pill pass">registry valid</span>'); }
  catch (e) { pills.push(`<span class="pill fail">registry: ${esc(e.message)}</span>`); }
  pills.push(`<span class="pill">${games.length} registered</span>`);
  pills.push('<span class="pill">flagship: ZekNova</span>');
  pills.push('<span class="pill warn">game runtime not auto-initialized</span>');
  return `<div class="status-strip">${pills.join("")}</div>`;
}

function render() {
  const hash = (location.hash || "#home").replace(/^#\/?/, "");
  const [route, param] = hash.split("/");
  let body;
  let current = route;
  if (route === "game") { body = gameDetailView(param); current = "portal"; }
  else if (route === "worlds") body = '<section id="world-library">Loading world library…</section>';
  else if (route === "engine") body = engineView();
  else if (route === "studio") body = studioView();
  else if (route === "sdk") body = sdkView();
  else if (route === "portal") body = portalView();
  else { body = homeView(); current = "home"; }
  root.innerHTML = masthead(current) + body + statusStrip() + `<footer>ZGE platform shell · engine-first · the flagship game launches through the portal. Nothing on this page initializes the game runtime.</footer>`;
  if(route==="worlds"){const host=root.querySelector("#world-library");import("./worldLibrary.js").then(m=>m.worldLibrary(host)).catch(e=>{host.textContent=e.message;});}
}

window.addEventListener("hashchange", render);
render();
