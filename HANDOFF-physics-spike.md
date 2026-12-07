# HANDOFF — physics-engine evaluation spike

Branch `spike/physics-engine`, worktree `.claude/worktrees/physics-spike`.
**Evaluation spike, not a migration.** No PR, no merge. Report goes to the
Overseer as the final message.

## Task (from the Overseer, 7 Dec 2026)

Can a real physics library's kinematic character controller (Rapier
`KinematicCharacterController`, Jolt `CharacterVirtual`, …) replace the
hand-made player collision (`Collision.ts`, `standing.ts`, `Player.ts`,
`movement/gravity.ts`) with a few rules?

1. Inventory every special case in today's player collision/standing.
2. Prototype on seed 5 behind a flag: colliders from drawn meshes, up =
   towards planet centre, jumping. Count custom rules.
3. Measure, today vs prototype, with controls proving the instrument can
   fail: squeeze traps (#843 slot near (-27.5, 61.6), #849 train/fence),
   walk-through-solids marches, crack crossing, hotel + castle interiors,
   frame time (desktop + throttle), bundle size, determinism.
4. Migration cost estimate.

## Framing (Overseer, later on 7 Dec)

Jim stopped all other physics work (#854 squeeze traps and
`feat/walk-on-boards-train` paused; bridge rebuild is rendering-only). The
final report is a **refactor plan**: target design, its few rules, what gets
deleted, the order of steps, and what each step proves — backed by the
prototype measurements, plain for Jim.

Second requirement (Jim, 7 Dec): *"the physics engine port should include
awareness that we want to look as if we used the new engine for the beginning,
not bolted on as an after-thought"*. So the plan must have: no adapter keeping
`CollisionWorld`'s API alive; old engine deleted (no flag, no legacy path at
the end); colliders created where objects are built, from drawn meshes (not
translated from circles/walls/boxes — the prototype's translation is only a
measuring device); checks + headless sim on the same library through its API;
names/docs/ARCHITECTURE.md written as if it was always so. Say which concepts
disappear entirely and which survive as game rules.

## State

- [x] 1 inventory (subagent, read-only; summary below)
- [ ] 2 prototype
- [ ] 3 measurements
- [ ] 4 cost

## Findings (record as found)


### Inventory (step 1) — 91 rules: A 62 / B 17 / C 12
A = a real 3-D character controller makes it unnecessary; B = game rule that
stays; C = design decision (mostly "step up onto knee-high things or not").
~30 of the A rules exist only because colliders are 2-D footprints with
heights on a sphere (carryReference, chartStep/realStep, radial hop split,
topRadius/topSlope/shear sections, fallStoppedAt, landsOn, flightRefused...).
The squeeze family (dropWedges, ledge following, crackFloor, liftOutOfSqueeze,
nearestFit, settlesWedged, walksIntoWedge, pinch guard, escort latch, wedge &
hover rescue) exists because the resolver pushes per solid and can end inside.
Rule-code lines: Player ~560 code lines, standing.ts ~610 lines (all),
gravity.ts 362 (all), Collision.ts ~1100 code lines of rules (of ~2400).
Survivors of a migration: Collision.ts registration/grid/planner queries
(isClearCircle, solidDepthAt, forEach*), NPC resolve (NpcCharacter uses
resolve + 9 gravity.ts functions), NavGrid lattice, dismount put-down rule.
Risk: player on Rapier while NPCs/lattice/put-down keep the old model = two
definitions of "solid"/"step".

### Prototype build notes
- Rapier in the headless park: `headless-canvas.mjs` stubs a `window` with no
  `performance`, and Rapier's WASM reads the clock through
  `window.performance.now()` — every `World.step` hit `unreachable`. Fixed in
  `scripts/spike/rapier-node.mts`.
- Train riders are parked at 1e5 m (`RIDER_AWAY`): extents must skip movers,
  or the layer grid tries to allocate 12 GB.
- World build (seed 5, all spaces): 3804 solids -> 5551 convex pieces, 144k
  ground cells, ~0.7M layer triangles, 512 edge pieces; 3.8 s with 0.2 m layer
  pitch everywhere, 20 s with 5 cm indoors (for the lobby's 0.1-0.16 m arc
  treads). verify-world: ground 3/2448 bare points >3 cm off; solid tops 0/2937
  lower than drawn; walk layers 13/2808 off (lobby arc treads: Rapier `castRay`
  misses a tread that `intersectionsWithRay` reports — unexplained, noted).

### Results so far (seed 5, Node, same colliders for both engines)
- **E1 squeeze #843** (169 approaches: 24 bearings x 3 distances x walk/sprint x hop x 60/12 fps):
  today 98 end inside a solid (deepest 0.49 m, the wooden garden wall), 8 jitter at rest, 0 frozen;
  Rapier 0 inside, 0 jitter, 0 sliding, 0 frozen.
- **E2 train/fence gap #849** (94 drops beside the stopped train at 10 stops):
  today 59 rest inside (deepest 0.76 m, fence and engine), 0 jitter, 1 sliding, 0 frozen;
  Rapier 0 inside, 0 jitter, 4 still sliding slowly at 4 s, 0 frozen.
- **E4 crack** (two 0.44 m blocks, gap 2 cm..1.5 m, walk/sprint, 60/30/12 fps): today's feet drop to
  the floor in the crack at every gap from 5 cm up (drawn dip 0.1-0.24 m); Rapier straight across up
  to 0.5 m (dip <= 1 cm), 0.8 m dips 0-10 cm. Control: 1.5 m gap — Rapier falls in (0.44 m) and with
  autostep off cannot walk out (needs a jump), today climbs out (step-up 0.62).
