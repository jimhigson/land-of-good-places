# Handoff: horizon culling (perf/horizon-cull)

Ticket: Jim 19 Dec — skip drawing what the planet's curve hides; measure it.
Follow-ups from the coordinator: lead with the ordinary walking camera (several
spots incl. edges, averaged); section the wall, track and every low wide mesh
with one shared helper; horizon-cull moving characters too.

## Design (decided)

- `src/world/horizonCull.ts` — one owner. The test is exact: a sphere is hidden
  iff wholly past the horizon-circle plane (`R²/rc` from the centre) and wholly
  inside the camera's tangent cone (`along·sinβ − across·cosβ ≥ r`). Occluder
  radius = planet − 1.5 m (waves reach 0.69 m below); spheres padded 0.5 m.
- It runs **inside three's `Frustum.prototype.intersectsObject`** (patched once,
  inert unless `HorizonCull.begin` is active). `Game.draw` brackets the main
  park render with begin/end; the shadow-map wrapper switches it off, so the
  shadow pass is unchanged. No visibility toggling, no registry, movers tested
  at this frame's matrices. (First version toggled `visible` over a registry:
  measured 0.09 ms/frame for 1,598 units — dropped for this.)
- Crowd children: `InstancedCrowd.cullTo` asks `horizonHides` per child.
- `src/world/sectionStatic.ts` — one shared helper cutting big static meshes into
  32 m ground squares (shared vertex buffers, subset index, own bound). Source
  stays in the graph on layer 30. `keepHonest()` hands a source back if anyone
  changes it. Rule, not a list: static (no userData chain), plain opaque, r ≥ 24 m,
  ≥ 256 tris per section.
- `?horizonCull=0` turns off both. `window.game` is exposed under `?perf=1` so
  harnesses can toggle at runtime: `game.horizon.setEnabled(b)`,
  `game.sections.setDrawn(b)`.

## Findings so far

- Ordinary camera sits ~66 m above the ground (90 m at 38°); its horizon is
  ~154 m of surface from its foot, ~98 m beyond her. On today's park almost
  nothing drawn is past it: 0 objects hidden at 9 walking spots (dev analysis).
- A camera 4 m up at the park edge looking across: 24 objects hidden.

## Harness

`/private/tmp/claude-501/s/721454580087/scratchpad/horizon/ab.mjs` — A/B on the
same held frame (`?clock=`): main / sections / sections+horizon.
`analyse.mjs` — what is drawn and what is past the horizon, per view.
