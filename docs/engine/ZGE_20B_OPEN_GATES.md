# ZGE-20B · Outstanding Certification Matrix (Phase 4)

Each item is reported independently. A hosted CI run does not satisfy hardware or human certification.

| # | Item | Status | Evidence / reason |
|---|---|---|---|
| 1 | GPU/WebGPU hardware certification | **NOT RUN** | Requires the self-hosted `zge-desktop-gpu` runner (`scripts/zge18a-browser.mjs`). No hardware result is asserted; nothing is mocked. |
| 2 | Human 12-mission flagship playthrough | **NOT RUN** | Requires a consenting human tester + authenticated staging session. |
| 3 | Studio accessibility / WCAG audit | **NOT RUN** | Requires screen-reader/assistive-tech testing by a human; no automated substitute. |
| 4 | Browser and device coverage | **NOT RUN** (Chrome-only smoke) | Playwright (desktop Chrome) verified routing/navigation; Safari, Firefox, and mobile device matrix were not exercised. |
| 5 | Performance and memory lifecycle | **NOT RUN** (fixtures only) | Node fixture/performance tests pass (`test:zek18*`, `test:zek19`); real browser GPU frame-time p95 and long-run memory residency require the GPU runner. |
| 6 | Full runtime parity | **NOT RUN** (preservation only) | The authoritative runtime is unchanged and hash-pinned, and lineage/behaviour tests PASS. Behavioral parity of an *extracted* engine vs the bundle is the ZGE-06 target — out of scope here. |
| 7 | Rollback and recovery | **PASS** | Negative control verified in a clean worktree: base `index.php` serves the game for `/`. Rollback is one `git checkout`. |

## Summary

| Status | Count |
|---|---|
| PASS | 1 (rollback/recovery) |
| FAIL | 0 |
| BLOCKED | 0 (none are blocked by an internal dependency; see note) |
| NOT RUN | 6 |

Note: hosted-CI and staging-activation are covered separately in `ZGE_20B_HOSTED_CI.md` and `ZGE_20B_STAGING_CERTIFICATION.md` and are **BLOCKED** on owner authorization (push / deployment), not "NOT RUN" in the passive sense.
