# ZGE-19 · Architecture Inventory, Diagrams and Migration Map

Audit date: 2026-11-03 · Branch `codex/zge18a-ci` @ `01c1bf3` (working tree).
Scope: engine-first platform architecture. Complements and refreshes `docs/engine/CURRENT_STATE_AUDIT.md` (ZGE-00) and `docs/engine/ENGINE_MIGRATION_ROADMAP.md` (ZGE-01 → ZGE-15). This document is **deliverable 1 (current-state diagram), deliverable 2 (target-state diagram)** and the migration map.

---

## 1. Current-state architecture (as shipped, pre-ZGE-19)

```text
                         ┌───────────────────────────────────────────────────────┐
   browser               │                    index.html  (game)                │
   request   ──────────▶ │  <script type="importmap"> … <script src="./src/main.js"> │
   "/" or "/?v=7"        └───────────────────────────┬───────────────────────────┘
                                                     │
                          index.php  ── readfile(index.html)  (no router today)
                                                     │
                                                     ▼
                              ┌───────────────────────────────────────────────┐
                              │  src/main.js  (bootstrap, 95 lines)           │
                              │  runLoginPage()  →  createEngine(@zge/core)   │
                              │  installZekNovaCompat(engine, …)              │
                              │  engine.use(createPresentationPlugin(…))      │
                              │  engine.start()  →  AUTO-BOOTS THE GAME       │
                              └───────────────┬───────────────────────────────┘
                                              │
        ┌─────────────────────────────────────┼─────────────────────────────────────┐
        │                                     ▼                                     │
        │  ┌──────────────────────────┐   ┌──────────────────────────────────────┐  │
        │  │  Reusable engine layers   │   │  Flagship game (ZekNova)             │  │
        │  │  packages/core            │   │  assets/index-02987539.js (minified) │  │
        │  │   EngineKernel, Clock,    │   │  assets/model-runtime-c96327ba.js    │  │
        │  │   Lifecycle, Plugins,     │◀──│  src/game/*  (61 globals, directors) │  │
        │  │   World, Events, Metrics, │   │  src/world/*, src/ui/*, src/worldclaw │  │
        │  │   Authority, WorldState   │   │  api/*.php  (session/save/multiplayer)│  │
        │  └──────────────────────────┘   └──────────────────────────────────────┘  │
        │  packages/sdk (preview.13)          │  packages/zeknova-compat (adapter)  │
        │  packages/rendering|assets|         │      wraps bundle install chain     │
        │   persistence|gameplay-*|neural-*|  └─────────────────────────────────────┘
        │   server-php|tooling|devtools
        └───────────────────────────────────────────────────────────────────────────┘
```

**Facts that shape the current state**

| Fact | Evidence |
|---|---|
| Default entry auto-boots the game | `index.html` → `src/main.js` → `runLoginPage()` + `engine.start()`. There is no platform shell. |
| Engine already exists and is reusable | `packages/core`, `packages/sdk`, and layered packages ship today (see §2 inventory). |
| Engine is already game-agnostic **except one hard import** | `packages/gameplay-construction/src/MultiplayerConstructionRuntime.js` statically imported `src/game/OfficerRank.js` (fixed in this milestone, §3). |
| Studio exists | `examples/studio/index.html` (full editor: hierarchy, inspector, transform, play mode, projects, undo/redo). |
| Independent sample games exist | `examples/beacon-haven/`, `examples/orbital-outpost/` consume public `@zge/sdk` only. |
| Authoritative runtime is unrecoverable minified source | `assets/index-02987539.js` (1.4 MB, Three.js r185 inlined) + `src/runtime-reconstructed/compat/segments/*.js` (byte-exact slices, not readable source). |
| Integrity pins are **reconciled and passing** (ZGE-18A) | `scripts/runtime-lineage.mjs` + `src/runtime-reconstructed/provenance.json` pin shipping reference, source lineage, candidate source-derivation and an explicit historical hash. `runtime:reconstruct`, `runtime-graphics-context`, `renderer-ownership` all pass on this branch. The old ZGE-00 golden hashes (`7a9cdfee…`, `e6af33cd…`) are now recorded as **historical** in the provenance manifest; the `docs/RUNTIME_RECONSTRUCTION_CONTRACT.md` prose still quotes them as the historical baseline. |

---

## 2. System inventory (engine vs game)

### 2.1 Reusable engine modules

