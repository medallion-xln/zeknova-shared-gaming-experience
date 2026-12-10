# ZGE-19 · Verification, Regression and Certification Results

Deliverable 7 (regression/certification results) and deliverable 6 (independent sample-game proof). All commands were run on branch `codex/zge18a-ci` @ `01c1bf3` with the ZGE-19 changes applied.

---

## 1. Test suites executed

| Suite | Command | Result |
|---|---|---|
| Source structural parity | `npm run check` | ✅ PASS |
| Engine packages | `npm run test:engine` (`packages/*/test/*.test.mjs`, `--test-concurrency=1`) | ✅ 347/347 |
| SDK | `npm run test:sdk` | ✅ 70/70 |
| Runtime lineage | `npm run test:runtime:lineage` | ✅ 2/2 |
| Runtime required behaviours | `npm run test:runtime:behaviours` | ✅ 32/32 |
| Runtime reconstruction | `npm run runtime:reconstruct:test` | ✅ PASS (reconciled lineage) |
| Graphics context | `node tests/runtime-graphics-context.test.mjs` | ✅ PASS |
| Renderer ownership | `node tests/renderer-ownership-certification.test.mjs` | ✅ PASS |
| SDK output integrity | `node --test tests/sdk-output-integrity.test.mjs` | ✅ 1/1 |
| Runtime disposal mutations | `node --test tests/runtime-disposal-mutations.test.mjs` | ✅ 4/4 |
| Targeted rank policy (post-DI) | `node --test packages/gameplay-construction/test/zge08-players.test.mjs` | ✅ 6/6 |
| SDK build | `npm run build:sdk` | ✅ PASS (content-hash manifest) |
| SDK external consumer | `npm run verify:sdk:release` | ✅ PASS (45 exports, install + typecheck) |
| Reproducible build | `npm run verify:reproducible` | ✅ PASS |
| Platform browser smoke | Playwright (Chrome) | ✅ PASS (see §3) |

**No failures.** The three ZGE-00 "golden-hash" failures are **resolved** on this branch by ZGE-18A's lineage reconciliation: `scripts/runtime-lineage.mjs` pins shipping reference, source lineage, candidate source-derivation and an explicit historical hash (see `src/runtime-reconstructed/provenance.json`).

---

## 2. Acceptance criteria (Phase 5)

| # | Criterion | Verdict |
|---|---|---|
| 1 | Default platform entry presents ZGE, not automatic game boot | ✅ **PASS** — `/` renders the platform; browser-verified **0** game-runtime requests. |
| 2 | Existing ZekNova game remains accessible and playable | ✅ **PASS** — `/?game=zeknova` and all legacy deep links serve the unchanged `index.html` entry; the game boot path (`src/main.js`) and authoritative bundle are untouched. |
| 3 | Existing deep links and save-state behaviors remain compatible | ✅ **PASS** — any query string routes to the game; save state is keyed by account/team (PHP `data/` + `localStorage`), never by URL. |
| 4 | Studio continues to function | ✅ **PASS** — Studio not modified; platform adds a launch link only. |
| 5 | SDK tests continue to pass | ✅ **PASS** — 70/70 + external-consumer verification. |
| 6 | Engine and game dependencies are explicitly documented | ✅ **PASS** — `ZGE_19_ARCHITECTURE.md`. |
| 7 | Platform navigation and game runtime failures are isolated | ✅ **PASS** — platform imports no engine/game code; unknown routes render in-page errors only. |
| 8 | At least one small independent sample game demonstrates reusable engine APIs | ✅ **PASS** — Beacon Haven and Orbital Outpost (§4). |
| 9 | No unauthorized production deployment occurs | ✅ **PASS** — nothing deployed; local/staging only. |

**NOT RUN (no hardware/GPU or human resources available to this automated session):** GPU/WebGPU performance certification on the self-hosted runner; a full human 12-mission flagship playthrough; human usability/accessibility (WCAG) testing of Studio; WASM-on path. None of these are claimed verified.

---

## 3. Browser smoke evidence (Playwright, Chrome)

- `/` → title `ZGE · ZekNova Game Engine`; hero `Build worlds. Ship games.`; **0** requests to `src/main.js` or `assets/index-*`.
- `#portal` → 3 game cards; flagship `ZekNova: Prepare the Planet`.
- `#game/zeknova` → flagship detail (engine compatibility, launch config, save, lifecycle).
- `/?game=zeknova` → title `ZekNova: Prepare the Planet`; no platform shell present (game entry served).
- Routing headers: `/` → `X-ZGE-Entry: platform`; `/?v=7`, `/?game=zeknova` → `X-ZGE-Entry: game`.

---

## 4. Independent sample-game compatibility proof (deliverable 6)

Both sample games exist in-repo and consume **only** public `@zge/sdk` / `@zge/sdk/three` and `three` — verified by import scan (zero references to `src/game`, `src/world`, `ZekNovaGame`, or `../../src`):

- **Beacon Haven** (`examples/beacon-haven/main.js`): `createEngine`, `parseProject`, `installProjectRules`, `createCameraDirector` from `@zge/sdk`; `createViewport` from `@zge/sdk/three`; `three/webgpu`.
- **Orbital Outpost** (`examples/orbital-outpost/main.js`): `createEngine` from `@zge/sdk`; `createViewport` from `@zge/sdk/three`; `OrbitControls`/`TransformControls` from `three/addons`.

Both launch from static entry points, run their own game loop via the SDK viewport/engine, and require no ZekNova import. This demonstrates that a game can use the engine's reusable APIs without depending on ZekNova-specific gameplay — satisfying the "future games do not require modifying core engine internals" requirement at the data-registry level and the sample-game API level.
