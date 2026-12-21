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

## Runs (scratch)

- control-main.log/json: instrument on origin/main 32066a560 (base worktree).
- branch-v1.log/json: first branch run.
- Browser: dev server `vite --port 5993 --strictPort` (pid in scratch vite.pid;
  kill that and its child node by PID). `shots.mjs <base> <out> x z facing pets`.
  In-page arena search returned null (ground away from her not answered in
  the browser?) — use the instrument's arena coordinates for /spawn.

## Next

1. Compare control vs branch; tune.
2. Browser frames (landscape + portrait), deep link `/spawn?pos=..&facing=..&pets=3`.
3. Targeted checks under the lock (hotel, library, nav-frame, tap-dash,
   pet-slide, solids). Never check:exits locally.
