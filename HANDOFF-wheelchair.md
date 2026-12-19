# HANDOFF — wheelchair (feat/wheelchair)

Ticket (Jim, 19 Dec 2026): "some NPCs should be wheelchair users, and also in
the character select screen, can choose a wheelchair. The backpack should be on
the chair in this case." Plus, same day: "on riding the rail race there shuld
be a special flat-bed cart that the wheelchair can ride on". Ride lifts are a
separate engineer's job (`feat/ride-lifts`) — do not build lifts here.

## Plan / decisions

- **Model**: Sculta, `art/sculta/wheelchair.sculta` -> `src/art/assets/wheelchair.glb`
  -> `pnpm run pack:wheelchair` -> `wheelchairGlb.ts` -> `src/art/models/wheelchair.ts`.
  Wheels and casters are their own nodes, pivoted at their axles, so code spins them.
- **Kid**: `KidOptions.wheelchair` builds the chair under `kid.root`;
  `KidHandle.wheelchair` (`WheelchairRig | null`) with `setOut(on)` — chair shown and
  the bag (parts + mouth/keyring/jetpack anchors) hung on the chair's back, or chair
  hidden and the bag back on her back. Seat lift is 0: her hips stay at
  `KID_HIP_HEIGHT`, so nothing sized to her body moves.
- **Pose**: `poseInWheelchair` in `src/art/models/wheelchair.ts` — one owner, used by
  the player, the creator preview and the crowd.
- **Rides and seats**: she transfers to the seat; the chair folds away (hidden) and
  her bag goes on her back so the pets-on-rides ruling holds unchanged. Scripted
  walks (`'walking'` posture) keep her in the chair. **Rail Race is the exception**:
  a flat-bed cart, she rides in her chair, bag on the chair.
- **Collider**: unchanged (`PLAYER_RADIUS` 0.62, `KID_HEIGHT`). The chair is built
  inside that radius.
- **Stairs**: she rolls up them exactly as she walked (the controller's step-up).
  No special code, so the lift work can swap in.
- **`usesWheelchair`**: `Player.usesWheelchair` (`src/entities/Player.ts`) — the one
  question the lift work reads. It is `model.wheelchair !== null`, and the model is built
  from `PlayerState.wheelchair`.
- **Rail Race flat-bed**: `createCart(colour, { flatBed: true })` for her cart only;
  `setFlatBed(on)` swaps the tub group for the bed group (both carry `userData` so the
  static merge leaves them live). Deck at `FLAT_BED_TOP` (just above the cart wheels);
  `seatRaceRider(..., cart.riderHeight)`; `Player.ridesInChair` set in `requestBoard`;
  `keepInWheelchair` (duckPose.ts) gives back `SIT_HIP_DROP`. Her hips ride 0.15 m (park
  scale) above a seated rider's; duck-bar margin is 0.29 m — measure in check:rail-race.
- **NPCs**: ~1 in 10, deterministic by seed; crowd prototype carries the chair parts,
  members show/hide them and reparent bag proxies.
- **Save**: `PlayerState.wheelchair: boolean`, absent in old saves -> false.
- **Deep link**: `?wheelchair=1` on any boot path (`seatDebugWheelchair` in main.ts),
  so `/spawn?pos=x,z&wheelchair=1` and `/rail-race?wheelchair=1`. Session made unsavable.

## Status

- [x] model  - [x] kid rig + pose  - [x] player  - [x] save/state  - [x] creator UI
- [x] crowd  - [x] rail race flatbed  - [x] deep link  - [x] lifts keep her in the chair
- [x] tsc (exit 0)  - [x] vitest (2 files, 7 tests, exit 0)  - [x] check:rail-race (exit 0;
  new flat-bed clause proved red with the deck raised 0.31 m)  - [x] vite build (exit 0)
- [x] screenshots (qa-screenshots branch, `wheelchair/`)  - [x] PR #974

Next, if resumed: wait for CI and review on #974; nothing else outstanding.

## Verifying

One turn of the shared lock runs everything: scratchpad `wheelchair/gate.sh`
(tsc, vitest, check:rail-race, vite build, then a DEV server on :5883 for
`window.game` and `wheelchair/shots.mjs` with GL=metal; server killed by PID).
Logs in the same scratchpad folder, exit codes in `gate.log`.

## Rides and seats — the rule (for the PR)

- A ride's own seat (coaster, ferris, train, tortoise, slide, bed, cushion, banquet):
  she transfers to it; the chair folds away (hidden) and her bag is on her back, so the
  pets-on-rides ruling is unchanged. `Player.beginRide` does this.
- Carried chair and all (`Player.ridesInChair = player.usesWheelchair` right after
  `beginRide`): the lifts (`building/liftRide.ts`, `hotel/HotelLift.ts`) and the Rail Race
  flat-bed. Posed in the chair, not the ride's seated pose.
- Scripted walks (`'walking'`: the bus arrival's walk-off, keychain stall, claw machine): in
  the chair.
- NPCs: the same rule — in the chair while getting about, folded on a seat, a ride or a tree.
