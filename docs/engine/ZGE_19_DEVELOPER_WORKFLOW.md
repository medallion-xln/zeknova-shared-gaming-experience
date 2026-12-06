# ZGE-19 · Developer-First Workflow

Deliverable for Phase 4. The seven-step path a developer follows on the platform, with per-step status: **functional**, **partial**, or **blocked**.

---

## The seven steps

1. **Open the ZGE platform** — browse `/`. The engine-first homepage renders; the flagship game runtime is **not** auto-initialized. — **functional** (browser-verified).
2. **Discover the engine's capabilities** — `#engine` lists the kernel, lifecycle, plugins, clock, world, metrics, authority and layered packages. — **functional**.
3. **Open Studio** — `#studio` → `/examples/studio/` opens the editor with project select (Orbital Outpost / Beacon Haven / Empty), hierarchy, inspector, transform tools, simulate, play mode, undo/redo, export. — **functional** (existing Studio; launch link added).
4. **Create or load a project** — Studio's `New` / `Open` / `Import JSON` create or load a portable project. — **functional**.
5. **Use the public SDK** — `#sdk` documents `@zge/sdk` (`createEngine`, `createProject`, `transform`, `importAsset`, `exportProject`, …); `packages/sdk/README.md` is the reference. SDK ships as a buildable, typechecked package (`npm run build:sdk`, `verify:sdk:release`). — **functional**.
6. **Preview a scene** — Studio's isolated `Simulate` (play/pause/step) and immersive `Play` mode preview an authored scene without mutating it. — **functional**.
7. **Launch a game through the portal** — `#portal` → flagship card → `/?game=zeknova` boots ZekNova; sample cards launch Beacon Haven / Orbital Outpost. — **functional** (browser-verified for the flagship).

## Status summary

| Step | Status | Notes |
|---|---|---|
| Open platform | functional | `/` renders platform, no game boot. |
| Discover engine | functional | static overview from `packages/*` inventory. |
| Open Studio | functional | existing `examples/studio/`. |
| Create/load project | functional | local portable JSON projects. |
| Use public SDK | functional | `preview.13`, typed, external-consumer verified. |
| Preview scene | functional | Studio simulate + play mode. |
| Launch via portal | functional | flagship + two real sample games. |

## Partial / blocked notes

- **Natural 12-mission flagship campaign** remains **partial** (legacy-custody-gated; outside this milestone's scope). The flagship *launches* through the portal, but full campaign certification is unchanged from prior milestones.
- **Production deployment** of the platform-first entry is **blocked** until explicit owner approval (safety constraint). The platform is a prepared, reversible, local/staging entry.
- **Human usability / accessibility certification** of Studio remains **not run** in this automated session (needs a consenting human tester).
- **WASM-on path** is **not run** by default (opt-in `?wasm`); unchanged from prior milestones.

## Commands

```bash
npm run dev                 # PHP dev server, / → platform, /?v=7 → game
npm run build:sdk           # build the public SDK package
npm run verify:sdk:release  # external-consumer install + typecheck
npm run test:engine         # engine package tests
npm run test:sdk            # SDK tests
```
