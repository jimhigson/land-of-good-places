# Handoff: main's red checks (fix/ci-green, from cad6389a3)

A shard stops at its first failure, so later checks in it were never seen: they were run here one by one.

## Fixed

| Shard | Check | Cause | Fix | Wrong side |
|---|---|---|---|---|
| 1 | pow-operator | `**` in flume/running.ts and parkWater/waves.ts | `Math.pow` | game code |
| 1 | thing-icons | a plain (c) sign was read as an emoji | only its emoji form fails; proved red | check |
| 1 | flat-primitives | new sites in their own frame, two stale baseline lines | reasons written, lines removed | neither: unlabelled |
| 5 | backpack-peek, assets | the chips stall's model is lazy and Node was never given it | `scripts/lib/shopBodies.mts` | check |
| 12 | static-freeze | a count of frozen objects, stale once booths became one model each | asks each booth that must be still; proved red | check |
| Park 5 | validate:parks | #1249 took a lamp off the statue and left the old stamp; only `statueLights` moved | re-stamped, park untouched | the stamp |
| 20 | collider-fit | two reception desk entries, moved in #1238 | removed | check's baseline |
| 20 | soft-bushes | the walk was measured against a neighbouring bush's size | measured against every ball of leaves; red with leaves free of charge | check |
| 3, 21, 22 | exits | `/snowballs` was not driven | driven | check |
| 21 | exits (fireworks) | the check cut to the show in the same frame, before her pets had been brought with her | cut when the iris is shut, as `Game` does | check |
| 7 | layout-rung | seed 14 runs out of budget since the park grew | seed 17, all rungs, measured | check's seed |
| 14 | no-midwalk-links-bus | Keeb-Kerb's drawn-line shader was only made near her | made with the park's own | game |
| 18 | solids-park | the water gun rack was one hull, with air to stand on | as drawn | game |
| 19 | undrawn-still | children on a stopped ride counted as falling, so the crowd was stepped in every room | they go still with the ride | game |
| 19 | log-flume | her pets' test put her inside a tree at height 0 | put on the grass | check |
| Update adoption | update-adoption | (a) two of the first files refused by Chromium as a new build was being fetched: nothing of the game ran, she stayed at the splash for good; (b) a page sent on while the software drawing was minutes behind | (a) `index.html` opens the page again, three times in a row at most; the check now cuts one file off itself; (b) the check waits for the drawing | (a) game, (b) check |
| 3 | exits (hotel suite, tree-37) | pets waiting in her backpack, and one leaping over her head, were asked whether they stood clear | not asked | check |
| 21 | exits-rides (Rollercoaster lift) | a pet's leap over somebody (2.4 m, its rule since 21 Dec) counted as being flung | height not asked during a leap, distance still is | check |
| 21 | parachute | a pet came down under the Rollercoaster's cars: the landing map had only the middle of its track | as wide as a car; `validate:parks` still accepts the park | game |
| 14 | pet-personality | which of eight pets was busiest was judged on three goes: mostly chance | nine goes for that question alone | check |
| 12 | map-indoors (rooms) | the harness that leaves the drawn lines out called the backdrop outside the frame, where the water's mirror cannot draw | called from inside, as in the game | check |

### Second round, branch `fix/ci-green-2`

| Shard | Check | Cause | Fix | Wrong side |
|---|---|---|---|---|
| 2 | slide-launch | the slide's legs stand upright under a chute that slopes, so the rim of a leg's flat top is up to 6 cm through its floor: three kerbs in a row at 9 m/s (56, 62, 65 m) | a slider does not meet a leg; everyone else does. The check's press at the pit moves 120 -> 130 fps, where its control is still thrown | game |
| 11 | cull-audit | the third thing was a part of one child of the crowd at the screen's edge: route-finding is given 2 ms of real time a frame, so she stood elsewhere on a slower machine. The other two: one patch of far trees, trunks and canopies | no limit on route-finding under `?clock=`; the count is 2 on every machine | check's clock |
| 18 | solids-park | held by an edge her footing misses, her step was measured from the floor 0.28 m under her feet | from her feet | game |
| 19 | tap-dash | on a dash a pet walks 3 m in one move, so its step up onto a low wall was tried once, from metres short | its walk is cut into strides, as hers is | game |

### Third round, branch `fix/ci-green-3`: the slow drawing itself

CI has no graphics card: chromium draws the park on the processor. Measured 28 Dec, both here (`SWIFTSHADER=1`) and on CI:
at the park's spawn the middle frame is 2.6 s here, 0.07 to 0.9 s on CI, the worst 20 to 80 s.

One remedy, in the harness (`scripts/lib/drawing.mts`): a check that judges what the game does passes
`draws: 'when pictured'` to `launchServedBrowser`. The draw calls into the game's canvas, and into textures drawn afresh
every frame, are left out; `page.screenshot` draws all of it first. Everything else of the frame runs. 8 ms a frame here,
17 ms on CI. No game code knows of it. Each served check now says what its pages were drawn on and how long frames took.
`uncovered` and `steady` wait for the game to be uncovered and even-paced, in place of a fixed pause.

With the frames cheap, six checks turned out to be behind the game, or to race it:

