# HANDOFF — multilevel paths (tap-to-walk up and down stairs)

Branch `feat/multilevel-paths`, worktree `.claude/worktrees/multilevel-paths`.
Scratch merges (local only, never pushed): `scratch/multilevel-rr`
(main + feat/rail-race-station, worktree `multilevel-scratch-rr`) and
`scratch/multilevel-sc` (main + feat/sky-cruiser-station, worktree
`multilevel-scratch-sc`).

## Choice (one paragraph)

Extend the existing layered lattice (`src/world/NavGrid.ts`) rather than adopt
recast-navigation. NavGrid is already a multi-level walk graph — nodes are
(cell, level), read from the Rapier world's own shapes, joined by the
controller's step (`DEFAULT_RULES.stepHeight`), slope (`maxClimbDeg`) and her
`BodyShape` — and every caller (tap-to-walk, map taps, parade, crowd, PoiGraph,
doormat probe, check:park) already plans on it. Recast would mean WASM, a
second definition of "where she fits" beside the physics world, and replacing
a 2,900-line planner and the ~20 checks pinned to its contracts, to get the
same graph. The colliders live in world space on the sphere (outdoor solids
are stood on the planet; `heightAlongUp` measures steps along the local up),
and NavGrid already works in that frame.

## Findings (measured)

- RR station (scratch merge, LGP_SEED=0): lattice reaches flight 1's top and
  stops. Landing 1 turn: her centre's free band round the divider end is
  0.3-0.4 m (landing 1.9 m deep, she is 1.24 m across) — a 0.5 m lattice
  classified at cell centres cannot see it. Shut by the back rail's sheet
  triangles (instrument: `scripts/probe-station-shut.mts` on the RR scratch).
- RR platform is 4.74 m outside PARK_BOUNDARY: `stampBoundary` blocks every
  level of every cell outside the edge, and the frame only reaches 2 m past
  it. platform->foot: 0 waypoints; foot->platform ends on the lawn under the
  bridge.
- SC station (scratch, LGP_SEED=5, issue #941): same landing-turn class; the
  landing level is shut in most cells.

## Fix

1. Sub-cell stand test: each (cell, level) tested at a 3x3 sub-grid
   (CELL/3); a level is a node if her body fits at any sample; the node keeps
   its stand point. Partial nodes cost more to step through, are never
   smoothed across, and emit their own stand point as a waypoint.
2. Boundary: outside the edge (and within her radius inside it) only the
   ground — each cell's lowest level — is off the map. Raised floors there are
   left to the physics world's walls (the park's leash). Frame margin widened
   to reach a deck built out over the edge.

## State

- Fix committed on `feat/multilevel-paths` (NavGrid.ts only). Beyond the plan
  above: a 6x6 fine grid for a level shut at all nine samples but deep in
  nothing (`refineLevel`), a `DEEP` bit so outright-shut levels are never
  refined, and `diagonalClear` — a diagonal whose two corner cells are both
  shut is asked of the world at its middle (`pieceDistance`), cached per
  lattice generation. The SC landing's band is ~0.1 m and runs diagonally.
- Measured on scratch merges (local only): RR seed 0 foot<->platform both
  reached; SC seed 5 foot<->entry deck and foot<->exit door both reached.
- Build: whole garden lattice ~100 ms in Node on Jim's Mac (was 45 ms),
  laid in 2 ms slices at park load. Route mean ~5.5 ms.
- Main, seed 5, before/after per space (`scratch/ml-spaces.mts`, untracked;
  old planner = merge-base NavGrid copied to src/world/NavGridOld.ts,
  untracked): nothing reachable before is lost in any space (garden, 3
  castle floors, 6 hotel rooms). Garden gains 360 raised nodes: railway
  bridge decks (3 clusters) and the ginormous slide's chute up to 9.5 m
  (physically walkable by her rule — finding to report, not to fix). Hotel
  lobby gains 130: gallery deck, landing and stair cells.
