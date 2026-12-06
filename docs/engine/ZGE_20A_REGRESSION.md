# ZGE-20A · Full Regression Coverage (Phase 3)

All commands run against the exact candidate (working tree on `01c1bf3`). The ZGE-20A session added **no** code changes — only documentation and the manifest — so the candidate content is byte-identical to what the engine/SDK suites exercised.

---

## 1. Test lanes

| Lane | Command(s) | Result |
|---|---|---|
| Source structural parity | `npm run check` | ✅ PASS |
| Animation audit | `npm run audit:animations` | ✅ PASS |
| Adaptive simulation | `npm run test:adaptive` | ✅ PASS |
| Picasso visual/combat/perf | `npm run test:picasso` | ✅ PASS |
| **Engine packages** | `npm run test:engine` | ✅ **347/347** |
| **SDK** | `npm run test:sdk` | ✅ **70/70** |
| Gameplay release (campaign feasibility, plan, stormback, supply-route, zeknovan-aid, game-reset, reconstruction, campaign-certification, officer-rank, music, finale) | `npm run test:gameplay-release` | ✅ PASS |
| Persistence / session | `npm run test:persistence-certification` | ✅ PASS (`ZEK-15 persistence/session certification: PASS`) |
| Network recovery | `npm run test:network-recovery-certification` | ✅ PASS |
| Render performance | `npm run test:render-performance-certification` | ✅ PASS |
| Renderer ownership | `npm run test:renderer-ownership-certification` | ✅ PASS |
| Graphics context lifecycle | `node tests/runtime-graphics-context.test.mjs` | ✅ PASS |
| Runtime lineage | `npm run test:runtime:lineage` | ✅ 2/2 |
| Runtime behaviours | `npm run test:runtime:behaviours` | ✅ 32/32 |
| Runtime reconstruction | `npm run runtime:reconstruct:test` | ✅ PASS |
| Disposal / resource cleanup | `node --test tests/runtime-disposal-mutations.test.mjs` | ✅ 4/4 |
| SDK output integrity | `node --test tests/sdk-output-integrity.test.mjs` | ✅ 1/1 |
| Performance fixtures (ZEK-18/18B/18C/18D, ZEK-19/20/21/22) | `npm run test:zek18` … `test:zek22` | ✅ PASS (each) |
| WorldClaw | `npm run test:worldclaw` | ✅ 108/108 |
| AZL adapter + engine | `tests/azl-*.test.cjs` | ✅ PASS |
| Identity contract/integration (W0-O.0) | `tests/w0o-identity-*.test.cjs` | ✅ 22/22 + 26/26 |
| Perception event contract/integration (W0-O.1) | `tests/w0o1-perception-event-*.test.cjs` | ✅ 44/44 + 24/24 |
| Prime search observability (STAGE 1A-Z.2) | `tests/stage1az2-*.test.cjs` | ✅ 40/40 |
| SDK external-consumer compatibility | `npm run verify:sdk:release` | ✅ PASS (45 exports, install + typecheck) |
| Reproducibility / release integrity | `npm run verify:reproducible` | ✅ PASS |
| Browser routes & navigation | Playwright (Chrome) | ✅ PASS (see `ZGE_20A_ROUTING_CERTIFICATION.md`) |

**Full `npm test` mega-chain: EXIT=0 (all pass).**

## 2. Status tally

| Status | Count | Detail |
|---|---|---|
| PASS | all executed lanes | no failures anywhere |
| FAIL | 0 | — |
| BLOCKED | 1 | **Hosted CI on the exact candidate** — requires a commit + push, which needs merge authorization (see §4). |
| NOT RUN | 3 | GPU/WebGPU perf on the self-hosted `zge-desktop-gpu` runner; human 12-mission flagship playthrough; human WCAG/usability. |

## 3. Coverage gaps (honest)

- **GPU/hardware certification is NOT RUN.** No mocked hardware result is substituted. The self-hosted `zge-desktop-gpu` lane (`node scripts/zge18a-browser.mjs`) can only execute on that runner, which this session cannot provision.
- **Human playthrough and accessibility** require a consenting human tester; NOT RUN.
- **Authentication/session** is exercised at the contract level (W0-O identity/perception, ZEK-15 persistence/session) and at the routing level (endpoints return the correct production 401 gate); a live Medallion auth round-trip requires staging credentials, NOT RUN.

## 4. Why hosted CI is BLOCKED (not a substitute)

The ZGE-18A hosted run (`.github/workflows/zge18a.yml`) executed on base commit `01c1bf3` **without** the ZGE-19 delta. It does not certify ZGE-19. The identical local command surface has been run here (`check`, `runtime:reconstruct:verify`, lineage, behaviours, disposal, sdk-output-integrity, `test:engine`, `test:sdk`, `build:sdk`, `verify:sdk:release`, `verify:reproducible`) and passes, but a hosted run against the exact committed candidate remains a required gate and is recorded as **BLOCKED** on commit/push authorization.
