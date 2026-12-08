# HANDOFF — #891 step 2, the open park's solids from their drawings

Branch `feat/physics-891-park`, worktree `.claude/worktrees/physics-891-park`,
from `feat/physics-891`. Spec: `HANDOFF-physics-891.md`, "Brief: making every
solid from its drawing (step 2)". Coordinator merges; no PR from here.

## Findings

- **`marches.mts` cannot see thin solids.** Its "through" is her middle 0.25 m
  inside the old footprint, deeper than a lamp post (0.12 m radius), a fence
  or a wooden wall can ever be. Its own `--control` (solids removed) still
  reads them **stopped**: lamp post 48/48, railway fence 44, fence post 48,
  wooden wall 41, wooden post 45, bridge parapet/arch 48, station canopy post
  32. So this area is measured with `scripts/physics/open-park.mts`: same
  walk, "through" = her middle reaching the footprint's own middle (half its
  thinnest half-width, sampled every 2 cm along the move), plus "under" for
  walking under a high solid. Its control sends every walk with a floor
  through/under/onto (957 through, 104 under, 9 onto, 0 stopped).
- Baseline (seed 5, `--owner=` = the open park's unlabelled solids, 6 per
  kind, 8 bearings): stopped 19, onto 9, under 104, through 936, no floor 0,
  no clear start 28. The 19 stopped are walks the boundary wall (already
  converted) gets in the way of.

## Kinds and who owns them

Mine: tree, bush, wooden garden wall/post, stone garden wall, fountain rim/
centrepiece, lamp post, fairy light pole, park gate pier, bus shelter
(bench/canopy/post), welcome sign post, railway fence/post, station
bench/canopy/post (+ platforms), bridge arch/parapet/abutment (+ decks), rail
race trestle, sky cruiser pylon, slide leg (labelled owner `castle`).
Not mine (minigames agent): dodgems *, ferris *, water fight *, paddling pool
rim, water gun rack, booth: stall *.

## State

- [ ] Scenery  - [ ] Fountain  - [ ] LampPosts  - [ ] FairyLights
- [ ] Entrance - [ ] fence     - [ ] station    - [ ] ParkTrain statics
- [ ] bridges  - [ ] rail race track - [ ] Coaster pylons - [ ] slide supports