| Package | Role | Game-agnostic? |
|---|---|---|
| `packages/core` | Kernel: `EngineKernel`, `createEngine`, `EngineClock`, `LifecycleManager`, `PluginManager`, `EngineMetrics`, `World`, `EngineEvents`, `Authority`, `CommandQueue`, `WorldState`, `GameplayEventJournal`. | ✅ imports nothing outside `packages/core`. |
| `packages/sdk` | Public authoring + isolated-simulation SDK (`preview.13`), typed declarations. | ✅ imports only `core` + `assets`. |
| `packages/rendering` | Presentation backends (`NativeRenderer`, `ReferenceRenderer`), frame capture/preprocess, capture provenance. | ✅ |
| `packages/assets` | `AssetService`, request cache, `BoundedWorkerPool`, `LoaderWatchdog`, `importMap`. | ✅ (soft optional `globalThis.ZekNovaGame` default in `threeAssetService.js`). |
| `packages/persistence` | `WorldCheckpoint`, `WorldHistory`, `SaveTransport`, V4 migration, `StagingWorldClient`. | ✅ (soft optional `getGame` default in `legacyInterceptor.js`). |
| `packages/gameplay-construction` | `ConstructionRuntime`, `ConstructionPort`, `MultiplayerConstructionRuntime`, `UtilityGraph`, `Parity`. | ✅ after ZGE-19 DI fix (§3). |
| `packages/gameplay-missions` | `reduceMission` and mission reduction rules. | ✅ |
| `packages/gameplay-combat` | Combat result contracts. | ✅ |
| `packages/neural-rendering`, `neural-bridge` | Neural/mock presentation, loopback transports, WHEP receiver. | ✅ |
| `packages/server-php` | PHP/SQLite supervised-world authority, router, session, ops. | ✅ (imports core + gameplay-construction). |
| `packages/tooling` | `EditorSession`. | ✅ |
| `packages/devtools` | `DevPanel`. | ✅ |
| `packages/zeknova-compat` | **Compatibility adapter** hosting the legacy bundle under the kernel. | ⚠️ Allowed to reach into game code (that is its job). |

### 2.2 Game-specific systems (flagship)

- `src/main.js` (bootstrap), `src/game/*` (Game, Player, Enemies, Missions, Buildings, CampaignPlan, BossSystem, OfficerRank, MusicDirector, combat/camera directors, Sentinel/AZL/Picasso/WorldClaw governance scaffolding — ~61 `globalThis.ZekNova*` globals).
- `src/world/*` (Terrain, Biomes, Collision, ForestDefensive*, Sentinel*), `src/ui/*` (LoginPage, AuthGate, HUD directors), `src/multiplayer/*`.
- `assets/index-02987539.js` (authoritative minified runtime) + `assets/model-runtime-c96327ba.js`, `assets/environment-runtime.js`.
- `api/*.php` (session, save, multiplayer, progression, reset, ai-advisor, leaderboard, teams).

### 2.3 Unrecoverable / blocking source

- **`assets/index-02987539.js`** — the only copy of core gameplay is a 1.4 MB minified bundle with 195 prototype reassignments. No original TypeScript sources were ever committed (`git log --all -- '*.ts'` is empty). `src/runtime-reconstructed/compat/segments/*.js` proves bytes, not understanding.
- Runtime lineage is reconciled (ZGE-18A): shipping references are preserved unchanged, and the reconstruction gate verifies candidate source-derivation rather than a hard-coded live digest.

---

## 3. Dependency inversion audit (deliverable 3)

Target direction:

```text
  Game (games/zeknova + src/**)
     │  uses public API
     ▼
  Engine API  (@zge/sdk, @zge/core public surface)
     │
     ▼
  Engine Runtime  (@zge/core + layered packages)
```

Anti-direction (`Engine → ZekNova Game Internals`) must not exist.

**Audit result (post-fix)**

| Coupling | Location | Class | Disposition |
|---|---|---|---|
| `gameplay-construction` → `src/game/OfficerRank.js` | `MultiplayerConstructionRuntime.js` | Hard import (violation) | **FIXED** — replaced with injected `resolveRank`; game policy supplied by the content layer (`examples/construction-world/world.js`). |
| `assets` → `globalThis.ZekNovaGame` | `threeAssetService.js:46` | Soft, optional default | Acceptable — injectable `getRenderer` default, no static import. |
| `persistence` → `globalThis.ZekNovaGame` | `legacyInterceptor.js:18` | Soft, optional default | Acceptable — injectable `getGame` default. |
| `zeknova-compat` → `src/game/construction/policy.js`, `src/world/Collision.js` | `constructionShadow.js` | Compat adapter | Acceptable — this package **is** the compatibility boundary. |
| `core`, `sdk`, `rendering`, `server-php`, `tooling`, `neural-*` → game | — | None | ✅ Clean. |

