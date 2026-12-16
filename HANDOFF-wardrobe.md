# HANDOFF — walk-in wardrobe (feat/wardrobe)

Jim, 16 Dec 2026: remove "Look" from the ☰ menu; instead a walk-in wardrobe in
her own room opens the character creator cut down to clothes only.

## Decisions (with reasons)

- **Her room = the suite's middle bedroom** (`MIDDLE_BEDROOM_INDEX`): "Next day"
  wakes her in its bed (`HotelInterior.wakeTomorrowBehindTheIris`).
- **Where:** NE corner of that bedroom, back to the north wall, open to the
  south (+Z) — the camera looks north-west, so a south-facing opening is seen
  straight into. Costs the middle bedroom's east pet-bed column (8 → 6 slots);
  `petBedSlots` keeps every slot clear of the wardrobe and its apron.
- **Clothes = what she wears:** outfit, shoes, hat, glasses, backpack. Not
  skin, hair, eyes, name, pet.
- **Height 2.8 m** so the suite ceiling (~4.78 m) leaves no room for her
  (KID_HEIGHT 2.12) on its top. Inside clear height > 2.12.
- Walk-in trigger = `bandWalkedThrough` of the interior band (swept, like
  doorways). On "All done!" she is teleported to the stand spot in front,
  facing into the room, and the save is flushed.
- Deep link `/hotel-wardrobe`: in the bedroom, at the stand spot, facing it.

## State

- [ ] Look pill removed (Hud.ts, Game.ts, style.css)
- [ ] CharacterCreation wardrobe mode + store.changeClothes
- [ ] layout + model + placement + pet-bed slots
- [ ] trigger + step-out + deep link
- [ ] check:hotel probe 35 (solid / enter+leave / reachability with control)
- [ ] draft PR, preview link, screenshots
