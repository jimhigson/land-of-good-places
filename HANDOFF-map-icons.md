# HANDOFF: map buildings drawn from their real models

Branch `feat/map-real-icons`, worktree `.claude/worktrees/map-icons`.

## The shared renderer (for the game-wide icon engineer)

**`src/ui/modelIcon.ts`**: `renderModelIcon(renderer, model, { view, size })`
returns `{ canvas, alphaAt, dataUrl() }`, or null. `ModelIconCache` keeps the
results. The views are `FRONT_VIEW`, `THREE_QUARTER_VIEW`, or any
`{ yaw, pitch, frame }`. It takes any Object3D. For a live park model it draws
the meshes `staticBatch` merged away (proxies; nothing live changes). First commit:
**7b527f4d3** on `feat/map-real-icons`. Branch from it.

## Decisions

- **Bearing:** the park camera's own (`CAMERA_FACING_YAW`, `frame: 'world'`),
  the side a child sees in the game. Every sign and counter faces it (#269),
  and the map is turned to it (#925). Exceptions:
  - **Stations** turn with the track, so they are squared to whichever long
    side of the platform faces the camera (`squareToPlatform`). Otherwise half
    are seen end-on.
  - **The cat bus** is pictured side-on from its door side, as built. It is not
    in the park most of the time.
- **Pitch:** level (a front elevation). A picture less than 0.35 as tall as it
  is wide (ball pit, dodgems, water fight, Skyride deck) is re-rendered from
  `CAMERA_PITCH_DEGREES` (`FLAT_FROM_THE_FRONT`).
- The live game batches statics (`batchParkStatics`), which empties the
  stations', entrance's and building fronts' own groups. `BatchedSources`
  reads the batch records to get the merged meshes back.
- Taps on a picture read its own alpha (`pictureSilhouette`).
  `check:map-indoors` paints pictures through `ParkMap.paintFeature`.
- The bespoke vector drawings of buildings were deleted. Trees and the
  fallback booth stay.

## Measured (r1, before the stations/flat fix)

- 18 of 18 features pictured from models, with no console errors.
- Rendering the pictures took 149 ms (dev, quieter) to 504 and 1236 ms (a
  preview build on a heavily loaded machine). It happens once, when the map
  first opens (`dataset.pictureMs`).
- Names in portrait 390x844: 17 of 18 placed, against 13 of 18 on production.
- `check:park-map` exit 0. `check:served-map-indoors` 16 of 16, exit 0, with
  120 taps on pictures read off their pixels.

## State

- [x] modelIcon.ts committed and pushed (7b527f4d3)
- [x] ParkMap draws pictures from models
- [x] check:map-indoors asks the map's own painter
- [x] r2 run (stations squared, flat rides tilted): tsc 0, build 0, 18 of 18
      from models, 150 ms, served map-indoors 16 of 16 (exit 0)
- [x] origin/main (9b89f1cf2) merged in, not rebased, so 7b527f4d3 stays on
      the branch. The three-dot diff is 10 files, all mine.
- [x] PR #975 (do not merge yourself; the Overseer merges)
- [x] CI on 101065a68: my one red was check:flat-primitives (6 sites in
      modelIcon.ts), fixed in 05479d39e (camera-space frame and mesh-local
      box marked flat-ok; the +Y fallback is now `return null`).
- [ ] Every other red is inherited from #974 (wheelchairs, merged with CI
      cancelled) and is the same on #976: test/store/wheelchair-save.test.ts
      in no procgen shard (all procgen shards and check:seed-coverage);
      coplanar railRace cart.flatBed vs cart.tub at 8.6 mm (Coplanar faces
      and all 16 "Park N still accepted"); 3 flat primitives in
      scripts/check-rail-race.mts; check:boot-chunk 5297 KB > 5120 KB, the
      `kid` chunk 205 -> 391 KB. Parks rejected means ci.yml skips the PR
      preview, so no PR has a preview until that is fixed on main.
- [x] origin/main d4da4ec94 (#968, which landed modelIcon.ts with its own
      flat-ok markers) merged at e17bfc4df, main's renderer taken whole. Not
      rebased: a force-push was refused earlier, so merging is how this
      branch keeps up. modelIcon.ts is no longer in the three-dot diff.
- [ ] Not done, out of scope: ride and stall action chips showing the
      building pictures. That needs a 'place' kind in thingIcon.ts (#968's
      module), the live world handed to it, and every ride and stall zone's
      action tagged with its feature, so it is not a quick add.

Scratch: `/private/tmp/claude-501/s/721454580087/scratchpad/map-icons/`
(`run.sh <tag>` does everything under one lock; `before-*` are production
shots).
