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

## State (21 Dec, afternoon)

Built and committed (tsc clean):
- `src/art/models/parachute.ts` — primitives (lathed gores like the balloon's envelope), `setOpen`, `KID_CHUTE`, `coloursOf(model)`.
- `src/entities/ridePose.ts` — `'hanging'` posture.
- `src/world/balloon/landing.ts` — **the one owner** of where a chute may land (`landingRefusal`, `nearestLanding`). `ObstacleTops.topUnder` added (ignores the park-edge leash).
- `src/world/balloon/ParachuteJump.ts` — the descent (leap, chute, float, steer, guide to the nearest good spot, commit at 3.2 m, pets' slots and spots, fold, `endRide`).
- `Player.ts` — `CompanionRide` `'every one carried by the ride'`.
- `Parade.ts` — hand-off without disembark, `carryUnderChutes`, `landEveryone`. `ParadeMember.setParachute` (jet pack's sizing rule).
- `BalloonRide.ts` — `canJumpOut` (≥ 5 m), jump input while flying, `jumpOut()`, flies on empty and parks, `attachParade`, `parachuting`, `steerParachuteTo`, `requestBoard({jumpWhenHigh})`.
- `World.ts` — `attachParade` → balloon; stall ride `hotAirBalloonJump`. `main.ts` — `/parachute`.
- `Game.ts` — `balloonJumped()` glides out of her eyes; hop button stays visible as a parachute (`ScreenControls.setParachuteAvailable`, `.screen-btn--parachute`); a tap steers the chute.
- `scripts/check-parachute.mts` — the instrument (own measures: scene ray, physics ground, `train.onTheLine`; controls; a rule-off jump over a roof; 9 jumps × pets 0/1/3 + `/parachute`).

To do:
- Run check-parachute on seeds 0, 3, 7; fix what it finds; add `check:parachute` to package.json (and a shard).
- check-exits: new placement sites `BalloonRide.ts: player.beginRide(jump.holder);` and `ParachuteJump.ts: player.endRide(...)` must be driven or named in `NOT_DRIVEN` (reason: driven by check:parachute).
- check-deep-links: add `/parachute`.
- Screenshots (portrait + landscape): leap, chutes open, mid-descent, landing.
- Merge #1017 (now carrying main) into this branch; PR body; report to the coordinator with the preview.
