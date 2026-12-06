# ZGE-20A · Release Integrity (Phase 0)

Candidate identity and evidence that the ZGE-19 working tree is a reviewable, untainted release candidate.

---

## 1. Candidate identifier

| Field | Value |
|---|---|
| Candidate id | `zge-20a-rc-01c1bf3+zge19-working-tree` |
| Base commit | `01c1bf3edcadcec82c9cf283362ca3172f69eacd` (`01c1bf3` — ZGE-18A) |
| Branch | `codex/zge18a-ci` |
| Provenance baseline | `f91da08de12474990e4379b4b6ed906acb8a836b` (1 commit before HEAD; `01c1bf3` is its direct descendant) |
| Merge state | **Uncommitted working-tree delta** (no merge authorized; this manifest pins content by SHA-256 instead) |

Machine-readable manifest: [`ZGE_20A_MANIFEST.json`](ZGE_20A_MANIFEST.json) (`zge.candidate-manifest.v1`).

## 2. Candidate file set (13 files)

**Modified (3):**

| File | SHA-256 |
|---|---|
| `index.php` | `fa8fb6dcad589c66d9ca3490ca68e5b0ed2b07adaec3449ad61bcdda7fbfb122` |
| `examples/construction-world/world.js` | `bd3a3c32be7da6d6bf9d4d2fff84f6241319fb21d08d3e676c32dc4e1643f63a` |
| `packages/gameplay-construction/src/MultiplayerConstructionRuntime.js` | `4abfd5a978f5942c0f924d2c846eb2af12bf05b5d7a8eb3af097cd8f2fe3e572` |

**Added (10):** `platform/index.html`, `platform/app.js`, `platform/games.js`, `platform/styles.css`, and the six `docs/engine/ZGE_19_*.md` files (hashes in the manifest).

## 3. Authoritative runtime — unchanged and pinned

| File | Working-tree SHA-256 | Pinned provenance | Match |
|---|---|---|---|
| `assets/index-02987539.js` | `25665bd8…d115` | `compatibility.shippingSha256` | ✅ |
| `assets/model-runtime-c96327ba.js` | `078bd4e5…a43f8e` | `model.sha256` (source-derived = shipping) | ✅ |

## 4. Protected manifests / release artifacts — unchanged

`git status` on `src/runtime-reconstructed/`, `artifacts/runtime-reconstruction/`, and `packages/sdk/dist/` is **clean** (no modifications). `verify:reproducible` PASS. `sdk-output-integrity` PASS. No protected manifest, release artifact, or canonical runtime file was touched by ZGE-19.

## 5. Unrelated / excluded from candidate

| Path | Reason |
|---|---|
| `stable-fast-3d` | Pre-existing git submodule with modified/untracked content; unrelated to ZGE-19. |
| `sentinel-grid/.cursor/`, `.lingcode/`, `.playwright-mcp/` | Pre-existing tooling/MCP artifacts (dated 2026-10-30); unrelated to ZGE-19. |

These are **not** part of the candidate and must be excluded from any packaging (`git add` of the candidate files only, or an explicit file list).

## 6. Integrity conclusion

No unauthorized change entered the candidate: the only working-tree deltas beyond ZGE-19 are pre-existing (submodule + MCP artifacts), and every protected manifest and the authoritative runtime match their pinned hashes. **Release integrity: PASS.**
