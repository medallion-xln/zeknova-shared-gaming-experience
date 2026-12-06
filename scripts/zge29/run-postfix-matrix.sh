#!/bin/sh
# ZGE-29 Phase 10: post-fix browser matrix under the same conditions as the baseline.
R=/Users/dwaynecampbell/Desktop/zeknova-shared-gaming-experience; O=$R/artifacts/zge29/phase10; mkdir -p $O/browser $O/probes
log() { echo "$(date +%H:%M:%S) $*" >> $O/matrix-index.txt; }
for rank in ensign lieutenant captain; do node $R/scripts/zge29/boot-worlds.mjs $O/browser $rank default > $O/browser/boot-$rank.log 2>&1; log "boot-worlds $rank default exit=$?"; done
node $R/scripts/zge29/boot-worlds.mjs $O/browser captain webgl > $O/browser/boot-captain-webgl.log 2>&1; log "boot-worlds captain webgl exit=$?"
ZGE29_ORIGINALS=src/game/RenderModelRegistry.js,src/main.js node $R/scripts/zge29/boot-worlds.mjs $O/browser captain webgl > $O/browser/boot-captain-webgl-originals.log 2>&1; log "boot-worlds captain webgl ORIGINALS exit=$?"
node $R/scripts/zge29/guardians.mjs $O/guardians-webgpu.json default 1 12 > $O/guardians-webgpu.log 2>&1; log "guardians webgpu exit=$?"
node $R/scripts/zge29/guardians.mjs $O/guardians-webgl.json webgl 1 12 > $O/guardians-webgl.log 2>&1; log "guardians webgl exit=$?"
node $R/scripts/zge29/combat-hardened.mjs $R > $O/probes/combat-hardened.json 2>&1; log "combat-hardened exit=$?"
sh $R/scripts/zge29/run-probes.sh $O/probes; log "zge27 probe batch done"
(node $R/scripts/zge29/leak-probe.mjs $O/mixed-webgpu-final.json mixed 10 5 webgpu > $O/mixed-webgpu-final.log 2>&1; log "soak webgpu exit=$?") &
node $R/scripts/zge29/leak-probe.mjs $O/mixed-webgl-final.json mixed 10 5 webgl > $O/mixed-webgl-final.log 2>&1; log "soak webgl exit=$?"
wait; log "MATRIX DONE"