- RR before (old planner, headless tap): tap on the stair landing walks her
  under it on the lawn (3.2 m low). Tapping the platform ring selects the
  ride; RR's zone comment says its stand is the foot because "the walk
  lattice cannot climb a stair that doubles back" — the RR branch can move
  it once this lands.
- RR after (new planner, headless tap, seed 0 scratch): landing, platform and
  back to the foot all arrive; control tap past the park wall stops her at
  the platform's end in 2 s. Shots in scratchpad/ml-shots/.
- Found by check:nav-frame: partial nodes either side of a thin wall let a
  route step through it (castle lobby back wall). Fixed generically:
  `stepClear` walks every step touching a partial node; chords never use
  partial cells. AND the way round was physically real: the real body walked
  round the lobby back wall's end into the courtyard (134/147 steered walks).
  Fixed with two not-drawn lobby side walls in Building.ts (0/147 after;
  walking in at the door unchanged).
- Found by check:tap-dash: start search picked an isolated sliver node at the
  railway corridor's edge. Fixed: off her own cell, dead-end nodes rank last.
- Base comparisons: worktree `.claude/worktrees/ml-base` (merge-base,
  detached) — remove at the end.
- RR after re-run with the FINAL planner (stepClear + dead-end start): same
  result — landing, platform, back to foot all arrive; control stops in 2 s.
- Hotel lobby, main, headless taps via `/hotel` (dev servers: base 5919,
  branch 5918): tap on the stair landing — base leaves her on the lobby
  floor under it (-3.83 m), branch climbs the stair (+0.22 m). Gallery
  west end reached on both (base goes round by some other way after the
  failed landing tap). Shots: scratchpad/ml-shots/hotel-{before,after}-*.
- CI red on PR #944: check:walk-reach's nav clause counted 803 straight
  pairs as disagreements — off-centre steps that `stepClear` refuses. Fixed
  in the check (348652bc8): expected verdict for an off-centre pair is step
  rule AND stepClear; step-rule half still asserted both ways. An attempt
  to measure off-centre pairs at their stand points was wrong (centre height
  at an off-centre point; 5 bogus 1 mm overshoots) and dropped.
- PR #944 open (draft). Preview: take from the PR comment; link for Jim is
  `<preview>/hotel` (tap the stair landing).
- Preview 4c778ad, `/hotel`: replayed taps (no window.game in prod, so
  screen fractions from the dev run) — she climbs to the landing and comes
  back down to the floor. Shots scratchpad/ml-shots/preview-hotel-*.
- CI on 4c778ad red in two checks, both reproduced locally and root-caused:
  - check:exits router agreement: a Reptile House strip (581.75, -616.75)
    the lattice now reaches and the real body walks in/out of, but the
    put-down's walk-away (0.25 m lattice, asked only at its points) got
    0.56 m. Fixed in dismount.ts (fcb841ff7): each square tried on a 4x4
    grid when its point does not fit.
  - check:exits Next day from jet-pack (kitten 8.6 m vs 8.4) and
    check:hotel #605 (a pet's backpack pop crossing a partition): routes
    near partial cells zig-zagged (chords refused through them), slowing
    pets (WAYPOINT_RADIUS 0.3). Fixed in NavGrid lineCost (e269bcb92):
    chord samples in partial cells walked against the world (fitsAt).
  - Finding, not fixed: #605's pet is popped by the 8 m leash on main too
    (base frame 103); #605 passes on main only because the pop's segment
    misses the partition. The check counts a backpack pop as a step.
