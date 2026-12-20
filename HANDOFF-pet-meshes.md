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
- PR 1 (bunny, kitten, mouse): done, renders in `art/renders/pets/`; tsc,
  vite build, check:assets, check:boot-chunk all exit 0. PR opened (see
  `gh pr list --head art/pet-meshes`).
- PR 1 is #996 (visible: wait for Jim's yes on the look — fur ears with pink
  insides, arms/feet, pink mouse tail — before building clothes on it).
- Next: PR 2, Trilla (puff), on its own branch off this one. Plan, sized for
  the 18 KB boot headroom:
  - Ball = the critter head mesh reused, scaled to the puff's semi-axes
    (0.2·[1, 0.92, 1.04]); face baked into it (`sharedBakedFace`), so the
    floating `sharedFacePatch` shell goes. Its spread is 1.8 to the old 1.9,
    which is close enough.
  - Tummy painted into the face texture's `under` layer
    (`paintFaceOnFill(fill, paint, under)`), not a decal.
  - The singing face is the same thing with the singing paint.
  - New authored nodes: `puff-curl` (a little spiral tube) and `puff-feet`
    (pet variant only).
  - Touches `createPuffCreature` (pet, hat and backpack all use it). Update
    `test/library/faces-on-heads.test.ts` (expects a `facePatch`) and the
    backpack's `renameFacePatch`. If the boot budget bites, stop shipping
    normals and weld-compute them at load.
