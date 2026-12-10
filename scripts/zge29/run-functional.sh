#!/bin/sh
# ZGE-29: construction (26 types via the menu), two-officer co-op, persistence. usage: run-functional.sh <label>
R=/Users/dwaynecampbell/Desktop/zeknova-shared-gaming-experience; L=$1
node $R/scripts/zge27-scc-probes/build.mjs $R captain $R/artifacts/zge29/phase5/$L > $R/artifacts/zge29/phase5/build-$L.log 2>&1; echo "build exit=$?"
mkdir -p $R/artifacts/zge29/phase7/coop-$L; node $R/scripts/zge26-coop-browser.mjs $R/artifacts/zge29/phase7/coop-$L > $R/artifacts/zge29/phase7/coop-$L.log 2>&1; echo "coop exit=$?"
mkdir -p $R/artifacts/zge29/phase7/persistence-$L; (cd $R && node scripts/zge29/persistence.mjs artifacts/zge29/phase7/persistence-$L) > $R/artifacts/zge29/phase7/persistence-$L.log 2>&1; echo "persistence exit=$?"
