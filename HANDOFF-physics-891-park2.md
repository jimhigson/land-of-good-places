# HANDOFF — #891 step 4/7 phase 1, the park outside

Branch `feat/physics-891-park` (reset onto `feat/physics-891-step4` bad89ebe;
the old step-2 `park` branch was already merged into it), worktree
`.claude/worktrees/physics-891-park`. Spec: the coordinator's brief (phase 1:
every old-engine call gone from the park's files) and `HANDOFF-physics-891.md`.
Coordinator merges; no PR from here. Do NOT run `build:parks` or edit `parks/`.

## Plan

1. Baseline: every probe + control on the untouched branch (the per-site proof
   that a physics solid covers what each old registration covered).
2. Builders: drop every old registration (`kinded`/`add*`/`toppedNarrow`/
   moving boxes), keep the physics solid; fix comments.
3. Queries: `isClearCircle`/`clearOfBoundary`/`playBounds`/`forEach*`/
   `resolve` → `physics.standsClear` / `groundBelow` / the boundary itself.
4. Probes that picked targets from `forEachSolid` march at physics solids.
5. test/procgen + check scripts in this area on physics.
6. tsc, typecheck:test, test:procgen, validate:parks (report per seed).

## Findings

- **Baseline, untouched branch (bad89ebe), seed 5** — the per-site proof that
  each old registration's place is covered by a physics solid. Logs in the
  agent's scratchpad; numbers here.
  - `open-park.mts --owner=` (old footprints, thin-solid march): stopped 716,
    onto 212, under 39, through 45, no clear start 84; control through 947.
    The 45 throughs are the step-2 handoffs' known artefacts: plumb footprints
    vs leant posts (trestle 7, canopy post 5, wooden post 1, ferris leg 13,
    dodgems post 10 — her middle taken plumb out at 17-22° lean), dodgems pad
    lower than the old ring top (barrier 3), the parapet kerb at a ramp foot
    (5), the shelter roof walked onto from the wall (1).
  - slide leg (`--kind='slide leg'`): 31 stopped, 4 onto, 0 through.
  - `marches.mts` booth: 104 stopped, 0 through. `open-park-drawn`: 0 through
    on all 5 kinds, control 1298 through. `open-park-ways` 17/17, control 0/17.
    `stalls` 0 failing, control 698. `train` 0 sections failing, control sees
    it. `fountain` jump out 24/24, in 6/24, walking 0/0; control 24/24.
- **`ball-pit.mts` was red on step4** (out again 22/24): the slide's chute
  (solid since step 6) lies in the pit; two straight walks out meet it. Fixed
  in the probe: a stopped walk goes round (±45°). Red-run: a post ring raised
  round the middle while she is in → out 0/24, exit 1.
- **test:procgen on step4 baseline: 7 failed** — `nothingStandsInTheSlide` on
  seeds 0 4 10 11 12 13 15: lamps/fairy poles through the chute; needs the
  coordinator's re-solve (`HANDOFF-physics-891.md`), not this branch.
- `Fountain.groundLevel` and `World.attachPlayer`'s `player.groundSampler`
  composition are the player's old ground sampler (the old invisible 0.70 m
  wading floor); left for the player agent / phase 2 (fountainHop.ts calls it).
- `procgen/world/parkLayout.ts` floods a `NavGrid` (crowd's) over a planning
  `CollisionWorld` of plot footprints. Depends on what the crowd agent does to
  NavGrid's constructor — coordinate at merge.

## State

- [x] FairyLights, LampPosts, Fountain, Garden (boundary chain), Scenery
- [x] merged step4 c7ea6e20
