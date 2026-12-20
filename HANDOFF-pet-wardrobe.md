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

## Attach-point contract (for the Artist, art/pet-meshes)
- In an authored pet GLB, put named empties: `attach.hat` (child of the head
  node; origin on the crown, +Y up), `attach.torso` (child of the body; at the
  collar, +Y up), `attach.foot.L` / `attach.foot.R` (on the floor under each
  foot). `measurePetFit` uses them when present, measures otherwise.
- A garment mesh registers with `registerGarmentMesh(garmentId, shape, build)`
  (`src/art/models/petClothes.ts`); `build(fit)` returns an Object3D in the
  pet's own metres, origin at the attach point, +Y up, +Z forward. Ids are
  `PET_GARMENTS`' (petHat.bobble, petJacket.rain, petDress.party,
  petShoes.wellies, ...). Shapes: critter, ripika, puff, keebKerb, snake.
- Going live = delete `petClothesPreview.ts` and its callers' checks.

## State
- [x] state + save + store
- [x] petClothes.ts (shapes, garments, fit, dress, registry)
- [x] parade/peek/gondola wearing
- [x] wardrobe furniture + layout + errand
- [x] /hotel-pet-wardrobe deep link (stands her WEST of it: east hid it), tsc,
      build, headless shots (kitten then RiPika chose, came back dressed)
- [x] solidity probe with control (scratch, not committed: behind the flag
      no check sees the cabinet)
- [x] PR #992. Preview pr-992-17a4d1e loaded headless: the kitten came back
      in a hat and coat, no page errors.
- CI on 17a4d1e: mine were flat-primitives (fixed with flat-ok reasons) and
  check:exits (it now drives /hotel-pet-wardrobe), both in 899fa397c.
  Coplanar (the sticker-pen kitten seam) is main's, fixed by #989. Shards
  2/6/16/17/19 and the #605 partition crossing are red on #985/#989 too.
  The kitten's "0.63 m in a frame on its way to bed" (check:hotel): the
  pet-bed slots are byte-identical to main's; a control run on main is
  pending.
- Rebased onto main at b37a30690 (has the modelled critters #996, Trilla #999,
  RiPika #1000 and the hotel TV). Game.ts/main.ts/Hotel.ts conflicts were the
  two deep links side by side; I kept both. Re-measured the fit on all six new
  bodies (hats on crowns, coats under the chin, shoes on the floor, remove
  leaves nothing). Shot of RiPika dressed:
  $SCRATCH/hb/pw-ripika-12s.png.
- The big wardrobe moves to the NE corner in #1009, far from this one (x -1.0..0.4).
  When #1009 lands, rebase: petBedSlots' `clear` became per-row there, so
  `clearsPetWardrobe` goes into its new `clear(x)`.

## Paused (Jim, 20 Dec 2026). Exact next step
- #992 `feat/pet-wardrobe` @ (this commit), rebased on main b37a30690.
  CI on 7516c0ac2: coplanar pass, shard 4 pending at pause. Expect only main's
  pillar red there until #1004 merges. Earlier reds: render-budget arcade
  110048 > 106836 on the old base, not seen on newer main; recheck it.
- Next: when CI finishes, attribute any red (compare against #1004/#1009 on
  the same base), then get the preview URL, load
  `/hotel-pet-wardrobe?pet=ripika` and report. After #1009 lands, rebase and
  fold `clearsPetWardrobe` into the per-row `clear(x)` in petBedSlots.

