# ZGE-20B · Staging Compatibility Certification (Phase 3)

Status: **NOT RUN — no staging deployment is authorized.** This is a pre-authored validation procedure to execute only after explicit deployment approval.

---

## 1. The 10 requirements → pre-authored checks

| # | Requirement | Check (to execute on staging) |
|---|---|---|
| 1 | Default route displays ZGE platform | `GET /` → 200, `X-ZGE-Entry: platform`, platform shell renders. |
| 2 | Portal entries render and launch | Portal lists flagship + 2 samples; each launch URL returns 200 and the correct page. |
| 3 | Flagship retains existing behavior | Launch ZekNova, move, verify HUD/combat; authoritative runtime unchanged (hash-pinned). |
| 4 | Legacy deep links compatible | `/?v=7`, `/?demo=1`, `/?demo=1&boss=1`, `/?safe`, `/?qaRank=captain`, `/?worldclaw=1` → game entry. |
| 5 | Auth/persistence/session intact | Authenticated enlist → save → reload → restore; `api/*` endpoints return expected status. |
| 6 | Apache routing + error responses | `.htaccess` honored; `no-store`/`no-cache` headers present. |
| 7 | Unknown routes → appropriate response | `GET /nonexistent` → **404** under Apache. |
| 8 | Platform does not initialize game runtime | 0 requests to `src/main.js`/`assets/index-*` on `/` (browser network capture). |
| 9 | Reload/back-forward/direct navigation | Platform hash routes + refresh + history work; no stray game boot. |
| 10 | Rollback restores game-first entry | `git checkout 01c1bf3 -- index.php` + remove added files → `/` serves the game. |

## 2. Analytics-query routing — recorded decision

**Known compatibility issue (carried forward, unchanged):** the router classifies by query-string presence, so `/?utm_source=…`, `/?fbclid=…`, `/?gclid=…` route to the **game**, not the platform. This is backward-compatible (pre-ZGE-19 every URL served the game).

**Decision:** retain current behavior. A whitelist refinement (recognized game flags → game, else platform) is deferred and requires separate approval; it must not silently break existing deep links. No routing change is made in ZGE-20B.

## 3. Execution gate

- [ ] Owner records explicit staging-deployment approval for the exact candidate id and destination.
- [ ] Execute §1 checks; record PASS/FAIL per row.
- [ ] Record the rollback negative-control result (verified locally in ZGE-20A: base `index.php` serves the game for `/`).

**No staging deployment has occurred.**
