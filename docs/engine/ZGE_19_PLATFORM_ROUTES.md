# ZGE-19 · Platform Navigation and Route Specification

Deliverable 4. Governs the engine-first platform entry, the Game Portal, and how the flagship game and Studio are reached — while preserving every existing game deep link.

---

## 1. Entry routing (reversible)

`index.php` is now a tiny router (was a pure `readfile(index.html)` passthrough):

| Request | Route | Served document | Header |
|---|---|---|---|
| `/` (no query string) | Platform shell | `platform/index.html` | `X-ZGE-Entry: platform` |
| `/?v=7` | Flagship game (legacy deep link) | `index.html` (unchanged) | `X-ZGE-Entry: game` |
| `/?demo=1` … `/?demo=1&boss=1` … `/?safe` … `/?webgl` … `/?qaRank=captain` … `/?worldclaw=1` … `/?zge=…` … `/?legacySave=1` … `/?present=…` … `/?neural=…` … `/?construction=shadow` | Flagship game | `index.html` | `X-ZGE-Entry: game` |
| `/?game=zeknova` | Flagship game (portal launch) | `index.html` | `X-ZGE-Entry: game` |
| `/index.html` (direct static) | Flagship game | `index.html` | — |

**Rule:** any non-empty query string serves the original game entry, so no existing deep link changes behaviour. Only the bare root `/` presents the platform.

**Rollback:** `git checkout index.php` restores the pre-ZGE-19 game-first entry in one step.

---

## 2. Platform shell (client-side hash routes)

`platform/index.html` loads `platform/app.js` (imports only `platform/games.js`; never the engine kernel, SDK, or game runtime).

| Hash route | Section | Content |
|---|---|---|
| `#home` | ZGE homepage | Engine-first hero, platform section overview, flagship card. |
| `#engine` | Engine overview | Kernel, clock/plugins/world/metrics/authority, layered packages, dependency direction. |
| `#studio` | ZekNova Studio | Capabilities and a `Launch Studio` link to `/examples/studio/`. |
| `#sdk` | Developer SDK & docs | `@zge/sdk` quickstart, docs links, build/verify commands. |
| `#portal` | Game Portal | Renders every registry entry as a game card. |
| `#game/:id` | Game detail | Stable-id detail: engine compatibility, launch config, save/session, lifecycle, deep links. |

---

## 3. Game Portal registry

`platform/games.js` exports `PORTAL_SCHEMA = "zge.game-registry.v1"` and a `games` array. Each entry carries:

- `id` — stable identifier (lowercase, `[a-z0-9-]`, validated unique).
- `name`, `tagline`, `description`, `categories`.
- `kind` — `flagship` | `engine-sample`.
- `engine` — `{ compatible, minimum, runtime, rendering, notes }`.
- `launch` — `{ url, mode, target, rel }`.
- `save` — `{ integration, transport, schemaVersions, notes }`.
- `deepLinks` — preserved game deep links.
- `lifecycle` — `{ entryStates[], errorHandling }`.
- `artwork` — `{ glyph, accent }` (CSS-rendered preview; no fabricated binaries).

Registered games (all real, existing, launchable):

| id | kind | launch |
|---|---|---|
| `zeknova` | flagship | `/?game=zeknova` |
| `beacon-haven` | engine-sample | `/examples/beacon-haven/` |
| `orbital-outpost` | engine-sample | `/examples/orbital-outpost/` |

**Extensibility:** adding a game is a data entry — `games.js` only. `validateRegistry()` enforces the schema; the portal renders whatever is registered. No core engine change is required to register and launch a game.

---

## 4. Studio and SDK routes

| Route | Target |
|---|---|
| `/examples/studio/` | ZekNova Studio editor (project select: Orbital Outpost / Beacon Haven / Empty). |
| `/packages/sdk/README.md` | Public SDK reference. |
| `/examples/construction-world/` | Engine construction demo (headless-capable). |

---

## 5. Isolation guarantees

- The platform shell makes **zero** requests to `src/main.js`, the engine kernel, or `assets/index-*` (browser-verified: 0 game-runtime requests on `/`).
- The flagship game boots only through its own entry (`index.html`), reached via the portal launch button or a deep link.
- Platform navigation failures (bad hash, unknown game id) render an in-page message and never touch the game runtime or save state.
- The shared visual language lives in `platform/styles.css`; the flagship keeps its own in-game HUD (`src/ui/*` + bundle HUD) untouched.
