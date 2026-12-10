# HANDOFF: physics-891 clause 2 (branch feat/physics-891-clause2, off 6a2d5b44)

Brief (coordinator, 10 Dec 2026): (1) reptile house ceiling with a named out-of-reach allowance; (2) put the garden bathroom planter back; (3) check:solids core clause 2 (drawn tops), 120 places left: castle roof battlement 66, library lamps 19, reptile enclosures 32, chest 1, crystals 1, RiPika statue 1.

## 1. Reptile hall ceiling (done, pushed)
- `ceilings.ts`: `CeilingPlan.outOfReach: {what, why}[]` (named solids the slab may pass through) and `CeilingPlan.asHighAsAllowed: string` (reason; the slab stands at `ceilingWallBound`). `Ceiling.passesThrough` says what it went through; `ceilingOf(collider)` is the registry checks use.
- `reptileHouse/hall.ts` `addHallCeiling`: slab over the floor plate (`REPTILE_FLOOR_APRON`, `REPTILE_RIB_SOLID` named once in `shell.ts`), underside 6.22 m (= wall 4.2 + KID_HEIGHT - 0.1), through the three ribs (crown 7.12) only.
- WHY it is as high as allowed: she walks up Noodle's coils to feet 2.51 m (census), so her hat from a jump there is 2.51 + 1.28 + 2.12 = 5.91 m; the module's furniture rule (4.78 m) would have been 0.4 m under it. 6.22 leaves 0.31 m.
- Her reach is not derived at build time (a flood of tops over AABBs explodes through the 3.1 m pier cases and the walls; the census is the instrument). `check:solids` clause 14 measures it, asserted for ceilings that pass through something, noted for the rest. `SOLIDS_PROVE=low-ceilings` (slab 1.5 m lower) turns it red: hat 5.72 m, 1.00 m through.
- `check:reptile-house` "THE CEILING": one ceiling solid; underside within [floor bound, wall bound]; the slab is inside the ribs and nothing else (control: a slab 1 m lower names 6 palms); all 5 wall solids under its plan; wall tops: control (shell alone) room for her on 82 of 82 places, with ceiling 0 of 82, real ceiling removed 82 of 82.
- Census, reptile only (SOLIDS_SPACES=reptile): ceiling in vs `SOLIDS_PROVE=no-ceilings`: identical (5295 places, 5063 home, 37 landings, 765 metre-squares; no roof reached; 0 one-way; clause 2 the same 32). The hall had no wall-top problem; the ceiling is for Jim's ruling (every room), not a fix.

## 2. Garden planter (see below once run)

## 3. Clause 2 (see below once run)
