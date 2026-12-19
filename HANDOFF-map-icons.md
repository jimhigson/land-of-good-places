# HANDOFF: map buildings drawn from their real models

Branch `feat/map-real-icons`, worktree `.claude/worktrees/map-icons`.

## The shared renderer (for the game-wide icon engineer)

**`src/ui/modelIcon.ts`**: `renderModelIcon(renderer, model, { view, size })`
returns `{ canvas, alphaAt, dataUrl() }`, or null. `ModelIconCache` keeps the
results. The views are `FRONT_VIEW`, `THREE_QUARTER_VIEW`, or any
`{ yaw, pitch, frame }`. It takes any Object3D. For a live park model it draws
the meshes `staticBatch` merged away (proxies; nothing live changes). Its first
commit is the one titled "modelIcon: a picture of any model, rendered from the
model" (run `git log --oneline -- src/ui/modelIcon.ts`).

## Decisions

- The view is the park camera's own bearing (`CAMERA_FACING_YAW`,
  `frame: 'world'`), the side a child sees in the game. Every sign and counter
  faces it (#269), and the map is turned to it (#925).
- The live game batches statics (`batchParkStatics`), which empties the
  stations', entrance's and building fronts' own groups. `BatchedSources`
  reads the batch records to get the merged meshes back.
- Trees keep their vector drawing. Only buildings and rides were in scope.

## State

- [ ] modelIcon.ts committed and pushed
- [ ] ParkMap draws pictures from models (feature to root object, alpha hit test)
- [ ] check:map-indoors asks the map's own picture painter, not the art kit
- [ ] headless screenshots (landscape and portrait)
- [ ] PR
