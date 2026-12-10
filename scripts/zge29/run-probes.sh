#!/bin/sh
# ZGE-29: run the existing ZGE-27 functional probes and capture stdout. usage: run-probes.sh <outDir>
R=/Users/dwaynecampbell/Desktop/zeknova-shared-gaming-experience; P=$R/scripts/zge27-scc-probes; O=$1; mkdir -p $O
run() { name=$1; shift; t0=$(date +%s); node "$@" > $O/$name.json 2> $O/$name.err; echo "$name exit=$? $(( $(date +%s)-t0 ))s" >> $O/index.txt; }
run combat $P/combat.mjs $R
run combat-peaceful $P/combat.mjs $R peaceful
for rank in ensign lieutenant captain; do run sprint-$rank $P/sprint.mjs $R zeknova-verdant-reclamation $rank; done
for rank in ensign lieutenant captain; do run matrix-$rank $P/matrix.mjs $R $rank; done
run death $P/death.mjs $R
run states $P/zge271-states.mjs $R
run trees $P/zge271-trees.mjs $R
run worlds-survey $P/zge271-worlds.mjs $R survey
run mp-reconnect $P/zge271-mpreconnect.mjs $R
echo DONE >> $O/index.txt
