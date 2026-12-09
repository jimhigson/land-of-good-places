# HANDOFF — #891 player-side checks (feat/physics-891-herchecks)

Branch from origin/feat/physics-891 (a4347732), merged with 5c32515a (jump is not a step).
Scratch: `tsconfig.herchecks-scratch.json` (untracked, never commit — typechecks scripts/ so
missing exports show as TS2305/TS2307; filter out `node:` noise). Logs in the session scratchpad
`herchecks/`.

## Removed-name sweep (done)

grep of scripts/ for wedgeRescues, lastWedge, PUT_DOWN_WINDOW_CELLS, playerSim, SimPlayer,
physics/flag, and every export standing.ts lost (WEDGE_DEPTH, wedgeDepth, dropWedges,
liftOutOfSqueeze, crackFloor, nearestFit, STEP_LOOKAHEAD, STEP_SAMPLES, refusedDropTally,
refusesStepDown, stepLookahead, walkingOntoStep, teleportHeight, riseUnder, STEP_MARGIN):
only real hit was `scripts/measure-walk-reach.mts` (`check:walk-reach`, its own workflow).
Others are prose in comments (check-library.mts:3619, check-tap-dash.mts:114/637).
Scratch-tsc of all scripts/ finds no other missing relative export (check-rail-race,
measure-market-floor, probe-disembark are red on origin/main too, untouched).

## measure-walk-reach

Another agent rewrote it onto her real body (0eaa0c15, "RED on seed 5"); on the merge I took theirs over my
sampler walker. Not mine any more.

## Checkpoint (9 Dec)

- check:exits: park pocket control runs without her line (pets shoved her out through the wall; proved red with
  EXITS_PROVE=companions-in); sample() is now the space's own floor plate off the garden (the walk sampler no longer
  holds interiors: every teleportTo in the hotel used y=-220 and landed at the arrival), lifts stand her in the boarding
  band where her body fits. 44 problems left on the canonical seed: ~38 are router clauses (NavGrid has no lattice in
  interiors), 2 cushion-3 + 2 hotel-lift corridor are pets touching her (engine bug 2), 34 walks "inside something"
  and one 1.23 m frame (/hotel-bathroom link) are game-side.
- check:nav-frame: window clause proved red (NAV_FRAME_MUTATE=window: 1 window call 1.4 ms). Other 3 failures are routes:
  she stalls at (31.05, 44.37) by the reptile house on the way to the castle door.
- check:tap-dash: no tunnels; stalls at bushes / stall booths / fences the old lattice routes through (NavGrid port).
- Left: check:solids, flat-primitives, tsc.

## Final state (9 Dec)

- Typecheck: tsc -p . exit 0, typecheck:test exit 0. check:flat-primitives: no hit left in my four files; the 27
  others are crowd-lab3, physics/{hotel,rooms-leash,stalls,step-walk,lib/march}, NpcSystem.ts, SlideBody.ts.
- check:solids: clause 3 controls fixed (run-up), clause 7 measured along her own up, clause 13 crash fixed
  (NpcCharacter.body). Core without the census runs in 30 s (SOLIDS_SKIP_CENSUS=1), park without it in 3 min.
  The full censuses (core ~40 min, park ~60 min) were NOT run; only the library (116 s) and reptile house (3 min).
- Red-run evidence: EXITS_PROVE=companions-in (pocket control 1.53 m / 0.28 m); NAV_FRAME_MUTATE=window (1 window
  call 1.4 ms); SOLIDS_PROVE=no-bounds (255 of 256 past the edge, -8 m); clause 3 control read NOT before the run-up.
- Untracked scratch: tsconfig.herchecks-scratch.json (typechecks scripts/; never commit).
