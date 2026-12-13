# HANDOFF: tap-dash (branch fix/tap-dash, PR #901 draft, worktree .claude/worktrees/tap-dash)

Goal: `pnpm run check:tap-dash` exit 0 on main's code by fixing real causes, no limit widened.
History: HANDOFF-low-fps-move.md (last sections).

## Baseline on main 937ff7744 (13 Dec): exit 1, 4 failures, identical to CI
- seed 5 pets: 191.5 m at 1/60, one pet 37.4 m behind.
- seed 9: 235.8 m at 1/30, 4.40 s.
- seed 13: 213.4 m, 4.68 s (1/60) / 4.73 s (1/30); also "longest takes 3.6-4.35 s".

## Causes (all fixed in the game)
1. Seed 9: first leg passes 0.42 m from a fairy-light pole hull (she is 0.62 m round; NavGrid's
   0.5 m cells let chords graze thin things). Brushed at 71 m/s -> blocked -> walked the whole
   DASH_RECOVER_SECONDS (0.35 s) though past the pole in a frame or two. Fix 18accc72a:
   TapNavigator ends the recovery once `Player.clearAhead` (CharacterBody.clearAhead: cylinder of
   her width from a step over her feet to her head, swept DASH_CLEAR_AHEAD = 2 m along the leg) is
   clear. Can only shorten the walk. 4.40 -> 4.13 s.
2. Seed 13: starts 1.5 m on the track side of the railway fence (off her map). Waited HOP_SECONDS
   (0.25 s) pressed into the fence before hopping. Fix 18accc72a: hop also fires the moment she is
   `Player.blocked` on the first leg off the map. With (1): 4.68/4.73 -> 4.23 s.
3. Seed 5 pets: kitten wedged at the railway bridge foot -> stuck rule -> backpack -> popped out
   at its line place 1.1 m from her -> PetRoute still held the old route, replayed it, ran 29 m
   back to the bridge (spring is stiff at dash pace), wedged again, backpack again; root 37.4 m
   off at arrival. Fix 3d454fc0a: Parade clears the member's route while it waits in the backpack.

## Check changes (cba45c68b, 0a912c437)
- FAIL lines print from/to in full. Journeys draw from their own stream (seededStream((seed+1)*0x9e3779b1)).
- Pinned: the three above + seed 9 127.8 m and seed 0 279.9 m (new stream drew them; slow on main).
- Child stderr notes (`check:tap-dash:` lines) are now forwarded by the parent (were dropped).
- Controls: main game code + new check -> exit 1, 5 failures (control2). Parade fix alone on main ->
  seed 5 pets 3.89 m, dashes still red (control4). Dash fixes alone -> all clear incl. seed 5 pin
  (the dash change avoids the wedge), so seed 5's pin does not on its own guard the Parade fix.
- Branch: check:tap-dash exit 0.

## check:undrawn-still (shard 19, after tap-dash) — unmasked once tap-dash went green
Red since #897 (ball pit on Rapier) but never ran: the && chain stopped at tap-dash. 3840 undrawn
changes per room on seed 5: BallPit.update rewrote all 16 ball patches every frame. Cause in the
check: it never steps the physics world (Game.tick does), so the balls stay awake at ~0.33 m/s for
the whole run. Game fix 241018e77: BallPit writes matrices only while isDrawn(group); bringHome
no longer redraws itself; patches are written on the first drawn frame. Check exit 0; control =
CI run on 040d62f5e (no gate) red with the 3840s. Coverage note added (1536b0962) + issue #902:
stepping physics in the check shows the crowd rewritten on 27/240 frames in the great hall.

## Local results on head (040d62f5e + the gate)
vitest test/collision 0, nav-frame 0, tap-dash 0, library 0, solids 0, pet-slide 0, exits 0,
hotel 0, served-walking 0, served-map-indoors 0, served-tap-open-ground-1..4 0,
undrawn-still 0, served-cull-audit 0, tsc 0.
