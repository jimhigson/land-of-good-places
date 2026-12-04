# HANDOFF — #832 every collider matches its drawn mesh, tilt included

Branch `fix/colliders-match-meshes-832` off origin/main 893e23ca. Worktree
`.claude/worktrees/colliders-match-meshes`. Engineer: the #807 agent (a949256f).
Coordinator: main. Related: #807 (station platform one-off, to be closed when
this subsumes it; branch fix/station-leaned-platform), #826 riders
(a029698ced061c369), #820 bridges (a44b39a2ce66c340a).

## Phase 1 (now): measure, report to the coordinator before any refactor
- Instrument: every collider (CollisionWorld.forEachSolid) and walk surface
  (WalkSurfaces platforms, garden ramps) on all 16 checked-in parks against
  the drawn scene: tops raycast across the footprint, sides by horizontal rays
  at her heights. Control first: #807's platform mismatch on #792's seed-5
  park flags; a known-good does not.
- Deliver: worst-first list by kind, worst error per kind, a proposed general
  mechanism, its frame cost (8.3 ms budget), what it means for CollisionWorld
  (sub-stepping, hollow boxes, keepOutsFor).

## Phase 2 (after the coordinator's go)
- Mechanism: the mesh's placing transform owns its collider, tilt included.
- Move every collider; re-express #807's platform fix; salvage B (standing.ts).
- All-seeds invariant in test/procgen/invariants.ts; ARCHITECTURE-DECISIONS entry.

## Rules
nice -n 15, one heavy job at a time, Node 26 first on PATH
(`$HOME/.local/share/fnm/node-versions/v26.5.0/installation/bin`).

## Findings
- Instrument: `scripts/measure-collider-fit.mts` (+ `scripts/lib/triangleSoup.mts`,
  a 1 m plan-grid triangle soup; whole park 2.33 M triangles in ~0.35 s). ~20 s
  a seed. Tops: anchor the drawn top as a plane near the footprint's middle,
  `lean` = angle between drawn top normal and the given surface's normal,
  `worst` = drawn − given where that plane is drawn. Sides: rays inward at
  0.1/0.5/1.0/1.6 m against the solid's own meshes; fit `ny = a + b·n̂` over the
  hit faces: |b| = lean of the drawn sides vs the plumb collider, `toPlanet`
  its cosine with the planet's outward lean (≈ +1 stood on the sphere), a = taper.
- Controls (seed 5, 4 Dec): main station platform lean 21.99° worst −0.482 m
  (Bluebell) / 6.56° +0.171 (Sunny Side); #807 head 14c2b248: 0.00° +0.011 /
  0.00° +0.010. Indoor crates: MUTATE=lift worst exactly −0.030, tilt lean
  exactly 5.00°, shift side out 0.032→0.131. Library/reptile plinth plates
  (FramePlate/FacadePlate) read 0.0°/0.000 m (known-good leaned frames); lift
  is absorbed there because each has a second drawn top face 2–3 cm above
  (shell-plinth faces at −10.267/−10.298): resolution = drawn-face spacing.
  Bridge abutments read side lean 1.0°/2.6° at tilt 13° = drawn plumb (#820's
  finding), so the instrument reads what is drawn, not an assumed lean.
- First reading (seed 5): solid TOPS are mostly right (radius tops follow the
  lean); the class is (1) world-Y-flat walk surfaces — station platforms,
  carriage floors: lean = planet tilt exactly; (2) solid SIDES: drawn leaned
  with the planet (toPlanet ≈ +1, lean ≈ tilt up to 28° at the rim: lamp
  posts, fence posts, trees, boundary pillars, booths, benches, dodgems
  barriers, canopy posts, train pieces) against plumb colliders.