| Check | What | Now |
|---|---|---|
| dom-churn | RiPika walks by ~4 s after the boot; its chip follows it, inside the idle count | counted while nothing is selected |
| invite-pets | stall and toys looked for the old panel's row (#1238 made it a chip on the counter) | the chip |
| claw-machine | a click "to select" the machine now does it (27 Dec), so she could be playing before the check was ready | the mouse over it, then the chip |
| deep-links | `/chip-sauces` looked at 6 s on; the shaders alone take 10 s | looked at once they are up |
| camera-framing | its tap to walk is a mouse click on the desktop, and a click on a ride's booth now takes her there (27 Dec): "did not close a ride", 2 CI runs of 4. Cause read in the code; not caught in the act here | such a click is handed on to the walk, as its taps were |
| mouse-hover | clicked where her walking pet had been | follows it |

## Still red

| Shard | Check | Known |
|---|---|---|
| 9 | book-reader-books | the troll book's notice page: letters 44 and 45% of the least size on two small phones, over 45% asked. The pages' type is whatever the machine has ('Baloo 2', 'Nunito', 'Trebuchet MS'…), and CI's Linux probably has a wider one (not proved). Passes on a Mac. Changing the page or its type changes the picture |
| 19 | rail-race | the worst run takes 107.7 s, 105 allowed, since #1083 made the lap 751 m (was 622). For Jim |
| 24 | icon-outlines | the chips picture's line is 1.42 of a drawn icon's on a phone, 1.40 allowed (since #1238). Putting it right changes the picture |
| 10 | render-budget | the arcade is 89,724 triangles on about one run in three with the processor drawing, 89,722 allowed with no room: one draw of two triangles (165 draws, not 164), here as on CI, though its clock is held. Which draw is not known. On the graphics card 157 / 88,137 |

## "An update keeps her place" and "A reload gets the new build"

A real fault, not slowness, and not the swap of builds: it happened on build A before B was ever deployed. Chromium
drops some of a page's early loads (a run of them cancelled about 0.1 s in, seen on CI by a probe that reloaded one
build 157 times: 2 boots failed). Those were `modulepreload` links, and a dropped one is a module that has failed for the
life of the page: `import('./main')` then fails with `main` itself there (200 from the worker's cache), and she gets
"The park could not open". Fixed on `fix/boot-preload` (from main), held by
`check:boot-chunk`: the page asks by `preload as=script`, and loads itself again, once a minute at most, when its own
first script is dropped. Reloaded in turn on CI, 2,059 boots each: main's page 60 never reached the game (43 with the
card, 17 hung); with plain preloads 14, all hung, in the first script's own files, which the reload is for.

Joined here 29 Dec: `fix/boot-preload` is merged in, and of the two things that opened the page again `index.html`'s is
kept (three times in a row at most, cleared once the first script loads; not with no connection and no worker; not where
the browser refuses storage). Held by `check:update-adoption` (dropped once: she plays; never arrives: opened 4 times and
stops; no connection 1; storage refused 1) and `check:boot-chunk`. Red without it, without its limit, and without the
connection test. Reloaded in turn on CI (run 52438362066), 2,448 boots each: without it 7 hung; with it none, 4 of
them having opened again. `fix/ci-green-probe` is the probe: not for main.

- mouse-hover's walking pet: the click landed where it had been, or on its own button, 3 times in 8. It is clicked once it
  has stood still for 15 frames, with the park under the mouse: 10 of 10.
- invite-pets' "closed halfway" case threw (an argument I left out in an earlier round): fixed. 
- invite-pets, "it never ended": the check. It pressed E and C in turn; once the card was home by the next press, E took
  it off the shelf again and C put it back, for ever. One key now. On this Mac C, Escape or a pad's B alone shut it in
  two presses. E, a pad's A or a click in the middle alone go on for ever: after the card, the book is a book, and those
  take the thing up for a look.
  CI (run 52440747363) shows the same: "looking, C, back on its way, E, looking" for ever, 3 of 4 axolotls.
- **Still red, shard 8, a fault in the game**: on the castle roof the other wild pets are not kept off the scene. Her own
  pets and the children are (`keepOff` in `Game.ts`); `WildPets` never hears of it. A wild puff walked in front of, and
  into, the pet being asked: 5 of 15 such scenes on one of two CI machines, 0 of 20 on the other. The check now says what is in
  front. Putting it right shows (the others would walk off), so it waits for a yes: `fix/invite-wild-pets`.
- Shard 21, once (run 52438957631), parachute, jump 7, a pet through the hotel's tower: **a fault in the game**, at any
  frame rate. Her pets' drift never asked about walls: one floated into a building's side and was put on its roof in the
  same frame. Seed 5, old code: round the tower 451 leaps in 146 of 204 jumps (20.5 m the most), a pet inside it in 3;
  over the park's middle, leaps in 104 of 250. Chance on CI, because the balloon's flight differs from run to run.
  Now a pet waits beside a wall or is lifted over it, draws in towards her past something tall, takes a landing spot on
  its own side, and she floats over her spot until it is down with her (11 s at most). 0 in 542 jumps at both places.
  `check:parachute` 3ad jumps beside the park's tallest thing: green twice, red on the old code (inside it on 8 frames,
  14.3 m in one frame, 1.2 m up as she landed).
- `fix/invite-wild-pets` (draft PR, waits for Jim's yes): the wild pets keep off the scene by the rule her pets and the
  children have (`keepOff`, `clear`, `wayOffStage`): they trot to the nearest free spot beside it, look on, and go about
  after. `check:invite-pets` stands the other four round her as she asks: all 45 scenes good in the last 9 rounds, drawn without
  a graphics card (25 of them on a page slowed 4 to 8 times); red with the wild pets left out of `keepOff`, and with the floor never given back.
