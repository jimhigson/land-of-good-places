# HANDOFF: full-face face paints, authored in Sculta (branch art/full-face-paints)

Jim, 19 Dec 2026: "make more decorative face paint, it should take up the
player's whole face, like a full-face tiger or spiderman etc, the others two
should be much larger, more artistic, and have full face coverage (not eyes, but
all skin)". "others two" = "others too": main has **six** designs
(`FACE_PAINT_DESIGNS` in `src/art/style/faces.ts`), all small cheek stickers.

## Plan / decisions

- **Shapes in Sculta** (`art/sculta/face_paints.sculta`, `sculta-3d@0.4.7` via
  `pnpm dlx` only). Each design is flat layers: `extrude2d` slabs stacked in z,
  one part per layer, named `<design>__<NN>__<colourKey>`. Coordinates are
  "window percent": x -50..50 across the face window, y +50 (top) .. -50.
- **Constants generated** (`art/sculta/face_paint_constants.sculta`) by
  `scripts/build-face-paints.mts` from the game: kid eye/mouth positions
  (`KID_FACE`), paint reach, preview colours from `FACE_PAINT_COLOURS`.
- Build script runs Sculta, reads the .glb, extracts each layer's top-face
  outline loops, simplifies, checks bounds, and packs
  `src/art/assets/facePaintArt.ts` (generated). `drawFacePaint` fills those loops.
- **Whole-head coverage**: when a design is worn, the baked face's background
  fill becomes the design's base colour, so every texel of skin on the head
  (window, guard band, and the clamped rest) is painted. Ears/neck are separate
  meshes and stay skin.
- **Eyes unpainted**: paint is drawn `under` the face features (eyes, mouth,
  brows), and the kid's own blush is off while painted. NPC overlay decal
  draws detail layers only (no base) with the eyes punched out.
- Authored space `FACE_PAINT_AUTHORED` becomes the kid's window (tilt 0.03), so
  the art sits on her head 1:1.
- `check:baked-face`'s paint-placement check recorded nothing (the headless
  canvas shim records no ops): fix it to record.
- IDs kept (saves): butterfly, catWhiskers, rainbowCheeks, flowerCheeks,
  starEye, ripikaCheeks. New: tiger, unicorn, spiderWeb.

## State

- Worktree `.claude/worktrees/face-paints`, branch `art/full-face-paints`.
- `/face-paint` deep link comes from `feat/face-paint-closeup` (other engineer);
  not added here.
