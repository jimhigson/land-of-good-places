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

## State (19 Dec, ~22:45)

- Pushed: nine designs in `art/sculta/face_paint_*.sculta`, `face_paint_lib.sculta`,
  generated constants, `scripts/build-face-paints.mts` (`pnpm run sculpt:face-paints`),
  packed `src/art/assets/facePaintArt.ts` (45 KB), `faces.ts` rewired, `KID_FACE`
  carries mouthW/mouthDrop, stall overlay gets `eyes: KID_FACE`, ASSET_MANIFEST 55 (54 went to the wheelchair, #974).
- `check:baked-face` exit 0; its paint check now records points (13536) and was
  proved red (79.20 mm with the vertical offset dropped).
- Sculta gotchas: 2048 `def` calls per run (helpers are one inlined comprehension
  each); no `if` in comprehensions and no double `for`; a bare mesh list is not a
  part until piped into `mat()`; overlapping shapes in one part are truly unioned.
- Her fringe hides y > ~22, so designs live from the eyes down.
- Screenshot script: scratchpad `fp/shots.mjs` (opens the stall panel via
  `window.game.world.facePaintStall.openPanel()`, `panel.showDesign(d)`).
- Preview server: port 5882 (kill by PID when done).
- Todo (22:45): done by 23:05, see below.

## State (19 Dec, ~23:05)

- Tuned on her real face from front-on close-ups (preview with
  `reducedMotion: 'reduce'` so the plinth does not rock; scratchpad
  `fp/shots3.mjs`): butterfly wings wider with lower pair tucked under, unicorn
  horn wholly between her eyes (was under the fringe, read as a beak), flowers
  bigger, spider web thicker and spider 1.3x.
- `art/renders/face-paint-*.png` committed (`-- --render`).
- Rebased onto origin/main (f410892b0), clean; scripts set = main's + `sculpt:face-paints`.
- PR #973 open. Dev server 5882 killed. Spawn link verified: /spawn?pos=33.14,10.03&facing=-135&seed=5 lands at the counter.
- Todo: tsc result (queued on the lock) into the PR body, then remove worktree.
