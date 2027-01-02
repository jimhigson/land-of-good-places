# CI on the two-player pull request

Branch `mp/ci-green`, from `claude/magical-meitner-2l7h1y`. Compared step by step with main's own run at the same
commit this work stands on (78f82064a: CI run 53180346112, Start size 53180346044, Update adoption 53183072513)
against the PR's runs 53276335461 (before any fix) and 53288595686 (after the first five).

**After these fixes nothing is known to be red here that is not red on main.** CI has not yet run on the last ones.

## What was red here and not on main

| cause | jobs | fix | proved by |
|---|---|---|---|
| A lazy part imported a module the start does not hold (`mouseIsHers`) | check:boot-chunk | 8803f342b | local, and CI 53288595686 |
| 55 placements named as they were before each took its visitor | check:exits, exits-ends, exits-rides | a194539c2: 20 renamed; a second child's own ten and the five leave buttons now in `rides/aboard.ts` are in NOT_DRIVEN with the reason | local, and CI |
| New shapes written as flat primitives | check:flat-primitives (main's six are still there) | 5f70f16ac | CI |
| The grown-up on the roof garden read as a roof | check:solids | c4b040dc8, bb86a1350 | CI |
| Probe 35 handed the wardrobe's doors one child, they now ask for a list | check:hotel | 11df7b3e3 | CI |
| A press is read once (`game/pointer/clickIntent.ts`) and no longer ends in `handleTap`, which two checks listened to | check:camera-framing (she climbed a tree: "six Escapes"), check:tap-open-ground | f44cd9c53 and "The tap check hears a press on a door as the walk it is" | both local: framing desktop and iPhone exit 0; 1141 of 1141 taps walk her, as on main |
| The script named `InputSystem-` does not exist in the build | A reload gets the new build, both engines (main stops before this step, at a list it downloads twice) | `firstGameFile()` asks the build | all eight phases, both engines, exit 0 here (Chromium on the graphics card: on this Mac's processor one opening runs past the check's four minutes) |
| The size of the start | Start size (+74 KB; main is itself 306 KB over its limit) | next section | measured |

`check:update-adoption` also took "more than 200 files" as proof that the worker's list had been read. It now names
every file the build made and looks for each in the list, which is stricter and does not move with the bundling.

## The size of one child's start

What only two players need now comes when two play: `game/session/twoPlayersPart.ts` (the halves, the second save,
the menus side by side) and `game/setup/twoScreens.ts` (Who has what?, Who's playing?), each a `chunkPart`. `Game` and
`main.ts` keep types only, and have not grown. One child's start asks for neither (watched on a built game).

That alone saved 7 KB, because Rolldown then split the start into 74 files that compress worse. `vite.config.ts` names
two groups, `start` and `park`. Scripts the start waits for, zstd: 1,317,265 bytes in 59 files before, 1,283,755 in
23 after: 34 KB less. `standBeside` keeps a little of `secondPlayer.ts` in the start; not worth its own file.

## What ran red only by the clock

The runner's speed differs by up to two from one run to the next: the solids census, which is the same sum and the
same answer, took 138 s where main's took 82 to 97. So shards 4, 11, 18 and 26 ran out of their 36 minutes on run
53288595686 (4 and 26 also did on other branches the same day). `check:invite-pets` and `check:cull-audit` are red
there for that and nothing else found. The same pages in shards 10, 13 and 25 drew at main's speed, so the game is not
slower.

## Red on main too, so left alone

- Procgen invariants, both shards: `test/collision/downBesideWall.test.ts` is in no shard, so neither runs a test.
  check:seed-coverage is the same thing. The suite was run here by hand: 203 files, 6 tests failed, and the same six
  fail in main's tree: `scatterDecoupling-canonical`; seed 5's fountain, the lane's trees and the lane's carriageway;
  one snowballs test; and "no bridge parapet can be seen through", which takes 340 s of processor in both and has 240.
- Parks / Park 5 and Swept bus: `CAT_BUS_DRIVEN_TOP` is 6.2006 m and the bus is drawn 6.2018 m. Nothing here touches
  `parks/`, `procgen/` or `farShapes.json`, and no rewritten copy is in the history.
- Coplanar faces: the same four kerb-strip seams.
- Start size: main is over its limit by itself.
- In "Checks": book-reader (and -books), boundary-wall, brevity, castle-floors, castle-show, cat-bus, claw-machine,
  collider-fit, crowd, cull-audit, dom-churn, flat-primitives, fly-high, ink, keepers-face, layout-rung, loading-bar,
  mouse-hover, no-midwalk-links (and -bus), npc-jetpacks, parachute, path-camber, path-preference, pet-personality,
  pow-operator, radial-hop, rail-race, render-budget, selfie (and -flash), shadows-darken, sky-seen, solids,
  stall-accommodate, start-work, tap-dash, triangle-budget, walk-metric, wall-tunnelling.

Procgen's tests will first run in CI once main's shard map is put right.

## What ran here

tsc, typecheck:test, test/input ui setup multiplayer store entities (1068 passed), the whole vitest suite once,
check:boot-chunk, cycle-tdz, hot-path-churn, client-no-solver, camera-framing, tap-open-ground, update-adoption.
Watched on a built game: one child from the start screen into the park; "Two players" to "Who has what?"; and
`/spawn?pos=0,0&players=2&p2=keyboard` with both halves playing, the second taking a selfie. No errors on the page.

## Still player one's

Nothing changed by this branch: the list is in HANDOFF-mp-s2-join.md.

## For whoever tidies up

`.claude/worktrees/mp-ci-green-main-baseline` (main's tree at 78f82064a, nothing of ours in it) can go.
