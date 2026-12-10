# ZGE-20A · Staging Readiness Package (Phase 4)

Prepared for owner review. **No staging deployment is authorized by this document.**

---

## 1. Exact release manifest and candidate identifier

- Candidate id: `zge-20a-rc-01c1bf3+zge19-working-tree`
- Base commit: `01c1bf3` (ZGE-18A); provenance baseline `f91da08`.
- Manifest: [`ZGE_20A_MANIFEST.json`](ZGE_20A_MANIFEST.json) — 13 candidate files with SHA-256; authoritative runtime and protected-manifest hashes verified unchanged.
- Full integrity narrative: [`ZGE_20A_RELEASE_INTEGRITY.md`](ZGE_20A_RELEASE_INTEGRITY.md).

## 2. Deployment prerequisites

1. Owner approves **this exact candidate id** and a named destination (staging URL/path).
2. Package the 13 candidate files only; **exclude** `stable-fast-3d`, `sentinel-grid/.cursor|.lingcode|.playwright-mcp`, and all secrets (`.env*` is already git-ignored; confirm no `.env.production` ships).
3. Destination runs PHP with the existing `.htaccess` honored (Apache/`mod_headers`, `mod_authz_core`) so `.html|php` are `no-store` and `.js|css|glb|webp|wasm` are `no-cache`.
4. Preserve the existing `data/` directory (saves, profiles, rooms) and its permissions.
5. HTTPS served; hard-refresh after deploy.

## 3. Staging smoke-test procedure

1. `GET /` → HTTP 200, `X-ZGE-Entry: platform`, renders the platform shell, **0** requests to `src/main.js`/`assets/index-*`.
2. `GET /?v=7` and `GET /?demo=1` → HTTP 200, `X-ZGE-Entry: game`, renders the game entry.
3. `GET /?game=zeknova` → game entry (portal launch path).
4. `GET /examples/beacon-haven/` and `GET /examples/orbital-outpost/` → 200, SDK sample pages load.
5. `/api/session.php`, `/api/save.php`, `/api/multiplayer.php`, `/api/progression.php`, `/api/teams.php` → expected status for the staging auth mode (401 unauth in Medallion mode).
6. Authenticated user (staging Medallion) enlists, launches ZekNova, moves, autosaves, reloads, and confirms persistence.
7. `GET /nonexistent-path` → **404** (Apache). (Dev `php -S` returns 200 — a known dev/prod quirk.)
8. Confirm `X-ZGE-Entry` header present on `/` and `/?v=7`.

## 4. Rollback procedure + negative control

1. Rollback = restore the pre-ZGE-19 `index.php` and remove `platform/` + the ZGE-19/ZGE-20A docs, or `git checkout 01c1bf3 -- index.php` and delete the added files.
2. **Negative control (verified):** a clean worktree at `01c1bf3` served `/` as the **game** (`src/main.js`), not the platform — confirming the rollback target restores game-first behavior.
3. After rollback, re-run smoke steps 1–5 expecting `GET /` → game.

## 5. Risk register

See [`ZGE_19_RISK_REGISTER.md`](ZGE_19_RISK_REGISTER.md). ZGE-20A additions:

| # | Risk | L | I | Mitigation |
|---|---|---|---|---|
| R11 | Analytics/`utm`/`fbclid` params land on the game, not the platform | Med | Low | Documented; deferred whitelist refinement (requires approval). |
| R12 | Dev/prod error-page divergence (`php -S` 200 vs Apache 404) | Low | Low | Documented in routing cert; staging smoke step 7 verifies the intended 404. |
| R13 | Candidate is uncommitted → drift between review and deploy | Med | High | Manifest pins every file by SHA-256; commit + re-run CI before deploy is a required gate. |

## 6. Unresolved gate list

1. **Commit + push** of the candidate (merge authorization) — required before hosted CI and any staging packaging.
2. **Hosted CI on the exact candidate** — BLOCKED on gate 1.
3. **Owner approval** of the candidate id and destination — required before staging activation.
4. **GPU/WebGPU performance certification** on the self-hosted runner — NOT RUN.
5. **Human playthrough + WCAG** — NOT RUN.
6. **Analytics-param routing decision** (whitelist vs presence) — deferred, no change authorized.

## 7. Hosted CI results on the exact candidate

**NOT RUN / BLOCKED.** The last hosted run predates ZGE-19 (base `01c1bf3` only). The identical local surface passes (see `ZGE_20A_REGRESSION.md`), but a hosted run against the committed candidate is a required gate and cannot be satisfied until the candidate is committed and pushed.

## 8. Release-owner approval checklist

- [ ] Confirm candidate id `zge-20a-rc-01c1bf3+zge19-working-tree` (or the post-commit SHA) matches the reviewed manifest.
- [ ] Approve destination (staging URL/path).
- [ ] Confirm `.env*` secrets excluded and `data/` preserved.
- [ ] Confirm hosted CI green on the committed candidate.
- [ ] Confirm GPU lane result (or explicitly accept NOT RUN).
- [ ] Confirm staging smoke test (all 8 steps) passes.
- [ ] Record the rollback negative-control result.
- [ ] Explicit GO for staging activation.
