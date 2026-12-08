# HANDOFF — #891 phase 1, the castle (fork of the rooms agent)

Branch `feat/physics-891-rooms-castle` (from `origin/feat/physics-891-rooms`
b1a0c40d), worktree `.claude/worktrees/physics-891-rooms-castle`. Brief: the
rooms agent's fork directive (castle only; report via SubagentHandback).
**Stopped 8 Dec on the coordinator's order** (fewer agents), mid-brief. Not yet
merged with `origin/feat/physics-891-rooms` — do that first (the rooms branch
has moved: c163ab98 check:doorframes and others).

## Goal
Every old-engine call gone from the castle's files (registrations, queries,
play bounds, `WalkSurfaces` sampling), the castle checks ported to physics
with `scripts/lib/bodyProbe.mts`, controls first, red runs kept.

## Decisions
- Physics never asked during construction except the slide-leg predicate,
  which only runs when a park is *solved* (`decideBuilt`; parks are files).
  It calls `physics.flush()` itself, excluding the slide's own solid.
- `player.groundSampler` → `Building.groundNear` → `groundUnder(physics, x, z,
  y + BUILDING_STEP_UP)`. Readers: Player, Game.ts:536/2218, TapNavigator,
  Parade, World.ts:1192 (fountain wrapper). It now sees benches/tables as
  ground within a step.
- Trampoline: rim + skirt static (`markSolid`), pad a moving solid
  (`markMoving`), registered by `registerMarkedSolids(interiorRoot)`.
- Lobby back wall: the castle's one undrawn solid,
  `'castle lobby back wall (not drawn)'` (`Building.ts` `addLobbyBackWall`).
- `buildSlideSupports(this.slideLegs, collision)` left alone (brief).

## State — DONE (all pushed; head 335f040d)
- `src/world/building/Building.ts` — every `register*Collision`, `boundTo`,
  `setPlayBounds` deleted; sampler, doorstep, refuseDoor, wayOut, ball-pit
  landings on physics; `castleFloorAt` for floor lookups; lobby wall added.
- `castleInterior.ts` — only `registerMarkedSolids` remains.
- `ShopUnits.ts` — takes `floorGroups` only; counter is a mark in `kiosk.ts`.
- `Trampoline.ts`, `ground.ts` (`groundUnder(..., asking)`).
- `test/lazy/castleDoor.test.ts` — counts `physics.colliderCount` (125, > 40).
- `scripts/lib/castleTowers.mts` — walker vs drawn tower stone; controls:
  castle centre from 24 m stays ≥ 1 m off; tower-body-0 with its stone
  disabled is reached within 0.5 m.
- `scripts/check-hall-solid.mts` — banquet via bodyProbe; green.
- `scripts/check-benches.mts` — fully ported (headless park, `aloneWith`
  one-kind worlds, `centreOf` floor classification, two-frame hold +
  `touchingSolid`, capsule `reachAt`). **Red on purpose — one finding, below.**
  Everything else in it is green: 72/72 bench faces met at 0.005…0.027 m;
  rampart 9/9 lanes each on +x and +z.

## State — LEFT, file by file
- `scripts/physics/castle.mts` §3 — still iterates the old
  `collision.forEachSolid`, now 0 walks, so its control fails. Retarget on
  physics colliders owned by `'castle'`, not floors (`'castle floor'`,
  `'castle roof deck'`, `'castle lift car floor'`, `'castle porch'`), not
  movers, not `(not drawn)`. Use `centreOf` from check-benches (hull/trimesh
  colliders have translation 0,0,0 — classify by vertex centroid). Keep the
  floors-kept control. Say honestly the old 36 "through" were footprint
  artefacts.
- `scripts/check-castle-floors.mts` — still `new WalkSurfaces()` +
  `surfaces.sample`; passes as is. Port optional.
- `scripts/check-castle.mts`, `check-castle-window.mts` — not re-run since
  the Building changes; run them. Stale comment at check-castle.mts:1031
  ("indoor collision is height-blind").
- Stale comments to fix: `SpaceManager.ts:28` (setPlayBounds); `dressing.ts`
  232, 304, 416–421, 494–529; `castleFurniture.ts` 83, 98, 933–964;
  `castleAssets.ts:458` (maxSafeStep); `Shell.ts` 777 (`ROOF_BATTLEMENT_TOP`
  doc cites `registerInteriorCollision`), 920, 1154, 1171; `buildingFrame.ts:75`;
  `floors.ts:182`; `stepReach.ts`; `layout.ts:81`.
