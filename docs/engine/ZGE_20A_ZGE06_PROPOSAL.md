# ZGE-20A · ZGE-06 Extraction Boundary — Follow-On Proposal (Phase 5)

Proposal only. **No migration is implemented in ZGE-20A.** This maps the path from the current compat-wrapped minified runtime to a flagship that runs on the extracted `@zge/*` engine.

---

## 1. Objective (future milestone, separate authorization)

Remove the flagship's dependence on `assets/index-02987539.js` (1.4 MB minified, 195 prototype reassignments, Three.js r185 inlined) and `assets/model-runtime-c96327ba.js`, replacing each domain behind a flag-guarded `@zge/*` system while keeping ZekNova playable at every commit — the "no all-at-once rewrite" rule.

## 2. Recoverable gameplay systems (with readiness from ZGE-00 audit)

| System | Recoverable from | Readiness | Note |
|---|---|---|---|
| Physics | `src/game/physics/*` (fixed-step, swept narrowphase, deterministic) | 6/10 | Clean, dependency-free; best engine seed. |
| Construction | `Buildings.js` cost table + bundle placement/utility graph | 4/10 | Rules split; utility graph tied to Three groups. |
| Missions | `Missions.js` DSL + `CampaignPlan.js` (objective evaluator) | 5/10 | Two catalogs (src DSL + bundle titles). |
| Performance fixtures | `PerformanceFixtures` + `PerformanceFixtureMaterializer` | 6/10 | Genuinely good harness. |
| Officer rank | `OfficerRank.js` (pure derivation) | 5/10 | Already injected into the engine via `resolveRank`. |
| Persistence | `api/save.php` merge rules + `GameReset.js` | 3/10 | Save schema v1–4, keepalive defects. |
| AI/Sentinel contracts | `azl/*`, `src/*Integration.js`, MCTS worker | 5/10 (contracts) | Observe-only R0. |

## 3. Missing source / provenance

- **Core gameplay is minified-only**: `Player`, `Enemies`, `BossSystem`, HUD, camera, combat, diplomacy, multiplayer client, and the MCTS advisor live only in the bundle. No original TypeScript/Vite sources were ever committed (`git log --all -- '*.ts'` empty).
- `src/runtime-reconstructed/**` are byte-exact slices — they prove bytes, not understanding.
- Duplicated constants in `src/` are regex-checked against the bundle (`scripts/check-source.mjs`), not true source parity.

## 4. Remaining compatibility dependencies

- `@zge/zeknova-compat` → `src/game/construction/policy.js`, `src/world/Collision.js` (the adapter that must be deleted at the end).
- Soft couplings: `packages/assets` `globalThis.ZekNovaGame` default; `packages/persistence` `globalThis.ZekNovaGame` default (both injectable).
- 61 `globalThis.ZekNova*` globals with unknown external readers (Sentinel collector reads `ZekNovaGame`).

## 5. Migration priorities

1. **Physics** (highest reuse, lowest risk) → authoritative `@zge/physics` behind `physics = "engine" | "bundle"`.
2. **Construction** → engine authority (utility graph, cost table) with contract tests.
3. **Missions + objectives** → engine mission reducer (already exists in `gameplay-missions`).
4. **Player/camera/combat** → generic systems driven by game data (highest coupling, last).
5. **Delete** bundle + `zeknova-compat` + reconstruction artifacts; re-pin lineage to behavioral certification.

## 6. Behavior-parity test requirements

- QA-state replays (`?demo=1&mission=N`, `?demo=1&boss=N`, 12 missions × 12 bosses) reach identical `BOSS_ACTIVE`/`DEFEATED` headless.
- Construction contract: same cost deduction / utility status for all 17 types, both authorities.
- Save round-trip v1–4 → v5 → v4-compatible read; persistence certification re-pointed to the real client.
- Fixture replays: p95 within ±10% of ZGE-00 baseline per scene; no `Multiple instances of Three.js` warning; each GLB fetched once per session.
- Deterministic replay equality over recorded 60 s input logs (fixed 60 Hz).

## 7. Reversible extraction stages (flag-gated)

1. Feature flags per domain in the project manifest (`gameplay.construction = "engine" | "bundle"`).
2. Each system swaps behind its flag with a contract test comparing observable outputs.
3. Default flags flip to `engine` only after parity; bundle code paths become unreferenced.
4. Bundle and golden-hash/reconstruction tests are removed last, replaced by behavioral certification.

## 8. GPU and performance certification requirements

- Self-hosted `zge-desktop-gpu` runner; WebGPU + WebGL 2 fallback on representative devices.
- Frame p95 within ±10% of baseline; bounded draw calls/triangles; memory residency closure.
- No hardware result may be asserted without executing on that hardware (this milestone records GPU as NOT RUN).

## 9. Explicitly out of scope for ZGE-20A

No extraction, no bundle deletion, no re-pinning, no deployment. This proposal is a planning artifact only.
