# HANDOFF — station platform walks where it is drawn (#805)

Branch `fix/station-leaned-platform`, worktree `.claude/worktrees/station-platform`.
Engineer, reporting to the Overseer ("main"). Dev-server port **5881** (--strictPort).
Scratch: `scratchpad/station-platform/` (session scratchpad), never the root.

## The defect (measured, issue #805)

`Station.asPlatform` answered one flat `surfaceY` (ground at the stand point +
0.34) while the deck, the bench and its collider lean with the planet. On
main's 16 parks the seat stands 0.11–0.81 m over the walk surface (designed
0.47) and the walk surface is 0.10–0.75 m off the drawn deck at a platform end.
Probe: `scratchpad/station-platform/probe.mts` (run with
`LGP_SEED=n node --no-warnings --import ./scripts/ts-extension-resolver-register.mjs <probe>`).

## Plan / decisions

- Fix: `Station.surfaceYAt(x, z)` = the drawn deck's top plane in the station's
  own frame (closed form, the bridges' `tangentY`); `covers` = the drawn top
  face's footprint (project the column's deck point into the frame). The bench
  collider is already radius-topped (`solidInFrame`), so it leans with the deck.
- Readers to move onto it: `ParkTrain.nearLine` (`onPlatform`), `ParkTrain.alight`
  (`endRide` y), `Station.interactZone` y, `check-solids.mts` platform filters.
- Mesh tags via `userData.stationPart` (not names: names would change
  `coplanar-baseline.mts` keys).
- Invariant in `test/procgen/invariants.ts`: walk surface vs drawn deck over a
  grid, not past its edges, and seat (drawn + collider) over the walk surface
  vs the drawn seat-over-deck height.

## Status

- [x] Issue #805 filed, number sent to main.
- [x] Invariant, proven red on main + tags (commit 73f4061f): **16 of 16 seeds red**.
  seed 13: Bluebell Halt seat -0.07 m over the walk surface at (-76.2, 20.0), deck
  walk surface 0.65 m over the boards at (-76.7, 18.8); Sunny Side seat 0.70, deck
  0.42 m under the boards. seed 4: Bluebell seat -0.17 at (67.1, 11.8), solid -0.12.
  Worst deck gap per seed 0.45–0.65 m. Log: scratchpad/station-platform/red-all.log
- [x] Fix (commit 78e4ce99): Station.surfaceYAt + drawn covers; ParkTrain.nearLine;
  check-solids bench clause uses station.surfaceYAt.
- [x] check:solids red on a steep station before, green after — seed 4 (checked-in,
  main) is red before: "station bench at (66.1, 11.5), 270° at 0.05 m: 0.28 m into it"
  (scratchpad/station-platform/solids-4-before.log). After: "check:solids OK", exit 0.
- [x] Invariant green on all 16 after the fix (worst deck 0.011 m — the stripe's 1 cm —
  seat 0.000 drawn / 0.009 solid). Seed 15 needed places under the standing train
  excluded (commit b60b13e7): a carriage swings 0.15 m in over Sunny Side's stripe on
  the curve; she stands on the carriage there. Pre-existing train/platform clearance,
  not this fix's.
- [x] Screenshots on qa-screenshots/station-platform/ (93eb9832): feet 0.000 m off the
  boards after at all three spots. Dev server killed.
