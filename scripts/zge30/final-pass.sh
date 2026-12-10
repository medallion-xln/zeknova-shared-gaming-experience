#!/bin/bash
# ZGE-30 final verification pass on the current tree (sequential; one browser at a time).
cd "$(dirname "$0")/../.." || exit 1
OUT=artifacts/zge30/final
mkdir -p "$OUT/cert" "$OUT/worlds" "$OUT/snap"
for r in ensign lieutenant captain; do
  ZGE30_ORIGINALS=src/main.js node scripts/zge30/snapshot.mjs "$OUT/snap" $r default before > "$OUT/snap/run-before-$r.log" 2>&1
  node scripts/zge30/snapshot.mjs "$OUT/snap" $r default after > "$OUT/snap/run-after-$r.log" 2>&1
done
for r in ensign lieutenant captain; do node scripts/zge30/certify.mjs "$OUT/cert" $r default > "$OUT/cert/run-$r-default.log" 2>&1; done
node scripts/zge30/certify.mjs "$OUT/cert" ensign webgl > "$OUT/cert/run-ensign-webgl.log" 2>&1
for r in ensign lieutenant captain; do node scripts/zge30/worlds.mjs "$OUT/worlds" $r default > "$OUT/worlds/run-$r-default.log" 2>&1; done
node scripts/zge30/worlds.mjs "$OUT/worlds" lieutenant webgl > "$OUT/worlds/run-lieutenant-webgl.log" 2>&1
echo DONE > "$OUT/DONE"
