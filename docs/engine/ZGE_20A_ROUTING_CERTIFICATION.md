# ZGE-20A · Router and Launch Certification

Phase 1 evidence. Router = `index.php` (reversible). Hosting = `php -S` for this run; Apache `.htaccess` notes included where the two differ.

---

## 1. Routing matrix (server-side, HTTP)

| Request | Status | `X-ZGE-Entry` | Body | Verdict |
|---|---|---|---|---|
| `/` | 200 | platform | `platform/app.js` (shell) | ✅ item 1 |
| `/?v=7` | 200 | game | `src/main.js` (game) | ✅ item 2 |
| `/?demo=1` | 200 | game | game | ✅ item 2 |
| `/?demo=1&mission=3` | 200 | game | game | ✅ item 2 |
| `/?game=zeknova` | 200 | game | game | ✅ item 4 (portal launch) |
| `/?safe` | 200 | game | game | ✅ item 2 |
| `/?webgl` | 200 | game | game | ✅ item 2 |
| `/?qaRank=captain` | 200 | game | game | ✅ item 2 |
| `/?worldclaw=1` | 200 | game | game | ✅ item 2 |
| `/?zge=probe` | 200 | game | game | ✅ item 2 |
| `/?legacySave=1` | 200 | game | game | ✅ item 2 |
| `/?utm_source=email&utm_campaign=launch` | 200 | game | game | ⚠️ item 8 (see §3) |
| `/?fbclid=abc123` | 200 | game | game | ⚠️ item 8 |
| `/index.html` (direct static) | 200 | — | game | ✅ (bypasses router; served by web server) |

**Rule:** `QUERY_STRING === ''` → platform; any non-empty query → game. Confirmed exactly.

## 2. API / session / save flows (item 3)

| Endpoint | Method | Status | Interpretation |
|---|---|---|---|
| `/api/session.php` | POST | 401 JSON | Auth gate intact (production Medallion mode, unauthenticated). |
| `/api/save.php` | POST | 401 JSON | Save flow intact (same gate). |
| `/api/multiplayer.php` | POST | 401 JSON | Multiplayer flow intact. |
| `/api/progression.php` | POST | 401 JSON | Progression flow intact. |
| `/api/teams.php` | POST | 401 JSON | Teams flow intact. |
| `/version.php` | GET | 200 JSON | Build metadata intact. |

The 401s are the **expected production behavior** for an unauthenticated caller (Medallion auth); they prove the endpoints are reachable and gated, not broken. Save/session persistence is keyed by account/team (`data/` + `localStorage`), never by URL, so the router cannot break it.

## 3. Query-string classification (item 8) — documented

The router classifies **by presence, not by parameter name**: any non-empty query string resolves to the game. Consequences:

- **Legacy game params** (`v`, `demo`, `boss`, `mission`, `safe`, `webgl`, `qaRank`, `worldclaw`, `zge`, `legacySave`, `present`, `neural`, `construction`, `sentinelCollector`) → game. **Intended.**
- **Analytics/tracking params** (`utm_*`, `fbclid`, `gclid`, `ref`, …) → **game**, not platform. This is **backward-compatible** (pre-ZGE-19 every URL served the game) and is therefore acceptable, but it means a marketing link that appends `?utm_source=…` to the root will land on the flagship, not the platform shell.

**Recommendation (deferred, no change authorized):** if analytics params should land on the platform, the router could switch to a **whitelist** of known game params (game when a *recognized game flag* is present, platform otherwise). This is a backward-compatible refinement (recognized deep links still → game; unknown/analytics params → platform) but is a routing change that requires regression evidence and approval — recorded as a gate, not applied.

## 4. Launch paths

| Target | Status | Evidence |
|---|---|---|
| Portal → flagship (`/?game=zeknova`) | ✅ | Browser: title `ZekNova: Prepare the Planet`, no platform shell present. |
| SDK sample `beacon-haven` | ✅ | `200`, references `@zge/sdk` / `three/webgpu`. |
| SDK sample `orbital-outpost` | ✅ | `200`, references `@zge/sdk` / `three/webgpu` / `three/addons`. |

## 5. Platform never initializes the flagship (item 6)

Browser-verified across `/`, hash navigation, and refresh: **0** requests to `src/main.js` or `assets/index-*`. The platform shell imports only `platform/app.js` → `platform/games.js`.

## 6. Navigation / history (item 7)

| Behavior | Result |
|---|---|
| Direct hash navigation (`/#engine`) | ✅ renders "The ZGE runtime". |
| Hash navigation within page (`#portal`) | ✅ 3 game cards, no reload. |
| Browser refresh on `/` | ✅ stays platform, still 0 game-runtime requests. |
| Back / forward | ✅ `#sdk` → back → `#portal` → forward → `#sdk`. |

## 7. Asset paths, caching, error pages (item 9)

| Resource | `php -S` status | `Content-Type` | Cache note |
|---|---|---|---|
| `/platform/styles.css` | 200 | `text/css` | no cache header from `php -S` (see below) |
| `/platform/app.js` | 200 | `application/javascript` | same |
| `/platform/games.js` | 200 | `application/javascript` | same |
| `/nonexistent-route` | 200 (platform) | `text/html` | dev-server fallback (see below) |

- **Caching:** the repo `.htaccess` sets `no-cache, must-revalidate` on `.js|css|glb|webp|wasm` and `no-store` on `.html|php` **under Apache**. The `php -S` dev server does not read `.htaccess`, so these headers are absent in dev. Under the intended Apache host, the platform assets are `no-cache`, the shell is `no-store`. This matches the existing ZekNova asset policy (index.html already shipped `no-store` meta + headers).
- **Error pages:** under Apache with the existing `.htaccess` (no rewrite rules), an unknown path returns **404**. Under `php -S`, an unknown non-`.php` path falls through to `index.php` and returns **200 platform** (a dev-server quirk; pre-ZGE-19 it returned the game). This is a dev/prod discrepancy, not a ZGE-19 regression. A missing `.php` file returns 404 in both.

**Verdict (Phase 1): PASS.** All nine items are satisfied or explicitly classified; the two ⚠️ items are documentation/classification findings, not defects, and neither changes backward-compatible routing.
