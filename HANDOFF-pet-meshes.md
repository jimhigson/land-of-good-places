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
- Next: PR 3 RiPika. Boot headroom ~9 KB: a whole new RiPika mesh will not
  fit. Plan: reuse critter body/head (as the puff does) + own ears/tail/tuft,
  cheeks painted in the face; if still over, drop shipped normals for parts
  whose normals are plain vertex normals (tails, curl), or report to the
  coordinator as a decision for Jim. Never raise the budget.
- Then clothes: separate lazy GLB kit (not boot), loader calls
  `registerGarmentMesh(id, shape, build)`; base on feat/pet-wardrobe (#992).
