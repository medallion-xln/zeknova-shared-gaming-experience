# ZGE-20B · Commit and Push Authorization Gate (Phase 1)

Status: **PREPARED — NOT EXECUTED.** No commit or push is performed until explicit owner authorization is recorded.

---

## 1. Proposed branch name

`codex/zge19-platform-rc1` (new branch off current HEAD `01c1bf3`). Alternative accepted: any owner-approved branch name.

## 2. Exact file allowlist (13 files)

**Modified (3):**
```
index.php
examples/construction-world/world.js
packages/gameplay-construction/src/MultiplayerConstructionRuntime.js
```

**Added (10):**
```
platform/index.html
platform/app.js
platform/games.js
platform/styles.css
docs/engine/ZGE_19_ARCHITECTURE.md
docs/engine/ZGE_19_DEVELOPER_WORKFLOW.md
docs/engine/ZGE_19_IMPLEMENTATION_REPORT.md
docs/engine/ZGE_19_PLATFORM_ROUTES.md
docs/engine/ZGE_19_RISK_REGISTER.md
docs/engine/ZGE_19_VERIFICATION.md
```

**Explicitly NOT staged:** `stable-fast-3d` (submodule), `sentinel-grid/.cursor|.lingcode|.playwright-mcp`, and the ZGE-20A/20B certification docs (kept as a separate record, not part of the deployable candidate).

## 3. Proposed commit message

```
ZGE-19: engine-first platform shell and Game Portal (staging candidate)

Default entry becomes the ZGE platform; the flagship ZekNova remains
reachable via the Game Portal (?game=zeknova) and every legacy query
deep link. Adds a data-driven game registry (zge.game-registry.v1) and
inverts the remaining engine->game dependency (rank resolver injected
at the content layer).

Candidate: zge-20a-rc-01c1bf3+zge19-working-tree
Base: 01c1bf3 (ZGE-18A)
No production deployment, merge, or canonical-runtime change.
```

## 4. Diff and integrity summary (pre-commit)

- `git diff --stat`: 3 files changed (+35/−8); 10 files added.
- Candidate SHA-256 manifest: `docs/engine/ZGE_20A_MANIFEST.json` (0 drift).
- Authoritative runtime + protected artifacts: unchanged (verified Phase 0).

## 5. Protected-file verification (to run at staging time)

```bash
git add <13 allowlisted paths>
git diff --cached --name-only        # MUST equal the 13-file allowlist exactly
git status --porcelain               # confirm no protected path appears staged
git diff --cached -- assets/index-02987539.js assets/model-runtime-c96327ba.js \
  src/runtime-reconstructed artifacts/runtime-reconstruction packages/sdk/dist  # MUST be empty
```

If the staged list differs from the allowlist, abort and re-verify — do not proceed.

## 6. Expected hosted CI workflow

- Workflow: `.github/workflows/zge18a.yml`, triggered by `push` to the branch.
- `integrity` job (runs automatically): `check`, `runtime:reconstruct:verify`, `runtime-graphics-context`, `renderer-ownership`, `test:runtime:lineage`, `test:runtime:behaviours`, `runtime-disposal-mutations`, `sdk-output-integrity`, `test:engine`, `test:sdk`, `build:sdk`, `verify:sdk:release`, `verify:reproducible`.
- `browser-certification` job: `workflow_dispatch` only, requires the self-hosted `zge-desktop-gpu` runner + `gpu` input.

## 7. Execution steps (ONLY after authorization)

```bash
git checkout -b codex/zge19-platform-rc1 01c1bf3
git add <13 files>
# run protected-file verification (§5)
git commit -m "<message §3>"
git push -u origin codex/zge19-platform-rc1
git rev-parse HEAD   # record immutable SHA
```

## 8. Authorization gate

- [ ] Owner records explicit authorization to create `codex/zge19-platform-rc1` and push to `origin`.
- [ ] Owner confirms the 13-file allowlist and commit message.

**No commit or push has occurred.**
