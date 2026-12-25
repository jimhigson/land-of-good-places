# Handoff: tap-to-walk goes wherever she taps, hopping where it must

Branch `feat/tap-anywhere`. Ticket: Jim, 19 Dec 2026 — stop refusing taps (train
track), route by jumping (fountain water, beds, low obstacles), slide and castle
roof reached by walking up the slide.

## Design (as built)

- `NavGrid` **hops**: `findRoute(..., out, free = true)` (her taps only; pets and
  crowd never) adds edges from `hopsFrom(node)`: along each of 8 directions, if
  the next cell has no level within a step, every level in the next
  `JUMP_CELLS` (5) cells with rise <= `JUMP_RISE` (her apex, 1.28 m) or drop <=
  `JUMP_DROP` (10 m) is a hop if `hopClear` (floors and her body at the top of
  the hop, in the take-off's up frame). Cost = length + `JUMP_COST` (40 cells) +
  8 cells per metre dropped. Cached per node per lattice generation.
- Hop landings are rigid in smoothing and flagged: `lastRouteJumps` /
  `lastRouteHeights` (and `RouteRequest.jumps` / `.heights`, `.free`).
- Her flood (`canReach`, used by the tap pick) includes hops, **walking first**:
  every node walking reaches is queued (`ReachFlood.order`), and only once the
  walk runs out are its hops scanned (`forEachHop`, cheap) and tested
  (`hopClearOnce`, cached per pair) — and only those landing somewhere not yet
  reached. Seed 5: 3212 ms -> 266 ms (old walk-only flood ~100 ms; sliced to
  the frame budget anyway).
- **Closures** on her map (`playerNavGrid` → `{ roam: true }`): a closure marks
  levels `CLOSED_LEVEL` instead of shutting them; closed nodes cost x4
  (`CLOSED_COST`). Flag lives in `nodeSample`'s bit 128 (`STAND_MASK` for the
  stand point).
- `check:nav-frame` re-asks sliced answers whole: it now asks with the same
  `free` and compares the jump flags too.
- `TapNavigator`: up to `HOP_TRIES` (4) presses per hop. On a hop leg (`routeJumps[routeIndex]`), presses jump when
  near the take-off or blocked, every 0.3 s while on the ground; doesn't retire
  a hop landing until she is on its level; dash eases down to the next take-off.

## Measured (seed 5, scripts/scratch-tap-anywhere.mts — scratch, not committed)

Before: fountain water 0/4 reachable, track 1/6, castle roof no.
After: fountain water 4/4 (1 hop), track 6/6, slide already 5/6 (top point has no level).

Her real body walked by the real TapNavigator (scripts/scratch-tap-walk.mts,
scratch), seed 5: 14 of 14 THERE — 6 fountain-water bearings (1-2 jumps
each), out of the fountain, 4 track points, 2 castle-roof points (up the
slide, 1 jump down onto the roof), half way up the slide. Control (CONTROL=1,
findRoute free=false): SHORT on all 6 water bearings, out of the fountain,
track 0.6 and both roof points (2-8 m off); the rest still THERE by walking.

## check:nav-frame

- First run red (exit 1) on the shelf clause: `verifyAgainstWhole` built its
  whole lattice without `roam` (86464 nodes vs 88165). Fixed (4d95f766e).
- Worst route-finding frame 76 ms CPU (measured, not asserted). Sliced search
  read the clock every 256 expansions; a fresh hop test costs hundreds of
  expansions, so it now reads the clock after any (02b3dad2d). Baseline
  (merge-base, worktree `.claude/worktrees/tap-anywhere-base` — remove it when
  done) vs branch re-run queued.

## check:tap-dash (first run: exit 1, 10 failures)

- Seed 13: a dash went over the railway fence and along the track (closures
  were only x4 dear) and a carriage boxed her in. Fix f957b68f5: a closure is
  a **sink** — no step/connector/hop out of a closed node into open ground
  unless the route/flood began in a closure (`SearchContext.leaves`,
  `ReachFlood.leaves`, `forEachStep(..., leaves)`).
- Same commit: A* checks a hop's clearance lazily in `relax` (only when it
  would improve the landing). Probe cold route to the track was 658 ms.
- Baseline tap-dash on the merge base queued, to separate pre-existing reds
  (4.5 s dash timing on seeds 0/5/9, camera clause 0 dashes, hitch not
  arriving).

## State (20 Dec)

- Rebased onto main ce219d26a; **draft PR #979** (head 23e01a827).
- Re-run after sink + lazy hops: tap-dash still red with the same failures
  (base green) — investigating with scripts/scratch-dash-pairs.mts (scratch).
- nav-frame "onto the castle wall": the point behind the back wall is now
  reached (up the slide, hop off the castle); walking it crosses the slide-top
  band (a door into the roof garden, `Building.climbedToTheSlideTop`).
- Possible traps: scripts/scratch-trap.mts (scratch) floods from the plaza
  with/without hops and checks every hop-only pocket can get back. Control:
  CONTROL=1 (walk-only leave test, all pockets must read trapped).
- canReach's flood reuse assumes symmetric reachability; a drop is one-way.

## Open

- Boot headless and tap; PR.
