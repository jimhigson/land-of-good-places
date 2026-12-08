# HANDOFF — #891, the switch to Rapier

Branch `feat/physics-891`, worktree `.claude/worktrees/physics-891`.
This is one PR for the whole port. It opens as a draft at the first visible
slice (her walking on Rapier), and its preview grows at each milestone.

## Jim's rulings (8 Dec 2026; also on #891 and in memory `physics-port-rulings`)

- *"a 'normal' physics-based engine with as few special rules as possible"*.
- **Her body: "do it the way most games do"**, a kinematic character
  controller (capsule, collide-and-slide), not a simulated ball.
- **Step up**: she walks onto knee-high things without a hop.
- **Everyone solid**: children, grown-ups and pets are solid, pets included.
- **The slide is real physics**: she really slides down it. Every other ride
  stays scripted.
- Explain choices to him in game terms ("like Mario"), never engine jargon.

## Findings (record as found)

- **Rapier's `World.step()` is O(colliders) in its JS wrapper, not in the
  physics.** After every step, `World.mapNewSoftBodies()` walks every collider
  and body in JS (`unmapRemovedColliders` calls `raw.contains` on each), at
  ~55 ns per collider: 5,000 statics cost 0.27 ms per step. The pipeline step
  alone (`world.physicsPipeline.step(...)`, the same arguments) costs
  **~15 µs with 10,000 statics and 30 moving capsules**, and queries see the
  moved bodies. We never let the engine create or remove colliders itself (no
  soft bodies, no tearing), so the re-mapping has nothing to find: we step the
  pipeline. See `scripts/physics/stepbench*.mts`. So every solid keeps its own
  collider (identity, a real inside); no merged batches are needed.
- **Queries do not see a moved collider until the next step** (measured;
  `propagateModifiedBodyPositionsToColliders` removes the old place from the
  broad phase but does not add the new one). The frame steps once, after the
  movers move and before anything queries.
- **The drawn park is too big to collide with mesh for mesh**: seed 5 has
  7,333 mesh objects, ~2.0 M triangles plus ~3.7 M in instances
  (`scripts/physics/census.mts`). So the builder marks the drawn part that
  is solid and picks its shape: a box or a hull for props, its own triangles
  for walls, floors, stairs and shells. That is how most games do it.
- The spike (`spike/physics-engine` 063b3eef) found Rapier's autostep at
  0.62 m put her inside things. Jim wants step-up, so it gets built and
  measured properly here, with controls.

## Target design

```
src/physics/
  rapier.ts         loads Rapier once (browser and Node)
  Physics.ts        the park's physics world: colliders, kinematic bodies,
                    the frame's step, queries
  solids.ts         colliders from drawn objects (box / hull / mesh), static
                    or following a moving object's own matrix
  CharacterBody.ts  the character controller: capsule along up, gravity,
                    jump, step up, snap to ground, ride on moving things,
                    pushed out of the way of moving things
```

- One Rapier `World` for the whole park. Every space is far from the others,
  so they never meet.
- **Statics**: one collider per drawn solid, built where the object is built,
  from its drawn geometry and its world matrix (the planet tilt included).
- **Movers** (train, owl, lifts, ride decks): kinematic bodies whose pose is
  copied from the drawn object's own matrix every frame. The transform that
  places a mesh is the one owner of where its collider is (#832).
- **Characters**: a kinematic capsule each. Hers moves by the character
  controller. NPCs and pets walk their routes (navigation, as most games do
  crowds) and are solid to her and to each other.
- **Invisible blockers** (the park's edge, anything else) are explicit, named
  and few.

## Steps (order of work)

1. [ ] `src/physics/`: loader, world, solids-from-drawn, `CharacterBody`, and
       the instrument suite with controls (marches, squeeze, crack, step-up,
       ride-along, push-out, interiors, determinism).
2. [ ] Colliders where things are built, in every builder (the old
       registrations stay until step 7). Prove drawn is solid by marches.
3. [ ] The player on `CharacterBody` behind `?physics=rapier`. **First
       preview to Jim.**
4. [ ] NPCs, pets, the parade, put-down, the route lattice and placement on
       physics queries.
5. [ ] Train, owl, lifts and ride decks as kinematic bodies; the train's
       look-ahead for anyone on the line.
6. [ ] The slide as real physics.
7. [ ] Checks drive the real mover; `playerSim.mts` deleted; the old engine
       and the flag deleted; ARCHITECTURE.md and CLAUDE.md rewritten as if
       it was always so.

## State

- Step 1 in progress.
