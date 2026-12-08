# HANDOFF — #891 step 2, the castle's solids from its drawings

Branch `feat/physics-891-castle`, worktree `.claude/worktrees/physics-891-castle`.
Spec: `HANDOFF-physics-891.md`, "Brief: making every solid from its drawing".

## Approach

- **Mark where drawn, register in one place.** `src/world/building/solidMarks.ts`:
  a builder calls `markSolid(mesh, shape, what)` (or `markSolidInstances`) on
  the drawn object as it builds it; `Building` (and `furnishCastle` for the
  lazy interior) calls `registerMarkedSolids(collision.physics, root)` once the
  tree is built. Why marks and not `collision.physics.solid` inline:
  `BuildingShell`, `dressDeck`, `dressCastle`, `buildKiosk` are built by check
  scripts with no collision world at all, and `Shell` is a field initialiser
  that runs before `Building` has its `collision`. Registration is idempotent
  (a mark remembers its `Solid`), so re-walking a floor group after the lazy
  furnish adds only the new marks.
- `doorFrames.ts` is shared (hotel, library, reptile house): it registers its
  own physics solid inside `registerDoorFrameSolids`, so every room gets it.
- Old registrations untouched (step 7 deletes them).

## Measurements (seed 5)

`scripts/physics/marches.mts --owner=castle` (6 solids a kind, 8 bearings):

| | stopped | onto | through | no floor | no clear start |
|---|---|---|---|---|---|
| before | 0 | 0 | 92 | 644 | 0 |
| after | 283 | 246 | 39 | 112 | 56 |
| `--control` | 0 | 0 | 92 | 644 | 0 |

`--control` keeps only `ground`, so it drops the castle's floors too and
reproduces "before" exactly. `scripts/physics/castle.mts` runs the control the
castle needs (every castle solid off but its floors): 1759 walks with a floor,
through 888, under a band 196, onto 608, stopped 67 — all 67 at the rim of a
kept floor (deck ×62, porch ×5), none at anything else.

`castle.mts` (all 234 solids, exit 0): doorways 27/27 walks through, each
control (opening shut) 3/3 stopped; flood from the lift reaches every keep-out,
free seat stand spot, the car, the porch and the slide pad on all three floors
(27/27, 5/5, 11/11), both controls red as they should be; march 1872 walks:
stopped 482, onto 1118, through 33, under a band 27, no floor 93, no clear
start 119.

### The 33 left `through` (`castle.mts --list`): none is a hole in a drawing

- **castle tower ×9, curtain wall ×5**: the old footprints are plumb (shear 0)
  at the foot; the drawn towers and walls lean with the castle — a tower's axis
  moves 2.65 m in plan over its 10.6 m shaft. She is standing on the drawn roof
  deck (or a tower's own cone roof, or falling past) 1.0–1.9 m from the nearest
  drawn wall/tower.
- **curtain wall ×3** at (-42.58, -25.59): the old **lobby back wall** behind
  the facade door, which was never drawn. Not converted (see below).
- **roof deck ×14**: she stands on the drawn deck 0.10–0.14 m under an old
  2 m tile's top — the tiles step, the drawn deck is a smooth leaning plane.
- **throne back ×2**: standing on the drawn throne, 0.13–0.19 m under the old
  back box, which reaches forward over the seat; the drawn back is 0.41 m behind.

`marches.mts` (the coordinator's file) has a blind spot this found: a
footprint thinner than 0.5 m can never come out "through" (depth > 0.25 is
unreachable), so its "stopped" can be a walk that reached the middle (throne
back, shop counter, woodpile, storey wall). `castle.mts` also counts reaching
the middle; `marches.mts` does not. It also starts her 2 cm over a floor,
which on the facade's leaning roof deck is inside it (390 of 474 roof-deck
walks "no clear start"); `castle.mts` starts 15 cm up.

## Not converted / for the coordinator

- Moving, skipped: lift car doors, trampoline pad, wild pets, roof clouds,
  ball-pit balls, the slide ride.
- Drawn, solid-looking, never solid (report only): slide's roof mouth, roof
  planters (both copies), the facade's roof pavilion, porch posts and roof,
  lift car walls/architrave/sill, window frames, ceiling beams, toilets, kiosk
  back panel/shelves/stall dress, ball pit wall and rim, roof meadow mounds,
  courtyard emblem, rose window, tower masts/finials/pennants.
- Never drawn but solid in the old engine: the facade's lobby back wall
  (`registerFacadeCollision`). Without it she can walk on into the facade's
  walled courtyard during the iris.
- `slide leg` is owned `castle` but lives in `world/slide/` (park agent's).

## State

- [x] shell (floors, walls, roof), facade, lift car floor, porch — `b3a037bc`
- [x] dressing (benches, planters), decor + banquet, kiosks, door frame, ball pit — `4703a81b`
- [x] castle probe (doorways, flood, march + control) — `6334953a`
