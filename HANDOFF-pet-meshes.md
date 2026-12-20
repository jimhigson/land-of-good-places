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

## State
- PR 1 (bunny, kitten, mouse): built, rendering clean; next = before/after
  renders into `art/renders/pets/`, tsc + vite build + check:assets +
  check:boot-chunk, then `gh pr create`.
