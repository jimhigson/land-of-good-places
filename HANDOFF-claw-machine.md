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
1. [x] layout.ts region + stand spot; room.ts collider; placeholder model with the artist's node names
2. [x] clawGame.ts pure sim + unit tests (odds, states)
3. [x] in-world system: zone (rainbow highlight), ride hold, input, animation, reveal, camera
4. [x] /claw-machine deep link
5. [x] arcadeRoom.test.ts: reachability (control first) + outside probes at the machine
   (control: collider removed -> 225 cells flooded inside; red: collider 0.1x0.1 -> 48 cells, 32/32 probes inside)
6. [x] draft PR #829 (base feat/arcade-791); early preview sent to main 3 Dec (loaded + played headless first)
7. [~] `check:claw-machine-browser` (scripts/check-claw-machine-browser.mts), in shard 12 as
   `check:served-claw-machine`; GREEN locally. Caught Esc pausing the park (fixed: Game excludes
   arcade.clawPlaying from the pause toggle; claw reads menu||cancel). Mutations A-D running
   (scratchpad mutations.sh: camera never home / steer flipped / never wins / no finger aim).
8. [ ] screenshots desktop + 390x844 on qa-screenshots claw-machine/
9. [x] swap in the artist's glb (clawMachineAssets.ts rewritten; arcadeRoomAssets exports canvasOf/words/star/finish)
10. [ ] check / test:procgen / build green

## Findings
- **The shot (2 Dec)**: she is 2.98 m with her party hat, as tall as the machine, an arm's length
  from it. From every eye that sees into the case her body box is >= 33% of the frame (420 eyes
  measured, `.cache/claw/shots.mts`), so the exhibits' HER_SHARE 22% can never pass; the solver fell
  back to an eye BEHIND the machine looking at her face. Fix: two optional ShotRules in
  exhibitCamera.ts, off for everything else: `herShare` (claw: 0.5) and `ideal.side` ('left': the
  prize door + reveal are on her left, her head hid them from her right shoulder). Subjects are bare
  marker Object3Ds in the pit (claw rest = star, play-area corners at claw and capsule height =
  crowd), not the glass panes (side panes' middles hid behind corner posts). Solved eye on seed 5:
  swing -60, back 2.4, height 2.8, zoom 5.5 (desktop) / 5.31 (390x844).
- Steering measured screen-relative in the browser: → screen dx +0.10, ↑ screen dy +0.04 (`.cache/claw/steer.mts`).
- Artist's glb merged (5348071b). Their notes: prongs are FLAT nodes (keep at claw.pos + (prongRest -
  clawRest)), close with rotation.set(close, yaw, 0, 'YXZ'); lid hinge at back, open = negative X to
  -CLAW_CAPSULE_LID_OPEN; door flap negative X to -CLAW_DOOR_OPEN; drop button scale Y ~0.6;
  glass depthWrite false, no outline; LOWEST_Y 1.331, PRONG_CLOSED 0.53, PRONG_GRIP 0.19.
  Their manifest entry renumbered #46 -> #47 in my merge (Keeb-Kerb took #46).

## Preview URLs
- ef37d72: https://pr-829-ef37d72-land-of-good-places.blockstack.workers.dev/claw-machine (played a round headless: won, home, no page errors)
- Screenshots: qa-screenshots branch, claw-machine/*.png (a8babcc3)

## Mutations of check:claw-machine-browser (scratchpad mutations.sh)
- A camera.release() removed: RED (camera stays hold, she is never let go, zoom 5.5)
- B steering basis flipped: RED (all four keys move the claw the wrong way on screen)
- D never wins (willSlip = true): RED (no win in 3 drops, no prize, camera never home)
- C finger aim disabled: first run RED (both taps left the claw at rest); second run timed out
  at boot (machine load ~45), so re-run it
- Esc: a real bug the check caught on its first run (Esc paused the park instead); fixed
