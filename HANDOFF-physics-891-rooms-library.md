# HANDOFF — #891 phase 1, the Library (fork of the rooms agent)

Branch `feat/physics-891-rooms-library` (from `origin/feat/physics-891-rooms`
b1a0c40d), worktree `.claude/worktrees/physics-891-rooms-library`. Brief: the
rooms agent's fork message (one building: the Library). Report goes back to
the rooms agent via SubagentHandback. Scratch: `scratchpad/lib/`.

Scope: `src/world/library/**` except `LibraryKids.ts`/`libraryKidDriver.ts`,
`src/art/models/library*.ts`, `scripts/check-library.mts` non-player parts,
new `scripts/lib/libraryProbe.mts` if needed. Not bodyProbe, physics, Player,
NPC, park, invariants.ts.

## Baseline
`pnpm run check:library` before any change: exit 0, 468 ✓, 80 s
(`scratchpad/lib/base.txt`).

## State
- [x] src port (1e962472): props = footprints + physics handles; shell.ts's
      collision gone (`LIBRARY_SHELL_SOLIDS` plain data for invariants:
      edges[0].halfThickness = END_HALF 0.1); roomShell walls/floor/den/
      lintel/lanterns = drawn solids; owl = moving capsule only; leaf = one
      mover (`SecretLeaf.solid`, `.standable`); cat/den `*Solid` handles;
      Library: `exteriorSolid`, `skirtSolid`, `footprints`, groundUnder at
      runtime, no setPlayBounds, kids' predicate = standsClear column.
      tsc 0, typecheck:test 0.
- [ ] check-library non-player instruments → bodyProbe
- [ ] probes rooms-doorways --only=library, rooms-marches --owner=library

## Decisions
- Secret shelf: the old shut box held the doorway for the whole swing; now
  the drawn leaf is the only solid, so the doorway opens as it swings (away
  from her, into the den). Player-noticeable; clause restated.
- `LIBRARY_CHECK_OPEN_CORNERS` / `OPEN_EDGE`: no such solids now.

## STOPPED 8 Dec (coordinator's order) — what is done, what is left

Head: `40926129` on `feat/physics-891-rooms-library`. Not yet merged with
`origin/feat/physics-891-rooms` (it has a new `check-doorframes.mts` and a
changed `rooms-doorways.mts`): **merge it first, keep both sides in
rooms-doorways** (mine: `floorOrSampler` for the `--control` boxes).

### Done
- `src/world/library/**` on physics alone (commit 1e962472; `tsc -p .` and
  `typecheck:test` exit 0 at that commit). Owl capsule now also pushed onto
  `props.solids` as `'the owl'` (40926129) so checks find/remove her by name.
- `scripts/physics/rooms-doorways.mts`: library `--control` boxes now sit on
  the physics floor (0a4674e1). Control: 52 failing, the 2 "ok" are the den's
  must-not-be-reached lines. Plain run: 54 ok, 0 failing.
- `scripts/check-library.mts`: every old-engine call is gone except
  `new Player(world.collision, …)`, `StoryCamera(…, world.collision, …)`,
  `Parade(…, collision, …)`, `NavGrid(collision, …)` and NAV's
  `surfaces.sample` (not mine: player / park / nav). The harness `child.step`
  now steps `world.physics.step(CHILD_DT)` last, as `Game.tick` does.