- Before screenshots (main code, dev server 5881): scratchpad/station-platform/shots/*-before.png,
  she floats +0.57 m (seed 4 Sunny open end), +0.46 (seed 4 Bluebell by bench), +0.62 (seed 13 Bluebell).
- [x] PR #807 (draft). CI on 6ae47b3 all green, incl. all 16 "Park N still accepted"
  (validate:parks) — the local validate:parks run was stopped: it was on Node 25 (fnm's
  default here; Node 26.5.0 is at ~/.local/share/fnm/node-versions/v26.5.0/installation/bin,
  put it first on PATH) and the Mac was at load 100+.
- [x] build: exit 0. Preview loaded myself (200, no errors):
  /spawn?pos=66.6,10.4&facing=40&seed=4 shows her on Bluebell Halt by the bench.
- [x] #792's seed-5 park, check:solids-park: without the fix 5 reds (2 station: canopy,
  bench step-up); with it 3, none station — #792's own (told main). Scratch worktree removed.
- [ ] local check (Node 26, nice +15) / test:procgen, then rebase, mark ready, link to main.

## Round 2 (coordinator, 2 Dec 14:10): check:solids-park on every park

Main at 8d60b834 is red on 14 of 15 non-canonical seeds in station/train clauses
(logs: scratchpad/arcade-792/main-sp/main-<seed>.log). Asked: fix every station or
train red on #807; make CI cover every park; prove the coverage red on main.

- Coverage (commits 53ef9f60, 49cb0f0d): `check-solids.mts --part=train` = clauses 8
  and 13 only (~100-150 s/seed locally, ~70 s on CI); the per-seed procgen file runs
  it through `scripts/lib/solidsPart.mts` (child process, LGP_SEED) as the test
  "check:solids finds the train and its stations sound on it"; check:seed-coverage's
  WHOLE_PARK_MEASURES requires it (control: renamed the test -> 16 FAILs, exit 1).
  `--part=park` no longer runs 8/13.
- Sweeps (scratchpad/station-platform/): sp/ = park part on #807 80f8951a;
  tp/fix-N = train part on 49cb0f0d; tp/main-N = train part on main+coverage
  (worktree .claude/worktrees/station-main-cov). Scripts: lanes.sh, train-lanes.sh.
- With the fix, bench + canopy reds go; clause-13 reds move around (timeline) and some
  are new. Modes:
  1. walk-in "0.5 m inside it, tops over her feet 0.590" (seeds 1, 7, 9, 12): the deck
     slopes down to the track; carriage rim 0.55-0.59 over her feet = a step
     (walkingOntoStep true, so the resolver lets her body in) but her centre is held
     at the deck edge by the crack between deck and carriage (dropWedges), and
     standingHeight is per centre column -> neither stepped up nor blocked.
     Hypothesis: the drawn-edge `covers` opened that crack (old plan-rectangle covers
     reached further). Experiment EXP_PLAN_COVERS=1 running (station.ts edited
     temporarily; committed copy at scratchpad/station-platform/station.ts.committed).
  2. "she was NOT on it" standing on a carriage (seeds 6, 9): she slides ~1.2 m after
     being put on the carriage, onto a piece 0.19 higher. Not yet understood.
  3. "the train never stood at a station" in drops (seeds 0, 8, 12): the check's
     `hold` NPC is not where `holdAt` puts it (the NPC system moves it back), so the
     train leaves after its 8 s dwell during the 9 s hold. Instrument problem?
  4. "could NOT step off onto the platform" (seed 0 main + fix, 11, 12).
  Debug copy: scripts/check-solids-debug.mts (untracked, never commit).

## Round 3 (coordinator, 2 Dec ~15:20): split

Mine in #807: (1) walk-in, geometry preferred over a Player change; (3) the hold
instrument, with a control; seed-12 canopy; seed-11 bench sink. NOT mine (new
engineer, own branch): (2) slides off a carriage top, (4) can't step off onto the
platform. #807 merges main after their fix; coverage commits stay in #807.

- Seed-12 canopy = instrument (ff44e575): the canopy search square reached this
  check's own proof canopy by the gate. Now measured under the canopy itself.
- Hold = instrument (375caf95): the check's own body via train.keepClearOf, not a
  crowd child (seated/climbing children are re-posed every frame). Seed 8 green.
  Control SOLIDS_PROVE=no-hold on seed 5: drops 0 of 6 "never stood", exit 1.
- Seed-11 bench sink (7b6cb8bd invariant, 673060bc fix): bench solid footprint was
  at the bench's mid-height; at 74 m out the seat top is drawn 0.1 m off it. Now the
  footprint is at the seat top (solidInFrame(..., seatTop, seatTop)). Invariant's new
  reverse clause red on seeds 11 and 5 before, green after.
- Seed 0 drops on main AND #807: wedged 0.057 m between a fairy light pole at
  (-32.25, 1.31) and the engine, in the engine/carriage-1 gap at Bluebell Halt.
  Not station: reported to main.
- Main with both instrument fixes (tp/main2-N): green 5, 15 only.
- Walk-in: measured rim-over-deck-edge at every carriage (DBG_RIMS in the debug
  copy): 0.516-0.699 on seed 1 against a step ceiling 0.629-0.638, cracks
  0.01-0.29 m (curved track under a straight deck). Every failure is in the band
  where the Player calls the rim a step but the crack stops her centre.
  check:solids' insideTrain ignores pieces <= 0.59 over her feet, so a rim well under
  a step with a crack would pass silently: also an instrument gap.

## Round 4 (coordinator ~15:55): walk-in by B, instrument gaps closed

- Coordinator chose B (engine, no step-across). Agreed with ab7b7d26e2cf0ee92 (#816,
  owns Player:1805 + playerSim fallIfOff; adds fallCarriesIntoCrack) and
  a029698ced061c369 (#817/#818, Player/NpcSystem/train): I touch only standing.ts's
  walkingOntoStep + new refusesStepDown / private stepBeyondRefusedDrop.
- Root cause measured (DBG_WALK): at the station gap dropWedges says no wedge (deck is a
  walk surface, not a solid); what holds her is Player.walksIntoWedge (stood in the gap
  she is wedged against the carriage side). refusesStepDown = wedged at that ground ||
  (drop > STEP_DOWN_ASKED && dropWedges).
- Commits: 32d0257d walk-in at both stations + end-of-walk overlap with any piece;
  a894d4c0 B; 07cdd720 her to the gate before the second station.
- Sweeps: tp/pre-N = 32d0257d (no B, no gate fix) in station-tp; tp/pre2-1 = pre-B +
  gate fix; tp/post-N = 07cdd720 in station-sp. Control: park part seed 5 with B
  (station-platform) and without (station-tp) -> dbg/park-*-5.log, compare "pushes into
  the tops she steps up onto" and clause 9. Instrument control: BREAK_B (every step
  refused) -> clause 9 found 6 faces stopped dead (dbg/ctl-broken-5.log).
- Pre-B walk-in reds: seeds 1, 5, 6, 7(x2), 8, 9, 12.

## Round 5: B measured

- Post-B (tp/post-N, 07cdd720): walk-in green on 1, 7 (both stations), 8, 9. Seed 1
  train part exit 0. Still red: 0 (drops, fairy pole, handed off), 10 and 11
  (standing on it, other engineer), 5, 6, 12 (walk-in at Bluebell Halt).
- 5/6/12 cause (DBGN in station-sp): a child riding the train sits by the near side;
  NpcSystem.separateFromPlayer treats it as furniture and Player.nudge (no step
  ceiling) pops her fully out of the tub; the step rule lets her back in: a 3-frame
  shuttle up to 0.37 m inside the side. Proof: claimSeat -> null (DBG_NO_RIDERS in
  station-sp) makes seeds 5, 6, 12 train part exit 0. Reported to main and a029698
  (separateFromPlayer is in #817's area). Proposed: an on-train child never pushes a
  player who is not up on that carriage.
- B controls, seed 5 park part: clause 9 and step-up pushes identical; step-reached
  tops identical (53 = 53); one chain-jump top lost (wooden wall post at 48.2, 21.1,
  0.49 m above the wall she jumped from), census 721 -> 720.
- Carriage pieces: tub halfX 0.82 top 1.06, two end walls top 1.34, lantern 1.56.
  PLAYER_RADIUS is 0.62.
- Lost chain top explained (sent to main): pre-B the run-up from the bush top stalled
  0.103 m inside the post's footprint (post top 0.49 over the bush, under the step
  ceiling; a 0.5 m crack to ground at -6.40 held her centre back) and that take-off
  landed on the post. B holds her at contact (0.000); same jump misses by 0.32 m off a
  0.21 m-reach top. B never runs airborne (`following` gate in Player and playerSim).
  Sweep jumpAt 0.80-1.45: pre-B 2/14 land (both from the overlap), B 0/14. B kept.
- Coordinator: a029698 owns separateFromPlayer and will make riders never push her;
  #807 merges on top of that.

## Round 6: scope narrowed (coordinator)

- #807 now only clears the station clauses blocking #792: seed 5, as CI runs it.
  Station fixes and B stay.
- **The every-seed train coverage is parked on `park/station-train-coverage`**
  (= 9bb64de2, pushed; not merging now): the --part=train split,
  scripts/lib/solidsPart.mts, the procgen suite's every-seed step and its
  check:seed-coverage requirement. On #807 they are reverted in 7dbba0e8:
  clauses 8 and 13 run in --part=park (check:solids-park, seed 5) as on main,
  with the canopy, hold and walk-in-at-both-stations instrument fixes.
- Seed 5's Bluebell Halt walk-in is red until a029698's riders-never-push PR lands
  (the rider nudge, round 5); #807 merges main after it.
- Gates on 40067bc6 alone: test:procgen 56/56 files, 2240/2240, exit 0; build exit 0;
  check exit 1 at check:solids-park, only the seed-5 Bluebell Halt walk-in (rider
  nudge), so the 49 steps after it did not run.
- a029698's fix is branch fix/riders-walled-off (ff755c02). Scratch worktree
  station-combo = 40067bc6 + that branch (one conflict at clause 13's `let stop`,
  kept both: their live riders count, my second-station start). Seed-5
  check:solids-park there: both walk-ins green, check:solids OK, exit 0. Full
  check/procgen/build running there.
- Gates: validate:parks 16/16 accepted, placements unchanged, exit 0 (40067bc6).
  station-combo full check: every step green but the last,
  check:served-no-midwalk-links-bus (bus boot: `window.game` undefined in
  `arrived()`); rerun alone on combo and on #807 timed out at 300 s, both at
  load average 100-156 (machine saturated). Needs CI's word, not local.
- No CI run fired for any push since f7e74e4d (16:15): no runs exist for 9bb64de2,
  7dbba0e8, 40067bc6, 1afbbf67. This commit is a re-push to get a pull_request event.
