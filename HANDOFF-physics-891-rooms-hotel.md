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

## State at stop (coordinator: stop to save tokens)

Done, pushed:
- `src/world/hotel/*` — port complete (308f8f11); getters `propSolids`, `suiteDoorSolid` (ebd0ec88). tsc exit 0.
- `scripts/lib/hotelProbe.mts` (new) — `colliderBounds(collider)`.
- `scripts/physics/hotel.mts` — §2 marches at every hotel physics solid; §4/§8 old-engine comparison dropped.
  Run: exit 0, no problems; `--control`: exit 0, through 1337 with solids off (0 with them on).
- `scripts/lib/hotelTower.mts` — Walker march port.
- `scripts/check-hotel.mts` — all non-player probes ported (1–31 except 31's NavGrid). Probes 32–35
  (trap `Player`) are the PLAYER agent's: `origin/feat/physics-891-player` already ports them —
  left untouched here (my helper renamed `floorAt` so their `const surfaceAt` does not clash).
  Uncommitted-at-stop edits now committed: spotOnTop = drop her body onto the prop's own solid;
  bed top restated to its drawn top; bed walk-up failure carries its numbers; arch march +2 m travel.

Last check:hotel run (before those edits) exit 1. Base (b1a0c40d) check:hotel exit 0. Reds, by owner:
- Mine, still to fix:
  - probe 1 hotel-fall: 10 park kids at ~81 m out (cat bus riders?) read "3.8 m BELOW the surface":
    `belowSurface` column ray (COLUMN_LOOK 60 m, `groundBelow`) hits something overhead (bus roof?).
    Next: skip movers (`physics.moverOf`) in both rays and name the collider in the message.
  - hotelTower: tower marches get to 2.9–6.4 m from centre inside the 6.65 m shell at most bearings,
    yet `physics/hotel.mts` §7 says the tower holds → suspect my Walker port (planet up / start height /
    distance measured in world xz). Verify the port before calling it a finding.
  - probe 26 doorways: 25/178 fall short, all the west doorways going -x (x=-613 lobby, -612 breakfast…);
    diagnose what stops her (lift alcove / door frame / void).
  - landing west balustrade: she walks 0.08 m past the edge at (-5.0,-19.0) — check the clause's threshold vs
    a rail stood at the edge.
  - sofa/bed/arch: fixed in the last commit, not yet re-run.
- Real findings (report, not mine to fix):
  - Beds: drawn bedding stands 0.64–0.72 m (duvet/pillows) over her 0.62 (+0.01) step: she cannot walk
    up onto a bed any more (rests at 0.07 m); hop instead. Old engine had a box top at 0.55.
  - Hotel residents (NPCs) fall to −220 m: NPCs walk the old `surfaces.sample`, which lost the hotel
    floors (crowd/NPC port).
  - #602/#605 pets cross suite partitions / player unroutable: NavGrid reads CollisionWorld, which no
    longer holds the hotel's solids (NavGrid phase 2). Probe 31 is therefore blind to hotel walls
    ("all reachable") — needs a control that the grid sees a wall.
  - Probes 32–34 red: old-engine trap `Player` falls through the hotel; fixed by the player branch.
  - Curved stair inner side has no rail (see above).

Not done: red-run captures for changed clauses (remove a prop solid / suite door / tower solid via
`removeSolid` + `stepWorld`, confirm red); probe 31 control. Base worktree for comparisons:
`.claude/worktrees/hotel-base-check` (removed at stop; re-add detached at origin/feat/physics-891-rooms).
