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
- [x] blockout renders sent to main 13:20 (qa-screenshots keeb-kerb-blender/blockout-*.png). Jim: "big improvement".
- [x] forms 5-up (rough) sent 13:45: qa-screenshots c6e9f087 keeb-kerb-blender/forms-5up-rough.png
- [x] personas (Jim: "boing excitable, spark angry ... pose and face") 5-up sent: 7cfdc012 forms-5up-personas.png;
      v2 with happy dreamy eyes (coordinator) sent: 560bc45c forms-5up-personas-v2.png
- [x] contract art/blend/KEEB_KERB_CONTRACT.md sent to main (376eef98). Its facts block is rewritten by every export.
- [x] export src/art/assets/keebKerb.glb + keebKerbLow.glb; read-back verified; Khronos validator 0 errors;
      round-trip skin test (bent chains) fine.
- [x] ASSET_MANIFEST #45, package.json blend:keeb-kerb / render:keeb-kerb.
- [x] Jim on the personas: "looks much better" (approved, Bubble fix stands).
- [x] glbs validated, told main (head 6f55317b); main tells the engineer to merge the art branch.
- [x] engineer (a649d14472671318a) asked for runtime tables: export now writes src/art/assets/keebKerbPersonas.json
      (atlas layout, eye/mouth frame indices, EXPRESSIONS by figure.ts name incl. blink, personas with raw values +
      glTF quaternions). lift = persona's own; Boing adds coilRestHeight × coil Y scale. Pushed 9893d90b.
- [ ] stay available for fixes once she is in the game; then remove worktrees
      (.claude/worktrees/keeb-kerb-blender, .claude/worktrees/keeb-kerb-qa-shots).

## Decisions since the blockout
- Ragdoll ears: one skin, joints body→middle→ear-{L,R}-0..3→tip, all rest rotations identity (bones point
  Blender +Z, roll 0, which the exporter writes as identity; verified by read-back).
- Ears clear the head over hinge 0..2.4 for every ear mesh, plus each persona's (raise, back): build asserts.
  Form ears had to change for it: leaf is a stalk over the arch, then a blade stood off the head; spark's bolt
  is kept off the head under the arch; boing's coil stays tight over the arch and stands off where it hangs.
- Face: two islands split by a curve z = cz − 0.008 − 2.85x² (robust on the coarse pet mesh too). Both map the
  same face square into 256 px cells of a 2048×1024 atlas, so a frame = a UV offset. Mouth frame 15 = white.
- Shape keys: Blender 5 adds new keys at value 1.0, so set 0 explicitly. The exporter keeps all-zero keys
  (as accessors without bufferViews).
- Render gotcha: `mesh.materials.clear()` resets every face's material index to 0. Swap slots in place.
- Silhouette gate on this model (personas, body width 1): least pair spark/leaf 0.278.
