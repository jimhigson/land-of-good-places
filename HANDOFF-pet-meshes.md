# HANDOFF — pet meshes (3D Artist)

Branch `art/pet-meshes`, worktree `.claude/worktrees/pet-meshes`.

**Ask (Jim):** pets choose their own clothes (jackets, hats, shoes where feet
suit, dresses) — an engineer builds the wardrobe; this branch is the art.
Remodel every primitive-built pet as a real authored mesh, then model the
clothes fitted to each pet body. Kitten keeps its approved pointed ears with
pink insides exactly.

## Plan / order
1. Pipeline + bunny, kitten, mouse (one shared "critter" body + head; per-kind
   ears and tails). PR 1.
2. Trilla (puff) — also the puff hat and the backpack puff. PR 2.
3. RiPika. PR 3.
4. Clothes per body shape (critter, puff, RiPika, Keeb-Kerb). PR 4+.

## Decisions
- Blender headless, `art/blend/pets_*.py`; numbers in `pets_constants.py`.
- Read synchronously like `kid.glb` (`art/style/glb.ts`'s `readGlbParts`), so
  `createPet()` stays synchronous for every caller. Colours, outlines and
  faces stay in TS (`pets.ts`).
- Face baked into the head mesh's own UVs (`createBakedFace` with
  `uvsAuthored`), textures cached per kind, material per instance.
- Each colour is its own node (reader wants one primitive per mesh).

## Tools
- `pet-samples.html` (dev page): `/pet-samples.html?pets=bunny,kitten&yaw=28`
  draws a frozen line-up — the before/after renders come from it.
- Before-renders: worktree `.claude/worktrees/pet-meshes-before` at old main
  with the page copied in (untracked), dev server port 47312.

## Findings (keep)
- Outline hairlines on thin/cupped parts are the ink hull, not the mesh:
  prove with `pet-samples.html?...&debug=no-ink`. Fixes that worked: hull of
  the whole cut surface, welded (`petOutlineGeometry`); no recessed panels
  (cut colour into the same surface); gentle dish walls; rounded rims/tips.
- Body normals = metaball field gradient (`pets_build.Implicit`), verts
  projected back onto the field after decimate+relax: kills toon blotches.
- Ears cast no shadow (cupped ear self-shadow acne), as the old ears.
- The shared scratchpad is used by other agents: keep my files in
  `$SCRATCH/pet-meshes/` (someone wiped `$SCRATCH/shots/`).

