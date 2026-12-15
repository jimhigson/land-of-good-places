# Handoff: castle towers meet the ground / one sphere warp

Branch `fix/castle-towers-ground`. Coordinator: main. Do NOT merge — Jim says yes to the preview first.

## Ask (Jim, 15 Dec)
"check why the castle towers from the outside don't touch the floor". Then: one constant warp
(function of R) for every non-small item; list first (sent to main); perimeter wall owned by
feat/perimeter-wall-mesh — leave it.

## Cause (measured, seed 5, main)
Far rim of each tower foot 95–129 cm off the ground; every shaft 3.98° off its own up (all parallel).
≈70 cm of that is the sphere falling from a flat castle (d²/2R at 17.5 m); the rest is the deck held
BUILDING_PLINTH (0.3) above the highest ground plus waves, with the shaft stopping at the deck.

## Rulings since (Jim, 15 Dec)
- Warp only things with sag >= 13 cm (reach >= 7.56 m): `SPHERE_WARP_MIN_SAG` in geo/warp.ts.
- Warp util only moves vertices; builders add triangles (edges <= `SPHERE_WARP_MAX_SEGMENT` 2.97 m, 5 mm chord).
- Speed: plausible version + local links first; invariants/ADR/full checks only if Jim wants it merged.

## What the branch does
- `geo/warp.ts`: warp/unwarp/upAt/turnAt; `bendOntoSphere(root)` (no-op under 7.56 m; vertex-only bake;
  instances and `keepRigidOnSphere` parts stood whole via a holder group); `bendGeometryOntoSphere` (lamp glow).
- `geo/segmentAlongGround.ts`: builders' helper (geometry- and thing-level) for faces with no segment params.
- Called from standOnSphere / standInPlot / standFrameInPlot; explicitly for dodgems, water fight
  (now authored on `groundInWarpedPlot`), ball pit (balls laid on warped floor, per-ball pull), cat bus (ArrivalSequence).
- castleToWorld/worldToCastle and BuildingFrame (arcade only) go through the warp; castleDeckClearanceAt exact.
- Tower shafts to plinth foot (`TOWER_FOOT_DEPTH`). 'box' solids on bent drawings -> hull.
- Invariants: `castleTowersMeetTheGround`, `bigThingsAreWarpedOntoThePlanet` (test/procgen/thingsOnThePlanet.ts).
  Red on main seed 5 (towers 95-129 cm daylight, 3.98 deg; 9 things unwarped); green on branch;
  red with dodgems rink unsegmented (448 edges up to 8.65 m).
- Triangles main -> branch (seed 5): castle 1468->10776, water fight 17052->24268, reptile 18280->15048
  (head/tongue now stand whole, not counted), library 8414->29252, dodgems 59994->57474 (bulbs stand whole),
  lamp glow 2->98 (x115 instances), ball pit 1456->2096, arcade 10074->15500, cat bus 80480->87904.

## Running for Jim
Dev server PID 96343, port 5911 (--host), seed=5 links sent to main. Leave it running.

## Open before any merge
- validate:parks rejected all seeds on an earlier build: slide battlement-top measure reads castle rigid
  (9.658 vs 9.850 facade frame), check:castle-window, check:coplanar. Fix the measures (use worldToCastle),
  do not re-solve parks without telling main.
- pnpm run check / test:procgen / build; ADR entry; PR.
