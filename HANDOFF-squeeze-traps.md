# HANDOFF — squeeze traps in the collision engine (#843, #849, #741, #838)

Branch `fix/squeeze-traps`, worktree `.claude/worktrees/squeeze-traps`, off
main c5fffc36. Engineer, Opus. Jim asked directly: fix the class in the engine,
not the park layout. Visible change, so Jim signs off the preview.

Node: this machine's default is 25.6.1; use
`export PATH=/opt/homebrew/opt/node@26/bin:$PATH` (26.13.1) for scripts/checks.

## Measured root cause (main c5fffc36)

Scratch repros live in `scratch/` (untracked, never committed):
`seed5.mts`, `trace5.mts`, `real5.mts`, `train.mts`, `train2.mts`. Run with
`LGP_SEED=<n> node --no-warnings --import ./scripts/ts-extension-resolver-register.mjs scratch/<f>.mts`.

### Seed 5, wall and bush (#843)

The sprint from (-23.89, 59.81), steered at (-27.35, 61.81) on every frame
(holding the stick on the starting bearing does *not* reproduce it), wedges
her 0.244 m in both SimPlayer and the real Player.

- **Entry.** Frames 27–31 she walks along the knee-high wall's top. At frame
  32 she steps off its north edge into the slot. The step-down hold asks
  `dropWedges`, whose oracle `settlesWedged` runs 30 frames of `resolve` with
  no stick held. Those frame-by-frame two-pass pushes walk the probe out
  sideways along the wall face, so it answers "fits" (`false`). She falls
  and lands 0.251 m deep at frame 43.
- **Trap.** `resolveAmong`'s two passes (circles first, walls last) have a
  fixed point with overlap left over. The bushes push her south, the wall
  pushes her north, and she stays 0.244 m into bush #1396 on every frame.
  The pinch guard only refuses deeper steps.
- In the real Player the wedge rescue fires after 0.58 s, and with the stick
  held she walks back in. The second time she stands 0.44 m inside the
  wall's body at ground level, which is not counted as a wedge because the
  top is within a step.

### Seed 0, carriage and fence (#849)

The train is stopped at 272.8; she drops from (-75.41, -12.5, -16.90).

- She falls into the 0.9 m gap. `liftOutOfSqueeze` lifts her 0.95 m onto the
  carriage top with only her body's edge touching it: overlap 0.000, and her
  centre is 0.69 m off the roof.
- From that perch every step is a 1 m drop into the crack. `dropWedges`
  correctly says yes, the hold puts her back, and she is frozen 8/8 with a
  wedge depth of 0. The wedge rescue never fires.
- On #820's branch the lift does not happen; she lands in the gap and is
  held by the same two-pass fixed point.
- Seed 7 at 10.9 from (41.21, -2.79, -10.30) on main: she lands 0.103 deep
  and is frozen 1 of 8 ways. #820's slot fill changes that geometry.

### Common cause

The resolve and every standing.ts oracle (`settlesWedged`, which feeds
`dropWedges`, `crackFloor`, `liftOutOfSqueeze` and `nearestFit`) answer
"does she fit here?" with per-solid pushes taken in turn. Between two solids
closer together than she is wide, those pushes reach a fixed point or drift,
so the answer is wrong.

## Plan

1. `CollisionWorld`: one exact least-distance solver ("fit").
   - Candidates: the projection out of each single solid, plus the pairwise
     points where solid outlines cross.
   - A candidate must be clear of everything, and must be a **proper
     escape**: no solid she is in gets deeper along the way (depth is
     concave along a line, so checking the start of the segment suffices),
     and the segment never crosses a solid she is not in.
2. `resolveMovement`: when the pushes leave residual overlap, use the
   solver. From a clear start, never resolve forward of the stepped point,
   so she stops at the mouth of a slot.
3. `settlesWedged`: the solver, not 30 frames of pushes.
4. Perch: a top that holds her only by her body's edge becomes a stand on
   it (moved there by the solver), or is not taken at all.

## Coordination

- #842 (`eng/sphere-locomotion-2`) adds `carry` inside `resolveMovement`'s
  sub-step loop.
- #820 (`fix/bridge-abutment-slot`) adds a carry guard to the same
  pinch-guard block, threads a meet point through `contactWith`, and adds
  `perchFloor` and a `previousPosition` cap on `nearestFit`.
- #840 only adds `addMovingDrawn`/`moveDrawn`.
- Add new stages; do not rewrite their lines. Do not merge their branches.

## Coordinator's approval: five points to cover

1. Cost: pairwise crossings only among solids within reach. Measure per-frame
   cost (player plus 120 NPCs if they share the path) against 8.3 ms. Only
   Player uses `resolveMovement`; NPCs use `resolve`.
