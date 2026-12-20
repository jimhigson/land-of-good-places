# HANDOFF — hotel bedroom 1.5× bigger (feat/hotel-bedroom-bigger)

Jim, 19 Dec 2026: "can get stuck in the hotel bedroom behind the beds … make this
space 50% bigger in x and y to make it less crowded".

## Root cause of the wedge (measured on main, layout numbers)
Middle bedroom with 2+ pets: pet beds stood 0.9 m off the human bed and 0.62 m
off each other (pitch 2.312, bed r 0.844) — gaps narrower than her 1.24 m. The
floor behind the bed head (1.9 m deep) was walled by the north wall, the bed and
a pet bed at each end. A bigger room alone would NOT open it: petBedSlots tiled
off the furniture, not the walls.

## Decisions
- Whole suite 1.5× in plan: halfX 14.8→22.2, halfZ 8→11.15 (hall stays ±1.7, so
  each half grows 6.3→9.45 m deep). Partitions x: −8→−12, 7.2→10.8.
  Bedroom doors ±10.4→±15.6; lounge door stays 4.4 (lounge group laid out off it).
- Beds x scaled (−16.05, −0.6, 16.5), z −6.35 (3.55 m behind head). NOT −6.425:
  that put check:hotel #605's "foot of the bed" point (bed z + 1.4) on a lattice
  cell inside the bed → route goal not reached → 2 problems. −6.35 ≡ old −4.85 mod 0.5.
  Bedside = bed x + 1.5 (now derived).
- petBedSlots: PET_BED_WALKWAY = 3·PLAYER_RADIUS between furniture and pet beds
  and between pet beds (step = max(pitch, 2r + walkway)); outermost column hugs
  the wall if it would leave a strip narrower than a walkway.
- Crystals keep their corner offsets; wardrobe x 5.3, backZ −10.65.
- Pet beds laid out by their DRAWN box (petBedFit().planBox, toy included), not
  the footprint radius: probe 27 caught the toy 0.232 m into the east wall.
- Painting moved to west along −8.0 (its stand spot was inside a pet bed).
- #605: the overflow pet (pet room) wakes >8 m (LOST_METRES) from her line in a
  side bedroom; the leash hopped it into her backpack and popped it out beside
  her while still drawn (ROOM_ASK 0.25 s < POP 0.34 s) — a drawn 9 m warp,
  toy.star#3 (-8.5,-9.6)->(-15.9,-4.3) local. Fix in ParadeMember:
  OUT_OF_BED_SECONDS = 10 after getOutOfBed, distance alone does not leash
  (stuck rule still does). Probe restored to main's (counts every step);
  only the CHECK_HOTEL_PETS knob remains in check-hotel.mts.
- ...but #605 still red after that: instrumented (DEBUG_PET, temp, not
  committed) — the STUCK rule, not the leash: the pet out of bed aimed at its
  route's first waypoint (nearest open lattice cell, round the bed's SW
  corner), walked 0 against the rim 0.5 s, backpack, popped out drawn.
  Fix 5da84c59e: hopOutOfBed hops EVERY waking pet out onto its run-up
  (walled-off beds: hopSpot as before). Both fixes needed.
- Rebased onto origin/main ce219d26a (clean) at 5da84c59e.
- BATHROOM KEEPS ITS OLD 6.8 × 6.3 m (z-run x −15.4 from 1.7 to 8.0, x-run z 8.0
  from −22.2 to −15.4; lounge alcove behind it). Grown 1.5× it failed
  check:exits (5 "off the lattice … a trap" round the pan): the privacy roof
  (2.42 m) is under KID_HEIGHT 2.12 + BUILDING_STEP_UP 0.62, so
  Physics.fitsAt/floorBelow from a step above is null everywhere under it
  (measured: from 0.62 null, from 0.05 → 0.010) and the room's middle was
  beyond SEARCH_REACH 4 m of anywhere else. Engine bug, side-found, NOT fixed
  here (fitsAt is used by procgen invariants) — file an issue.

## State
- [x] layout.ts
- [x] interior.ts (lounge telly/planters, bathroom, sconces)
- [x] tsc exit 0
- [x] CONTROL on main code + 12 pets: check:hotel exit 1, probe 31 "66 cells
      UNREACHABLE … centred on local (−4.45, −6.31)" = behind the middle bed.
- [x] after bathroom change: check:exits exit 0; CHECK_HOTEL_PETS=12 probe 31
      suite 0 unreachable (main: 66); check:hotel only red = #605 leash (above)
- [x] after leash fix: check:exits exit 0; check:hotel #605 still red (stuck rule)
- [ ] after hop-out + rebase: tsc, check:hotel, check:exits (tsc-5/hotel-5/exits-5.log)
- [x] issue #971 filed (put-down under low ceilings)
- [ ] vite build, preview :5874, boot /hotel-wardrobe?pets=6, PR
- [ ] delete scripts/_tmp-*.mts (untracked), remove both worktrees
Logs in /private/tmp/claude-501/s/721454580087/scratchpad/.