- **Castle interior wall beside the exit (for check:doorframes, 33/995 edge
  lanes): NOT done, NOT checked.** Deck 0 has 4 `'castle storey wall'`
  solids + `'castle lobby back wall (not drawn)'`; whether any covers the wall
  line 1.5 m past each exit post is unmeasured. Probe a 0.2 m ball there first.
- Final gate not run: `pnpm exec tsc --noEmit -p .` (was 0 before the last
  check edits; scripts are not in tsconfig), `pnpm run typecheck:test`,
  `pnpm exec vitest run test/lazy`, every castle check, `scripts/physics/castle.mts`.
- Remove the baseline worktree `../physics-891-rooms-castle-base` (baselines
  in its `.cache/base/*.out`; check-benches baseline exit 0).
- Callers of `building.surfaces`/WalkSurfaces outside scope: ParkMap.ts:804,
  Hotel.ts:368/630, hotel/interior.ts (addPlatform, sample), Library.ts
  554/1362/1618, World.ts 268/289/299/307/349/551/562/1008. Hotel floors must
  be physics solids now (the sampler no longer sees WalkSurfaces platforms).
  Do not delete `surfaces.ts`/`floors.ts`/`stepReach.ts` while these remain.

## Findings
- **She can jump off the roof garden and fall forever (left RED in
  check:benches).** The kerb is 0.55 m (under her 0.62 m step); from it a jump
  puts her feet 1.83 m up (6.6²/34 + 0.55), over the merlons' 1.60 m tops.
  Measured: 56/56 lanes round the roof escaped jumping; one followed fell
  229 m in 5 s with no ground within 500 m. Also, with turret solids in, a
  jumping approach climbs a turret cone to feet 5.8 m. Needs Jim's call
  (memory: "ask before any blocker"): an undrawn blocker above the merlons,
  taller drawn merlons, or a fall-recovery respawn. Out of my scope to decide.
- **One- and two-frame stalls on open floor** (src/physics, out of scope): a
  body walked at 5 cm/frame across the mall floor dropped to 1–2 mm on frames
  22–23, roof frames 13–14, touching only `'castle floor'`. A micro-hitch.
- **Standing on the kerb edge jitters** feet 0.49↔0.54 m frame to frame.
- Physics truths the checks were restated to: she steps onto 0.44 m benches
  and the 0.55 m roof kerb; banquet benches 0.36 m then tables 0.675 m; a
  capsule meets a 0.44 m edge 0.593 m from its middle, not 0.62.
- Ball-pit floor reads 0.27 m higher (the drawn floor). Facade steps differ
  from the old ramp by up to ~0.4 m.

## Traps
- `collider.translation()` is (0,0,0) for every hull/trimesh mark — classify
  a solid's floor by its vertex centroid (`centreOf`), or you silently measure
  nothing (planters, turrets, pavilion, woodpile all read as "no floor").
- A "held" frame alone is not a hold — floor seams stall for 1–2 frames.
  Require a solid within 3×SKIN of her body.
- `PLAYER_LONGEST_STEP` is per `MAX_FRAME_DELTA`; passing `dt = 1/30` makes her
  run at ~28 m/s and the turret walk loses its teeth.
- Walks at the rampart from the roof's middle hit the trampoline (solid now);
  use `aloneWith(floor, keep)` to walk among one kind of solid.
- `addStatic` / `setEnabled` are invisible to queries until
  `physics.stepWorld()`.
- Every Bash call: `cd` into the worktree first, then
  `eval "$(fnm env --shell zsh)" && fnm use`.

## Red runs (geometry: seed 5 headless park, this branch at 335f040d)
- check:benches, bench marks dropped (`dressing.ts:479` commented): exit 1,
  63 failures ("no 'deck bench' solid", each bench "walked straight through",
  clause 3 room at floor). `.cache/castle/red-benches-a.out` (gitignored).
- check:benches, roof-turret solids dropped (`Shell.ts:849 solidAs`): exit 1,
  but **only the presence clause** ("no 'roof turret' solid") fired — the
  16-bearing sprint at the turrets stayed green without them. A 32-bearing,
  0.12 m/frame walk *did* reach 0.02 m of a turret's middle without its solid
  (`.cache/castle/turret-diag.mts`). So the turret walk clause needs more
  bearings / a slower stride to have teeth; not yet fixed.
- castleTowers, castleDoor, hall-solid red runs: `.cache/castle/red-*.out`.
