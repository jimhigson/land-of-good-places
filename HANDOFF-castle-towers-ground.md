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

## Since (decisions relayed 15 Dec)
- Cruiser window re-carved in the 16 parks by `scripts/recarve-cruiser-window.mts` (one-off, committed, refuses a 2nd run).
- Castle seams: shared jamb breaks + ring plinth (Shell.ts). Plinths: outline-hull floors dropped
  (`withoutOutlineFloor`, materials.ts) for reptile house + library; library skirt boxes have no top.
- Water-fight lawn LAWN_MID 0.05 -> 0.12: measured on all 16 parks (bent lawn vs drawn terrain, 1 mm steps);
  0.115-0.124 is the lowest band clear everywhere. A 2 cm lift only moved the seam to seed 10.
- Library steps measure: skip points whose middle misses drawn stone (commit 7ce5c6f1c).
- Seed 4 turret: NOT geometry. Rapier's controller sweep missed the tower when she started it a skin off
  the ground and a skin off the tower (knife-edge: same move from a pose 1e-4 m away stops her) and walked
  0.92 m into it. Fix: `CharacterBody.sweep` re-walks a sweep that ends > 2 skins inside something it began
  clear of, in 4 short sweeps, keeping each only if clear. Turret invariant now measures from the drawn
  axis (`CastleTurretFact.offAxis`, via worldToCastle); the old line through the plan position was 0.4 m off.
- Seed 4 slide camera beat 5: blocked 8/96 by `tower-bodies` mid-height (bent castle moved the tower into
  the sight line). Plan: placer + plan-time judge also ray against the towers as drawn (built from
  CASTLE_TOWERS via castleToWorld/castleQuaternionAt), so the eye search avoids them.
- Then: re-solve seeds 2 and 7 only (`LGP_SEEDS=2,7 pnpm run build:parks`), report slide/pit changes + /slide?seed=2.

## Open before any merge
- validate:parks at 5 cm: running (scratchpad validate4.txt). castle-window / coplanar still to check.
  Do not re-solve parks without telling main.
- pnpm run check / test:procgen / build; ADR entry; PR.

## CI on #921 (run 49536333631, head e2a4205) — 15 Dec pm
Fixed and pushed: flat-primitives (4 sites flat-ok + lamp baseline line dropped); check:library STEPS
(measures feet against the drawn stone; the 0.036 m was chord sag; red-proved with a 3 cm sink);
railRaceRoadBounded + railRaceRefusals re-pinned to seed 1 restart 5 (10r4's live solve moved: 242 turns;
1r5 31 turns, 0 decision-zero, 14 s both); ball pit wall underside bent with the wall (was flat, 0.596 m).
Open, need a ruling:
- check:tap-dash seed 5: new longest route (78.6,32.8)->(-4.9,-65.3) stalls 0.5 s on the water-fight hedge's
  east end (4.43 s; main 3.92 s on the same route). Not the sweep guard (off: 4.43), not the lawn (0.05: 4.43);
  hedge as box: 4.35/4.37. The dash drifts 0.5-0.8 m north of its planned line on the cross-slope (main too);
  the branch's route runs ~14 cm nearer the hedge (first waypoint (23.42,34.25), main kinks at (51.42,33.25)).
- check:collider-fit: mesh colliders identical to their drawing read 0.1-2 m off once bent (reptile house,
  pool rim, lawn, arcade); the lobby wall (not drawn) pairs a deck 8.5 m up. Instrument slices at one world
  height / fits planes. Possibly real: bent-slab hulls vs drawn chords (courtyard floor 0.109).
Probe scripts (tap-dash timing per route, branch and main copies): /private/tmp/claude-501/s/721454580087/scratchpad/zz-tapdash-probe.{branch,main}.mts. CI on c0c6d6312: only shards 19 (tap-dash seed 5) and 20 (collider-fit) red; procgen all green.
