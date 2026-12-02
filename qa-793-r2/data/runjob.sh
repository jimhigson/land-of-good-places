#!/bin/bash
cd "$(dirname "$0")"
site=$1; scr=$2; part=$3
extra=""
if [ "$part" = ride ] && [ "$scr" != desktop ]; then export RIDES=/slide; fi
if [ "$part" = ride ] && [ "$scr" = desktop ]; then export RIDES=/slide,/rail-race; fi
DUMP=1 timeout 1500 nice -n 15 node run.mjs "$site" "$scr" "$part" > "results/run-$site-$scr-$part.log" 2>&1
echo "$site $scr $part exit $?" >> results/jobs-done.txt
