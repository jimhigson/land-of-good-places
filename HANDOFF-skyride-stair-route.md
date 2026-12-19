# Handoff: Skyride stair route (fix/skyride-stair-route)

Branch off `origin/feat/combined-layout` (b2d0a104e). Worktree
`.claude/worktrees/skyride-route`. Scratch instruments in `scratch/` (never
committed): `sky-route.mts` (lattice route traces in the station frame),
`sky-walk.mts` (real Player + TapNavigator + RouteScheduler on the built park,
tapped at a screen pixel), `sky-sweep.mts` (every Nth pixel round the station,
old goal rule vs new), `sky-pix.mts` (one pixel's crossings, pick and route).
Run each with `LGP_SEED=5 lockf …/check.lock nice -n 10 node --no-warnings
--import ./scripts/ts-extension-resolver-register.mjs scratch/<name>.mts`.

## Findings

- The route NavGrid plans from the coordinator's `/spawn` (-67.48,-15.70) to
  the head of the entry stairs goes **up the flights**: ground, lower flight
  (x 7.6-7.9), landing (up 1.5), upper flight, deck. Exit stairs both ways
  likewise. No connector, no step through a floor.
- The coordinator's tap (860,140 at 1280x800): a reconstructed IsoCamera puts
  the station's landmarks within ~5 px of skytap2-0. That pixel is the upper
  flight's inner railing with grass seen through it; the pick (railings
  invisible) lands on the ground **behind the station**, st(-1.57, 4.25),
  beyond the track. She walks there under the deck and the track (sim: never
  more than 0.02 m up). The "rise" is the camera following her behind it.
- **The real bug, a few pixels away:** a tap on the entry deck by its inner
  rail (where the car waits), or on the top treads by the flight's inner rail.
  Those cells have no stand point at deck height (the lattice is fattened by
  her body), so `findRoute`'s goal node was the cell's nearest level — the
  **ground 3 m below** — and it called the route reached. She walked under the
  deck to the spot beneath the tap and stopped there. (And `canReach`, asking
  the same cell, made the pick look through those floors to the ground behind
  the station.)
- Fix: `NavGrid.goalNodeFor` — the one owner of where a route to a spot aims:
  the cell's own level within MAX_LEVEL_GAP; else the nearest stand point
  within body radius + a cell on the spot's own floor, with a step out of it
  (`floorJoins`: the floor nearest the last sample, never more than a step
  from it — *nearest*, because "highest within a step" climbs a railing bar by
  bar and loses the deck); else the old nearest level (a guessed y on a hill).
  `findRoute` and `canReach` both ask it.
- Sweep (stride 6, sky-sweep-3.log, before nearest-floor joins): visible entry
  deck 753 px — old sent her under the deck for 249 (229 pick looked through,
  20 route "reached" the ground below); new 19. Stairs 479 — old 34 to the
  ground behind; new 0. Landing 363 — old 40 to the ground; new 21.
- Side note, not fixed: the lattice has reachable nodes on the station's rail
  and sign tops (up 3.2-3.8 by the stairs' head), stepped onto from the deck.
