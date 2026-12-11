# HANDOFF — #891 step 2, the hotel's solids from its drawings

Branch `feat/physics-891-hotel`, worktree `.claude/worktrees/physics-891-hotel`,
rebased onto `feat/physics-891` at 2f24e66a. Spec: `HANDOFF-physics-891.md`,
"Brief: making every solid from its drawing (step 2)". Files: `src/world/hotel/*`
and the probe `scripts/physics/hotel.mts`. No PR, no merge: the coordinator
merges. **State: done.** Every builder is converted, the probe passes with its
controls, and `tsc` exits 0.

## Converted (old registrations kept exactly; the physics solid added beside each)

- `interior.ts`
  - `buildRoomShell`:
    - each floor slab: `'mesh'` ('hotel floor')
    - each wall and lift-alcove wall: `'box'` ('hotel wall')
  - `partitionRoom`: `'box'` ('hotel partition').
  - `fitLiftAlcove`:
    - the car's floor, shell and rail: `'mesh'` ('hotel lift car')
    - the architrave and sill: `'mesh'` ('hotel lift frame')
    - the car is static: it is a portal lift (`HotelLift`), and no car travels. Its doors slide, so they are skipped.
  - `buildMezzanine`:
    - the gallery deck and the landing: `'mesh'`
    - each flight's treads: `'mesh'` ('hotel stair')
    - each flight's stringer, rail, balusters and newel: `'mesh'` ('hotel stair flank'), through `solidFlight`
  - `dressMezzanine`:
    - rails: `'box'`
    - newels: `'hull'`
    - landing nosings: `'box'`
  - Garden rose arch: `'mesh'` of its timber only (`trellisArchTimber`; the rose tufts are left out).
  - Privacy roof: `'box'`.
  - Suite lock: a `'box'` from the drawn door while she has no key. `update()` removes it when the key arrives (`suiteLockSolid`).
  - Pet statues: hull of the plinth, plus hull of the pet (`solidAs`).
  - Beds and the pet bed: `'mesh'`, because the pet bed's canopy is over the cushion.
  - Bedside tables carry `what`.
- `place.ts` `HotelProps.place`: every solid prop is solid as drawn (`solidAsDrawn`). The parts are chosen in this order:
  1. `plan.solidAs` (named parts)
  2. `plan.drawn` (box for a BoxGeometry, hull otherwise)
  3. the whole prop (`plan.shape`, else hull for a round plan and box for a square one)
  - Model-less `footprint()`s make no physics.
- `dressing.ts`:
  - `sofaPlan` is `'mesh'`, so she can sit in its seat.
  - `trellisArchTimber` added.
- `Hotel.ts`: the tower is one `'mesh'` of `tower.root.children`, taken before the sliding doors join the group. It is flushed at World finish, before `batchParkStatics`.

## Numbers

### `marches.mts --owner=hotel`

| Kinds | Stopped | Onto | Through | No floor | No clear start |
|---|---|---|---|---|---|
| Before: 319 solids, 10 kinds | 0 | 0 | 0 | 416 | 0 |
| After (upstream instrument) | 221 | 15 | 9 | 124 | 47 |

### `scripts/physics/hotel.mts` (seed 5)

Run `--control` first:

- **Control:** every collider but the floors is off. 3126 walks put her body in drawn geometry, and only floors' own sides stop her (stairs 342, gallery deck 7, lift car 1).
- **Real run:** 0 through. 217 are "past old edge": 80 under the gallery (props on the deck whose old solid had no base and stood down to the lobby floor) and 137 at the tower (its old circles are much fatter than the drawn crystals' feet).
- **Floors:** 0 holes, out of 13227 points.
- **Doorways:** 23 doorways, 190 walks, 0 short. Four offsets at a jamb have nowhere clear to start.
- **Suite lock:** with the lock on she stops at −1.07 m, in the refusal band. Unlocked, she crosses the portal.
- **Interact zones:** 36 of 36 reached. Worst 2.07 m.
  - Controls: with everything off, every zone is reached. With the bathroom door walled, its zone is lost.
- **Stairs:** all 3 flights climbed. The outer side holds her 8 of 8 times. The inner side holds her 0 of 8 (see below).
- **Balustrades:** 0 of 24 fell. Control: 34 of 40 fall.
- **Tower:** nearest approach away from the door is 4.04 m. 0 traps. The door band is crossed.

## Findings (report, not fixed)

- **The inner side of each curved flight is drawn as a curb.** It is a stringer and cap 0.1–0.3 m above the treads, with no balustrade. The old engine had an undrawn wall there, up to handrail height. She now steps off it into the stair's eye 8 of 8 times, with drops of up to 2.7 m.
- **She now climbs furniture by stepping.** Her step is 0.62 m, which takes her onto chairs (seat 0.45 m), and from a chair onto tables. Measured "onto": bedside tables, breakfast tables, chairs, sofas, stair flank, beds.
- **Things drawn but not solid that come into her body:**
  - Sconces at head height, 1.58–2.12 m, up to 0.14 m into her.
  - Windows and portholes, up to 0.14 m. The old engine kept her further off these walls.
  - Garden flower tufts: deliberately not solid, as the code says.
  - Pond rim, 0.16 m high.
  - The suite's rainbow stripe decals, 0.08 m.
  - Lift doors, which move.
- **Garden rose arch art bug.** Its hoop is drawn in the y–z plane across the lane, not between the posts. The lower arc is at 1.79 m, so the arch as drawn blocks the middle of the lane.
- **Lift sill gap.** There is a 0.26 m gap between the car floor and the sill. She stands across it; a smaller body may not.
- **The pet bed is no longer standable,** because its canopy is 0.98 m over the cushion.
- **Instrument (`marches.mts`, shared, not mine):**
  - Infinite-top solids start a walk on a wall top.
  - It cannot tell an old solid that was fatter than its drawing from a hole.
  - The tower is always `no floor`.
  - `hotel.mts` handles each of these.
- **Shared scratchpad:** keep files in `scratchpad/hotel/`.
