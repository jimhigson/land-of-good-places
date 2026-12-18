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
