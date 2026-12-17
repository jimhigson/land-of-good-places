# HANDOFF — railway track look (feat/railway-track-look)

Jim, 17 Dec: two metal rails, wooden sleepers, raised bed of grey stones. Coordinator: author pieces in Sculta (`pnpm dlx sculta-3d@0.4.7` only).

## State
- `src/world/train/trackDimensions.ts` — leaf owner of every track size (RAIL_HEIGHT 0.17 = wheel line, unchanged; train not raised).
- `art/sculta/railway_track.sculta` — pieces: rail_head, rail_foot, ballast (1 m section), sleeper, stone_a, stone_b.
- `scripts/build-railway-track.mts` — writes constants, runs Sculta, measures, packs `src/art/assets/railwayTrackGlb.ts`.
- `track.ts` lays pieces in the carriage frame (`rideFrame`); bed toes laid on ground; bed collider `physics.solid(bed,'mesh')` in ParkTrain after bridges. ASSET_MANIFEST #51 done.
- PR #943 open. Local dev server: vite on :5917 (PID 1527) — kill by PID when done.
- Measured (seed 5 straight, /spawn on the line): feet 0.086 m over centre ground on crib, 0.108 on shoulder; control without bed solid 0.006 / 0.019.
- TODO: heavy checks (coplanar, solids-line, collider-fit, test:procgen, solids) running; preview screenshot; report to Overseer.

## Decisions
- Everything rigid in the car's frame (centre-line ground point, planet up, heading) so wheels sit on rail heads; only the bed's toes (authored y <= 0) follow the ground.
- Bed toe stays at BALLAST_HALF_WIDTH 1.05 (< TRACK_CLEARANCE 1.3): no layout change.
- Paths always cross on bridges (no level crossings exist), so nothing to keep flush.
