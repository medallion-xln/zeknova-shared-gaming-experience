# ZGE-34 source and build reproduction

**Checkout under review** `codex/zge18a-ci` on `01c1bf3edcadcec82c9cf283362ca3172f69eacd`, plus working-tree changes. The inventory records the working file SHA-256, HEAD and index blobs or modes, and candidate membership. This identifies the local copy independently of the branch name. Private save files and local browser profiles are counted separately and omitted from the evidence. Sentinel Grid and the unrelated art tooling checkout are separate projects.

[Initial inventory](evidence/zge34/source-inventory.json) · [Independent input manifest](evidence/zge34/final-source-inventory.json) · [Current review inputs](evidence/zge34/current-source-inventory.json) · [Independent build binding](evidence/zge34/independent-build-binding.json) · [Independent build log](evidence/zge34/independent-build.log)

## Independent build receipt

Node 22.22.2 and PHP 8.5.9 were used on macOS arm64. The fresh directory starts with the manifest's reviewed input files and excludes the dependency tree and generated reconstruction outputs. The package lock installs fixed dependencies. The reconstruction builder then concatenates the configured compatibility segments and copies the authored model entrypoint. The final clean build passed source lineage, 70 SDK tests, construction compatibility checks, and the 479-assertion campaign lifecycle suite. The archive regression passed against this copy's PHP endpoint. The first SDK run identified a missing movement baseline JSON in the snapshot recipe. The recipe now includes it and the clean retest passed.

| Runtime file | SHA-256 | Verification |
|---|---|---|
| Served compatibility bundle | `a872d57c03530fbbe383b2b69a87d229ad4ec1495458d507a33bbf0d77d8ee42` | Current shipping reference |
| Independently rebuilt compatibility candidate | `3d255bf156e398a9baf4e4a76269f402c12ff79652268f4796641632051713d7` | Configuration and source lineages match. The reviewed candidate has the documented RB-1 wrapper correction. |
| Served and independently rebuilt model bundle | `65336070de62ebc5aa18981e486240fe9059bff9d24cd0602879439992461e2d` | Model outputs are byte-identical |

Chromium loaded the reconstructed bundle on the game's normal module path through a test-only route substitution and entered training and the construction HUD. WebKit separately loaded the shipping bundle. Browser receipts hash requested assets and indicate which bodies were observed directly and which used a separate same-origin GET. The browser lanes blocked the external font request. Core launch completed with fallback fonts. [Reconstructed Chromium smoke](evidence/zge34/isolated-reconstructed.json) · [Shipping WebKit smoke](evidence/zge34/isolated-webkit-webgl.json)

The historical Sentinel binding still matches 25 of 43 paths. Its missing equality blocks the authentic source-bound decision window. The runtime lineage authority scope and the candidate browser tests establish scoped local reproduction. Full clean-commit release identity, broad parity of the candidate-only wrapper change, and current hosted delivery remain release gates. [Historical Sentinel comparison](evidence/zge34/sentinel-historical-binding.json)

## Repeat from the reviewed checkout

```sh
zge34_review_root=$(mktemp -d /tmp/zeknova-zge34-review.XXXXXXXX)
python3 scripts/zge34-snapshot.py \
  --inventory "$zge34_review_root/input.json" \
  --snapshot "$zge34_review_root/candidate"
cd "$zge34_review_root/candidate"
npm ci --ignore-scripts --no-audit --no-fund --prefer-offline
npm run runtime:reconstruct:build
npm run runtime:reconstruct:test
npm run test:sdk
npm run test:construction-parity
npm run test:campaign-certification
node scripts/zge34-team-reset.mjs "$zge34_review_root/team-reset.json"
ZGE34_BROWSER_SMOKE_ONLY=1 node scripts/zge34-browser.mjs \
  chromium-reconstructed "$zge34_review_root/reconstructed-chromium.json"
```

The untracked or changed runtime assets used by the review are listed individually in the input manifest. A packaging reviewer should resolve those paths against the receiving source tree before selecting a canonical commit. Optional ignored WASM is outside the default browser launch. Node dependency folders, production environment files, personal data, and the separate Sentinel checkout are excluded from the build inputs. A local snapshot stays private, including any tracked collector configuration. Audit its deployment exclusion and provisioning before preparing a public package.

## Proposed source-control and rollback manifest

| Scope | Review action | Rollback anchor |
|---|---|---|
| `api/reset.php` | Select only the scoped archive fix. Preserve the pre-existing reset changes. | The exact reversible diff was constructed against the original working file and verified with `git apply --reverse --check`. Compare the preimage and postimage digests before any rollback. |
| `tests/campaign-lifecycle-certification.test.mjs` | Review the five additional assertions reproducing the old cursor and proving the next of eight encounters remains eligible. | Remove only the ZGE-34 fixture and its additional import. The campaign director was kept at its observed working-tree source. |
| `scripts/zge34-*` | Stage individually as local verification tools if approved. | Each file is an additive tool. Keep the earlier ZGE-33 and Sentinel paths outside this group. |
| `docs/engine/ZGE_34_*.md` and `docs/engine/evidence/zge34/` | Review evidence separately from runtime code, including references to failed attempts. | Additive documentation. The original test evidence and the ZGE-32 assisted campaign remain available. |
| Earlier working-tree gameplay, packages, and assets | Review grouped by current owner and dependency. The input manifest records each current hash and prior Git blob where available. | Preserve the captured working bytes. Restoring a file from HEAD would discard earlier local work and needs its own reviewed patch. |

[Archive-only diff](evidence/zge34/team-archive-fix.patch) · [Exact archive-fix digests](evidence/zge34/team-archive-fix-digests.json) · [Softlock test-only diff](evidence/zge34/campaign-softlock-regression.patch) · [Exact softlock test digests](evidence/zge34/campaign-softlock-regression-digests.json)
