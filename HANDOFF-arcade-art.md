# HANDOFF — arcade art (#791), 3D Artist

Branch `art/arcade-building` (worktree `.claude/worktrees/arcade-art`). Merged into the
Engineer's `feat/arcade-791`; no PR of its own. Renders: `qa-screenshots` branch,
`arcade-791/art/01-blockout/` and `02-detailed/` (qa worktree `.claude/worktrees/arcade-qa`).

## State
- [x] Contract `art/blend/ARCADE_CONTRACT.md` (kept current); numbers `src/world/arcade/dimensions.ts`;
      colours `src/art/models/arcadeStyles.ts`.
- **FROZEN (Overseer, 2 Dec):** `ARCADE_FOOTPRINT_RADIUS`, `ARCADE_BOUNDING_RADIUS` and every
      door number. Changing one: SendMessage "main" first and wait.
- [x] exterior (6 026 tris), room (2 648), cabinets keeb/a/b/c (1 410/1 122/1 234/1 074)
- [x] export + pack (`pnpm run blend:arcade`), `render:arcade` (Eevee game look), ASSET_MANIFEST §45
- [x] UV bug (coordinator, 2 Dec): canvases were on the BACK face, turned; fixed 2b9a5b18 —
      face_uvs picks by position, painted_box rewinds outward, assert_painted guards it (proved red).
      Test-card renders: qa-screenshots arcade-791/art/03-uv-testcard/.
- Remaining: nothing required. Possible: an arcade style in `doorframes_build.py` is NOT needed —
  the room carries its own `room-door-frame`.

## Decisions
- Shape-only glbs (no materials/vertex colours), one node per colour role — library/reptile precedent.
- Two glbs: `arcade.glb` (exterior) and `arcadeRoom.glb` (room + 4 cabinet models, lazy).
- Deck raised to 4.6 / overhang 1.1 (not frozen) so the doorway reads from the 38° camera.
- Marquee backing is ink (dark) so the glowing pink letters and bulbs read.
- mathutils Vectors are float32: compare profile points with 1e-4, not 1e-9.
