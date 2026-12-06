# ZGE-20A · Final Report

Engine-First Platform Release Candidate & Staging Readiness Certification.

---

## 1. Candidate identity

| Field | Value |
|---|---|
| Candidate id | `zge-20a-rc-01c1bf3+zge19-working-tree` |
| Commit SHA (base) | `01c1bf3edcadcec82c9cf283362ca3172f69eacd` |
| Candidate state | Uncommitted working-tree delta (no merge authorized) |
| Candidate files | 13 (3 modified + 10 added), SHA-256 in [`ZGE_20A_MANIFEST.json`](ZGE_20A_MANIFEST.json) |

## 2. Changed files & manifest hashes

See [`ZGE_20A_MANIFEST.json`](ZGE_20A_MANIFEST.json) and [`ZGE_20A_RELEASE_INTEGRITY.md`](ZGE_20A_RELEASE_INTEGRITY.md). The authoritative runtime (`assets/index-02987539.js`, `assets/model-runtime-c96327ba.js`) and all protected manifests/artifacts are **unchanged and hash-verified**.

## 3. Test results & coverage gaps

Full local regression is **green**: `npm test` mega-chain EXIT=0; engine **347/347**; SDK **70/70**; lineage/behaviours/reconstruction/graphics/ownership/disposal/sdk-integrity all PASS; `build:sdk`, `verify:sdk:release` (45 exports, install+typecheck), `verify:reproducible` PASS; browser routing/navigation PASS. Detail: [`ZGE_20A_REGRESSION.md`](ZGE_20A_REGRESSION.md).

**Gaps (honest):** hosted CI on the exact candidate (BLOCKED on commit/push), GPU/WebGPU certification (NOT RUN), human 12-mission playthrough (NOT RUN), WCAG/usability (NOT RUN). No mocked hardware result is substituted.

## 4. Routing compatibility results

All nine Phase-1 items PASS; two documentation/classification findings (analytics params → game; `php -S` vs Apache 404 divergence). Detail: [`ZGE_20A_ROUTING_CERTIFICATION.md`](ZGE_20A_ROUTING_CERTIFICATION.md).

## 5. Engine independence findings

Zero forbidden `src/game/*` imports outside `@zge/zeknova-compat`; rank policy injected at the content layer; SDK sample games are public-SDK-only; registry validates and rejects invalid entries. Machine-readable: [`ZGE_20A_DEPENDENCY_REPORT.json`](ZGE_20A_DEPENDENCY_REPORT.json).

## 6. Staging readiness verdict

**CONDITIONAL GO.** The candidate is technically sound and locally fully-certified, but staging activation is gated on: commit+push → hosted CI green on the exact candidate → owner approval of candidate id + destination → (GPU lane result or explicit acceptance of NOT RUN) → staging smoke pass. Staging package: [`ZGE_20A_STAGING_READINESS.md`](ZGE_20A_STAGING_READINESS.md).

## 7. Required owner approvals

1. Commit + push the candidate (merge authorization).
2. Approve candidate id + staging destination.
3. Accept or schedule the GPU/human QA gaps.
4. Explicit GO for staging activation (none issued).

## 8. Production readiness rating

**5 / 10** — a staging-ready, locally-certified candidate, not production-certified. Remaining for production: hosted CI on the committed candidate, GPU/WebGPU certification, human playthrough + accessibility, and (for full independence) the ZGE-06 extraction of the flagship off the minified bundle.

## 9. Recommended next milestone

1. **Immediate:** commit/push the candidate, run hosted CI on the exact SHA, obtain owner approval, and execute the staging smoke test → staging activation.
2. **Parallel technical track:** begin ZGE-06 extraction per [`ZGE_20A_ZGE06_PROPOSAL.md`](ZGE_20A_ZGE06_PROPOSAL.md), starting with physics authority behind a feature flag.

**No deployment, merge, or canonical-runtime modification was performed.**
