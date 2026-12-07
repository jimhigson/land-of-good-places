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
