# HANDOFF — #891 body, round 2 of reds (feat/physics-891-body2)

Worktree `.claude/worktrees/physics-891-body2`, off origin/feat/physics-891
c00e9ca8. Brief: coordinator's 5 items (pushOut through walls; parade
form-up on her + train step-off; walk-reach honest-climb; doorframes from
take-off; check:solids core clause 2 / 7 / sofa / lift-start one-ways).
Do not touch Physics.clearAt, slide cameras, parks/. Merge
origin/feat/physics-891 hourly. Seed 5. Logs: session scratchpad `b2/`.

## Findings
- Item 1: a bare bench (scripts/physics/shove-wall.mts: wall 0.1/0.4 m,
  her 0-5 cm off it, pet 0.55-0.86 m overlapping 5-60 cm, slant 0-50°, at
  the origin and at (-588, 860)) does NOT reproduce: 0 of 720 into the wall;
  control 0 of 720 left in the pet. castAlong does stop at a wall within its
  skin. Baseline check:exits running to find the real mechanism.
  Bench extended to gaps 0 / -3 / -8 mm (her already in the wall's skin): 0 of
  1260. The real one (check:exits trace, `EXITS_TRACE=x,z`): hotel.garden walk
  from (-588.50, 1646.75), heading 135°: still for 0.8 s, then ONE afterStep
  pushOut moves her (0.027, 0.001, 0.276) into the "hotel wall" with the
  Keeb-Kerb round her. Next: that wall's collider shape (trimesh/compound?).
- Item 3 (walk-reach) ROOT CAUSE = the instrument: the ground under her was
  cast from 2 m up WORLD y at her (x, z); on the planet that ray comes down
  2 sin(lean) m off her middle (0.35 m at the bridge) and reads the step
  beside her. Cast down her own column: 52,238 -> 32, and those 32 are her
  feet ABOVE the tread under her middle (by <= 0.330 m: her round bottom on
  the nose of the next stair, castle entrance steps). Clause restated: refused
  = UNDER the surface by > ON_IT; "past it" counted + said. Plain run exit 0.
  Proofs: MEASURE_WALK_REACH_COLUMN=world-y (old ray), MUTATE=no-step.
- Item 4 (doorframes) DONE 239c4bfc: clause measured from take-off; castle 0
  changed (6 excused, take-off 0.21-0.38 m); DOORFRAMES_PROVE=takeoff-from-floor
  -> 6 of 156, exit 1.
- Item 5 clause 7 ROOT CAUSE = the instrument: her body is held 0.629-0.630 m
  off the leash's face (measured, every one of the 83), but the gap was read
  on the grass IN PLAN, where the ground leans 23-26° (x cos) and her height
  projects in (x R/(R+h)): 0.54-0.57. Restated: her bottom sphere's middle
  against the edge's own face (the plane through the planet's middle and the
  edge tangent). SOLIDS_EDGE=plan asks the old way (red).
- Item 2 plan (patch at scratchpad b2/parade-room.py, not yet applied):
  CrowdBody.putDownIfRoom (never stands it inside anyone); a member with no
  room waits in her backpack (body off, popped away), asks every 0.25 s at
  its place in the line, pops out when there is room.

## State at ~13:30 (commits up to the census-home one)
- Item 1 FIXED (CharacterBody.pushOut slides off what she touches within
  2 skins; boxed in, she stays). Bench grazing slants 80-85°: 3/2520 -> 0;
  real hotel garden corner probe (scripts/zz/wall-shove.mts): 1/720 -> 0.
- Item 3: walk-reach restated + proven. Own column: 52,238 -> 0 "under";
  plus "held 0.2 s at an honest rise ahead" (stall); people taken out (a crowd
  child on the station platform held her 556 frames). no-step mutation red
  (5,286 per-frame before the 0.2 s rule). Final runs: b2/wr-held*.txt.
- Item 5 clause 7 FIXED + proven: 0/256, nearest 0.63 m (= radius + skin);
  SOLIDS_EDGE=plan 83/256 red; SOLIDS_PROVE=no-bounds 253/256 red.
- Item 5 clause 2: index before the census (1176/1559 were "nothing drawn"
  because the game draws only her space). Rerun pending: b2/solids-core-hc2.txt.
- Item 5 one-ways: census home rooted at start + its lattice neighbours
  (ocean home was 1 of 1169: start 0.4 m off the lattice at the lift).
- Item 5 sofa: arms lowered to BUILDING_STEP_UP - 0.05 (VISIBLE change,
  dressing.ts). Faces at 0.88 (seat 0.5 then back 0.92) "walked up": a
  two-step staircase, an instrument question, not decided yet.
