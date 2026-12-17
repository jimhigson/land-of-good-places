# Handoff: big buildings fade when they hide her

Jim, 16 Dec 2026: "when the player is obsured by the land hotel and other large
buildings, they should go transparent, like others do"

Branch `fix/building-occlusion-fade`, worktree `.claude/worktrees/building-fade`.

## Findings

- The mechanism is `world/FoliageFade.ts`: trees (instanced stand-ins) and any
  `SightlineOccluder` (an upright capsule + `setFade(alpha)`) registered with
  `addOccluder`. Only the fountain statue was registered. No building faded.
- Building fronts live under their anchor plot groups (`anchor:hotel`,
  `anchor:building` = castle, `anchor:library`, `anchor:reptileHouse`,
  `anchor:arcade`). Hotel, library, reptile house are static-batched
  (`parkStatics.ts`), so the fade must walk the plot group *after* batching and
  touch only drawn (layer-0, visible) materials — `auditBatched` flags a source
  material that changes while its batch draws another object.
- Measured in the browser: none of those plots' drawn materials is shared with
  anything else in the scene. Already-transparent ones exist (castle rose
  window 0.42), so base opacity/transparent/depthWrite must be kept.

- Seed 5 (`?seed=5`), headless swiftshader: hotel, castle, library, reptile
  house, arcade all fade behind, stay solid beside and at the door — except the
  castle with a furthest-corner radius (19.05 m), which went to glass on its own
  doormat. Fixed by making the radius the half-width across the picture
  (`screenBasis3DAt` right axis). Hotel centre on seed 5 ≈ (21.8, -27.5);
  (14.1, -35.2) is behind it.
- The shared scratchpad is shared with other agents: keep probe files and the
  vite pid in `scratchpad/building-fade/`. My vite: port 7533.

- Radius across the picture alone still faded the castle on its doormat (18.7 m
  wide seen at ~45 deg); the axis is now set back strip by strip until a front
  wall is outside FoliageFade's test (a^2 + (d/sin pitch)^2 < reach^2). After
  that, on seed 5: every building solid at its door and beside, fades behind.
- During the Rail Race her position stays at the boarding spot: no fades.
- check:flat-primitives flagged `top - ground`: marked flat-ok (the capsule is
  world-y upright by FoliageFade's contract); wall filter now uses altitude().

- Rail Race agent's finding: the capsule faded their station tower with her
  10 m away in plain view. Fixed with an optional `SightlineOccluder.hides()`
  (FoliageFade asks it after the capsule); buildingOccluder tests her head ->
  camera line against the drawn triangles (tallest first; cached until she or
  the camera moves 0.1 m). Part boxes were tried and fail: a batch's box is the
  whole building. Seed 5: six capsule-only fades now solid, all confirmed in
  plain view by screenshot (spot-*.png in scratchpad/building-fade).

## State

- Done: glassFade.ts (statue uses it), buildingOccluder.ts, Game.ts wiring,
  docs in FoliageFade.ts / parkStatics.ts. PR #934 open.
- procgen passed (exit 0) on c5c991ba6; procgen never imports Game or
  buildingOccluder. Full `pnpm run check` rerun on 885e6eabc in progress.
- CI on 04ebc5f3a: all 54 checks pass. Preview:
  https://pr-934-04ebc5f-land-of-good-places.blockstack.workers.dev
- Local procgen under load 60-100: 16 fails, all the same bridge-parapet test
  timing out at 240 s (not this change). Rerunning check + procgen under
  `lockf scratchpad/check.lock` (coordinator's order).
- Headless swiftshader here shows only blue sky for the preview AND for the
  live site (control), so a blank shot is the machine, not the PR.
- Check + procgen on b6aa0f1a6 queued under the shared lock.
- Left: confirm check exit 0, load the preview at
  `/spawn?seed=5&pos=14.1,-35.2&facing=45` (behind the hotel), screenshot,
  report.
