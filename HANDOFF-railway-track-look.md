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
- Third CI run (2707811), two reds:
  - shard 18 check:solids-park clause 9: six railway-fence faces walked up onto from the bed side (on it or held up ~8 cm by its side, the 0.67 m rail is inside her 0.625 step). Probe (scratchpad zz-fence-probe.mts): 8 faces, 1-3 clocks up each with bed, 0 with bed solid off (control). Fix ec436a8: CharacterBody.stepUp refuses a step landing on a box whose top is narrower than FOOT_HALF_WIDTH, unless that box already holds her (#895 slot). Probe after: 0 on all 8.
  - shard 20 check:collider-fit: NEW top|railway ballast 0.105 m, seed 0 (-55.9,74.4). Not yet root-caused (suspect the top paired with the rail head 0.095 over the crib, newly measurable now each section has a middle). shard 20's later steps (boundary-wall, bridge-shell, solids-line, hall-solid, reptile-house) did not run.
- Preview 2707811 /view shots OK: scratchpad shots/preview-straight.png, preview-curve.png (preview-shots.mjs; window.game is dev-only).
- TODO: collider-fit; CI green; preview shots at final sha; SubagentHandback.

## Decisions
- Everything rigid in the car's frame (centre-line ground point, planet up, heading) so wheels sit on rail heads; only the bed's toes (authored y <= 0) follow the ground.
- Bed toe stays at BALLAST_HALF_WIDTH 1.05 (< TRACK_CLEARANCE 1.3): no layout change.
- Paths always cross on bridges (no level crossings exist), so nothing to keep flush.
