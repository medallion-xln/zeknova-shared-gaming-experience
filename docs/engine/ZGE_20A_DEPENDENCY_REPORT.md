# ZGE-20A · Engine Independence Verification (Phase 2)

Human-readable summary. Machine-readable report: [`ZGE_20A_DEPENDENCY_REPORT.json`](ZGE_20A_DEPENDENCY_REPORT.json) (`zge.dependency-report.v1`).

---

## 1. Forbidden engine→game imports

- Engine packages scanned: **14** (`packages/*/src`, excluding `node_modules`, `dist`, `test`).
- Non-compat engine packages with any `src/game/*` / `src/world/*` / `src/ui/*` import: **0**.

The only engine package that reaches into game source is the **compatibility adapter** `@zge/zeknova-compat` (`src/game/construction/policy.js`, `src/world/Collision.js`) — this is its defined role and is isolated there.

## 2. Game-specific rank policy

- `rankFromRecords` no longer appears in any `packages/*/src` file.
- It is injected from the content layer `examples/construction-world/world.js` as `resolveRank: rankFromRecords`; the engine runtime (`MultiplayerConstructionRuntime`) accepts `resolveRank(buildings) → { rank }` and defaults to `{ rank: 'ensign' }` when none is supplied.

## 3. Compatibility adapter isolation

`@zge/zeknova-compat` is the sole bridge between the engine and ZekNova-specific modules. Its game imports are declared in the report and are the boundary that will be deleted in ZGE-06 scope (not in ZGE-20A).

## 4. SDK sample games

| Game | Imports | Public SDK only? |
|---|---|---|
| `examples/beacon-haven` | `@zge/sdk`, `@zge/sdk/three`, `three/webgpu` | ✅ |
| `examples/orbital-outpost` | `@zge/sdk`, `@zge/sdk/three`, `three/webgpu`, `three/addons/*`, local `./project.js`, `./game.js` | ✅ |

Neither imports flagship-only code.

## 5. Portal registry schema

- Schema `zge.game-registry.v1` validates against the 3 registered games: ✅ valid.
- Invalid entries fail safely: uppercase id (`ZekNova`) rejected, id with a space rejected, missing `launch`/`name` rejected. ✅
- The portal renders only registered entries; unknown hash routes render an in-page "not found" and never touch the game runtime.

## 6. Failure isolation

- Platform shell imports only `platform/games.js`; it never imports the kernel, SDK, or game runtime (browser-verified 0 game-runtime requests).
- A platform navigation error is contained to the platform page; a flagship launch failure is contained to the game entry's own fatal-error shell. Save/session state is never involved in platform navigation.

**Verdict (Phase 2): PASS.**
