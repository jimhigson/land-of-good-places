# HANDOFF — pet wardrobe (feat/pet-wardrobe)

Jim, 20 Dec 2026: *"have a smaller [wardrobe] for the pets. The pets choose
their own clothes themselves. They don't start with clothes but they can choose
jackets and hats in their wardrobe. And where suitable, shoes. They can also
choose dresses."*

**Behind `/hotel-pet-wardrobe` only** until the Artist's meshes land
(art/pet-meshes): the furniture, the errand and every drawn garment check
`petClothesLive()` (`src/state/petClothesPreview.ts`). Outfits persist in the
save regardless (`InventoryItem.outfit`); old saves load with none.

## Decisions
- Where: north wall of her (middle) bedroom, behind her bed's head, same wall
  line as her wardrobe (`SUITE_PET_WARDROBE` in layout.ts). Faces south, into
  the camera (yaw 45°: it sees south/east faces). Not the NE corner: the east
  divider hides anything within ~1.6 m of it. Pet beds keep clear of it.
- Suitability is per **body plan** (`PetBodyShape`), the Artist's own split:
  critter (bunny/kitten/mouse) and RiPika: hat, jacket, dress, shoes; puff and
  Keeb-Kerb: hat, shoes; snakes: hat.
- Outfit: hat + jacket-or-dress + shoes where suited. Dress sometimes replaces
  the jacket (both wrap the torso).
- Attach points: named empties `attach.hat`, `attach.torso`, `attach.foot.L`,
  `attach.foot.R` in an authored pet win; primitive pets are measured
  (`measurePetFit`). Authored garments drop in through
  `registerGarmentMesh(garmentId, shape, build)`; placeholders otherwise.
- Errand: the banquet's table-place spring, routed on the NavGrid
  (`PetTablePlace.routed`), browse pose (head up, not in a bowl).
- Drawn everywhere via `dressPet`: parade member (live re-dress on change),
  backpack peek (outfit per catalogue id), ferris gondola.

## State
- [ ] state + save + store
- [ ] petClothes.ts (shapes, garments, fit, dress, registry)
- [ ] parade/peek/gondola wearing
- [ ] wardrobe furniture + layout + errand
- [ ] /hotel-pet-wardrobe deep link, tsc, build, headless shot, PR
