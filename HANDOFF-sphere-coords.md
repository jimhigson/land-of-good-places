# Handoff: sphere coordinates from day one (stage 0 of the migration)

Jim, 20 Dec 2026: "We can't work on a plane. It has to be on a sphere from day one, using coordinates suitable
for a sphere." Full plan and stage list: HANDOFF-park-bigger.md on feat/park-bigger ("PLAN — sphere coordinates
from day one"). Each stage merges to main through its own PR when green on its targeted checks.

Stage 0 (this branch, feat/sphere-coords-0, from origin/main): the type and its one owner.
- src/world/geo/parkPoint.ts: `ParkPoint` (branded, fields parkX/parkZ — PARK_CHART, azimuthal equidistant
  about the park centre), parkPoint/parkPolar/parkPointOfWorld/parkPointOfDirection, worldOf (THE conversion to
  three.js world, altitude along the local up over the terrain), geoOf, directionOf, arcBetween/arcToRun/alongRun
  (great circle on the cap, via geodesic.ts), arcAtMost/arcAtLeast (the two chart bounds; chart reads LONG).
- check:flat-primitives rule CHART_FLAT: hypot over parkX/parkZ, or two points' components differenced,
  outside src/world/geo. Armed by three fixtures; two must-not-fire cases.
- test/geo/parkPoint.test.ts: round trips, on-the-ground, lift along up, radial exactness, great circle,
  bounds both ways over 129k pairs, run distance vs a dense march, each with a control.
Known duplicate to retire in stage 2e: boot/claimSurface.ts keeps its own unit-vector run kernel
(arcPointToRunUnit) beside geo/geodesic.ts's arcToSegment.
