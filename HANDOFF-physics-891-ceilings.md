# HANDOFF: physics-891 ceilings (branch feat/physics-891-ceilings, off cdbe46f3)

Jim, 10 Dec 2026, on the hotel corridor's wall-top one-way: *"why does that room not have a ceiling? I think having a ceiling in all rooms solves this and others (not rendered)"*.

## What is in
- `src/world/ceilings.ts`: `addCeiling(physics, plan)`, the one owner. Underside derived: `max(wallTop + 1 cm, JUMP_APEX + KID_HEIGHT + JUMP_APEX + 0.1, plan.atLeast)` over the floor, then lifted 5 cm at a time over any solid the physics world finds in the slab (a doorway frame, a prop); throws at build time, with the numbers, if it would pass `wallTop + KID_HEIGHT - 0.1` (she would have room to stand on a wall top).
- Callers, each from its own layout: `hotel/interior.ts` (six rooms; floor plate + lift alcove; `floorPlateX` is the one owner of the plate), `library/room.ts` (reading room and den; the room's `atLeast` is the owl's cruise + her height), `arcade/room.ts`, `building/castleInterior.ts` (the two roofed storeys; `Shell.interiorSlabHalf`).
- Not: the castle roof garden (open air, keeps its guard); the reptile house (see below).
- Undersides on seed 5 (over the floor): hotel lobby 8.91, other hotel rooms 4.78, library room 5.42 (owl), den 5.21, arcade 4.83 (frame 4.8), castle mall 5.18 (door frame), great hall 4.78.
- `SOLIDS_PROVE=no-ceilings` (check:solids core) takes them out: corridor one-way 88 places and 153 `hotel wall` stands come back; with them: 0 and 0 (core run, seed 5: only clause 2's residue is red).
- check:library: casts from above start under the room's ceiling (`ROOM_CEILING_UNDERSIDE`); the leaf-open doorway control stands the girl away first (she was a body in the way: 3 of 3 -> 2 of 3 was the luck of the slide).
- check:hotel probe 27 classifies each ceiling.

## Reptile house: no ceiling, numbers
Walls 4.2 m, so the slab may be at most 4.2 + 2.12 - 0.1 = 6.22 m; the three arched ribs (x 588/600/612, z -618..-582) stand to 7.12 m (0.90 m higher), palms 5.5 m. A slab under the ribs' crowns cuts through drawn solids. Today no wall top is reached there (0 of 5 295 places). Jim's call.

## Reverts (item 4)
- Garden planter (9.2, 2.6) NOT reverted. With it back at z -0.6 and the ceilings in, the garden census is green (no roof reached, 0 one-way) but only because her 2.12 m on the privacy roof (2.64) reaches 4.76 m under a 4.78 m slab: 2 cm. The planter keeps that 0.3 m by design.
- Ocean partition 6.625, suite beds, snake grove: wedge traps, a ceiling does not touch them.

## Not mine, still red
check:library 4 (owl hops), check:hotel pet-bed family, check:exits (Next day pets, off-lattice park exit), check:tap-dash 13 (14 on the base), check:flat-primitives (ParadeMember.ts:722).