- **Boot budget is the binding constraint.** `check:boot-chunk` is at 5102 of
  5120 KB with PR 1 (pets module 102 KB, quantized by `glb_quantize.py`).
  PR 2/3 (puff, RiPika) replace primitive code but add mesh: they must find
  room — drop shipped normals and compute at load (seams: weld first), or
  coarser parts — never raise the budget (Jim's ruling in that check). The
  clothes cannot go in the boot set at all: a lazy kit, loaded with the
  wardrobe.

## State
- PR 1 (#996, bunny/kitten/mouse): merged 20 Dec as 8777548fe.
- PR 2 (Trilla), branch `art/pet-puff` off main: ball = critter head scaled
  by the `puff-ball` empty; face + tummy baked (`sharedBakedFace(..., under)`);
  `puff-curl`, `puff-feet`; attach empties for critter and puff. Measured:
  puff 1.235 m wide vs 1.234 before (curl top held at the old height so the
  sizer keeps her ball). Boot set 5111/5120 KB after byte indices.
  faces-on-heads test rewritten for the baked face (proved red by turning
  the ball away). Renders in `art/renders/pets/puff-*`.
- Attach contract (feat/pet-wardrobe `measurePetFit`): `attach.hat` on head,
  `attach.torso`, `attach.foot.L/R` on body; empties top-level in body space
  in the glb (`<plan>.attach.<slot>`), converted in `pets.ts`
  `addAttachPoints`.
- PR 2 is #999 (`art/pet-puff`, head f9b46ace7 — the triangle-strip commit
  moved into it to make boot room). PR 3 is #1000 (`art/pet-ripika`, stacked
  on #999, head c29734575): RiPika's skull is the critter head again, body
  ellipsoid in rings, hinged limbs/ears/tail, foot attach points on her legs.
  Boot room: Z85 instead of base64 (6% smaller raw; the budget counts raw)
  and more parts in `DERIVED_NORMALS` (measured, listed in `pets_build.py`):
  5105/5120 with #992 merged in. Never raised.
- PR 4 (clothes), branch `art/pet-clothes` (worktree `pet-clothes`) = #1000 +
  #992 merged + the kit. `pet_clothes_{constants,build,export}.py`,
  `pnpm run blend:pet-clothes` (rerun is byte-identical for the glb; restore
  the .blend after, Blender stamps it). `petClothesKit.ts` is lazy
  (`PET_CLOTHES` chunkPart in petClothes.ts, in check:boot-chunk's
  LAZY_MODULES), preloaded in main.ts while `petClothesLive()`. Boot 5117/5120.
  **Contract change for the wardrobe engineer:** `GarmentBuild` is now
  `(fit, side) => Object3D`; body garments scale by 1/attach-frame scale (the
  pet's sizer), hats by `fit.headWidth`. Keeb-Kerb is hats only (keeps its
  boots). `ParadeMember.wear` waits for the chunk.
- check:pet-slide on #999/#1000 CI: "chase lens steady" Trilla 10.2 against
  10 (deterministic: twice, same number). Alone 9.1 (base 9.0); base full
  run 9.5. Cause (reading Building.ts ~2600): the 21.6 m/s² cap bounds only
  the boom scalars (back, high); eye = mount + behind*back + up*high, and the
  frame turns with the chute, so boom speed x turn rate is unbounded. A full
  local run on c29734575 is in `$SCRATCH/pet-meshes/ps-ripika-full.log`.
- Other reds on #999/#1000 are not the pets: shards 6/17/19 are main's
  (#998 fixes), claw-machine-browser and render-budget are red on #992 too.
- Wardrobe rail (#992's `dressing.ts`): the third pair of shoes sits where the
  open right door is; pokes through it (also on #992's own preview).
- Open: the snakes are still primitive beads (question for Jim: authored
  head + instanced beads?).

## 20 Dec evening: #999 and #1000 merged; two reds on main were mine
- #1000 was merged up to main as 19bee8b23 (main = puff branch + #995 exactly;
  RiPika's 23 files on top), then merged. #1001 merged that (8a994f3bd).
- **#1002** (fix/faces-on-heads-typecheck, worktree `faces-typecheck`):
  typecheck:test red on main from my #999 test (`hit` not narrowed). 1 line.
- **#1003** (fix/chase-eye-world-cap, worktree `chase-eye-cap`): pet-slide
  "chase lens steady" Trilla 10.2. Measured at frame 511: anchor 3.96 + boom
  6.00 (its cap) + frame turn 2.19 (boom 5.33 m), in phase. Fix:
  `CHASE_EYE_MAX_ACCELERATION` (9 mm/frame² at 60 Hz) on the lens in the world,
  taken last; boom hung at the capped point in eyeMount axes. Proof runs under
  `lockf $SCRATCH/check.lock`: red on main in worktree `chase-eye-base`
  (`$SCRATCH/pet-meshes/ps-main-red.log`), green on the fix
  (`ps-fix-green.log`). The instrumented clause is kept at
  `$SCRATCH/pet-meshes/petSlide-instrumented.mts`.
- Open: `check:exits` balloon companion "1.89 m over her feet" red on #999's
  CI (not on #1000's, whose base lacked #995): run on main to see if mine.

## 20-21 Dec night
- #1003 (chase lens world cap, on screen only) merged. #1002 merged.
- #1001 retargeted to main; main merged in as a096af7e0 (clothes patch replayed
  on main; proved both diffs). Preview checked headlessly.
- Wardrobe fix in #1001: `petWardrobe()` set garments at fixed points; the
  authored ones stuck out (sun dress 119 mm through the right side, raincoat
  57 mm through the left, trainers 3 mm into the floor). Now each is measured
  (vertices, not ink hulls) and moved inside; pairs of shoes are a left and a
  right (`displayGarment(id, side)`). Test:
  `test/hotel/pet-wardrobe-holds-its-clothes.test.ts` (proved red first).
- Next: the two snakes (Noodle Plush, Minty Snake) modelled on branch
  `art/pet-snakes` from main, worktree `pet-snakes`, plus their clothes if
  their bodies suit any.

