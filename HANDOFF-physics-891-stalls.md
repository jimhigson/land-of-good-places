# HANDOFF — #891 step 2, the stalls and shops

Branch `feat/physics-891-stalls` (from `feat/physics-891`), worktree
`.claude/worktrees/physics-891-stalls`. Spec: `HANDOFF-physics-891.md`,
"Brief: making every solid from its drawing (step 2)".

**State: done.** Every builder converted, measured, report sent.

## Files

- [x] `minigames/stallProp.ts` + `stalls.ts`: the six mini-game booths
      (`StallProp.solids`; removed and re-added by `placeAt` and `withdrawCollision`).
- [x] `world/FacePaintStall.ts`
- [x] `world/KeychainShop.ts`
- [x] `minigames/dodgems/plot.ts` (+ `car.ts`, for the parked car's parts)
- [x] `minigames/waterFight/plot.ts`
- [x] `minigames/ferrisWheel/wheelProp.ts` (built from `world/AnchorPlots.ts`,
      which needed no edit)
- [x] the probe, `scripts/physics/stalls.mts`
- `minigames/boothFootprint.ts`: no edit needed. It is the old engine's box
  and claim owner.

## Measuring

The march, for my kinds:

```
for k in dodgems ferris pool water; do
  node --no-warnings --import ./scripts/ts-extension-resolver-register.mjs \
    scripts/physics/marches.mts --kind=$k --per-kind=200 --list; done
node --no-warnings --import ./scripts/ts-extension-resolver-register.mjs \
  scripts/physics/marches.mts --kind=stall --owner=booth --per-kind=200 --list
```

The probe:

```
node --no-warnings --import ./scripts/ts-extension-resolver-register.mjs scripts/physics/stalls.mts
```

Options:

- `--verbose` lists each result.
- `--control` takes every solid out except the ground.
- `--block` walls off each stand spot and way in.
- `--trace=<kind>@<x>#<bearing>` prints every frame of one walk.

What the probe checks:

- **0.** Drawn meshes against colliders.
- **1.** Thin solids, measured at her middle along her own up.
- **2.** Stand spots.
- **3.** Ways in: the dodgems doorway, both ends of the ferris deck, and each paddling pool in and out.
- **4.** Whether the booth insides and roofs can be reached.

Probe results, seed 5:

| run | failing walks | drawn meshes not solid |
|---|---|---|
| normal | 0 | 105 (report only) |
| `--control` | 698 | 433 |
| `--block` | 22 (every stand spot and every way in) | 105 |

March results, seed 5, as stopped/onto/through/no floor:

| kind | before | after |
|---|---|---|
| dodgems barrier | 0/0/192/0 | 168/0/8/0 |
| dodgems car | 0/0/16/0 | 11/3/0/0 |
| dodgems post | 56/0/0/0 | 47/0/0/0 |
| dodgems tree | 0/0/14/0 | 8/5/0/0 |
| ferris deck | 0/0/6/0 | 4/2/0/0 |
| ferris deck rail | 16/0/0/0 | 16/0/0/0 |
| ferris wheel leg | 0/0/32/0 | 18/0/13/0 |
| paddling pool rim | 452/0/0/0 | 336/0/0/0 |
| water fight hedge | 0/0/16/0 | 15/0/0/0 |
| water fight sprinkler | 8/0/0/0 | 6/0/0/0 |
| water gun rack | 0/0/8/0 | 8/0/0/0 |
| stall awning | 0/0/56/0 | 56/0/0/0 |
| stall booth | 39/0/287/0 | 318/7/1/0 |
| stall parasol | 0/0/8/0 | 8/0/0/0 |

The rest of each "after" row is "no clear start". `park-solids`: nothing
unbuildable.

**The march cannot see thin solids.** A walk only counts as `through` once
her middle is 0.25 m inside the old footprint. A footprint thinner than
0.5 m can therefore never show `through`. The control gives the same
`stopped` count for the pool rim, the post, the deck rail, the sprinkler and
39 of the booth walls. The probe's section 1 covers those.

## Every `through` left over is the march's measuring, not a gap

- **Her middle is not straight above her feet.** The march takes her middle
  plumb above her feet. Out where these rides stand, the park leans 17–22°.
  Over half her height (1.06 m), that moves her middle 0.30–0.40 m sideways,
  which is more than the march's 0.25 m threshold. Measured along her own
  up, the deepest any leftover `through` gets into an old footprint is 0.27 m.
- **Dodgems barrier, 8.** In every one she is standing on the barrier pad,
  0.01 m above it. The drawn pad top is at deck + 0.975 m. The old top was
  the rail ring's crown at deck + 1.14 m, so the pad is 0.165 m lower, which
  is more than the march's 0.1 m allowance for counting her as `onto`.
- **Ferris wheel leg, 13.** She is on the leg's drawn foot pad, which is
  0.34 m high; the ground is 0.32–0.36 m below her feet. The old solid was a
  plumb column 0.85 m in radius, rising about 2.1 m. The drawn leg is not
  plumb: it leans 0.49 m in towards the axle for every metre it rises. On the
  outer side of the foot she can therefore stand on the pad inside the old
  circle.
- **Stall booth, 1, and all 7 booth `onto`.** The march started her on top of
  the awning, 2.5–3.5 m above the grass. It looks for its start floor from
  3 m above the old top, and the awning overhangs the start. She walked off
  the edge.

## Findings (report only)

- **Static batching empties groups in the live game.**
  - `Game` runs `batchParkStatics` before the first `physics.step()`, which
    is the first flush. A batched mesh is taken off its parent; its
    `matrixWorld` stays as it was baked.
  - So a *mesh* passed to `physics.solid` still builds correctly, but a
    *group* walked at flush finds nothing. Every solid here is therefore
    given meshes.
  - The headless harness never batches, so the march cannot see this.
  - A `world.physics.flush()` straight after `new World(...)` in `Game`
    would fix it for everyone.
- **She can step from the ferris deck onto its railing without jumping.**
  The railing's top (its posts) is 0.745 m above the deck top. The step
  height is 0.62 m, and her 0.62 m-radius rounded bottom climbs the
  remaining edge. This happened in 10 of 29 probe walks. It is how
  `CharacterBody` behaves, not something in these files.
- **She can jump onto the face-paint awning** from bearing 12, landing with
  her feet 2.31 m up in booth-local terms. She can walk off again.
- **The dodgems rail ring** is one torus, drawn right across the doorway at
  deck + 0.86 to 1.14 m, which is her waist. It is left not solid, because
  solid it would shut the doorway. The old engine had a gap there.
- **The dodgems posts are drawn floating** about 0.35 m above the grass.
- **The booth interiors cannot be reached.**
  - Mini-booths: 0 of 48 tries get inside.
  - If she were somehow inside a mini-booth, she could not get out (0 of 12
    tries). That is allowed, because she cannot get there.
  - The face-paint booth has 1.18 m of room inside, and she is 1.24 m wide.
  - In the control run, every booth is enterable and leavable, so the
    instrument is working.
