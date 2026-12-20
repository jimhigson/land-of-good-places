# Handoff: sphere coordinates from day one

Jim, 20 Dec 2026: "We can't work on a plane. It has to be on a sphere from day one, using coordinates suitable
for a sphere." Original plan and stage list: HANDOFF-park-bigger.md on feat/park-bigger ("PLAN — sphere
coordinates from day one"). The arrangement below supersedes its staging.

## Arrangement (coordinator, 20 Dec, late)
- Stage 0 is on main (#1008, b37a30690): `ParkPoint` + its owner, src/world/geo/parkPoint.ts; CHART_FLAT rule.
- NO stage-1 PR to main. Measured: world -> ParkPoint -> world is not bit-exact (worst 1.8e-7 m over 200k
  points to 150 m; ground owner vs terrainHeight agree to ~1e-7), and 1946 of 200k coordinates flip at the
  digest's toFixed(6), so converting checked-in parks moves every digest. Curves (route cubics, capsules,
  radii, lengths/turns) cannot convert between charts at all. So the file format moves to 6 inside stage 2a.
- Integration branch `feat/sphere-coords` (cut from main b37a30690). Stages 2 and 3 land on it, each its own
  PR into it, proved on seed 5. Format-5 files are refused there: only seed 5 loads until stage 4.
- Stage 4: one re-solve of all 16 there (3 lanes, solve lock), then ONE merge to main. Merge origin/main into
  feat/sphere-coords regularly; NEVER force-push it.
- Stage 5: the bigger park (R 198, +50% area) redone on top, from feat/park-bigger's constants.
- PR previews need all 16 parks, so stage PRs do not deploy: prove each with headless screenshots of seed 5
  from a LOCAL PRODUCTION PREVIEW (`pnpm run preview` on my port 5879) and say which.
- Per type, migrate the producer AND its readers in the same sub-stage (the stage 2/3 line is per type, not
  per directory): a type whose field becomes a ParkPoint has every reader converted at the draw/physics
  boundary through `worldOf`.

## Rules in force
lockf scratchpad/check.lock per job, each locked job <= 30 min; no check:exits locally; no full `pnpm run
check`; solves outside the lock at nice 10, max 3 lanes; port 5879; push after every commit.

## Stage 2a (branch feat/sphere-coords-2a, worktree .claude/worktrees/sphere-coords-1)
Layout + boundary + park file format 6. PAUSED 21 Dec by Jim (all work). No PR open yet; no solves queued.
Branch heads: feat/sphere-coords = b37a30690 (main at #1008); feat/sphere-coords-2a = see `git log -1` (pushed).

Done on 2a (all pushed; tsc + typecheck:test green; test/geo green):
- d6f399ac2 owner: ownFrame/inOwnMetres/atOwnMetres (a rigid thing's own metres: tangent plane at the ground's
  radius at its foot, tilt basis = Frame.setFromBearing at bearing 0), parkPointOfColumn/columnOf (transitional
  world-column bridge). Tests incl. control (planet radius instead of ground radius misses the model by >2 cm).
- 9224a68ab boundary on the sphere (src/world/boundary.ts profileBoundary -> GardenBoundary: containsAt,
  distanceToEdgeAt, closerThanAt, radiusAtAngle, outlineAt; column face transitional; outline()/extent are
  world columns). Area = ground area; radii solve (procgen/world/boundaryRadii.ts groundAreaB) Newton from the
  plane's closed form; minCurvatureRadius is geodesic curvature (boundaryProfile.ts). Gate pin = arc of the
  gate's ground column (transitional). geo/geodesic.ts angleToSegmentUnits (unit-vector kernel; arcToSegment
  unchanged to the bit). Park file: `$p` tag (writer isParkPointShaped / plainData isParkPoint). FORMAT 6.
- Consequence of format 6: every module that loads the park throws "no checked-in park" until seed 5 is re-solved.
  Unit tests that only need the boundary: run with LGP_PARK_RESTART=0 (test/geo/boundaryDistance passes so).

EXACT NEXT STEP: the layout on park points.
1. src/world/parkLayout.ts PlacedEntry: add `at: ParkPoint`, `doormat: ParkPoint` as the owners; keep x, z,
   entranceX, entranceZ as transitional world-column caches set ONLY by one factory (placedEntryOf) via columnOf.
   fountain: { at, radius } + cached x, z. parkFileWriter writes only {id, at, doormat, footprint, boundingRadius,
   signYaw}; parkFile.ts readLayout rebuilds through the factory.
2. procgen/world/parkLayout.ts on the sphere: band = arcFromCentre; area-uniform draw on the cap (cos(arc/R)
   uniform); near draws via atOwnMetres(ownFrame(near.at), ...); edge-band bisection with distanceToEdgeAt;
   edge gaps distanceToEdgeAt; footprints/doormats/door.local/castle turret nudge in the plot's own metres
   (inOwnMetres/atOwnMetres); lanes sampled as own-metres segments and tested in the other plot's own metres;
   ring gap and spread via arcBetween; door-faces-in via the centre's direction in own metres; gate corridor
   via arcToRun(p, centre, gate) + along-track; lawnOffLevel/railRaceSiteRefusal/NavGrid probes keep columns
   (cached x/z) until their own stages. LayoutNudge dx/dz -> own metres of the entry.
3. clearOfFootprints/clearOfPlots/shortlistFor (src/world/parkLayout.ts + procgen) keep their column API for now.
4. Then re-solve seed 5 ONLY (LGP_SEEDS=5 pnpm run build:parks, nice 10, outside the lock, 1 lane), prove
   with test:procgen-equivalent targeted checks on seed 5 + headless screenshots from a LOCAL PRODUCTION
   PREVIEW (pnpm run preview --port 5879 --strictPort), and open PR feat/sphere-coords-2a -> feat/sphere-coords.
