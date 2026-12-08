# HANDOFF — #891 rooms: the hotel (fork of the rooms agent)

Branch `feat/physics-891-rooms-hotel` from `origin/feat/physics-891-rooms` (b1a0c40d).
Worktree `.claude/worktrees/physics-891-rooms-hotel`. Scope: `src/world/hotel/**`,
`src/art/models/hotel*.ts`, `scripts/check-hotel.mts` (non-player), `scripts/lib/hotelTower.mts`,
`scripts/physics/hotel.mts`, new `scripts/lib/hotelProbe.mts` if needed.

## Done

- 308f8f11 — src port. Old registrations deleted (all doubled by drawn physics solids already):
  tower octagon (`registerTowerCollision`), room walls/partitions/alcove walls, floor/landing/gallery
  `Plate`s, `ArcTread` (class deleted), curved + straight flank chains, balustrade chain, suite lock
  wall, toilet roof band, `HotelProps` circle/box/drawn colliders. `boundTo`/`setPlayBounds` gone.
  `surfaces.sample` → `groundUnder` (wayOut, lookOutside) / `terrainHeight` (exterior zone at World
  construction, windowVantage). Window stand spot: `collision.resolve` → `physics.standsClear`.
  `HotelProps(physics)`; `.solids` list for red runs. `Plate` kept exported (library imports it).
  `addConnector` kept (NavGrid route data). Hotel ctor signature unchanged (surfaces still used to
  pass to the interior for connectors).

## Findings to report (not fixed)

- Curved flights' inner side is drawn as a curb, no rail: she can step off it (old engine had an
  undrawn wall to handrail height). Engine-solids ruling says ask Jim before any blocker → NOT added.
- NavGrid's sampler (World.ts:551, `building.surfaces.sample`) no longer sees the hotel's floors,
  landing, gallery or treads (they were Plates/ArcTreads). Tap-to-walk routing onto the mezzanine is
  NavGrid's port, out of scope.

## Next

Port `scripts/check-hotel.mts` (non-player), `scripts/lib/hotelTower.mts`, `scripts/physics/hotel.mts` §2.