- Item 2: parade wait-for-room applied (committed WIP); check:exits and
  check:solids-park (train) runs still to do.

## State at ~15:00
- Clause 2 correction: the "index before the census" idea was WRONG (my probe
  accepted the floor as a hit); undone. Real cause: her capsule rests on an
  edge with its middle off the top (feet in air). Restated: asked where her
  body rests on it (within 0.6 m), counted. 1176 -> 296 (883 perches). Left:
  wedged in gaps narrower than her (castle crates x34 at (581.5,608.0), roof
  battlement crenels x66), ~100 hotel cases untriaged. SOLIDS_DRAWN=feet-only
  = old way.
- Clause 9 instrument: up = up onto its top there (within 0.1 m). Sofa still
  2 stopped / 6 walked up (seat then back: two real steps) / 3 two answers.
  Arms lowered to 0.57 measured 4->2, 7->3, 6->6: reverted (visible, not
  settled: Jim's call).
- Census home fix: ocean home 1 -> 1147 of 1169, corridor 1 -> 425 of 704;
  corridor now 88 places "jumped to, cannot walk back" at (-595.00, -0.13,
  1115.00) (lift pit?) untriaged; lobby 34 (front door band) unchanged.
- check:solids-park (SKIP_CENSUS): train clauses still 3 red. Standing on it:
  she ends INSIDE carriage 1 (put on its 1.86 m top, found at the line's
  middle 20 s later) with mouse + kitten; carriage 2 bunny in her way. Fix
  idea (not done): Jim's pets-on-rides ruling — aboard the train her line
  waits in her backpack but one (the wait-for-room mechanism can carry it).
- check:exits after pushOut + parade: 8 -> 12 problems ("inside something"
  2 -> 0, suite door gone; NEW: 5 off-the-lattice walk-aways 0.38-1.16 m,
  hotel.garden painting, Next day arcade pets, 1.27 m frame at hotel
  breakfast waking). A/B running in worktrees body2-ab-noparade /
  body2-ab-nopush (logs b2/exits-noparade.txt, exits-nopush.txt). REMOVE
  those worktrees when done.
- A/B on check:exits (seed 5): baseline 8; pushOut-slide + old parade 13;
  old pushOut + new parade 9 (inside 1, suite door 0.48 still); both 12.
  The slide caused 4 new walk-away fails (boxed in among her pets) -> now
  slides off solids only, not people (bench still 0/2520, control 0/2520).
  "Next day: pets did not follow" moves between places run to run (1-3 in
  every variant incl. baseline) - not caused here. A/B worktrees removed.
  check:doorframes exit 0 on the final body. Final check:exits run:
  b2/exits-after2.txt.

## ~17:00: ghost put-downs (root cause of item 2's "pets on her")
- Rapier queries read a BVH only a step (dt > 0) rebuilds: a collider moved
  by setTranslation is found NEITHER where it was NOR where it is until the
  next step (scripts/physics/query-after-place.mts, exit 1 if that changes).
  So after her teleport/put-down her pets' put-downs (standingSpot) did not
  see her: placed inside her, the next step shoved her 0.9-1.3 m (off the
  carriage; check:exits' 1.25-1.28 m frames). Fix: CharacterBody.place (>
  0.25 m) / setEnabled(true) -> Physics.notePlaced; Physics.flush runs a 1 us
  stepWorld with free (slide) bodies restored (seePlaced, ~10 us). clearAt
  untouched.
- check:solids park (SKIP_CENSUS) with it: station clause green; standing on
  it: NOT-on-it gone (7 spots, all stay on); 2 still cannot step off (carriage
  1 at 1.86 m: touching "railway corridor (not drawn)", nothing in her way,
  does not move; carriage 1 at 1.02: blocked by the carriage's rim 0.20 m
  over her feet); jumping on it: carriage 2 only 3 jumps in 12 s (needs 5),
  line in backpack, so a body/carriage-top issue.
- Give-way (companion in front of her while she is held up -> backpack):
  first version read player.velocity (written back to what she got) and
  never fired (check:exits identical). Now Player.wantedWalk + her motion
  since the parade last looked. check:exits run: b2/exits-seen.txt.

## ~17:45: check:exits 15 -> 7 (baseline 8)
- With ghost put-downs seen + give-way on her wanted walk: every off-lattice
  walk-away fail gone (incl. baseline's park 0.50 m / lobby 1.11 m), suite
  door, breakfast chair, library cushion gone; inside 0. Left: router
  agreement 1 of 3081 (baseline); "Next day: pets did not follow" x5 (flaky
  in every run incl. baseline, 1-5, pets 6-9 m behind after 3 s at 10 fps
  ticks); longest frame 1.10 m at the Reptile House void backstop (was 1.25
  hotel cafe / 1.28 baseline).
- check:doorframes exit 0; shove bench 0/2520; solids core hotel+castle same
  8 reds as before (sofa numbers back to original: 4 stopped / 7 two answers,
  arms reverted).

## Round 3 (coordinator: collision regression, then items 1-7)
- test/collision regression (radialFallBesideLean 120 fps downhill set
  down 0.0089): standing still she sank into the KCC skin and pushOut kicked
  her out; fixed in the body with CharacterBody.restOnSkin (ef5eb64c): 48 + 1
  expected fail. Run `pnpm exec vitest run test/collision` before every push.
- Item 6 (96b35fe7): companions step aside for anyone whose way they block.
  CharacterBody.personAhead -> Physics.noteHeldUp (held to < 1/3 of wanted
  stride by a person met against the walk, cos >= 0.2); ParadeMember.stepAside
  across the walker's way, 1.2 s, else backpack after 0.4 s. check:library:
  Juno 13.6 s / Lark 13.8 s / Fenn 11.9 s; red with
  LIBRARY_CHECK_MUTATE=no-step-aside: Juno NEVER, Lark NEVER (STEP_ASIDE
  switch in ParadeMember). Parade + NAV REBUILDS probe share one lattice.
- Item 1 (Next day pets): NOT the backpack catch-up (tried "left behind 3 m
  for 1 s -> backpack": put pets on the railway/inside things, reverted).
  NOT random: three runs of one build (b2/exits-r1/r2/r3) give byte-
  identical failure lines (md5 5bfc27af...); Math.random only drives faces
  and peeks. The set moves with any code change because pets jam:
  (a) her line after waking is short (formUpBehind ~1 m off the mattress),
  so every place past it is the trail's first crumb, on the bed she woke on:
  all six aim at one point and climb the bed together (bunny stood on the
  kitten); (b) NAV: her lattice has a node at (-598.75, 0.50, 1375.25) on the
  suite's lamp-topped bedside table (box x -599.18..-598.62 z 1374.90..1375.40,
  lamp x -599.09..-598.71) where no body can stand (floorBelow none) - Keeb-
  Kerb routes over it and is held there for good. Tried and reverted:
  backpack catch-up when 3 m behind for 1 s (pets onto the railway/inside
  things); "never walk back along her line" (5 mornings red, worse).
  EXITS_PETS_TRACE=1 prints routes, contacts and lattice levels.
- Item 5 (longest frame, 0.99 m at the Reptile House, 584.49,-582.95,
  heading 135°): check staging. walkOut put her back on her spot for each
  heading with position.set (< TELEPORT_GAP, so the parade did not call it a
  teleport) - into the kitten that had followed her over it; pushOut put her
  out 0.9 m in one frame. Fix: Parade.formUpAroundHer (public, = the
  teleport catch-up), called by walkOut at each heading once her body is
  there (walkAway only): longest frame 0.99 -> 0.486 m (b2/exits-formup2).
  It surfaced two real cases the stale line hid: the park exit (-15.13,
  -53.99) put down at (-16.36, -55.04) walks only 1.48 m (her line formed up
  round her in a cramped spot), and the library cushion-3 "Sit down": Little
  Kitten came back out inside something at (-593.81, 0.33, -608.07) (also
  seen with the backpack catch-up: a putDownIfRoom hole). Next day 4 -> 7
  (chaotic, see item 1).
  check:exits now names the longest frame's heading/moment/from/to/round her.
  EXITS_TRACE=x,z[,k] now prints every frame of that walk, as its doc said.
- Item 2 (train), check:solids-park SOLIDS_SKIP_CENSUS=1 + scratch
  STEPOFF_TRACE (uncommitted): carriage 1 at 1.86 now steps off fine.
  Carriage 1 at 1.02: she does not move at all; first frames her controller
  meets Little Bunny (stood 0.58 m higher, on the engine end) head-on, then
  only "train carriage" with normal (-0.40, 0.83, 0.38) - a chamfered rim
  face 48 deg from her up on the sphere (climb limit 50): stopped dead.
  A plain thin rim 0.1-0.3 m with a drop beyond is stepped over at every
  thickness/clock (scripts/zz/rim-step.mts). Carriage 2 at 1.34: same rim
  face (n 0.35, 0.94, 0.02), 0.5 m then stopped. "jumping on it": every
  carriage top passes now (carriage-2 count fixed); red only because no
  engine top qualifies ("NOTHING ON THE ENGINE ASKED", unchanged since
  before). "walking into it moving": it never came by moving (NOTHING ASKED).
