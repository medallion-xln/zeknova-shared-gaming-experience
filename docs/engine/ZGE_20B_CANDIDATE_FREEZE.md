# ZGE-20B · Candidate Freeze (Phase 0)

Freeze and integrity verification of candidate `zge-20a-rc-01c1bf3+zge19-working-tree`.

---

## 1. Freeze identity

| Field | Value |
|---|---|
| Candidate id | `zge-20a-rc-01c1bf3+zge19-working-tree` |
| Base commit | `01c1bf3edcadcec82c9cf283362ca3172f69eacd` (`01c1bf3`, ZGE-18A) |
| Provenance baseline | `f91da08de12474990e4379b4b6ed906acb8a836b` |
| Manifest | `docs/engine/ZGE_20A_MANIFEST.json` |
| Freeze date | 2026-11-04 |

## 2. Verification results (re-run against the live working tree)

| Check | Result |
|---|---|
| Candidate id + base commit match HEAD | ✅ |
| 13-file boundary (3 modified + 10 added) | ✅ confirmed |
| SHA-256 of every candidate file vs manifest | ✅ **0 drift** (all 13 match) |
| Authoritative runtime `assets/index-02987539.js` == provenance `shippingSha256` | ✅ (`25665bd856…d115`) |
| Authoritative runtime `assets/model-runtime-c96327ba.js` == provenance `model.sha256` | ✅ (`078bd4e54a…a43f8e`) |
| Protected paths unchanged (git): `src/runtime-reconstructed`, `artifacts/runtime-reconstruction`, `packages/sdk/dist`, `assets/index-*`, `assets/model-*`, `api` | ✅ (empty diff) |
| HEAD baseline blobs exist for the 3 modified files | ✅ |
| Exclusions: `stable-fast-3d` submodule + `sentinel-grid/*` MCP artifacts | ✅ excluded (16 untracked files) |

## 3. Change boundary (exact 13 files)

**Modified (3):**
- `index.php`
- `examples/construction-world/world.js`
- `packages/gameplay-construction/src/MultiplayerConstructionRuntime.js`

**Added (10):**
- `platform/index.html`, `platform/app.js`, `platform/games.js`, `platform/styles.css`
- `docs/engine/ZGE_19_ARCHITECTURE.md`, `ZGE_19_DEVELOPER_WORKFLOW.md`, `ZGE_19_IMPLEMENTATION_REPORT.md`, `ZGE_19_PLATFORM_ROUTES.md`, `ZGE_19_RISK_REGISTER.md`, `ZGE_19_VERIFICATION.md`

All hashes are in `ZGE_20A_MANIFEST.json`. The ZGE-20A/ZGE-20B certification docs are **not** part of the 13-file deployable candidate.

## 4. Reconstructability (honest statement)

- The **3 modified files** are reconstructable as `git show HEAD:<file>` + the recorded diff (captured in `ZGE_20A_RELEASE_INTEGRITY.md`).
- The **10 added files** are untracked; they exist only as working-tree bytes whose SHA-256 is pinned in the manifest. They are verifiable against the manifest but are **not yet durably recorded in git history**.
- Therefore: the candidate is reconstructable and verifiable **from the working tree + manifest**, but durable, immutable reconstruction requires the Phase-1 commit. **No drift was detected; no manifest regeneration was performed to conceal drift.**

## 5. Drift conclusion

**Zero drift.** Every candidate hash, the authoritative runtime, and every protected artifact is unchanged from the ZGE-20A certification. Candidate integrity: **PASS (frozen).**
