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

## Plan

- `art/style/glassFade.ts`: one owner of "turn these materials see-through".
  The statue uses it too (was its own loop).
- `world/buildingOccluder.ts`: capsule measured from the drawn geometry.
- `Game.ts`: register the five buildings after the statue.