- Mover rule fixes found by the experiments: RULE 4 keeps vertical velocity too (was: creep down
  steep edges / unbounded fall when wedged); jump allowed when held up by anything (a V between
  train side and fence top is not "grounded" but she must be able to jump out).
- Instrument fix: bodies lean with the planet (Rapier's capsule tilts up to 16 deg); the depth probe
  slices along each body's own axis — the first run counted a leaning capsule as 0.15 m into a bush.
- Bodies must be disposed between runs (a left-behind capsule is an obstacle for the next run).
- Bundle: Rapier compat (wasm inlined) +4.34 MB raw / 1.65 MB gz / 1.20 MB br; plain wasm build
  3.08 MB raw / 1.17 MB gz / 0.85 MB br + JS glue. Today's whole JS: 9.88 MB raw / 3.34 MB gz / 2.57 MB br (83 files).

### More results
- **E3 marches** (513 solids >0.7 m tall of 372 kinds, every space, 16 bearings, walk@60 + sprint@12;
  starts clear for both bodies; falls off a floor counted apart): today 159/5514 marches went >5 cm
  into a solid (deepest 0.62 m — her body over knee-high daises/benches before the step-up, by design);
  Rapier 0/5456 (deepest 0.037 m). Neither had her centre inside the marched solid.
  Per step incl. the instrument: today ~45 us, Rapier ~320 us (profile pending).
- Lesson: Rapier's controller never pushes a body out of a solid it starts inside — starts must be
  clear for each body's own shape (the leaning capsule), and in the game anything that appears on
  top of her (owl landing, train arriving) needs one push-out rule.
- Interiors need the rooms' leashes (setPlayBounds circles) as walls in the Rapier world, or she
  walks out through doorways into nothing. Both engines leashed in interiors.mts now.

### Plan inputs gathered
- Today's engine: Collision.ts 4224, standing.ts 628, gravity.ts 362, playerSim.mts 750 (hand copy),
  surfaces.ts 297, Player.ts ~560 rule lines of 2877. `collision.` used 319x in 63 src files and
  57 script/test files; 101 collider registration calls in 33 files; 18 check scripts drive SimPlayer.
- NPC_COUNT = 24 (+ parade). Each resolves against CollisionWorld every frame — a full KCC each
  would cost ~24 x 0.2-0.3 ms on desktop: NPCs need a cheaper path (lattice + overlap queries).
- Rapier 0.21 variants on npm: compat, simd-compat, deterministic-compat (each ~1.2 MB br).

### Ground and cost (the big one)
- The ground as a 0.5 m height field sampled from `walkableGroundAt` was ~90% of a Rapier step
  (controller alone on a box floor: 2-4 us). The **drawn terrain mesh** (72 rings x 128 segments,
  18k triangles) as a trimesh: Rapier step mean 27 us / median 21 / p99 129, against today's
  33 / 27 / 175 (same 8 walks, Node, this Mac). Drawn mesh vs analytic ground: 2432/2442 points
  within 3 cm. So "colliders from drawn meshes" is also the fast design. setup.mts defaults to it.
- **Autostep 0.62 is harmful** in Rapier's controller: squeeze 9 inside / 4 jitter / 40 sliding,
  train gap 3 inside / 29 jitter / 22 sliding (autostep off: 0 / 0 / small slides). Keep autostep
  off (or tiny), and keep today's auto-hop as the game rule for knee-high things.
- Ghost control on marches goes red as it must: 3089/5200 into, 2034 centre inside.
- All experiments now leash every room as walls (setup.mts `leash`), and today's engine gets the
  same `setPlayBounds`.

### Final numbers (drawn ground, autostep off, rooms leashed) — 7 Dec evening
- Squeeze #843 (153 runs): today 86 inside (0.49 m), 6 jitter, 0 frozen | Rapier 0 inside, 0 jitter, 6 slow slides (2 cm/0.5 s), 0 frozen.
- Train gap #849 (94 drops): today 59 inside (0.76 m), 0 frozen | Rapier 0 inside, 0 jitter, 4 slow slides, 0 frozen.
- Marches (5500): today 159 into (0.62, step-up overlap) | Rapier 0 (0.037). Ghost control 3089/5200 red.
- Interiors (12 spaces, 288 runs): today 105 into (0.62) | Rapier 0 into on a floor; 8 walked out of open
  doorways into nothing (harness has no door triggers; today's engine refuses to walk off a floor edge).
- Determinism: both 8/8 bitwise, same world and identically rebuilt world (a differently built
  world diverged after 180-580 frames: build order matters).
- Player step, Node (8 walks x 600 frames): today mean 68 / median 26 / p99 238 us; Rapier 47 / 22 / 228.
- World step: ~50 ns per collider whatever their parenting (10k: 0.55 ms); queries do NOT see a moved
  collider until the next step. So: one world per space, few merged static colliders, step only
  where something moved. Rebuilding the train's colliders each frame: 0.58 ms mean, 13 ms p99 (don't).
- Headless Chromium (browserRun.mts; Chromium's timer is 0.1 ms grained, so means only), player step:
  1x today 25 us / Rapier 22 us; 4x 100 / 90 us; 6x 150 / 134 us; p99 equal (0.1 / 0.8 / 1.3 ms).
  Rapier init 28 / 107 / 167 ms. Translated world build 1.4 / 5.7 / 8.6 s (translation only; the
  park's own build is 2.9 / 12 / 18 s). World step not measured in the browser.

## State: DONE — report handed back. Plan is in the hand-back message.
