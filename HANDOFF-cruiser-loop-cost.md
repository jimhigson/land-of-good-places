# Handoff: Sky Cruiser loop search cost (fix/cruiser-loop-cost, off feat/combined-layout 6bec95875)

Ask (coordinator, 18 Dec): the cruiser's loop search ate most of each park solve's 24M-step budget on
the combined layout. Profile the cruiser stage alone on seeds 0-3, make expensive decisions early,
keep loops legal, report steps per attempt before -> after. One process at a time under
`lockf <scratchpad>/park-solve-rr.lock nice -n 10`; no browsers, no dev servers.

## Instrument
`scratch/cruiser-cost.mts <seed> <layouts> <parkRestart>` (and `cruiser-cost2.mts`: + per-attempt
pieces by outcome, + station plot distance). Steps the real plan search until the layout is placed,
leaves it suspended (a driver present stops `planPart` forcing a whole-park solve), then for each of
the first N legal layouts runs `cruiserStartSearch` + the tiers exactly as `cruiserRouteSearch`
does, counting pieces (yields) per tier. Runner: scratchpad `clc-profile.sh` / `clc-profile2.sh`.
Env prototypes: CLC_DEDUPE=1, CLC_ORDER=castle.

## Findings (before = combined head)
- 16 layouts (seeds 0-3 x 4): 20.35M pieces, 11 loops. Worst: seed 3 layout 0, 14.0M (first tier
  exhausted 1480 poses, 294 closed loops ALL missed the castle; escalated found one at pose 1161).
- Cost = poses tried x ~5-10k pieces. Dead-ended attempts run to STEPS_PER_START (~10.8k) and are
  most of it; closed loops almost all miss the castle (1-2% hit). The 25 m station-level rule
  rejected none. 5 of 16 layouts dead-end at every pose (~3k pieces, cheap).
- Every start pose is an exact duplicate: the station is symmetric across the track, so mirrored
  and unmirrored at one yaw stop at the same pose (1636 -> 818 etc.).
- TRIED AND REVERTED: satisfies at closure (keep growing after a castle-missing close): worse
  (seed 3 L0 14.0M -> 20.3M and no loop). Commits 7f2b02901 + revert 2921e89dd.
- Single layouts are very noisy (the random stream moves with any change). Judge on pooled totals.
- TRIED AND DROPPED: castle-first pose order (`awayFromTheCastle` key offset). The harness version
  measured 15.4M -> 8.4M, but with the real code's random stream it did not hold (seed 3 L0 7.9M
  and no loop; seed 1 L0 6.7M).
- Distance from the castle does NOT predict cost (24 layouts, clc-dist2.log): 36.5 m cost 3.6M,
  38.9 m 78k, 46.2 m 16k, 45.1 m 10.1M. So narrowing the plot's `near: building` band is not a fix.
- Per-attempt pieces (24 layouts): satisfied attempts 10..1329 pieces except two at ~5.6k; missed
  p90 ~5-7k; dead-ended p50 ~8.7-10.7k = they run the whole STEPS_PER_START. Dead-ends are the bill.

## Fix (abc73ccb2, pushed)
1. Dedupe start poses in `stationSpots` (exact duplicates; keeps whichever hand passes the filters).
2. `budgets.stepsPerStart` (new optional field on RouteBriefBase, default STEPS_PER_START 1200);
   cruiser sets CRUISER_STEPS_PER_START = 300. Abandon a grinding pose early; no check changed.

Cruiser alone, seeds 0-3 x 6 layouts (same harness; before = detached worktree at 6bec95875):
| cap | pieces | loops | per loop | per attempt |
| 1200 + duplicates (before) | 60.6M | 14 | 4.3M | 2.9k |
| 600 | 20.8M | 12 | 1.7M | 1.7k |
| 300 (chosen) | 12.8M | 12 | 1.07M | 0.9k |
| 150 | 6.1M | 11 | 0.56M | 0.4k |
300 chosen over 150: keeps more loops on the hard seed (3: 3 of 6 vs 2), worst layout 3.1M is far
inside 24M. At 300 every satisfied attempt finished under 945 pieces; a dead-end costs ~2.6k.
Logs (scratchpad): clc-base6.log, clc-after6-{300,600,150}.log. Runner `clc-run.sh <wt> <out> <N>`.
tsc + typecheck:test pass. test:procgen NOT run: a generator change invalidates the cached accept
verdict, so it would re-solve parks (forbidden by the load rules); the combined re-solve covers it.
