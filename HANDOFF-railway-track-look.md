# HANDOFF — railway track look (feat/railway-track-look)

Jim, 17 Dec: two metal rails, wooden sleepers, raised bed of grey stones. Coordinator: author pieces in Sculta (`pnpm dlx sculta-3d@0.4.7` only).

## State
- `src/world/train/trackDimensions.ts` — leaf owner of every track size (RAIL_HEIGHT 0.17 = wheel line, unchanged; train not raised).
- `art/sculta/railway_track.sculta` — pieces: rail_head, rail_foot, ballast (1 m section), sleeper, stone.
- `scripts/build-railway-track.mts` — writes constants, runs Sculta, measures, packs `src/art/assets/railwayTrackGlb.ts` as positions+triangles only (boot-chunk budget).
- `track.ts` lays pieces in the carriage frame (`rideFrame`); bed toes laid on ground; bed collider `physics.solid(bed,'mesh')` in ParkTrain after bridges. ASSET_MANIFEST #51 done.
- PR #943 open. Dev server :5917 already killed.
- Measured (seed 5 straight, /spawn on the line): feet 0.086 m over centre ground on crib, 0.108 on shoulder; control without bed solid 0.006 / 0.019.
- First CI run, three reds, all fixed (pushed ac0fc289c, 4b3f43eeb):
  - Walk reach: stepping off the bed's 33-deg side, CharacterBody.stepUp measured her step from the slope contact 0.08 m over her feet -> 0.65 m onto the fence rail (2 admitted, station (69.8,3.8), 12 fps; control without bed solid: 0). Fix: floor = min(met, feetAt) in stepUp. Local walk-reach: 0/0.
  - cull-audit: whole-loop meshes had park-sized bounds -> track cut into ~24 m sections (DEFAULT_TILE_SIZE_M), 4 draws each.
  - boot-chunk 5131/5120 KB: kit packed slim (no normals/materials/extras), one stone, square sleepers, 3-pt head corners -> 7.5 KB module, boot 5118 KB.
- Second CI run (4760330): cull-audit slide 177,890/170,562 — parkStatics merged the sections' bed+rails into 48 m park-train batches (12,160 off-screen). Fix (9554f00): skip `train-track` in the park-train batch area, like the stone walls. Local full cull-audit: all 12 green, slide 165,730.
- TODO: CI green on 9554f00; preview /view screenshot; report to Overseer via SubagentHandback.

## Decisions
- Everything rigid in the car's frame (centre-line ground point, planet up, heading) so wheels sit on rail heads; only the bed's toes (authored y <= 0) follow the ground.
- Bed toe stays at BALLAST_HALF_WIDTH 1.05 (< TRACK_CLEARANCE 1.3): no layout change.
- Paths always cross on bridges (no level crossings exist), so nothing to keep flush.