### Left, file by file
- `scripts/check-library.mts`:
  1. **Never run since 40926129.** Run 1 (77e42b9d) was 395 ✓ / 98 ✗ and took
     **59 min** (baseline 80 s). Physics is not the cost (stepWorld 0.013 ms,
     a 200-frame march 17 ms, roomFor 1.6 µs): time the sections (prefix each
     output line with a timestamp) — suspects are the old-engine Player/kids
     falling 220 m in a floorless room ("dismount: no clear, open spot" spam)
     and NAV's per-frame `navAsk`.
  2. Lines ~7293 and ~7302 (SECRET SHELF, "her feet find the open leaf's
     top"): still call `topUnder(...)`; restate like LANDING (`solidUnder` +
     `isOwnSolid`), then delete `topUnder`.
  3. LANDING (restated, unrun): on run 1 the desk missed at (6.98, 6.80) and
     (7.22, 6.64) landing 1.058/1.115 over a 1.020 top — almost certainly the
     reading lamp's **hull** sloping out over the desk past its disc footprint
     (a solid where nothing is drawn). If the new run names the lamp, that is a
     real finding: report it, don't loosen. The control had 192 hits "in the
     air": the new control names which solid — check whether drawings
     (`'box'` from a drawing = its AABB, mouldings included) overhang their
     footprint records by >0.1 m.
  4. FACADE / plinth / portico (restated at her feet, unrun): run 1 had 0.34 m
     into the cella, 0.28 into the plinth, 0.31 in the portico — measured at
     the building's base while the building leans tan 0.268, which slides the
     plan 0.27 m per metre of height. If still red after the feet fix, diag
     one march at the front-west corner (local x −8.38, z 2.78).
  5. WITH A REAL CHILD / OWL / KIDS / STORY / SIT / CREATURES' jumps: red
     because `Player` and `LibraryKids` still move on the **old engine**, and
     the old engine has no library floor any more (she floats/falls; kids'
     feet 220 m off the floor). Not mine (player/NPC agents). To preview them
     on the body, preload `globalThis.location = { search: '?physics=rapier' }`
     (`node --import <preload> …`) — kids stay broken until NPCs port.
  6. Then: break each changed clause once and keep the red output (hooks:
     `LIBRARY_CHECK_REMOVE=…`, `LIBRARY_CHECK_OPEN_SHELL=1` (now removes the
     building's one solid), `MUTATE=block-walk|block-route|block-cushion|
     seal-den|open-leaf-hollow|wide-creature-tops|no-lintel`).
     `LIBRARY_CHECK_OPEN_CORNERS/EDGE` now throw (those solids are gone).
     `REMOVE='bookcase west-2'` → now `'the secret shelf'`.
  7. Delete the temporary `LIBRARY_CHECK_DIAG` lines if any survive.
- `scripts/physics/rooms-marches.mts --owner=library` (no `--room` flag):
  walks old-engine solids, so it reports **0 solids** and asserts nothing.
  Needs porting to physics solids, or say so.
- `test/procgen/invariants.ts:13782` reads `library.shellSolids.edges[0]
  .halfThickness`: kept as plain data `LIBRARY_SHELL_SOLIDS` (0.1, the old
  plinth edge) in `shell.ts`. Report to the parent; the park owner decides.

### Traps
- **Her body is a capsule, round at the feet.** A stone `h` over her feet
  meets her at `√(r² − (r−h)²)`, not `r`; any plan-depth measure written for
  the old cylinder over-reads by up to 0.4 m (lanterns, plinth). Use her
  middle at the obstacle's middle, or `bodyRadiusAt(h)`.
- **Autostep works flying too** (gravity 0): a flier passes any wall whose top
  is within ~0.7 m of her feet (plain west wall: held up to 4.40 m of 5.20).
- **At a creep she stalls at steps**: 5 cm per 1/12 s frame (0.6 m/s) sits
  ~3 s against the library's 18 cm step; at 4.5–6 m/s she climbs at once.
  Marches now use `strideFrame(step)` = stride / PLAYER_MAX_SPEED. Possibly
  worth telling the physics agent (a gentle stick push may stall on steps).
- **Steps are standable**: `roomFor` (a floor-level column) calls a cushion
  or a chair seat a block; the old `walkableAt` did not. Fill and AISLES use
  `standsWithinAStep` (`Physics.standingSpot`, reach 0).
- **The owl is a person**: `people:false` questions (roomFor, groundBelow)
  step past her. Ask her alone with `owlTouches` / `clearOfOwlToo`, or
  `topOver(…, {people:true})`.
- **Don't `removeMover` a solid you will ask about again** — its collider
  handle dies. `takeOut` switches movers off (`setMoverEnabled`).
- A removal or `addStatic` is invisible until `stepWorld()`.
- Scripts are not in any tsconfig: typecheck the check with a throwaway
  tsconfig extending `./tsconfig.json` with `files: ["scripts/check-library.mts",
  "vite-config-env.d.ts"]` and `allowImportingTsExtensions`; ignore the
  `process` and the two pre-existing readonly `frame`/`elapsed` errors.

### Behaviour changes a player would notice (so far)
- The secret shelf's doorway opens as the leaf swings (it was held shut until it landed).
- The owl is one capsule everywhere (desk, flight, chair) — her wings in flight reach past it.
- The dragon, cat, pile and nest are hulls of their drawings; whether she can stand on the cat/dragon is unmeasured until the player is on the body.
- The building is one drawn solid; nothing undrawn added (no `(not drawn)` statics).
