# ZGE-20B · Hosted CI Certification (Phase 2)

Status: **BLOCKED — no authorized push has occurred.**

---

## 1. Conclusion

**BLOCKED.** Hosted CI certification requires an authorized commit + push of the exact candidate (Phase 1). Until the owner authorizes the push and records the resulting commit SHA, there is no hosted run against the candidate, and the release gate is retained.

## 2. Required evidence (to be recorded after an authorized push)

| Field | To record |
|---|---|
| Workflow | `.github/workflows/zge18a.yml` |
| Workflow URL | (after run) |
| Run ID | (after run) |
| Commit SHA | (immutable SHA from Phase 1 push) |
| Conclusion | success/failure |
| Annotations | warnings vs hard failures, listed separately |

## 3. Expected job coverage (same command surface already passed locally)

`integrity` job: `check` · `runtime:reconstruct:verify` · `runtime-graphics-context` · `renderer-ownership` · `test:runtime:lineage` · `test:runtime:behaviours` · `runtime-disposal-mutations` · `sdk-output-integrity` · `test:engine` (347/347 locally) · `test:sdk` (70/70 locally) · `build:sdk` · `verify:sdk:release` · `verify:reproducible`.

`browser-certification` job: requires `workflow_dispatch` + `gpu` input on the self-hosted `zge-desktop-gpu` runner. This is the GPU lane, tracked separately in `ZGE_20B_OPEN_GATES.md`.

## 4. Historical note

The ZGE-18A hosted run executed on base commit `01c1bf3` **without** the ZGE-19 delta. It is **historical evidence only** and does not certify ZGE-19/ZGE-20B. A new run on the exact candidate SHA is mandatory.

## 5. Confirming the tested tree is the candidate

After the push, the run must reference the exact commit SHA from Phase 1, and that SHA must contain exactly the 13-file allowlist (verified by `git show --stat <SHA>`). If the tested tree differs, the run is void for this gate.
