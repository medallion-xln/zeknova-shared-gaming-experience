# ZGE-29 rollback

Nothing was committed, pushed, merged or deployed. HEAD is still `01c1bf3` on `codex/zge18a-ci`, and the index was not touched.

## What ZGE-29 changed

Nine existing files were modified. Before editing, each one was copied byte for byte into `artifacts/zge29/phase0/originals/`, and each copy matches the Phase 0 baseline hash (see `fixed-file-manifest.json`).

| File | Defect |
| --- | --- |
| `src/game/RenderModelRegistry.js` | D004 |
| `src/main.js` | D005, D006 (installers) |
| `packages/gameplay-construction/test/legacy-effects.test.mjs` | D001 |
| `tests/runtime-disposal-mutations.test.mjs` | D003 |
| `assets/model-lod-manifest.js` | D007 |
| `src/runtime-reconstructed/compat/segments/08-picasso-certification-and-entry.js` | D008 (source) |
| `assets/index-02987539.js` | D008 (shipping bundle, identical edit) |
| `artifacts/runtime-reconstruction/index-reconstructed.js` | D008 (rebuilt candidate) |
| `src/runtime-reconstructed/provenance.json` | D008 (new hashes, previous pair kept as `beforeZge29`) |

The other changes only add files: `src/game/WebGLParallelCompile.js`, `src/game/RendererBindGroupRelease.js`, `tests/zge29-*.test.mjs`, `scripts/zge29/`, `docs/engine/evidence/zge29/`, `docs/engine/ZGE_29_END_TO_END_BASELINE.md` and `artifacts/zge29/`.

The model runtime and `index.html` are byte-identical to the baseline. The compatibility bundle, its reconstruction candidate and provenance changed only for D008; `tests/runtime-reconstruction.test.mjs` verifies that the three stay consistent.

## Restore the pre-ZGE-29 working tree

```sh
R=/Users/dwaynecampbell/Desktop/zeknova-shared-gaming-experience
O=$R/artifacts/zge29/phase0/originals
for f in src/game/RenderModelRegistry.js src/main.js \
         packages/gameplay-construction/test/legacy-effects.test.mjs \
         tests/runtime-disposal-mutations.test.mjs assets/model-lod-manifest.js \
         src/runtime-reconstructed/compat/segments/08-picasso-certification-and-entry.js \
         assets/index-02987539.js artifacts/runtime-reconstruction/index-reconstructed.js \
         src/runtime-reconstructed/provenance.json; do
  cp -p "$O/$f" "$R/$f"
done
rm -f "$R/src/game/WebGLParallelCompile.js" "$R/src/game/RendererBindGroupRelease.js" \
      "$R/tests/zge29-registry-reconcile.test.mjs" "$R/tests/zge29-webgl-parallel-compile.test.mjs" \
      "$R/tests/zge29-bindgroup-release.test.mjs" "$R/tests/zge29-lod-manifest.test.mjs" \
      "$R/tests/zge29-juggernaut-spawn-clearance.test.mjs"
```

The QA scripts and evidence directories are inert. Delete them only if you also want to discard the evidence.

To check the restore, compare the nine files with `artifacts/zge29/phase0/tree-sha256.txt`, for example `shasum -a 256 src/main.js`, then run `node tests/runtime-reconstruction.test.mjs`.

## Partial rollback without editing files

- `?shaderCompile=sync` turns off D005, so WebGL compiles shaders synchronously again.
- The live game has no URL switch for D004 or D006. The A/B probes serve the original files through request routing instead: set `ZGE29_ORIGINALS=src/game/RenderModelRegistry.js,src/main.js` for `scripts/zge29/leak-probe.mjs` or `boot-worlds.mjs`.
