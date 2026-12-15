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
- Warp util only moves vertices; builders add triangles (edges <= `SPHERE_WARP_MAX_SEGMENT`).
- Jim: "too many new triangles ... just an approx curve is fine" -> chord tolerance 5 cm, max segment 9.38 m.
  Small net increase only (tens of % per item at most).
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
- segmentAlongGround cuts each long edge into the fewest pieces, slivers and flat strip quads as strips
  (crack-free: open-edge length preserved exactly on the library, control with a T-junction reads +40 m).
- Triangles main -> branch (seed 5, all meshes incl. rigid parts and instances), 5 cm:
  castle 7772->8158, water fight 18048->18338, reptile 19328->19392, library 9448->10476,
  dodgems 60962->60962, ball pit 213634->213634, arcade 10996->11472, cat bus 80480->80964,
  lamp glow 2->8 each (x115). Total 420668->423396 (+0.65%) plus glows +690.
- Measures read through the warp: check:swept-bus (bus crown unwarped, 6.4999 vs 6.4991),
  parkFacts castleMasonryTopFacadeY via worldToCastle.

## Running for Jim
Dev server on port 5911 (--host) now runs from worktree castle-towers-ground-ci (5 cm code), PID via `lsof -iTCP:5911`.
Old worktree castle-towers-ground is stale (pre-rebase); remove it.

## Open before any merge
- validate:parks at 5 cm: running (scratchpad validate4.txt). castle-window / coplanar still to check.
  Do not re-solve parks without telling main.
- pnpm run check / test:procgen / build; ADR entry; PR.
