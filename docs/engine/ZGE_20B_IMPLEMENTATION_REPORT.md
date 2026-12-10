# ZGE-20B · Implementation Report

Exact-Candidate Hosted CI & Staging Release Gate.

---

## 1. What this milestone did (and did not do)

**Did:** froze and re-verified the exact candidate (zero drift), authored a bounded commit-and-push plan, pre-authored the staging validation procedure, produced the outstanding certification matrix, and scoped the isolated ZGE-06 extraction track.

**Did not:** commit, push, merge, deploy to staging, deploy to production, or modify the canonical runtime. **No unauthorized release action occurred.**

## 2. Phase 5 — Isolated ZGE-06 extraction track (scope only)

**Priority:** physics authority + determinism analysis (highest-reuse, lowest-risk seed per the ZGE-00 audit — `src/game/physics/*`).

**Scope guardrails (mandatory):**
- No changes to the frozen `zge-20a-rc-01c1bf3+zge19-working-tree` candidate.
- Work in a **separate branch or worktree** (e.g., `zge06/physics-authority`), never on the candidate branch.
- No speculative reconstruction presented as verified source; only `src/game/physics/*` (readable, dependency-free) and observed bundle behavior may seed the work.
- Preserve gameplay parity: QA-state replays and fixture replays must match.
- Require determinism tests (fixed 60 Hz, replay equality over recorded input logs) and compatibility contract tests before any flag default flips to `engine`.
- Explicit authorization is required **before implementation**; this milestone only prepares the scope.

Full extraction map: `docs/engine/ZGE_20A_ZGE06_PROPOSAL.md`.

## 3. Five separate release decisions

| # | Decision | Verdict | Basis |
|---|---|---|---|
| 1 | Candidate integrity | **GO** | Frozen; 13-file boundary confirmed; 0 hash drift; authoritative runtime + protected artifacts hash-verified unchanged; unrelated files excluded. |
| 2 | Hosted CI certification | **BLOCKED** | No authorized push; a hosted run on the exact SHA cannot occur yet. ZGE-18A run is historical only. |
| 3 | Staging activation | **BLOCKED** | Requires hosted-CI success (§2) **and** explicit deployment approval; neither exists. |
| 4 | Production readiness | **NO-GO** | GPU/WebGPU, human playthrough, WCAG, and device matrix are NOT RUN; no hosted CI; no staging; flagship still on the minified bundle. |
| 5 | ZGE-06 extraction authorization | **NO-GO (for implementation)** | Scope prepared, but the mission requires separate explicit authorization before any extraction work begins. |

## 4. Readiness rating

**5 / 10** — staging-ready candidate in the local sense, formally frozen with a ready commit plan; production is not certified.

## 5. Outstanding blockers

1. Owner push authorization (Phase 1 commit plan).
2. Owner staging-deployment approval.
3. GPU/WebGPU hardware certification (self-hosted runner).
4. Human 12-mission playthrough.
5. Studio WCAG/accessibility audit.
6. Browser/device coverage matrix.
7. (For production) ZGE-06 flagship extraction.

## 6. Next recommended action

Owner records the push authorization → execute `ZGE_20B_COMMIT_PLAN.md` (branch `codex/zge19-platform-rc1`, 13-file allowlist, bounded commit) → record the immutable SHA → hosted CI → then staging approval.

---

## Deliverables

- `ZGE_20B_CANDIDATE_FREEZE.md` — Phase 0 freeze & integrity.
- `ZGE_20B_COMMIT_PLAN.md` — Phase 1 commit/push gate (unexecuted).
- `ZGE_20B_HOSTED_CI.md` — Phase 2 hosted CI (BLOCKED).
- `ZGE_20B_STAGING_CERTIFICATION.md` — Phase 3 staging validation (NOT RUN).
- `ZGE_20B_OPEN_GATES.md` — Phase 4 certification matrix.
- `ZGE_20B_IMPLEMENTATION_REPORT.md` — this report (Phase 5 + final decisions).
