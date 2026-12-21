# Handoff — her wardrobe as a camera scene (draft PR #1013)

Branch `feat/wardrobe-scene`, stacked on `feat/wardrobe-corner` (#1009).
Worktree `.claude/worktrees/wardrobe-scene`.

Jim, 21 Dec 2026: *"the choosing outfits should be less dialog-based and the
camera should sweep into the player standing in their wardrobe looking out to
the camera, with the buttons for choosing clothes etc shown overlaid at the
bottom. Once we're happy, this may later become the main character creation
screen. The camera should also move to show shoes, hat, etc as those items are
chosen"*

## Done (pushed)

- `characterCreationPreview.ts`: `PreviewStage` (the figure, framing, turntable;
  no canvas) split from `CharacterPreview` (canvas + renderer around a stage).
  `aimCamera(camera, dt, {share, fov, maxReach})` frames her in the top `share`
  of the screen, keeps the camera within `maxReach`, and widens the lens instead.
- `CharacterCreation` wardrobe mode takes `stage?`: no canvas of its own, class
  `charcreate--scene` + `charcreate-tray`, a first "Me" tab (focus all),
  `trayHeight`, `finish()`.
- `ui/DressUpScene.ts`: stage in the world at a `DressingSpot`, holds her with
  `beginRide` (holding 'her wardrobe'), hides her model and label, frames
  `camera` each frame off the real dt. `release()` → `endRide` at the spot.
- `layout.ts`: `SUITE_WARDROBE_DRESSING_SPOT` (inside it, facing out) and
  `SUITE_WARDROBE_DRESSING_REACH` (to the bedroom's front partition);
  `SUITE_HALL_HALF_Z` names the partitions' 1.7.
- Hotel/interior: `dressingSpot()`, `enterDressing()`, `requestEnterDressing()`;
  `stepOutOfWardrobe` deleted (no callers left).
- Game: `openWardrobe` builds the scene and `sweepView(scene.camera, null, 1.5)`;
  `closeWardrobe` releases, applies clothes, saves, disposes, sweeps back.
  No pause any more (OverlayPause and `wardrobeOpen` gone). Escape/Start/B =
  "All done!". `/wardrobe` → `hotelDressing` in main.ts and Game.
- check:hotel probe 35: dressing spot clear of the drawn wardrobe, walks out
  without re-triggering, floor walks out. check:exits: drives /wardrobe, the
  "All done!" case walks out from the dressing spot; DressUpScene's endRide is
  in NOT_DRIVEN with its reason.
- style.css: the bottom tray (one-line sideways-scrolling rows, landscape puts
  "All done!" beside the tabs).

## Next

1. Headless shots (`scratchpad/hb/scene-shots.mjs` via `shot-scene.sh`, under
   the check lock): /wardrobe at 390x844 and 844x390 phone, steps 1-sweep,
   3-hat, 4-shoes. Post to PR #1013 (qa-screenshots branch) and to the coordinator.
2. Fix whatever the shots show (framing above the tray, tray height, lens).
3. Run check:hotel (probe 35) under the lock. check:exits is CI-only.
