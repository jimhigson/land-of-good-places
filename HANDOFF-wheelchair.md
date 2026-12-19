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
- **`usesWheelchair`**: `Player.usesWheelchair` — the one question the lift work reads.
- **NPCs**: ~1 in 10, deterministic by seed; crowd prototype carries the chair parts,
  members show/hide them and reparent bag proxies.
- **Save**: `PlayerState.wheelchair: boolean`, absent in old saves -> false.
- **Deep link**: `/spawn?pos=x,z&wheelchair=1`.

## Status

- [ ] model  - [ ] kid rig + pose  - [ ] player  - [ ] save/state  - [ ] creator UI
- [ ] crowd  - [ ] rail race flatbed  - [ ] deep link  - [ ] screenshots  - [ ] PR
