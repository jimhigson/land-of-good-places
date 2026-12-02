# HANDOFF — arcade art (#791), 3D Artist

Branch `art/arcade-building` (worktree `.claude/worktrees/arcade-art`). Merged into the
Engineer's `feat/arcade-791`; no PR of its own.

## State
- [x] Contract: `art/blend/ARCADE_CONTRACT.md`; numbers in `src/world/arcade/dimensions.ts`;
      colours in `src/art/models/arcadeStyles.ts`.
- **FROZEN (Overseer, 2 Dec):** `ARCADE_FOOTPRINT_RADIUS`, `ARCADE_BOUNDING_RADIUS` and every
  door number (`ARCADE_DOOR_*`, `ARCADE_FRONT_Z`, `ARCADE_VESTIBULE_DEPTH`). The placement
  engineer re-solves all 16 parks from them. Changing one: SendMessage "main" first and wait.
- [ ] exterior blockout + renders (Jim wants early feedback: render iso + front, push to
      `qa-screenshots` under `arcade-791/art/`, SendMessage "main" the raw URLs, at each milestone)
- [ ] exterior detailed, [ ] interior room, [ ] cabinets, [ ] export + pack + package.json scripts,
      [ ] ASSET_MANIFEST.md entry

## Decisions
- Shape-only glbs (no materials/vertex colours), one node per colour role — library/reptile precedent.
- Two glbs: `arcade.glb` (exterior, with the park) and `arcadeRoom.glb` (room + 4 cabinet models, lazy).
- Exterior = a giant chunky arcade cabinet; door in the coin-door position; control deck is the canopy.