The DI fix (this milestone) keeps all 347 engine tests green and the rank-policy test (`zge08-players.test.mjs`) green; see `docs/engine/ZGE_19_VERIFICATION.md`.

---

## 4. Target-state architecture (ZGE-19)

```text
                          ┌────────────────────────────────────────────────────────────┐
   browser                │                 Platform application                      │
   request ─────────────▶ │                                                          │
                          │   index.php (router) ── no query  → platform/index.html  │
                          │                        ── any query → index.html (game)  │
                          └───────────────┬──────────────────────────────────────────┘
                                          │
             ┌────────────────────────────┼─────────────────────────────────────────┐
             │   platform/index.html + app.js + games.js (data-driven registry)      │
             │                                                                       │
             │   ZGE homepage · Engine overview · Studio · SDK & Docs                │
             │   Game Portal (game cards) · flagship detail & launch                 │
             └───────┬───────────────────────────────────────┬──────────────────────┘
                     │ launch                                 │ author
                     ▼                                       ▼
      ┌──────────────────────────────┐        ┌──────────────────────────────┐
      │  Game Portal launches games  │        │  ZekNova Studio (examples/)   │
      │  registry → launch URL       │        │  uses @zge/sdk                 │
      └──────────────┬───────────────┘        └──────────────┬───────────────┘
                     │                                        │
                     ▼                                        ▼
      ┌──────────────────────────────┐        ┌──────────────────────────────┐
      │  Flagship: ZekNova           │        │  Sample games (real, existing)│
      │  index.html → src/main.js    │        │  beacon-haven, orbital-outpost│
      │  → @zge/core + zeknova-compat│        │  (public @zge/sdk only)       │
      │  → authoritative bundle      │        └──────────────────────────────┘
      └──────────────────────────────┘
                     │
                     ▼
      ┌────────────────────────────────────────────────────────────────────────┐
      │  Engine Runtime: @zge/core · rendering · assets · persistence ·        │
      │  gameplay-construction/missions/combat · neural-* · server-php         │
      │  (game-agnostic; game policy injected via content layer)               │
      └────────────────────────────────────────────────────────────────────────┘
```

---

## 5. Migration map (engine-first, incremental, reversible)

| Step | Change | Reversibility | Status this milestone |
|---|---|---|---|
| P0 | Audit + inventory (this doc) | n/a | ✅ |
| P1 | Platform shell (`platform/`) | additive | ✅ |
| P2 | `index.php` router: default → platform, query → game | `git checkout index.php` | ✅ |
| P2 | Data-driven game registry (`platform/games.js`) | additive | ✅ |
| P3 | Invert `gameplay-construction` rank dependency (DI) | `git checkout` two files | ✅ |
| P4 | Developer workflow doc | additive | ✅ |
| P5 | Verification + regression evidence | additive | ✅ |
| Future | Register more games (data-only) | additive | — |
| Future | Delete bundle + compat (ZGE-06 scope) | separate authorization | ❌ NOT in scope |

**Safety note:** No production deployment occurred. `index.html` (the game entry) was **not** modified. Only `index.php` (a 12-line passthrough) was changed to add routing, and it is fully reversible.

---

## 6. Entry points and routes (pre-change inventory)

| Entry | Route | Behavior |
|---|---|---|
| `index.php` | `/` | `readfile(index.html)` → game (was game-first). |
| `index.html` | `/index.html`, `/?v=7`, `/?demo=1` | Game boot. |
| `api/session.php` | `POST /api/session.php` | Auth/enrollment (Medallion in prod, demo in local). |
| `api/save.php` | `POST /api/save.php` | Team/personal save (file-backed, flock merge). |
| `api/multiplayer.php` | `POST` | Team room presence/world merge. |
| `api/progression.php`, `reset.php`, `ai-advisor.php`, `leaderboard.php`, `teams.php` | `POST` | Progression/reset/AI/leaderboard/teams. |
| `examples/studio/` | `/examples/studio/` | Studio editor. |
| `examples/beacon-haven/`, `examples/orbital-outpost/` | static | Independent sample games. |
| `version.php` | `/version.php` | Build metadata JSON. |

Post-change routes are specified in `docs/engine/ZGE_19_PLATFORM_ROUTES.md`.
