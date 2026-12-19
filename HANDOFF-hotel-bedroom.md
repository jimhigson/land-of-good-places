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
- Beds x scaled (−16.05, −0.6, 16.5), z −6.425 (mid-room, 3.48 m behind head).
  Bedside = bed x + 1.5 (now derived).
- petBedSlots: PET_BED_WALKWAY = 3·PLAYER_RADIUS between furniture and pet beds
  and between pet beds (step = max(pitch, 2r + walkway)); outermost column hugs
  the wall if it would leave a strip narrower than a walkway.
- Crystals keep their corner offsets; wardrobe x 5.3, backZ −10.65.

## State
- [x] layout.ts
- [ ] interior.ts (lounge, bathroom, sconces) 
- [ ] tsc, check:hotel, check:exits, headless boot + screenshot, PR
