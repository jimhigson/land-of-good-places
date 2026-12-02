# HANDOFF — Claw machine in the arcade (#825, part of #791)

Branch `feat/claw-machine-825` (off `feat/arcade-791`, PR #792 merges first), worktree
`.claude/worktrees/claw-machine-825`. Engineer (Opus). Overseer = "main".
Dev server port **5951 --strictPort**, kill by PID. Headless playwright-core only.
Scratch: `scratchpad/claw-machine/`. Heavy jobs under `nice -n 15`, one at a time.

## People
- 3D Artist aa635d6f41e720ef5, branch `art/claw-machine`. Leaf `src/world/arcade/clawMachineDimensions.ts`
  merged here (3d884d50). Node names FINAL (see their message, copied below). Glb to come:
  `src/art/assets/clawMachine.glb` -> `clawMachineGlb.ts`, styles `src/art/models/clawMachineStyles.ts`.
  Asked them (2 Dec) to drop CLAW_MACHINE_STAND_Z/FACING: the stand spot is layout.ts's (one owner).
- Arcade engineer ae3f4be863d0d5a6c (#792): OK'd placement + editing layout/room/Arcade.ts.
- Pet engineer af0661e19cb0ba6c6 (#801): their `arcadeFloorKeepOuts()` reads `arcadeStandSpots()`;
  they avoid the room CollisionWorld, so my collider is a keep-out for the pet with no change there.

## Decisions
- Machine at room-local (3.6, 0), glass facing +Z (facing 0); footprint 1.6 x 1.6, top 2.8.
  Stand spot (3.6, 1.72) facing 180 = half-depth 0.8 + ARCADE_CABINET_STAND_OUT 0.92 (the room's rule).
  Keeps x=0 walk (arrival -> Keeb-Kerb) clear by > 2 m.
- Collider: one filled box (addBox, kind 'arcade claw machine') to the top 2.8.
- She is held with `Player.beginRide` (KeychainShop precedent): holder 'the claw machine',
  companion 'not a ride', ridePosture 'walking' at scripted speed 0. endRide at the stand spot.
- Camera: the ExhibitCamera director (the game's one composed close-up shot), wrapped like
  `library/storyCamera.ts`; glass panes are `seeThrough`; claim folded into Game.tick's focusClaim.
- Controls: stick/WASD/arrows move the claw screen-relative (`core/screenBasis.ts`); Space/Enter/E
  or the big on-screen "Drop!" button drops. Touch: press/drag on the screen points the claw at
  the spot under the finger (ray onto the prize plane, clamped to the play volume).
- Odds: one constant `CLAW_WIN_CHANCE`; a near-miss can only follow a win (never two misses in a row).
  The claw always grabs the nearest capsule within reach (generous).
- Prize: toy capsule; what's inside is `clawPrize()` (one small function). Grants NOTHING to the save
  until the Overseer says what the prize is.

## Milestones
1. [ ] layout.ts region + stand spot; room.ts collider; placeholder model with the artist's node names
2. [ ] clawGame.ts pure sim + unit tests (odds, states)
3. [ ] in-world system: zone (rainbow highlight), ride hold, input, animation, reveal, camera
4. [ ] /claw-machine deep link
5. [ ] arcadeRoom.test.ts: reachability (control first) + outside probes at the machine
6. [ ] draft PR "Part of #791, closes #825"; early preview to main
7. [ ] browser check (walk up, play, win, camera returns) + mutations proved red
8. [ ] screenshots desktop + 390x844 on qa-screenshots claw-machine/
9. [ ] swap in the artist's glb
10. [ ] check / test:procgen / build green

## Preview URLs
- (none yet)
