# Handoff: CI shard rebalance (branch ci/shard-split)

Task: no `check:shard-N` over ~60% of its watchdog budget (~26m30s) at main's
measured speeds (run 49128913452, PR #900 = main's code). Don't retry, split.

## Measured on main's run (watchdog "took", budget ~26m30s)
- 18: 21m50s (83%) — solids-park 19m08s, collider-fit 1m28s, bridge-shell 1m15s
  - inside solids-park: census 8m07s, jet pack 1s, clause 2 3m58s, clause 9 2m44s,
    10 17s, 11 3s, 12 <1s, 8 48s, 13 3m03s
- 4: 17m51s (67%) — hotel 16m27s (probe 33 alone 14m46s: lobby 424s), reptile-house 54s, hall-solid 30s
- 2: 16m23s (62%) — pet-slide 7m34s, slide-rider 7m12s, speech-bubbles:wide 1m35s
- 3: 15m11s, 9: 15m14s (both ~57-58%); the rest under 55%
- 19 failed early on main (tap-dash, being fixed in #901); on #901 it took 11m41s
- Served (browser) steps vary far more than 1.2x between runners: shard 12 was
  14m09s on main's run, 25m11s on #901's, 20m25s on 49126170596.

## Plan
- check-solids `--part=line` (new): clauses 12, 8, 13 (need no census). `park` keeps
  the census, 2, 6, 9, 11, 14, jet pack, and 10.
- New shard 20: check:solids-line + collider-fit + bridge-shell + things moved off 2 and 4.

## Done (pushed)
- 10747e8a4 check-solids `--part=line` (12, 8, 13); `park` keeps census, 2, 6, 9, 10, 11, 14, jet pack.
- 63d16d353 package.json + checks.yml: 18 = solids-park alone; 20 = collider-fit,
  bridge-shell, solids-line, hall-solid, reptile-house, speech-bubbles:wide; 21 =
  served-tap-open-ground-1 (off 12), served-keeb-kerb (off 9). chain-coverage ok.
- Step sets compared by parsing (scratchpad bin/compare-steps.mjs): 0 dropped, 1 added
  (check:solids-line), none twice.
- ci.yml's `Checks` aggregator counts upstream JOBS (checks, parks) = 2, not shards:
  a new matrix leg needs no change there.
- Local: line part 101 s, exit 0, 26 ✓.

## Next
- Local park part after the split; compare its ✓ lines + line part's with the
  unsplit baseline (scratchpad baseline-park.out).
- PR, CI run, per-shard durations via measure:check-chain.
