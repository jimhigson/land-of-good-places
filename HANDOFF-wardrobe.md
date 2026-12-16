# HANDOFF — walk-in wardrobe (feat/wardrobe)

Jim, 16 Dec 2026: remove "Look" from the ☰ menu; instead a walk-in wardrobe in
her own room opens the character creator cut down to clothes only.

## Decisions (with reasons)

- **Her room = the suite's middle bedroom** (`MIDDLE_BEDROOM_INDEX`): "Next day"
  wakes her in its bed (`HotelInterior.wakeTomorrowBehindTheIris`).
- **Where:** east end of that bedroom's north wall (x 5.3 local), back to the
  wall, open to the south (+Z) — the camera looks north-west, so a
  south-facing opening is seen straight into. Costs the middle bedroom's east
  pet-bed column (8 → 6 slots); `petBedSlots` keeps every slot clear of the
  wardrobe and its apron (`wardrobeKeepClear`).
- **Clothes = what she wears:** outfit, shoes, hat, glasses, backpack. Not
  skin, hair, eyes, name, pet.
- **No roof, walls at SUITE_PARTITION_HEIGHT (2.2 m)** — a roofed 2.8 m
  cabinet was tried first and read from the game camera as a cream box (roof
  hid the clothes). Nothing spans the mouth (a lintel would bump her head).
- Walk-in trigger = `bandWalkedThrough` of the interior band (swept, like
  doorways). On "All done!" she is teleported to the stand spot in front,
  facing into the room, and the save is flushed.
- Deep link `/hotel-wardrobe`: in the bedroom, at the stand spot, facing it.

## State

- [x] Look pill removed (Hud.ts, Game.ts, style.css)
- [x] CharacterCreation wardrobe mode + store.changeClothes
- [x] layout + model + placement + pet-bed slots
- [x] trigger + step-out + deep link — verified headless on :5947: walk in
  opens 5 tabs (Outfit/Shoes/Hat/Glasses/Backpack), no name box; All done
  puts her at the stand spot facing the room in the new colour, save written
- [x] check:hotel probe 35 (solid / enter+leave / reachability with control).
  Green: 64 marches, worst -1.0 cm; walked in said 1x, out 0x; inside walks
  out (mouth-board control: no); 969 -> 938 cells, 0 lost away from it
  (doorway-board control: 141 lost). Red, against this geometry (wardrobe
  x 5.3, backZ -7.5, 2.2 x 2.0 x 2.2 m, doors reach 1.0 m):
  `CHECK_HOTEL_REMOVE='hotel wardrobe'` 64/64 marches inside;
  `CHECK_HOTEL_PROVE=wardrobe-shut` said 0x, inside does not walk out;
  `CHECK_HOTEL_PROVE=wardrobe-spill` 12 cells lost, stand spot cut off.
- [x] check:coplanar: back rainbow inset 4 cm (flush/1 cm both flagged)
- [x] PR #927 (ready, not merged — Jim has to see it). `pnpm run check` exit 0
  on b92a6aa, `test:procgen` exit 0 (same src), all 54 CI checks green.
  Preview `/hotel-wardrobe` loaded headless: walk-in opens the 5-tab screen,
  All done closes it, menu has no Look. Remaining: Jim's eyes.