- Done and reported: CI green on 106c3cc32 (54 checks), preview /hotel.
- Roof taps (coordinator, 18 Dec): a tap whose ray first meets a roof or
  canopy walked her to the ground under it. Fixed in cadc0ecf2:
  `pickWalkablePoint` takes a reach test and marches on past any surface
  she cannot walk to (`NavGrid.canReach`: one flood from her, cached per
  lattice generation while she is inside it), falling back to the first
  hit. `TapNavigator.pick` is the owner. A stand-only test (canStandAt)
  was tried first and was not enough: her body fits on the roofs.
  - Sky Cruiser, seed 5, from the entry stairs' foot (scratch worktree
    `ml-roof-sc` = origin/feat/sky-cruiser-station + the three files):
    238 deck points are on screen. Before, 154 of them picked something
    other than the deck. After, 63 do, and every one of those 63 is deck
    she cannot walk to from there. Of the 174 she can walk to, 68 landed
    on the deck before and 173 now. A real touch tap on a roofed point
    walked her up onto the entry platform. Control: on open paving 3 m
    away, both picks give the same spot.
    Shot: scratchpad/ml-shots/roof/roof-tap-on-the-platform.png
  - Rail Race (scratch `ml-roof-rr` = RR branch + cadc0ecf2; the station
    has moved: foot -25.16,50.55). The landing tap's first hit was the
    tower roof (unreachable), it looked through to landing 3, and she
    arrived. The bridge and the way back to the foot both arrive. A tap
    on the platform itself is taken by the ride's selection, by design.
  - Hotel /hotel taps (branch dev server 5918): all five unchanged.
- First batch on cadc0ecf2: all 10 targeted checks green.
- Cost (0b110bed7): canReach flooded the whole garden on the tap, which
  cost 78-100 ms the first time (cold stepClear). The route scheduler now
  spends its leftover budget on NavGrid.warmReach from her live position
  (reachAnchor, set by TapNavigator), reading the clock every node.
  Browser, seed 5: the first pick costs 0.8 ms with the flood laid ahead,
  and 17.9 ms with it cleared (the control). check:nav-frame now times
  warmReach/canReach: worst frame of play 3.65 ms (4.20 before), 144
  frames over budget (152 before). Its park taps are given by world
  coordinates and never reach the pick (control: warmReach no-op'd, no
  canReach in its worst frames), so the browser number is the measure.
- Sky Cruiser re-proved on the final files: same 68 -> 173 of 174.
- Scratch worktrees ml-roof-rr / ml-roof-sc removed.
- Second batch on 0b110bed7: 10/10 green (adds nav-warm).
- CI RED on b87cf1a3c (and on 101d06f1a): check:exits, "her companion
  stepping off a hotel bed: 4.15 m from her (4 allowed)". CI tests the PR
  merged with main, and main gained #942 (forgiving movement) after
  106c3cc32 went green. Reproduced locally: main alone 2.68 m (pass); my
  branch merged with main (ea4f221b5) 4.15 m (fail). NOT the roof fix
  (101d06f1a predates the flood and is red the same).
  Trace (temporary TRACE_STEPOFF lines in watchSteppingOff, never
  committed): on main the put-down nudged her 0.03 m off the bed spot;
  with this branch's dismount.ts walk-away (IN_SQUARE) she stays exactly
  where she lay. Her facing at disembark then differs (main -2.00,
  branch -1.57), formUpBehind forms the line on the other side, and every
  member waits in the backpack. The companion pops out on the bed at
  2.13 s; pet 1 pops out at (-601.42, 0.60) at 2.27 s, right in its path,
  and the companion's x stalls for ~0.35 s while she walks away at
  ~7 m/s. Unfixed. Candidates: where a member pops out (not in front of
  the member ahead of it in the line), or formUpBehind's choice of side
  on a bed top.
- Merged origin/main into the branch (ea4f221b5, clean; package.json
  scripts unchanged, 266 both sides).
- FIXED (a6a5905b9): the second pet popped out of her backpack via
  putDownIfRoom 0.48 m from its place (no room there: the companion was
  still on it), at (-601.42, 1375.87), ahead of the companion on a trail
  folded back over the bed. Rule: a waiting pet pops out no nearer her
  (plan) than the furthest of her line already out; Parade writes
  ParadeMember.popBehind each frame in slot order. check:exits on the
  merge: companion 2.68 m, OK (main alone: 2.68 m). Proof on the failing
  window itself: the rule was switched on only inside the hotel-bed
  step-off window (temporary env switch, never committed). The run is
  identical to the failing one up to 1.87 s; the rule refused 14 pops
  there and the companion stayed within 2.68 m.
- Next: batch (exits, solids, hotel, tap-dash, pet-slide, library,
  map-indoors) on a6a5905b9, then report the head.
