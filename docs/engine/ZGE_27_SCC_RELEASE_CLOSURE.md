# ZGE-27.1 — ZGE-27-SCC release closure

Closes the gaps left by `ZGE_27_SCC_SPRINT_CONSTRUCTION_COMBAT.md`. Evidence lives in `docs/engine/evidence/zge27-scc/` (`zge271-*` files) and reproducible probes in `scripts/zge27-scc-probes/zge271-*`. Nothing was committed, merged, pushed or deployed.

{{RESULTS}}

## Construction feature boundaries

**Upgrades are NOT_APPLICABLE for this release.** The runtime has no upgrade path: building records are always `level: 1`, and no UI, cost or rule raises them. ZGE-27-SCC keeps only the visual hook, which is the Habitat's level-2 module (`habitat_UPGRADE` in the GLB) shown when a record reports `level >= 2`.

Future upgrade gameplay is a separate feature. It needs its own design, implementation and acceptance tests, including:
* upgrade costs and rank gating;
* a server-authoritative level field in multiplayer sync;
* save migration;
* an upgrade UI;
* per-level visuals for all 26 types;
* tests for persistence and multiplayer parity.

Construction is instant in the runtime, so no "in progress" state is rendered. Rendering one would misrepresent server progress.

## Source control

* **Naming:** the earlier campaign-reliability milestone is now **ZGE-27-CR** and this one **ZGE-27-SCC**. See `docs/engine/ZGE_27_INDEX.md`. This milestone's files were renamed; the ZGE-27-CR files are untouched.
* **Working tree:** `docs/engine/zge27-scc-release/WORKING_TREE_CLASSIFICATION.md` covers all 2,635 paths, including untracked ones. 78 paths belong only to this milestone and 12 are shared. The rest is excluded from this milestone's commits:
  * earlier ZGE-19..26 work (1,087);
  * ZGE-27-CR (23);
  * local browser profiles and generated files (1,416);
  * local audit artifacts (19).
* **Why a prerequisite commit is needed:** the shared files (OfficerPresentation, OfficerScale, CharacterMotion, AuthorityGame, RemoteOfficerMotion, authority tests, experience.css, main.js, the shipping bundle, segment 05, the candidate artifact and provenance) also carry never-committed earlier work, and several import other never-committed modules. ZGE-27-SCC therefore cannot be committed alone on HEAD `01c1bf3`. The ZGE-19..26 / ZGE-27-CR work must first be committed with the reconstructed **pre-milestone (L0)** versions of those 12 files. Those versions are in `artifacts/zge27/scc-release/snapshots/L0/`; their hashes are in the manifest.
* **L0 is exact:** the reconstructed L0 bundle and candidate match the `beforeZge27` hashes in provenance, and OfficerPresentation's L0 derives from the hash-verified baseline backup.
* **Commit series:** `docs/engine/zge27-scc-release/patches/`, built by `scripts/zge27-scc-probes/build_commit_series.py`. There are six logical commits:
  1. A0, aim assist (the original fix);
  2. C1, sprint;
  3. C2, construction;
  4. C3, aiming / line of fire / weapon ranges / lineage;
  5. C4, tests;
  6. C5, docs / evidence / probes.
  
  The 33 binaries (26 GLBs, the `.blend`, 6 screenshots) are listed with SHA-256 in `STAGED_FILE_MANIFEST.json`.
* **Verification:**
  * The patches were replayed onto L0 and rebuilt every touched file byte for byte.
  * In a throwaway clone with a stand-in prerequisite base, `stage-commits.sh --commit` produced exactly six commits whose tree matches this working tree for all 94 manifest files.
  * The real repository's HEAD and index were never modified.
* **Staging:** `bash docs/engine/zge27-scc-release/stage-commits.sh` is a dry run. It refuses to stage until the prerequisite base exists, and it commits only with `--commit` and `ZGE27_SCC_AUTHORIZED=1`. It never uses `git add .`.
