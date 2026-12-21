# HANDOFF: jump out of the balloon with a parachute

Branch `feat/balloon-parachute`, stacked on `fix/balloon-eye-above-rim` (#1017, the open-sided basket). The draft PR's base is that branch.

## The ask

Jim, 21 Dec 2026: *"actually, being able to jump out with a parachute sounds fun, let's allow hitting 'jump' to jump out. Pets get them too (smaller ones)"*. Coordinator's spec:

- **Jump:** while riding the balloon, the normal jump control (keyboard, gamepad, on-screen hop) makes her leap out over the side. After a beat, a bright cute chute opens and she floats down.
- **Pets:** every pet with her jumps too, under smaller chutes in the pet's size and colours. That is the companion beside her and the pets in her backpack. They land near her and stay with her.
- **Descent:** gentle and slow, with a little sway. She steers with normal camera-relative movement (never tank controls), and the camera follows her and her pets down.
- **Landing:** soft, on walkable ground inside the park. Never a roof, water, a ride's track or outside the boundary. Steer the drift to the nearest good spot; a bad spot is never accepted, another is picked. Then the chutes fold away and she's on foot with her pets.
- **The balloon** carries on empty and comes back to its deck as normal.
- **Deep link:** `/parachute` boards the balloon and jumps at height.
- **Proof:**
  - jumps from several heights and directions on 2 or 3 parks;
  - with 0, 1 and 3 pets;
  - a landing-spot instrument with a control that catches a bad spot;
  - headless screenshots in portrait and landscape: the leap, the chutes open, mid-descent, the landing.
- **Art:** follow ART_DIRECTION.md on primitives versus authored geometry. If it needs Blender, tell the coordinator, who will ask the Artist.

## State (21 Dec ~15:00, paused by Jim)

Head: see `git log -1` on `feat/balloon-parachute` (draft PR #1018, base `fix/balloon-eye-above-rim` = #1017, which is being merged to main — retarget #1018 to `main` once it is).

**Done, committed, tsc clean, never yet run end to end:**
- `src/art/models/parachute.ts` (primitives), `ridePose.ts` `'hanging'`.
- `src/world/balloon/landing.ts` — the one owner of where a chute may land.
- `src/world/balloon/ParachuteJump.ts` — leap, chute, float, steer (stick or tap), guide to the nearest good spot, pets' spots, fold, `endRide`.
- `Player.ts` `CompanionRide` `'every one carried by the ride'`; `Parade.carryUnderChutes`/`landEveryone`; `ParadeMember.setParachute`.
- `BalloonRide.ts` — `canJumpOut` (≥ 5 m), jump input while flying, `jumpOut()`, flies on empty and parks, `requestBoard({jumpWhenHigh})`.
- `World.ts` stall ride `hotAirBalloonJump`; `/parachute` in `src/deepLinkPaths.ts` (moved there by #1014).
- `Game.ts` — view glides out of her eyes on the jump; hop button is a parachute (`.screen-btn--parachute`) while she can jump; a tap steers the chute.
- `scripts/check-parachute.mts` — the instrument (own measures, controls, a rule-off jump, 9 jumps × pets 0/1/3 + `/parachute`). Not in package.json yet.
- `scripts/check-exits.mts` — the two new placement sites named in `NOT_DRIVEN` (driven by check:parachute); a judge branch for the new companion mode.
- main and #1017 merged in.

**Left, in order:**
1. Run the instrument on one park and fix what it finds (never run yet — expect fixes):
   `lockf <scratchpad>/check.lock nice -n 19 env LGP_SEED=0 node --no-warnings --import ./scripts/ts-extension-resolver-register.mjs scripts/check-parachute.mts`
2. Screenshots, portrait + landscape, from a production build: `vite build --outDir <dir>`, `vite preview --outDir <dir> --port <yours> --strictPort`, then `node chuteshots.mjs http://localhost:<port> <outPrefix> portrait|landscape` (script in the session scratchpad `chute/`; it reads the hop button's `screen-btn--parachute` class and `.ride-end`, since a production build has no `window.game`). Look at them: chute size/colour, pets' chutes, the landing.
3. Add `check:parachute` (seeds 0, 3, 7) to package.json and a shard with room (not shard 3), once its run time is known; parse the scripts object to verify.
4. Retarget #1018 to main, PR body, preview link at `/parachute?pets=3` with the shots to the coordinator; Jim decides.

**Open question for Jim:** none yet; the first look at the screenshots may raise chute size/colour.
