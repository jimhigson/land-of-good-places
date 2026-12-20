# Handoff: horizon culling (perf/horizon-cull)

Ticket: Jim 19 Dec — skip drawing what the planet's curve hides; measure it.
Follow-ups from the coordinator: lead with the ordinary walking camera (several
spots incl. edges, averaged); section the wall, track and every low wide mesh
with one shared helper; horizon-cull moving characters too.

## State

- PR #978 (draft), rebased onto main ce219d26a. Body has placeholders for the
  table, sweep control, screenshots and checks: fill from
  `scratchpad/horizon/final-ab.json`, `sweep-control2.log`, `sweep-final.log`,
  `shots/`, `cull-audit.log`, `crowd-cull.log`, `vitest4.log`, then
  `gh pr ready 978`. Draft body source: `scratchpad/horizon/pr-body.md`.
- Preview server on 5886 started by `scratchpad/horizon/final.sh` (kill the
  listener on 5886 by PID when done).

- CI on 87867557c: shard 10 red — check:render-budget park 447 draws vs
  ceiling 437 (397 measured): rail sections multiplied shadow-pass draws.
  Fixed in 334638f7a: sections cast no shadow; each casting source is lent
  back to layer 0 for the shadow pass only (`StaticSections.install`); rule is
  now >= 400 tris/section and fill <= 0.7 of footprint squares (no caster
  weighting). Shard 3 red is check:exits running out of its 30 min clock — the
  same on feat/ride-lifts and feat/tap-anywhere, so not this branch.
- `scratchpad/horizon/final2.sh` rebuilds, previews on 5886, runs
  render-budget, cull-audit, the A/B with screenshots and the sweep; results
  in `f2-*`.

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
  48 m ground squares (shared vertex buffers, subset index, own bound). Source
  stays in the graph on layer 30. `keepHonest()` hands a source back if anyone
  changes it. Rule, not a list: plain opaque static mesh, r ≥ 24 m, ≥ 800 tris
  per section with a shadow caster's counted twice. Today that cuts the Rail
  Race's 16 rails and the Skyride's 2 cables (281 sections); the ground (573 a
  section, casts nothing) and the 1,660-tri boundary wall stay whole.
- Section size measured 32/48/64 m on 4 views: Δdraws +318/+243/+245,
  Δtris −631k/−546k/−454k. 48 m chosen.
- The park railway was already in 24 m sections (`track.ts` SECTION_LENGTH).
- `?horizonCull=0` turns off both. `window.game` is exposed under `?perf=1` so
  harnesses can toggle at runtime: `game.horizon.setEnabled(b)`,
  `game.sections.setDrawn(b)`.

## Findings so far

- **From the ordinary camera the horizon hides nothing on today's park**: 0
  objects at every walking and edge spot. At 66 m up its horizon is 154 m of
  surface from the camera's foot, and the park fits inside that; the share of
  the ground past it is 1–14 %, of the Rail Race rails 0–8 %, of the wall 0.
  The wins from the ordinary camera are the sections' frustum culling
  (−125…−175 k triangles, +35…+50 draws). The horizon pays from low cameras:
  Skyride (4.8 m), Ferris boarding (3 m), low /view.
- Pop-in sweep (`sweep.mjs`, 260 poses, ~29k objects hidden): self-diff 0
  everywhere; sections alone 0 px. Horizon changed 1–9 px on 24 poses — every
  one a pose where crowd children were hidden, and `culprit.mjs` showed the
  frustum-hook cull alone changes 0 px (control = total). The pixels sit on
  *visible* children (one was a collar pixel). With `renderer.sortObjects =
  false` (SORT=0) the horizon changes **0 px on all 260 poses** — so they are
  draw-order tie-breaks on coplanar faces: hiding a far child changes a crowd
  mesh's bounds, so three's sort order. The same happens on main whenever a
  child leaves the frame. Not a horizon pop.
- **Soundness fix**: the drawn terrain is a disc (`terrainEdgeRadius()`), sky
  beyond. The cull now hides only when the camera's foot and the whole sphere
  are over the disc (less 2 m) and the camera is above the ground's top
  (planet + 0.69 m). Proof: the sightline enters the ball on the arc between
  the two feet; the cap is convex. Unit test checks every hidden sample's
  sightline enters the ball under drawn ground; ball pit floor (0.55 m) still
  above the ball (218.975 vs 218.5).
- Wall and track (`groups.mjs`, analytic): from the ordinary camera, no part
  of the wall or the track is past the horizon at any walking spot, and even
  8 m sections hide nothing there. From low cameras (Skyride 8 m, /view 15 m)
  8 m wall sections would hide 5–24 of ~95 but add draws (4 → 13–27 for the
  wall) to save ≤ 1.4k triangles: not worth it. The park track is already in
  24 m sections; finer ones would hide 6 more on the Skyride for 2 more draws.
- Boot bug fixed: a module const read SECTION_MIN_TRIANGLES before its
  declaration (TDZ) and the game never booted.

- Ordinary camera sits ~66 m above the ground (90 m at 38°); its horizon is
  ~154 m of surface from its foot, ~98 m beyond her. On today's park almost
  nothing drawn is past it: 0 objects hidden at 9 walking spots (dev analysis).
- A camera 4 m up at the park edge looking across: 24 objects hidden.

## Harness

`/private/tmp/claude-501/s/721454580087/scratchpad/horizon/ab.mjs` — A/B on the
same held frame (`?clock=`): main / sections / sections+horizon.
`analyse.mjs` — what is drawn and what is past the horizon, per view.
`sweep.mjs` — pixel identity over 260 poses (CONTROL=1 → `?horizonSlack=-8`).
`culprit.mjs` — bisects the hidden list to name what changed pixels.
`groups.mjs` — per group (wall, railway, rails, paths, ground) and an analytic
finer-section sweep for the wall and track. All heavy runs under lockf.
