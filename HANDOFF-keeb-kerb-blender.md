# Handoff: Keeb-Kerb modelled in Blender (3D Artist)

Branch `art/keeb-kerb-blender`, worktree `.claude/worktrees/keeb-kerb-blender`.
Overseer is "main". Do not touch `feat/keeb-kerb-791` (the engineer's game branch).

## Task
Replace the primitive-built Keeb-Kerb (`src/minigames/keebKerb/figure.ts` on
`feat/keeb-kerb-791`) with a Blender-modelled character, plus four copy-ability
forms (Bubble, Spark, Leaf, Boing), exported as a `.glb` with a contract
(`art/blend/KEEB_KERB_CONTRACT.md`).

Order: (1) base blockout renders to main ~45 min in, (2) 5-up of forms, (3) contract + export.

## Files
- `art/blend/keeb_kerb_constants.py`: the one owner of every shape number and the slot table.
- `art/blend/keeb_kerb_build.py`: builds `art/blend/keeb_kerb.blend`.
- `art/blend/keeb_kerb_render.py`: review renders to `art/renders/keeb-kerb/`.
- Scratch: `scratchpad/keeb-kerb-blender/` (session scratchpad), never the root.

## Decisions so far
- Geometry is generated as continuous organic surfaces (lofted/swept with
  smooth radius functions), not composed primitives. Body is one mesh with the
  face oval cut into its topology as an edge loop.
- Colour: COLOR_0 carries a **slot key** (checkA, checkB, face, ear, earInner,
  boot, cuff, stem, leaf, ...), and the engine paints the slots from `look.ts`.
  Check boundaries are edge loops, so the checks are crisp.
- Face: painted into the body's own UV (front planar projection of the face
  oval). Outside the face, UVs point at a white corner texel.
- Repo glb reader (`src/art/style/glb.ts`) reads meshes, POSITION/NORMAL/UV/
  COLOR_0 and one level of node transforms: no morph targets yet. The contract
  must either live in that subset or ask the engineer to extend it.

## Gotchas found
- EEVEE headless stalled ~15 min then drew black: the review render uses Cycles
  with emission-only materials (11 s for five shots).
- A *generated* bpy image regenerates black on `pack()`/`update()`: the face
  canvas is saved to PNG and loaded back as a file.

## Status
- [x] blockout renders sent to main 13:20 (qa-screenshots keeb-kerb-blender/blockout-*.png).
  Asked main two contract questions: face expressions as canvases + geometric
  morphs only; flat top-level nodes + engineer adds morph reading to glb.ts.
- [ ] forms 5-up
- [ ] contract
- [ ] export
