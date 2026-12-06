# ZGE-19 · Migration Risk Register

Deliverable 8. Likelihood (L) and impact (I) rated Low/Med/High. "Reversible" means a single `git checkout` restores the pre-change state.

| # | Risk | L | I | Mitigation | Status |
|---|---|---|---|---|---|
| R1 | Changing the default entry breaks a user's bookmarked game URL | Med | High | Router serves the game for **any** non-empty query string; bare `/` alone becomes the platform. Rollback = `git checkout index.php`. | Mitigated |
| R2 | Platform shell accidentally boots the game runtime | Med | High | `platform/app.js` imports only `games.js`; browser-verified 0 game-runtime requests. | Mitigated |
| R3 | Registering a new game requires engine-internal edits | Med | Med | Registry is data-driven (`games.js` + `validateRegistry`); launch is a URL. | Mitigated |
| R4 | Dependency inversion breaks rank policy / staging server | Med | High | `resolveRank` injected at the content layer (`examples/construction-world/world.js`); `zge08-players.test.mjs` (6/6) and full engine suite (347/347) green. | Mitigated |
| R5 | Engine still reaches into game code elsewhere | Low | Med | Audit found only the one hard import (fixed) plus two soft optional `globalThis.ZekNovaGame` defaults and the allowed `zeknova-compat` adapter. Documented in `ZGE_19_ARCHITECTURE.md`. | Accepted/documented |
| R6 | Unrecoverable minified runtime blocks further separation | High | High | `assets/index-02987539.js` is the only copy of core gameplay; reconstruction is byte-level, not readable source. Future extraction is behaviour-driven, not a rewrite. | Open (pre-existing) |
| R7 | Production deployment happens without approval | Med | High | No deployment performed; platform is local/staging. `index.html` (game) and the bundle are untouched. | Controlled |
| R8 | Release/integrity evidence is disturbed | Low | High | Only additive files + `index.php` router changed; `git diff --exit-code -- artifacts/runtime-reconstruction packages/sdk/dist` unchanged; `verify:reproducible` PASS. | Controlled |
| R9 | Deep-link semantics drift over time | Low | Med | Deep-link list recorded in the game registry (`platform/games.js`) and route spec. | Documented |
| R10 | Studio/SDK docs fall out of date as platform grows | Low | Low | `ZGE_19_DEVELOPER_WORKFLOW.md` + route spec capture the current contract. | Documented |

## Standing blockers (carried forward, not introduced by ZGE-19)

- **Original TypeScript sources** for the flagship gameplay are unrecoverable (minified bundle only).
- **Production release** of the engine-first entry requires explicit owner approval (safety constraint).
- **Hardware/GPU certification** requires the self-hosted `zge-desktop-gpu` runner and a consenting human for usability/WCAG and full campaign playthroughs.
