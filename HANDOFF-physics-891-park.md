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

- `scripts/physics/open-park-ways.mts`: the ways through (gate x6, bridge
  deck x6 with feet vs `BridgeShape.heightAt`, the tunnel, stations x4 with
  feet vs `Station.surfaceYAt`). Control (3 m blocks in each way, bridges and
  platforms removed): 0/17 ok. Real: 17/17 ok.
- **Rays in the probes go straight down.** Along the tilted up from over a
  tall solid's top they drift 2 m sideways out at 70 m (tilt 0.33 rad) and
  stood her on a leaning trunk's top; `marches.mts` has the same fault.
- Stations lean 0.38 rad at 84 m out: a 3.6 m canopy post's top is 1.0-1.4 m
  from its foot. The old engine's plumb footprints are far from the drawing
  there; the physics solids follow the drawing.
- Bushes: a hull of the drawn blobs clipped at the old heart top
  (`min(BUSH_CORE_TOP, crown)`), via `physics.addStatic` in `Scenery.ts`,
  because `solids.ts` cannot clip a hull. Keeps every bush climbable (Jim's
  every-solid-jumpable ruling; 5 thicket pens on seed 5 at 2 m crowns).
- `setTreeHidden` flushes physics first: the first flush is in the first
  frame, after FoliageFade may have zeroed a trunk's instance matrix.
- Fountain: drawn basin floor is 0.16 m; the old wading floor was 0.70 m
  (invisible). Reported, not changed.

## Kinds and who owns them

Mine: tree, bush, wooden garden wall/post, stone garden wall, fountain rim/
centrepiece, lamp post, fairy light pole, park gate pier, bus shelter
(bench/canopy/post), welcome sign post, railway fence/post, station
bench/canopy/post (+ platforms), bridge arch/parapet/abutment (+ decks), rail
race trestle, sky cruiser pylon, slide leg (labelled owner `castle`).
Not mine (minigames agent): dodgems *, ferris *, water fight *, paddling pool
rim, water gun rack, booth: stall *.

## State

- [x] Scenery  - [x] Fountain  - [x] LampPosts  - [x] FairyLights
- [x] Entrance - [x] fence     - [x] station    - [x] ParkTrain statics (bridges)
- [x] bridges  - [x] rail race track - [x] Coaster pylons - [x] slide supports
- [x] swept for the rest: every open-park kind left without a twin is in
  `src/minigames/` (dodgems, ferris, water fight, paddling pool, gun rack),
  the castle's `Building.ts`/`ShopUnits.ts`, or the moving train.
  `railway corridor` is a router closure, never solid for her.

## Final numbers (seed 5)

`open-park.mts --owner=`, 6 per kind, my kinds only (the minigames kinds
are 264 through before and after):
before stopped 19, onto 9, under 104, through 677, no floor 0, no clear start 23;
after  stopped 554, onto 156, under 43, through 20, no floor 0, no clear start 59.
Slide leg (owner castle): before 11 stopped / 34 through, after 45 / 0.

The 20 throughs left, all against old footprints the drawing is not on:
- rail race trestle 7, fence post 1, station canopy post 5: plumb old
  footprints vs posts drawn along the local up. `open-park-drawn.mts`
  (her real capsule vs the drawn cylinder each frame): trestle 400,
  pylon 117, slide leg 82, fence post 908, canopy post 31 walks clear,
  0 through, deepest 0.04 m; control 1459 through, up to 1.28 m.
- bridge parapet 6: one 2 m segment at the ramp foot (18.64, -44.53);
  the drawn masonry is a kerb to -5.39, the old wall stood to -5.10.
- bus shelter post 1: she walks off the boundary wall's top onto the
  canopy roof, over the post.

`open-park-ways.mts`: 17/17 ok, control 0/17.