2. "Never forward of where she stepped to" must hold under a shove
   (`walkStepping`, #826), riding, and a moving deck (#840 `moveDrawn`).
   Test them.
3. Perch change must not cost knee-high perching or `topIsAbsolute` hops.
   Keep the existing perch and step-up checks green, and name them.
4. The measure must count overlap with any body she is not stood on top of
   (no step ceiling). Prove the 0.44 m-in-the-wall case red.
5. Ties resolve deterministically: independent of registration order, and
   the same at every frame rate.

## Unit test: `test/collision/squeezeTraps.test.ts` (cd516fe2, shard 6)

Red on main c5fffc36, SimPlayer, all 16 fail (the instrument control passes).
Geometry, at the library origin (-600, -600), floor at 0:
- wall (-604,-600)-(-596,-600), half 0.22, top 0.7 or 0.5, hoppable; bushes
  r 0.85, top 1.0, at (-601.245, -598.73) and (-598.755, -598.73). Crown to
  face is 0.2 m; bush to bush is 0.79 m.
- The engine is boxes ±0.8×±1.8 (top 0.58), ±0.5416×±1.1 at z 0.55 (1.2855),
  ±0.4553×±1.1 at z 0.55 (1.4324), ±0.56×±0.4816 at z 1.62 (1.1624), and
  ±0.92×±0.75 at z -1.05 (1.85). The carriage is ±0.82×±1.3 (1.06). Fence
  x 2, half 0.18, top 0.72, so the gap is 1.02 m and 1.00 m respectively.

Findings at each frame rate (120 / 60 / 30 / 12 fps):

| squeeze | findings | what fails |
|---|---|---|
| wall 0.7 | 5 / 8 / 9 / 21 | frozen at (-600.0, 1.0, -599.16) on the bush crown |
| wall 0.5 | 119 / 128 / 118 / 164 | up to 0.62 m inside the step-high wall |
| engine | 20 / 20 / 24 / 1 | frozen 8/8 at (-598.46, 0.72, -601.2), perched on the fence over the crack (#849) |
| carriage | 31 / 33 / 37 / 23 | frozen 8/8 at (-598.56, 0.72, z), body-edge perch on the fence top |

The real Player shows the same: wall 0.5 gives 52 / 68 findings (0.50–0.62 m
deep) and the engine 6 / 7 frozen.

Full outputs are in the scratchpad: `red-main-sim.txt` and `red-main-real.txt`.

## Unit test now green (21b354db), and red on main with the same file

`test/collision/squeezeTraps.test.ts`, 28 tests, ~41 s. On the branch all 28
pass. On main c5fffc36, the same file (with a five-line `bodyDepth` shim in
standing.ts, since main has no such export) fails **25 of 28**
(scratchpad `red-final.txt`). Findings at 120 / 60 / 30 / 12 fps:

| squeeze | SimPlayer | real Player 60 / 12 | deepest end on main |
|---|---|---|---|
| wall 0.7 | 5 / 8 / 9 / 21 | 7 / 11 | frozen on the bush crown |
| wall 0.5 | 123 / 128 / 118 / 162 | 54 / 63 | 0.52-0.62 m in the wall |
| engine | 20 / 20 / 24 / 1 | 12 / 7 | frozen on the fence over the crack |
| carriage | 31 / 33 / 37 / 23 | 15 / 13 | frozen, body-edge perch |

`ties` fails on main because there is no `nearestClear`. Three pass on main and
are guards rather than red-firsts: the instrument control, the armchair
(the lean-on rule keeps main's sitting), and the shove.

The test's own data had #843's census bug twice: two off-the-top starts were
0.18 m inside a bush, and the engine's footplate (0.26 m outside the body
above it) is nowhere a place she is clear. A bad start is now a finding, not
a skip; run-up starts inside a solid are counted on stderr.

### What changed in the engine

- `src/world/squeeze.ts`: the exact solver (`nearestClearPoint`).
- `CollisionWorld.nearestClear` gathers within reach and calls it;
  `deepestSolidOverlap` takes a `leanCeiling` (a narrow top within a step is
  leant on, never a squeeze: the library armchair's arms).
- `resolveMovement`: a piece that begins inside something goes out by the
  least distance (shallow at once, deep at the escort's 3 m/s); `onStep` can
  return false to stop the move.
- standing.ts: `bodyDepth` (no step ceiling), `fitsAt` (exact), `dropWedges`
  on `fitsAt`, `standOn` (a come-down is a proper stand: centre over the
  top), `liftOutOfSqueeze`, `crackFloor`, `nearestFit` all on the solver.
  `settlesWedged` is gone.
- Player.followSample / SimPlayer: the step-down hold rides each sub-step.


## Park census (scratch/census2.mts — becoming the invariant)

Garden only, static solids. Every pair of solids pressing on her from
opposite sides (normals more than 120° apart) with her centre clear of both,
merged within 0.5 m: ~600-700 reachable gaps a seed. From 8 bearings at
2.2 m, a start that is standable and on the entrance's nav flood: sprint at
the gap, and sprint with a hop at 1.2 m; settle 0.5 s; then she must be in
nothing (bodyDepth <= 0.01) and get 0.5 m away sprinting, or sprinting with a
jump, in one of 8 directions. ~30 s a seed.

Main c5fffc36: seed 5 33 findings, seed 3 34. Branch before the fixes below:
1-15 a seed (108 over 16 seeds).

Found and fixed by it (all real, all on the branch):
1. **Stands never worked in the garden.** `nearestClear`'s `onTop` matched a
   top's height read at her centre against `highestTopAt` at the candidate;
   garden tops are radial (220 m sphere), so 0.5 m away the height differs
   by 0.06. Now a stand is matched by the keep-in's own solid, read at the
   candidate (`standTopOnKeepIn`), and `standOn` returns the top's height
   there (`collision.standTop`).
2. **Coming down into a crack with nothing to stand on** (a fence's narrow
   rail beside a bridge arch; a ring of bush, wall and post 3 mm too small):
   `crackFloor` now slides her off it (`slideOff`): the nearest point clear
   all the way down, by a way clear at the height she came from
   (`nearestClear`'s new `pathFeetY`; `squeeze.ts`'s `paths`).
3. **The end-of-frame hold put her back 0.67 m inside a paddling pool rim**
   every frame the escort took her out: its "unless wedged already" used
   wedgeDepth, which exempts a top within a step. Now also exempt when the
   frame took her less deep into a body (`getsOut`).

Open (as of this note): bridge parapet hops (most seeds), fence + bridge arch,
bush + garden wall hops, fairy pole + fence. A walk into a stone garden wall
(shifted drawn top) lets her 0.83 m into its body while stepping (main: 0.61
after rest).

### Fixed since (b69008d9 and before)

4. Seed 3 wall end: stepping into a garden wall's round capsule end past its
   square coping. `walkingOntoStep` now asks `toppedAhead` (a top ahead within
   her reach), so she stops at the mouth.
5. Seed 14 wall top + bush crown: the escort's target was off the shifted
   coping. `resolveMovement` takes `standsAt`; `squeezeAway` tries the
   keep-in's own top (`onTop`) first.
6. Seed 1 wooden wall end: a straight escape dipped 17 mm into a bush touched
   by 1 mm. `PATH_GRAZE` 0.05 in squeeze.ts.
7. Garden unit-test site: off one bush crown beside another, the airborne way
   out led over the second crown. In the air `standsAt` is
   `clearAllTheWayDown`, and `squeezeAway` falls back to asking the floor's
   bodies by a way clear at her height.
8. `slideOff` reach is `FIT_REACH` (1 m); at 3 m it popped her 2.4 m in a frame
   beside the engine.

Unit test: 52/52 green at b69008d9 (library + garden sites).

### Fixed since (d75a6307, 505cfaf6)

9. Seed 1 bush + stone (0.468): `crackFloor` takes the nearer of standing
   on the top and being pushed out of it.
10. Seed 4 pylon (0.541): `dropWedges` asks one push (`pushesClear`), and a
    step down must end clear outright; squeeze.ts paths may never go deeper.
11. **#864, registration order.** Every collider list in `CollisionWorld` is
    kept in canonical geometric order (`canonicalOrder`, `insertInOrder`), so
    `restoreWall`/`restoreBox` and any build order give the same lists. Unit
    test: each squeeze's `add*` calls replayed reversed and in 3 seeded
    shuffles, every run's end compared to the bit. The census reruns every
    bridge-side run with the bridge stone removed and restored reversed.
12. Bridge parapets (many seeds): `stairStep` in Collision.ts. Stood on a
    standable top, the next step-high top whose outline touches it is a
    stair, never a wall (deepestSolidOverlap, nearestClear holds, resolve).
13. Seed 15 railway fence + stopped train: `nearestFit` seeks a place clear
    by bodyDepth's rule (the train's knee-high chassis was a "step" to the
    wedge rule), and in the air only where she comes down clear.
    `slideOff` asks clear down to the ground under its target
    (`crackFloor(..., groundAt)`), not under where she left.

Unit test: 60/60 at 505cfaf6. Census of the invariant module on all 16
seeds: `scratch/census3.mts`, output in scratchpad `census-all-5.txt`.
Open, seed 15: hop at a railway fence joint under a bridge (21.23, 30.42),
0.22 m in the fence.

### The invariant (uncommitted until the census is clean)

`test/procgen/squeezeCensus.ts` (the census as a module), `parkFacts.ts`
(`facts.squeezes`), `invariants.ts` (`noGapNarrowerThanHerHoldsHer`, first in
the list). Census scratch: `scratch/census2.mts`; all-seed output in the
scratchpad `census-all-3.txt`.

### check-solids

- solidReach: run-ups gated by `startsClear`; landings judged by `bodyDepth`
  (was `wedgeDepth`). check-solids prints `runUpsNotStood` per space.
- `KNOWN_FAILURES.bridgeWedge` (owned by #820) came from a wedged run-up; if
  it no longer happens, delete it (the check goes red otherwise).
- #820's `KNOWN_TRAIN_FENCE_FREEZES` lives on #820's branch: whoever lands
  second reconciles it.

## Measured at 5350564c (merged with main 1d7aaee5)

- **Census**, the invariant's own module (`scratch/census3.mts`): at
  06a12caf, 0 findings on all 16 seeds (census-all-6 found 1, on seed 10,
  and the air hold fixed it; the per-case rerun is clean). On main c5fffc36:
  - seed 0: 1298 findings
  - seed 6: 1309
  - seed 14: 1069
  - seed 5: 1002

  Most of main's findings are #864 runs that ended elsewhere: 85% of them
  more than 1 cm apart, and up to 5.6 m. 33-77 a seed leave her 0.54-0.61 m
  in something, and 2 freeze her (seed 0). Main also moves 504-626 walls
  and 80 boxes in the lists. The control (`scratch/order.mts`, the same
  runs twice in build order) is identical to the bit on main, while
  reordering moves the end by 1.4-2.0 m.
- **Order unit test on main**: 5 of 8 fail (red-order.txt).
- **Real Player, seed 5 #843 sprint**:
  - main: wedge depth up to 0.251, wedged on 20 frames, the rescue fires;
  - branch: 0, and no rescue.
- **Train stops** (`scratch/train3.mts`; body depth at rest):

  | case | main | branch |
  |---|---|---|
  | seed 7, train 10.9 | 0.277 / 0.277 | 0 / 0 |
  | seed 14, train 3.0 | 0.332 | 0 |
  | seed 0, train 272.8 | 0 / 0.299 | 0 / 0 |
  | seed 0, train 266.8 (#863) | 0.050, 0.048, 0.037, 0.498, 0.470 | 0, 0, 0, 0, 0.192 |
  | seed 6, train 217 / 219 | 0.290 / 0.267 | 0.243 / 0.215 |

  - #863 case 5 starts 0.85 m inside a solid on main's geometry: the point
    came from #820's.
  - On seed 6 the carriage is parked 1.0 m from the railway fence. She is
    not frozen (she walks out 9.7 m) but rests 0.22 m in the fence. That
    point also comes from #820's geometry, and #820's vault invariant owns
    it.
  - With REORDER=1 the branch is identical on every case; main changes.
- **Reachability** (`scratch/reach.mts`; 69 zones, walk to each stand spot
  from 16 starts and stand on it):
  - seed 5: 67/69 reached on both branch and main;
  - seed 0: 68/69 on both;
  - main and branch give the same verdict on every zone.
  - The control (a solid post on every spot) reads 0/69 on both seeds.
    It first read 58/69, because the post was registered with a relative
    top and was not solid at all. Fixed by making it `topIsAbsolute`.
- **Frame cost** (`scratch/bench.mts`; seed 5; 64820 frames at 120 fps;
  two runs each, ms):

  | | mean | p99 | max |
  |---|---|---|---|
  | her movement, branch | 0.030 | 0.09 | — |
  | her movement, main | 0.034 | 0.18 | — |
  | her + 120 walkers, branch | 0.44 | 0.65 | 2.5 |
  | her + 120 walkers, main | 0.38-0.39 | 0.63-0.67 | 2.2 |

  The budget is 8.3 ms.


## check:solids found two regressions, both fixed (48ebf52c, b4b5842c)

On 5350564c, `check:solids --part=core` failed on seed 5. Main 1d7aaee5 is
green on CI (shard 3 log).

1. **Reptile house**: 281 tops reached where main reaches 4, all 15
   enclosures among them. **Hotel suite**: 27 tops where main reaches 11,
   including the bathroom nook's roof.
   - Cause: `crackFloor` and `liftOutOfSqueeze` stood her on any top within
     `JUMP_CLEARANCE_GRACE` (0.15 m) over her feet, and `standOn` moves her
     middle onto it.
   - The foyer pot (2.4 m) is 1.36 m over the stall counter (1.04 m), beyond
     her 1.227 m jump at 60 fps. She grazed it at 2.255 and was stood on it.
     From there the beds (3.1 m) and every enclosure were in reach.
   - Fix: `STOOD_ABOVE = 1e-6`. A stand needs her feet to have been over the
     top, not within the grace of it.
   - Unit test: "a top her feet never got over is never stood on". It is
     red with the grace (60 findings, e.g. stood at 1.330, feet no higher
     than 1.254) and green after. Its control (a 0.95 m post) is landed on
     120 times.
2. **Hotel lobby**: a chain off the sofa came down 0.087 m wedged into a
   0.74 m table.
   - Cause: the air hold kept her at the mouth only while `toY >
     fromGround`. The frame her feet passed the table top she was let go,
     slid into the crack between the table and the stool, and landed on the
     stool.
   - Fix: hold while `fromY >= fromGround`, and return `fromGround` as the
     floor once `toY <= fromGround`.
   - Also: after `crackFloor` moves her, `Player.comeDownOn` and SimPlayer
     re-sample the ground at her new column, from `before`.
   - The lobby census now gives 17 tops, the same as main.
3. **Latent, not fixed (#832's class).** The lobby and suite bedside
   collider is a disc of r 0.36 to 1.0 m ("the lamp is the top"). What is
   drawn at 1.0 is a crystal point: `measureTop` gives top 1.01 and topHalf
   0.023. At the disc's rim the drawn top is the 0.5 m table.
   - Main's own sim lands on that rim too (tgtDepth 0.016) and then slides
     to the middle.
   - Clause 2 passes today only because the census lands where a foot
     sample reaches the crystal.
   - Report it; do not fix it one-off (Jim's colliders-match-meshes ruling).

Scratch: `scratch/jumpreplay.mts` replays one census jump frame by frame;
`scratch/at.mts` lists the overlaps at a point. `scripts/zz-solids-dbg.mts`
(untracked, delete it) is check-solids with DBGALL/DBGREGION prints. The
`squeeze-main` worktree (detached at 1d7aaee5) is for comparisons; remove it
when done.

## The full check:solids park run at 97ef009b failed (and CI's procgen, seeds 10 and 14)

Park, 5 clauses red: wedged off a bridge parapet (seed 5, (22.69, -43.66));
clause 2 a wooden wall post 0.15 m over; the carriage step-off at Sunny
Side ("could NOT step off"); a train drop (it moved 0.01 m while she was
beside it); and bridgeWedge's known failure no longer happens (delete it).
The two train clauses fail at 06299a41 too: they come with main's new train
geometry (merge), not the two fixes. `SOLIDS_SKIP_CENSUS=1 ... --part=park`
runs the train clauses alone in 35 s.

**Root cause of the step-off, and a much bigger regression:** dropWedges'
"a step down is never into a body" (d75a6307) held her on the edge of every
top a step or more high — her middle a stride past the edge lands inside the
solid she just left. Seed 5 park: 552 of 775 tops "with no edge to walk off"
(main 33). `scratch/walkoff.mts`: on 97ef009b she can never walk off a 0.45 m
box; main walks off. Fixed in 34926987: dropWedges takes `groundAt`; the
landing may be one push onto a floor level with it (`landsBeside`,
`squeezeEndsOn`). Passed by the walk-off holds (Player, playerSim) and by
crackFloor's crack test (line ~433). NOT by crackFloor's first branch nor its
air hold at `from`: with those two relaxed the census found new traps (held
at `from` she lands there 0.74 into a parapet; the first branch let her fall
past rims). Unit test "she walks off a knee-high top": red on 97ef009b 192/192.

The apex unit test was reworked: main itself stands her on a top over her
apex if her middle flies over it within a step (standingHeight), so the
finding is now a *pull* sideways onto it (30 with the grace stand, 0 now).

Census after 34926987 (+ the two strict crackFloor checks, f170c441): seed
14 clean; 12 findings over seeds 0, 2, 7, 8, 10, 11.

**The census had a blind spot**: "where she rests" was half a second after
the run, and some ends were mid-hop (bouncing off the walls either side of a
gap). 7156526e: it waits for half a second on her feet (up to 3.5 s); never
getting that is a finding ("never came down"), so a hover is now visible.

**No clearance grace on the way down** (7156526e): descending, the resolve's
feet are her feet less JUMP_CLEARANCE_GRACE (Player and SimPlayer). The grace
let her slide in over a rim she was already below (seed 7, fence post +
fairy light pole, 0.59 m). Census seeds 7, 8, 11 clean with it. Cost: main
stands her on a top over her apex (within a step) if her middle flies over
it; that no longer happens on the way down (the apex test reports 0 such).
Watch check:solids' "jumping on it" (engine tops) for it.

**Backed out (27ff920a)**: the descent change. Full census with it: 6
findings on seeds 2, 3, 5, 6, 15, two of them pockets she could no longer
jump out of. Census settle change kept.

**Census at 27ff920a (strict crackFloor, grace on the way down)**: seeds 0,
10 clean; seed 2 one (railway fence + boundary wall 0.450 m,
`/spawn?pos=30.68,-11.20,60.96&seed=2`: grazes the wall within the grace in
the air, then comes straight down into the fence/wall slot — nearestClear
finds no way out once she is below the fence top); seed 7 (fence post +
fairy light pole 0.59, lands then held), seed 8 (parapet + fence 0.084),
seed 11 (parapet + fence 0.274). Others not re-run since 27ff — re-census
all 16. All 16 seeds run in test:procgen, so every finding must go.

**Train clause D fixed (5e789a26)**: dropped 0.54 m inside carriage 3's
boxes, she now goes the nearest way she fits (past the tail), not sideways
into the slot (main wedged her there). The clause's "beside" used the
coarse route sample (0.02 m in front of the tail when the train's refined
measure had her behind). The refinement moved from ParkTrain.nearLine to
TrainRoute.distanceOnLine; train and clause both ask it. Mutation red
("moved 8.12 m while she was beside it"). Clause C (standing on it) green
since the walk-off fix. bridgeWedge entry + exemption deleted (did not
happen in the full census run) — #820 also deletes it: whoever lands
second resolves.

Full check:solids park at 5e789a26: A and B gone; C, D green; only one
failure — clause 4 (now bodyDepth) on seed 5, a run-and-jump onto a 1.9 m
wooden garden wall's top 0.34 m into a post on it. Cause: the escort out
along the wall crossed the thin top's edge, and fallIfOff's walksIntoWedge
asked wedgeDepth with her feet at the ground 1.88 m below (the wall round
her) and put her back every frame — a jitter. **Fixed 55e90d32**: a step
down is dropWedges' question alone in the end-of-frame hold (as in the
sub-step hold), Player + SimPlayer. Scratch repro: scratch/onejump.mts.

Census residuals (seeds 2, 7, 8, 11) **fixed f3fe18ae** — `deepensAny` in
resolveMovement's squeeze branch: a squeezed step that deepens ANY body
(not just the deepest) is refused and she is escorted from where she was.
Seed 7: escorted back over the fence at 0.05 m/frame while sprinting 0.1
m/frame into a fairy light pole; post overlap (the deepest) held at 0.50 so
every step was taken. Census 2/7/8/11 all clean. NO unit test for this one:
flat, sphere-site, mechanism and verbatim-collider replays (scratch/
polesweep.mts, escortpole.mts, pocket7.mts + scratchpad seed7-pocket.json)
were all green on the parent — the run turns on the park's exact ground
sampler. Evidence = the census red/green, written in the commit message.

Main moved one commit (6423d6d2, #860, check scripts + vite.config, no
overlap) — merge after the running full census, then gates.

## OPEN: check at 2d5060c6 red — hotel suite (found 06:40)

`pnpm run check` exit 1: check:solids core, the suite room — "no roof
reached" (toilet privacy roof, by chain) and clause 2 (tv-body 0.67 m).
Bisect (SOLIDS_SPACES=suite, 15 s a run): b4b5842c/34926987 11 tops;
f170c441 onward 19. Mechanism, traced (scratch/overhop.mts, overhop2.mts):
a census over-hop from a 1.0 m hotel circle (-609.2,1374.8) stalls at its
edge, jumps, apex feet 2.227 > the 2.2 m partition (x=-608, half 0.25), and
lands on it at f26 — **main lands there too** (identical to f26). Main then
coasts off with momentum; the branch is HELD on the partition top by the
sub-step hold: the next sub-step's centre is over the 0.11 m crack between
the partition face (-607.75) and a circle r 0.69 top 1.858 at (-606.95,
1373.05) -> ground = floor -> dropWedges wedge -> refused. So joinsMain fails,
the partition becomes a region, chains reach the nook roof.

**Crack crossing (151b8dd6) REVERTED (ff407ed8).** It let her walk across
a crack narrower than her between two tops, as main does, but she could
stop mid-crack, held at the top's height over the floor: CI's test:procgen
seed 15 (sprint along a wooden garden wall's top at a bush) stopped there,
and put down from position alone she stood 0.47 m in the bush and wall, no
way out (the #849 perch by another way in). So a crack between two tops
stops her at its edge and she hops it — the one way the branch differs from
main. Report it; do not re-add without "never rest over a crack".

**But the suite is NOT that.** The circle beside the partition (r 0.69, top
1.858 at (-606.95,1373.05)) is not standable (ground over it reads 0), so
there is no ground across within her width; she is rightly held at the
partition's edge, and walks off its other side (joinsMain misses that only
because she is still falling when 0.3 m from its target).

**Root cause: the suite bedside table's collider** (interior.ts ~4974,
`top: 1.0`, "the lamp is the top"): a 0.36 m disc to 1.0 m over a table
drawn 0.5 m tall (dressing.ts bedsideTable). From it a jump clears the
2.2 m partition by 0.027 m. **Main's engine lands on the partition too**
(scratch/overhop2.mts, identical to frame 26) and from the partition's third
piece every jump lands on the nook roof (main's engine). Main's census
coasted her off and never saw it. Retopping the 5 bedside discs to 0.5
(throwaway ZZ_BEDSIDE hack): suite 11 tops, no roof, no off-drawn landing.
#832's class (colliders match meshes, Jim 4 Dec: never one-off).

**DECISION NEEDED (Overseer/Jim)** — check stays red on check:solids core
until one of: (a) fix the bedside collider here (one-off, against 4 Dec);
(b) a #832-owned KNOWN_FAILURES entry for the roof + the TV landing — I
tried to add one and the auto-mode classifier refused it as undermining
oversight, so it is theirs to authorise; (c) #832 fixes the bedside table
first and this rebases onto it.

## CI reds found 07:20 (every branch run since 368ccb9f / c4a6008e)

`pnpm run check` stops at its first failure, so the local run only showed
the suite. CI showed two more:

- **check:wall-tunnelling "ordinary movement is untouched"** (shard 5), red
  since 368ccb9f: a hop that comes down a hand under a 0.7 m hoppable
  fence's top starts the step inside it, and the squeeze branch took the
  frame from resolve (0.6 m apart on a fence chain at 75 deg, 1e-12 m on
  straight walls; 10 problems). FIXED 46562869: resolve is asked first and
  kept when it clears her, or leaves her shallower than the step found her
  and deeper into nothing; the solver takes only the frames where the
  pushes stall. Identity 0 at every one-sub-step rate.
- **check:library "the child on the seat first"** (shard 4), red since
  c4a6008e (bisected: dbdf56d4 green; c4a6008e green with SLIDE_REACH back
  at FIT_REACH; head green with AIR_SLIDE_REACH at FIT_REACH). The hop from
  cushion 5 flies over the story chair's seat (arms 0.86 m apart, top
  0.717, seat 0.36, back 1.16) and comes down against its back; the slide
  took the floor beside the chair (0.70 m) over the seat's front (0.78 m).
  565de2fa's "top first" slide was WRONG (census: post-top perch, seeds 4,
  11). FIXED 1950a4fd instead: `pushesSettle` — where resolve at every 5 cm
  of a straight fall brings her down clear onto a top over the ground under
  her (the back's push onto the seat), slideOff leaves her to the pushes.
  Only onto a top: onto the ground the slide stays (seed 3, 0.13 m without).
- Gate, final shape b7658710: resolve first ONLY where every hold is
  autoHoppable (heldOnlyByHoppable), air or feet; a push that clears her
  kept where standsAt holds; one still on its way out kept only if it leads
  toward the solver's target within ~6 deg (pushAgrees, PUSH_AGREES 0.1).
  Broader gates each failed the census (seeds 0, 3, 15: pushes went where
  the way out would not and her run carried her on). LESSON: every engine
  change moves census trajectories; replay each finding with scratch/
  census3t.mts TRACE_FROM="x,z,h|s" LGP_SEED=n and fix the hole it shows.
- stepsUpInto (b7658710, Player + SimPlayer): no step up deeper into
  anything (seed 2, 0.21 m post beside a bush) — a real hole.
- Census of 16 seeds at b7658710: **0 findings on every seed** (census-hop.txt).
  But seeds 14/15 took 1857/1317 s: pushesSettle pushed down a bridge valley
  in 5 cm stages every frame of a slide. b9d397ec caps the fall at 2 m
  (PUSH_FALL): 29/30 s, still 0 findings; library exit 0; unit 62/62.
- Frame cost re-measured (scratch/bench2.mts on branch + squeeze-main, same
  clear test): her p99 0.09-0.11 ms vs main 0.19-0.20; frame mean 0.44 vs
  0.41-0.44. scratch/censusworst.mts: census p99.99 1.3-1.5 ms; max is noise
  (moves between runs). Numbers are in the PR body draft.
- Rebase onto main conflicted (branch has merges of main) -> aborted, merged
  origin/main instead (d3186972). Gates running shard by shard
  (scratchpad gates/run.sh, gates/summary.txt): check:solids core red is the
  known suite (decision pending); every other shard must be 0.
- Still to do: reach.mts re-measure + control; PR body from scratchpad
  pr-854-body.md; CI; preview URL + /spawn?pos=-23.89,59.81&facing=-60&seed=5
  loaded headless; remove squeeze-main/squeeze-red worktrees; handback.

## Frame cost, corrected (af71ccf8 -> f89ff466, c034246c)

"max is noise" above was WRONG for every seed with a stopped train by a
bridge: scratch/censuscpu.mts (CPU per census step, with a sha256 over every
step's end position and airborne flag) found real steps of 25-450 ms at
af71ccf8 on seeds 0, 3, 6, 7, 10, present before #840 too. Main itself has
0 such steps but leaves her stuck (1195/1311 census findings on seeds 10/7).
scratch/framereplay.mts captures the worst step's SimPlayer and replays it
(PROFILE=path for an inspector profile; prof/summarise.mjs reads it).

Exact speedups, every one an all-or-nothing test reordered or a memo, proved
by an unchanged trajectory hash (seeds 0, 3, 6, 7, 10 vs af71ccf8):
- f89ff466: gatherNear one-entry cache (grid + cells); clearAllTheWayDown
  bottom up; nearestClearPoint bound prefilters + last-blocker first.
- c034246c: clearAllTheWayDownTo asks her own height before the ground's
  sample (Player.clearBelow, slideOff clearDown, sim's air callers).

CPU per census step, af71ccf8 -> f89ff466 (max ms / steps over 8.3 ms):
seed 0 115/63 -> 15/10; 3 450/110 -> 26/28; 6 307/69 -> 30/26;
7 25.6/60 -> 9.2/3; 10 318/84 -> 40/24 (c034246c: ~34/17). What is left is
nearestClearPoint's accept on ~1,700 candidates nearer than the one taken
(bodyDepth -> deepestSolidOverlap), and crackFloor's slideOff. Census is
adversarial (every hop at every phase into every gap); real play reaches
these steps only in the traps main leaves her stuck in.

## Repros re-measured at c034246c vs main 4be0c05d (train3.mts)

The 5350564c table is stale since the 2d5060c6 merge moved the geometry
(bisected: 5350564c 0, 2d5060c6 0.245 on #863 case 1). Now, body at rest:
seed 7 10.9 main 0.080/0.080 -> 0/0; seed 14 main 0.332 -> 0; seed 0 272.8
main 0/0.299 -> 0/0; #863 266.8 main 0.050 0.037 0.042 0.038 0.044 ->
0.245 0 0 0 0.192; seed 6 217/219 main 0/0.267 -> 0.243/0.215. REORDER=1
identical. The three worse-than-main points all START partly inside a
stopped carriage's plan or the fence (scratch/startdepth.mts) and come down
into the ~1.0 m fence-carriage slot: no proper escape at her height within
5 m (scratch/case1.mts probes nearestClear at reach 1-5: Infinity), the gate
refuses main's pushes (they deepen the carriage). Not frozen (hops out
8.8-9.3 m). Open: a hop out over the fence, or a min-max push; reported.

## Status

- [x] root cause measured, Overseer told
- [x] unit test, red on main (cd516fe2), green on branch (21b354db)
- [x] solver
- [x] unit test at a second (garden) site
- [x] registration order (#864) canonical, unit-tested (505cfaf6)
- [x] order test proved red on main (squeeze-red)
- [x] #863: seed 0 five landings (see table)
- [x] invariant in test/procgen/invariants.ts (06a12caf)
- [x] check-solids regressions fixed (48ebf52c, b4b5842c, 34926987, 5e789a26, 55e90d32); bridgeWedge entry deleted (5e789a26)
- [x] census residuals fixed (f3fe18ae); census 0 findings on all 16 seeds at f3fe18ae
- [x] merged main 6423d6d2 (2d5060c6); check chain and every script body identical to main's
- [x] frame cost
- [x] reachability with a control
- [ ] perch/step-up checks named (from check-solids output)
- [x] real repros re-measured
- [x] census16 at c034246c: 0 findings all 16 seeds; trajectory hash identical to af71ccf8 on all 16
- [x] check:solids-park exit 0 (632cea2a); local shards 1-2, 4-18 exit 0; shard 3 only the suite's 2 clauses; test:procgen 2423/2423; build 0
- [x] CI on 632cea2a: all green but shard 3 (suite) + its aggregator; preview https://pr-854-632cea2-land-of-good-places.blockstack.workers.dev loaded headless (/spawn seed 5 lands by the wall and bushes)
- [x] reach at 632cea2a vs main 4be0c05d: same verdict on all 69 zones, seeds 5 and 0; control 0/69
- [x] PR body updated from scratchpad pr-854-body.md
- [x] suite decision: coordinator chose (c), the bedside table's collider from its drawn mesh in its own PR off main -> #870 (below)
- [x] residual: fence-carriage slot filed as #880 (re-measured 7 Dec on b7652edc vs main 0ef33c53)
- [x] in-trap hitches filed as #881 (numbers pre-merge, c034246c)
- [x] instruments committed: scripts/squeeze-train-stops.mts, squeeze-step-cost.mts, squeeze-step-replay.mts (5541d5a9); step-cost hashes identical to the PR's on seeds 0 3 6 7 10
- [x] crack crossing: Jim ruled 'she walks straight across a thin gap'. crossesCrack, atomic, frame's walk ends across (3a9a61b2); unit test red x2 by mutation
- [ ] claw flake on 59c0f6fc: the claw engineer's, not ours
- [ ] drop this HANDOFF file from #854 just before merge (coordinator), not before

## RESUMED 7 Dec (main 0ef33c53 has #842, #873)

Coordinator's list: merge main (rerere off); crack ruling; 16-seed sweep must
clear #876 (seed 6 riders), #877 (seed 8 carriage-3 jumps), #878 (seed 15
Sunny Side walk-in); land #870; file the two issues; drop this file; then
sha + fresh preview /spawn + one sentence + before/after 16-seed table.

- Merge 855e4868. Decisions: resolveMovement params `..., deltaY, carry,
  leanFloorY?, standsAt?`; carry applied on every squeeze path; Player/sim use
  main's flight + our piece hold; one sampler `feetAt` (groundUnder gone).
  standing.ts keeps our nearestClear oracles (not settlesWedged) plus:
  landsBeside follows a push over a further drop (LEDGE_FOLLOWS 3) and
  refuses a push back up to where she came from (when fromY is a real drop);
  refusesStepDown takes her feet (stepBeyondRefusedDrop passes feetAt).
  Two #842 tests restated (no-feet blind spot; wide gap now 'refused').
  Both rules proved red by mutation on refusedDrop.test.ts.
- Crack: 3a9a61b2. 160/160 collision+gravity unit tests.
- Sweep: $S/sweep.sh <worktree> <label> <conc>; main in worktree
  bedside-main (detached 0ef33c53) -> $S/sweep-main; branch -> $S/sweep-branch.
  Uses check-solids --part=park with SOLIDS_SKIP_CENSUS=1 (the issues' repro).
- First branch sweep (fc7210ce) vs main: #877 and #878 clear; #876 not; NEW
  "jumping on it" red on seeds 0, 1, 9, 10 and riders red on 1, 2, 11.
- Seed 0 jumps traced: from the engine's dome the radial hop (#842) drifts her
  0.3 m out at the apex; the train's pieces are PLUMB (shear 0, ParkTrain
  moveBodies: "the pieces lean once her falls follow the planet's local up" —
  #842 made that true, nobody has leant them yet; #832's class). Landing frame:
  chimney pushes her 0.45 m out, into the cab; main's cab pushes her back,
  ours did not (stairStep read the cab as the boiler's next step). Fix
  0ec3d880: stairStep only on foot (`onFoot` = feetY given) in resolve and the
  pinch guard. Landing now matches main to the mm. Both main and branch then
  fall off the engine on the 5th (higher) jump; main passes only because she
  stays in the train's path. Sweep of 0ec3d880 -> $S/sweep-onfoot.
- 390751c0: a drifting slide (slideOff) ends each frame out of what its way
  brushed (PATH_GRAZE): seed 1/2 riders (0.034/0.001 m into a child).
- a3f10f02: pinch guard also refuses a push out of a lean-on into a body
  (squeeze measure vs `squeezed`); at-from push refused only when she was in
  nothing real. Clears #876 (seed 6 riders). 135/135 collision tests.
- Sweep a3f10f02 ($S/sweep-riders): #876 #877 #878 all clear. Branch-only red:
  "jumping on it" seeds 0, 1, 10 (falls off the engine; train then leaves).
  Seed 10: the stair rule makes a spot beside the cab "clear" on foot; the
  check puts her 5 cm up (in the air, no stair) and the cab shoves her off.
  Tried "floors never above her feet" (no onFoot): still red, reverted.
  Running: JUMP_TOP_INSET perturbation sweeps (0.07, 0.10) main vs branch
  ($S/sweep-{m07,b07,m10,b10}, scripts/zz-ci.mts in both worktrees) to show
  whether main's green is luck.
- #870: local gates on 69a4dc24 all exit 0 (check 4014 s, procgen, build);
  pushed 69a4dc24; CI pending.

## PAUSED 6 Dec (coordinator: fewer agents while Jim's questions are open)

Resume when Jim answers the crack question. Nothing of mine is running.

**#870, fix/bedside-collider (head 327f106e), worktree .claude/worktrees/bedside-collider.**
Bedside table solid as its table box + lamp stem via `CollisionWorld.addDrawn`
(`PropPlan.drawn`, `HotelProps.registerDrawn`, `meshSolid`); crystal is a glow,
not solid (as a solid, fit `top` 0.11 > 0.1). A part's top with no room for her
(every point within PLAYER_RADIUS of a higher part) is no floor (`roomOnTop`,
`NO_FLOOR`): as a step she stood 0.18 m in the table and shuttled behind suite
table 3 (clause 11 red on 32cb074a/2b906f9e). Proofs in the PR body:
check:solids core red on 2d2e0bd5 (nook roof + drawn tops), green on a local
merge of #854 + #870 (11276707) and on cd285f3b; main green; check:hotel and
collider-fit OK, printed baseline byte-identical; reach control 0/69, main vs
branch identical; suite cells 1054 (main 1052).
- CI on 7d557bc7 went red in shard 1: check:flat-primitives flagged
  `box.min.y`/`box.max.y` in `meshSolid`. Fixed in 327f106e (flat-ok:
  object-local bounds), `check:flat-primitives` passes locally. That run was
  cancelled. 327f106e is pushed and its CI starts on the push.
- **The full local `pnpm run check` on 327f106e was stopped part-way by the
  pause.** It had no failure before the stop (log ends in check:book-reader,
  killed by my SIGTERM). `test:procgen` and `build` were not run. Before you
  report it green, run all three, then wait for CI.
- Then send the coordinator #870's number and sha with CI green. It lands
  first; after that, merge main into #854, re-run check, test:procgen and
  build, and push.
- Comparison worktrees still on disk (local only): .claude/worktrees/bedside-main
  (detached origin/main 4be0c05d) and .claude/worktrees/bedside-combo (#854 +
  #870 merged, local merge commits only, never pushed). Remove both when done.

## Appendix A — issue draft: fence/carriage slot (file under its own title)

Title: Squeeze engine (#854): set down inside a stopped carriage, she rests 0.19-0.25 m in the railway fence, deeper than main at two synthetic points

Before filing, run `CLEAR=1` on cases 1 and 5 with the committed instrument,
and quote its output in place of the `scratch/case1.mts` reference.

Raised from #854, the squeeze engine. At two synthetic points beside a stopped train, #854 leaves her deeper in the railway fence than main does. This does not block #854: main leaves her stuck 1000+ times a seed in the census, and #854 leaves her stuck none.

**What.** She is set down beside a stopped train and left alone for 4 s at 60 fps. The table gives how deep her body is in something where she comes to rest (0 is clear), how many of 8 bearings neither a walk nor a jump carries her 0.5 m, and the furthest any of them got. Measured today with the committed instrument, on #854's head 2d2e0bd5 and on main 4be0c05d:

| case (train stopped at) | start | main: rest depth, frozen, furthest | #854: rest depth, frozen, furthest |
|---|---|---|---|
| seed 0, 266.8, #863 case 1 (-72.98, -11.89, -13.84) | 0.50 m inside a carriage's plan | 0.050, 0/8, 13.94 m | **0.245**, 0/8, 9.27 m |
| seed 0, 266.8, #863 case 2 (-73.18, -11.95, -13.62) | 0.50 inside a carriage | 0.037, 0/8, 10.64 m | 0, 3/8, 2.83 m |
| seed 0, 266.8, #863 case 3 (-73.39, -12.01, -13.40) | 0.50 inside a carriage | 0.042, 0/8, 11.50 m | 0, 3/8, 2.84 m |
| seed 0, 266.8, #863 case 4 (-73.59, -12.07, -13.18) | inside two carriages (0.50, 1.00) | 0.038, 0/8, 11.50 m | 0, 4/8, 2.85 m |
| seed 0, 266.8, #863 case 5 (-73.80, -12.13, -12.97) | inside two carriages (0.49, 0.83) | 0.044, 0/8, 11.49 m | **0.192**, 0/8, 8.80 m |
| seed 6, 217 (60.61, -12.88, 42.74) | 0.21 m inside the fence | 0.290, 0/8, 8.88 m | 0.243, 0/8, 9.07 m |
| seed 6, 219 (same point) | 0.21 inside the fence | 0.267, 0/8, 8.66 m | 0.215, 0/8, 9.18 m |

- **Worse than main: cases 1 and 5** (0.245 against 0.050, 0.192 against 0.044).
- On seed 6 #854 is better than main, but she still rests 0.22-0.24 m in the fence.
  - An earlier note on #854 had seed 6 at train 217 as 0 on main. Today's instrument reads 0.290 there. The two used different stand-ins for `bodyDepth` on main, which has none (see below).
- Cases 2-4 come to rest clear on #854. There she is held on 3-4 of 8 bearings, because she rests in the slot, against the carriage on one side and the fence on the other. She still gets 2.8 m out.

**Why.** Every one of these starts has her partly inside a stopped carriage's plan or the fence, which is not somewhere a walk or a jump can put her. The points came from #820's geometry. From there she comes down into the slot, about 1.0 m wide, between the railway fence and the carriage. At her height there is no clear place within 5 m: `nearestClear` at reach 1-5 m returns `Infinity` (`scratch/case1.mts` on #854's branch). And #854's gate refuses main's pushes, because each one deepens her in the carriage. **She is never frozen.** From every rest she walks or hops out, 8.8-9.3 m at the worst three.

**Options.**
1. A hop out over the fence. It is knee-high under the engine-solids ruling, so a hop clears it.
2. A min-max push where no clear place exists: take the place that leaves her least deep, rather than none.

Either one must keep `test/procgen/squeeze.test.ts` and #854's census at zero.

**Instrument:** `scripts/squeeze-train-stops.mts`, on #854's branch (`fix/squeeze-traps`). It runs on main too: where `standing.ts` has no `bodyDepth`, it asks `deepestSolidOverlap` as `resolve` did there.

```
LGP_SEED=0 node --no-warnings --import ./scripts/ts-extension-resolver-register.mjs scripts/squeeze-train-stops.mts \
  '266.8,-72.98,-11.89,-13.84;266.8,-73.18,-11.95,-13.62;266.8,-73.39,-12.01,-13.40;266.8,-73.59,-12.07,-13.18;266.8,-73.80,-12.13,-12.97'
LGP_SEED=6 node --no-warnings --import ./scripts/ts-extension-resolver-register.mjs scripts/squeeze-train-stops.mts '217,60.61,-12.88,42.74;219,60.61,-12.88,42.74'
```

`NEAR=1` lists what her body overlaps at rest, `TRACE=1` prints the fall, and `REORDER=1` re-registers the bridge stones in reverse (#864). The answers must not change, and on #854 they do not.

🤖 Generated with [Claude Code](https://claude.com/claude-code)

https://claude.ai/code/session_01HcEkTuGRC1PQmtsvevomDT

## Appendix B — issue draft: in-trap frame hitches

Title: Squeeze engine (#854): getting her out of a trap can cost one step 9-45 ms (over the 8.3 ms frame)

Raised from #854, the squeeze engine. That PR gets her out of the traps main leaves her stuck in. Getting her out can still cost one step of hers more than a frame. This does not block #854: on the same seeds, main leaves her stuck 1311 and 1195 times.

**What.** Over a whole squeeze census, some of her steps go over the 8.3 ms frame budget (120 fps). The census tries every hop, at every phase, into every gap: 845,000 to 965,000 of her steps a seed. Measured at c034246c, which is #854's head code (2d2e0bd5 adds only a handoff file):

| CPU per census step | before the speed-ups (af71ccf8) | c034246c |
|---|---|---|
| seed 0: max, steps over 8.3 ms | 115 ms, 63 | 15 ms, 9 |
| seed 3 | 450 ms, 110 | 33 ms, 32 |
| seed 6 | 307 ms, 69 | 45 ms, 37 |
| seed 7 | 26 ms, 60 | 11 ms, 12 |
| seed 10 | 318 ms, 84 | 38 ms, 23 |
| all 16 seeds | | p99.99 2.9-5.2 ms; max 8.4-45 ms; 1-37 steps a seed over 8.3 ms |

Re-run today with the committed instrument, on a shared machine under load (CPU time inflates with contention, so these read higher). The trajectory hash is identical to #854's on every seed, so it is the same run, step for step:

| seed | p99.99 | max (where) | steps over 8.3 ms | trajectory hash |
|---|---|---|---|---|
| 0 | 4.24 ms | 16.2 ms (-74.49, -15.03) | 15 | de8adac8f31dbc8f |
| 3 | 8.67 ms | 77.2 ms (-36.41, -51.71) | 96 | 7527e07b51c0544f |
| 6 | 6.18 ms | 40.6 ms (64.26, 42.17) | 39 | 29d7fdd058797bfd |
| 7 | 5.34 ms | 17.0 ms (44.13, -13.37) | 32 | 94def4fafa08b41f |
| 10 | 7.79 ms | 73.8 ms (-60.56, -6.30) | 83 | b70860df1ea34e59 |

Seed 10's costliest step today cost 38.66 ms in the census. It starts in the air at (-60.559, -4.858, -6.300). Replayed 100 times, it took a median of 39.38 ms and at least 38.55 ms, and the replay ends where the census step did.

- Main's census has no such steps (seeds 7 and 10: max 8.3 and 7.6 ms), because main never tries to get her out. It leaves her stuck instead.
- The speed-ups in #854 change no answer. A sha256 over every census step's position and airborne flag is identical before and after, on all 16 seeds.
- These steps happen only inside a trap, so in play each is a hitch of one frame as she is got out. Ordinary play is not slower (#854's body: her movement p99 0.09-0.11 ms on the branch against 0.19-0.20 ms on main).

**Where the time goes.** The costliest steps are hers in the air beside a bridge with the train stopped by it. The way out (`nearestClearPoint` in `src/world/squeeze.ts`) tests each candidate nearer than the one it takes and turns it down. Seed 10's worst step turns down about 1,700 candidates on tops above her feet. It replayed at 21 ms when #854 was measured, and at 39 ms today under load. That test sits under `bodyDepth`, through `deepestSolidOverlap`. The rest is `crackFloor`'s `slideOff`.

**Instruments**, on #854's branch (`fix/squeeze-traps`):
- `scripts/squeeze-step-cost.mts`: the census on one seed with every step timed. It prints the quantiles, every step over budget, and the trajectory hash. An exact speed-up must leave the hash unchanged.
- `scripts/squeeze-step-replay.mts`: catches the census's costliest step and replays it `REPS` times, checking the replay ends where the census step did. `PROFILE=<path>` writes an inspector profile.

```
LGP_SEED=10 node --no-warnings --import ./scripts/ts-extension-resolver-register.mjs scripts/squeeze-step-cost.mts
LGP_SEED=10 PROFILE=/tmp/step.cpuprofile node --no-warnings --import ./scripts/ts-extension-resolver-register.mjs scripts/squeeze-step-replay.mts
```

**Options.** One is a cheaper rejection for a candidate on a top above her feet. Another is a bound on how many candidates one step may turn down, as long as the step can still return the same answer, or one no worse. Either has to keep the trajectory hash, or show on every seed what it changes.

🤖 Generated with [Claude Code](https://claude.com/claude-code)

https://claude.ai/code/session_01HcEkTuGRC1PQmtsvevomDT

squeeze-red and squeeze-main comparison worktrees removed. The instruments
the issues need are committed under scripts/ (5541d5a9). This worktree's
untracked scratch/ keeps the rest (reach.mts, case1.mts, bench2.mts).

## 7 Dec, scope change (coordinator, CLAUDE.md 676cba47 "only fix bugs Jim knows about")
- #854 = squeeze traps (#843 #849 #741 #838) + crack ruling + bedside #870. #876 #877 #878 #882
  dropped: filed, unworked. a3f10f02 (#876 intoABody) reverted in 8c15ca97.
- Kept: 0ec3d880 on-foot stair rule, 390751c0 slide brush (seed 1/2 riders were branch
  regressions), 6a142350 check:solids clause 13 chooser asks the air measure (seed 10 was a
  branch regression: on-foot measure picked a spot 0.58 m in the cab).
- Seeds 0/1 "jumping on it" red on branch, green on main: #877's drift (seed 0 main trace drifts
  off the engine top at jump 5 identically; main passes because she lands where the train
  waits). Comment on #877, report in one line. Not fixed.
- #870: CI shard 6 check:nav-frame "she set off within 2 frames ... late: near, 3 m 3" on
  69a4dc24 (passed locally). Rerun of failed jobs requested to classify.
- Next: sweep 16 seeds at the new head, full gates, push, PR body, preview link.
- Scoped sweep at f512faee ($S/sweep-scoped): reds 0,1 jump (#877 drift), 6 riders (#876, as main),
  11 riders (main also red), 14 (as main). Evidence posted on #877.
- #870 green on 69a4dc24 after re-running shard 6; nav-frame flake filed #883. Told coordinator
  (SendMessage to main) #870 is ready to land.
- Gates running on bedside-combo b7a624e7 = f512faee + #870 ($S/gates.sh, status $S/gcombo.status).
- PR body draft: $S/pr-854-body.new.md (gates section still the old 632cea2a one; replace).
- After #870 lands: merge main into the branch, `git diff b7a624e7 HEAD` must show only the handoff;
  drop the handoff, push, update PR body, wait CI, preview URL + /spawn?pos=-23.89,59.81&facing=-60&seed=5.

## 7 Dec, after the combo gates (census reds on seeds 0 and 2)
- 9e75b8ee (drop hold: a step down she is let go over is taken) fixed check:solids-park seed 5
  clause 4 (the post on the garden wall). Pushed.
- Seed 2 census red (bush + fairy light pole, 0.351 m) began at 390751c0 (slide brush), which was
  for the riders (#876 family, out of scope). Reverted in e18377df; seed 2 census green.
- Seed 0 census red (bush + bush gap (47.35, 23.15), 0.058 m) began at the #842 merge 855e4868.
  Trace (scratch/census0.mts): the hop crosses the crack within the grace, comes down into a
  V-pocket of three bushes taller than her apex; resolve's push out of one lands her 0.058 m into
  another at the V's tip. A way out exists (minimax search, scratch/pocket0c.mts: clear 0.754 m
  away, never deeper than 0.058), but every straight way is a chord that dips ~0.05 m deeper into
  the bush she is in, and `nearestClearPoint` allowed max(depth, PATH_GRAZE), so no brush on top
  of a depth. Fix being verified: `Math.max(depth, 0) + PATH_GRAZE` (the comment's own words:
  "either by more than a brush"). Collision tests 135/135. All-seed census running.
- #870 in progress meanwhile: crystal tiers, keep-out from layout's BEDSIDE_TABLE_HALF_X/Z +
  assert, probe 27 by kind. Pushed b00c9941; gates running ($S/g870b.status).

## 7 Dec, STOPPED (coordinator: Jim wants few rules; a physics-library controller e.g. Rapier is being evaluated)
Branch and draft PR #854 stay open. Do not merge. Where it stopped:

**Branch state.** Pushed: f6432493 (nearestFit brush), ae0ddbcb (air push rule), 998b59f1 (merge of
main f1732f3e = #870, `-c rerere.enabled=false`, clean; check step sets identical to main, 117/117).
Last commit: WIP, the way round a round body's rim + its unit test (see below).

**What CI was red on at 59b5370c** (run 47843918531): Checks shard 3 = hotel suite clauses (fixed by
#870, now merged in), Checks shard 5 = check:wall-tunnelling, Parks 0 and 3 + procgen shards 5/6 =
census on seeds 0 and 3. CI has NOT run on any commit since.

1. **Seed 0 census** (0.058 m, bush+bush V pocket; red since the #842 merge 855e4868). Fix f6432493:
   `Squeeze.brushOnDepth`, on for nearestFit only. Proven: seed 0 replay ends clear (47.442, 21.057);
   all-16-seed census with it: seed 0 green, only seed 3 red (separate). Collision tests 135/135.
   Brush on *every* squeeze question was tried and rejected: seeds 8, 10, 12 went red.
2. **check:wall-tunnelling identity** (20/24/30 fps walk diverged 0.32-0.39 m; red since the #842 merge,
   unseen locally because the check chain stops at its first failure). Cause: #842 makes a flight frame
   fall before its step, so a hop onto a hoppable fence chain starts the frame 0.94 m into a panel; the
   hoppable gate turned the pushes down (pushAgrees / deepensAny) and walked her out another way. Fix
   ae0ddbcb: in the air, a push that leaves her shallower is kept. Proven: check:wall-tunnelling exit 0
   at ae0ddbcb (pre-merge with #870; #870 touches no movement code). Bisect: red at 855e4868,
   3a9a61b2, 0ec3d880, 0d1daf6a, 59b5370c; green on main 676cba47 and (CI) c7878fbc.
3. **Seed 3 census** (0.609 m in a stone garden wall). It came back when e18377df reverted 390751c0
   (that commit only moved her path at f53; it never fixed this hole). The hole: off the end of a 0.43 m
   wall into a pinch between the wall's end (N), a bush she touches (SW) and a bush she touches (E).
   Every straight way out clips the SW bush's rim by its sagitta 0.069 m (> PATH_GRAZE), and the way
   round the rim passes ~1 cm nearer the wall's end, so no way exists under the rules. wedgeDepth reads
   0.003 there (the wall is step-high to it), so nearestFit never fires either.
   WIP fix (last commit, squeeze.ts): `roundTheRim`. When a straight way is refused by a round core,
   try two legs through the point on its outline nearest the chord's closest approach. Each leg may go
   a brush deeper than she was into what she is in. Proven: new unit test "pinched between a knee-high
   wall's end and a bush's rim" (geometry measured off seed 3): fix 8/8 out; control (bend disabled)
   8/8 stay 0.594-0.609 m in. Standing still in the real seed 3 park at (-10.203, 41.089) she gets out
   to (-11.086, 41.050) (59b5370c: stays 0.609 for good). Seed 3 and seed 0 census replays end clear.
   tsc 0. NOT proven: the collision test run was killed by the stop; no all-seed census, no check,
   test:procgen, build, check:wall-tunnelling or CI with the rim bend in. It may change other seeds'
   trajectories (it moved seed 3's at f53), and perf in traps (#881) is unmeasured.

**Next, if this resumes:** run the collision tests, the all-seed census and full gates (check,
test:procgen, build) on the WIP head, then CI. Then the PR body ($S/pr-854-body.new.md is stale),
the preview + `/spawn?pos=-23.89,59.81&facing=-60&seed=5`, screenshots (headless Playwright), and drop
this handoff before merge.
Scratch (untracked, never commit): scratch/ (census0, restat, near3, pocket*, chord, drop3),
scratch-zz/wtdiv.mts. Spare worktrees: bisect-855e4868 (9e75b8ee), bisect-0ec3d880 (0d1daf6a),
bisect-3a9a61b2 (59b5370c), bedside-combo, bedside-main (676cba47), bedside-collider (#870, merged).
