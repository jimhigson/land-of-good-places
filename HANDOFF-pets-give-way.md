# Handoff: pets give way (feat/pets-give-way)

Jim, 21 Dec 2026: *"the pets need more of an effort to stay behind you and not
get in the player's way. they should actively move out of the player's way
when they are trying to walk past them, not merely stay as passive, and not
always move behind - sometimes they should move away to get out of the
player's way. Also, if the player is not moving it is fine for them to wonder
around a bit."*

Worktree `.claude/worktrees/pets-give-way` (branch), control worktree
`.claude/worktrees/pets-give-way-base` (detached origin/main, for the
instrument's control run; remove when done). Scratch:
`/private/tmp/claude-501/s/721454580087/scratchpad/pets-give-way/`.

## State

- #998's "nobody is stood on" (CharacterBody.personUnder) cherry-picked:
  9b2e22ad5 whole, cb218f8dd's CharacterBody hunk only. Identical text, so
  #998 merges cleanly over it.
- Instrument: `scripts/measure-pets-give-way.mts`
  (`pnpm run measure:pets-give-way [-- --quick --only=<name|family> --json=f]`).
  Real headless park, crowd out, real Player/Parade/NavGrid/TapNavigator in
  Game's order. Reports held-up (her own `noteHeldUp`), touches, slowed s,
  lost m/s vs the same walk with no pets, closest a pet is to her way within
  1.2 m ahead, stray while idle, backpack hops. Feature-detects
  `parade.watchWayAhead` + `navigator.wayAhead` so the same file runs on main.
- Run heavy things under `lockf <scratchpad>/check.lock nice -n 19`.

## Design (being built)

- `HerWay` (parade/herWay.ts): her way ahead each frame — tap route
  (`TapNavigator.wayAhead`) or her stick (`Player.walkAsked`), out ~0.8 s.
- `ParadeMember.giveWay`: a follower whose body or line place is in her lane
  ahead picks a spot (aside its own side / away diagonally ahead / other
  side), committed per encounter, seeded variety; none and she is close: into
  her backpack. Ends once she has passed. Reactive `stepAside` kept as the
  safety net.
- Idle potter: she still >= ~1.2 s, followers wander within ~2.6 m of her,
  pause to sniff, never on a stand spot (interact zones, via Game).

## Built (d1d858636, d2c6624dc) — PR #1016 (draft)

- `Player.walkAsked`, `TapNavigator.wayAhead(out, reach)`, `parade/herWay.ts`.
- `ParadeMember.giveWay` / `potter` / `fitsAt`, `GIVE_WAY` switch,
  per-member seeded `choose` stream (uid hash).
- `Parade.readHerWay`, `watchWayAhead`, `keepStandSpotsClear`, `taken`.
- Game wires the tap route and stand spots (interact zones' standX/Z, and
  `doorwayTapTarget` over `world.doorwayExits`).
- `test/parade/herWay.test.ts` (shard 4), proved red by flipping beside()'s side.

## Findings

- **Slope bug (fixed acd44333b, affected main's stepAside too):** spots beside
  a pet were floor-tested at the pet's own `y`; on the planet's lean (21.5 deg
  at (-67.7, 43.8)) a spot 1.3 m across is 0.44 m off in plain y, so every
  spot was "no floor" and pets hopped into the backpack. `floorBeside` casts
  from the plane through its feet square to its up. Browser: 3 pets, tap back
  through them: before 2 hops, after 3 step-asides, 0 hops.
- Instrument arena search was never able to succeed on the sphere (8dde734c8):
  now a 4 m grid scan of the park, widest open disc (seed 5: (-31.9, -55.8), 7 m).
- Good camera spot for frames: `/spawn?pos=-67.7,43.8&facing=0&pets=3&seed=5`
  (open lawn; (-31.9, -55.8) is under the castle roof from the camera).

## Runs (scratch)

- control-main.log/json (base worktree, origin/main 32066a560) then
  branch-v1.log/json — queued under the lock together.
- checks/ — targeted checks on the branch, each under the lock; summary.txt.
- frames-main-c/ (main, :5994) vs frames-v2/ (branch, :5993):
  before-after-landscape.jpg, before-after-portrait.jpg, idle-*.jpg.
- Dev servers: branch :5993 (vite.pid), main :5994 (vite-base.pid); kill by PID.
## Landed state (21 Dec, Jim: "all ongoing work comes to a conclusion now")

- Step-back (`ParadeMember.stepsBackTo`, `Parade.routing.steppedBack`): a pet
  that has just stopped giving way or pottering walks straight back to its
  place when it can, rather than waiting on a route plan (that wait stranded
  pets: the tap-dash seed 9 "within 5 m" clause).
- Numbers, 320 runs, main -> branch (control-main-2.json / branch-3.json):
  held episodes 780 -> 52, held frames 2389 -> 66, touches 569 -> 111,
  slowed 99.9 -> 5.8 s, lost 37.2 -> 11.7 m, idle stray max 5.7 -> 5.8 m,
  backpack hops 42 -> 81 (in her path 2 -> 42, tap-walk 6 -> 28, keyboard
  12 -> 9, idle 22 -> 2).
- The extra hops are #1028: 40 are 'no floor of its own' from floorBeside.
  Measuring from the floor under an airborne pet made it 82 (reverted,
  663861284) — refusing pets are as often grounded, cause not found.
- Shots on the qa-screenshots branch, pets-give-way/ (top row main, bottom
  branch).
- check:hotel red at acd44333b is hotel wardrobe prop heights + #605's waking
  control — not parade code; compare with main if CI shows it.
