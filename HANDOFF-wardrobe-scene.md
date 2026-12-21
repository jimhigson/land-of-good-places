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

## Shot rounds (headless, scratchpad/hb/scene-shots.mjs via shot-scene.sh, under the lock)

- Round 1: tray filled the screen (creator card's fixed height) and her pet
  stood between her and the camera. Fixed in c59eaf089 (tray height auto; front
  pet seated 1.1 m to her side via `companion.beside`, the rest in her backpack).
- Round 2: hat/shoes/me framing right in portrait. Faults: her "Eleri" pill at
  the top (Player.update re-shows it every frame, so the sprite is now taken
  out of her group while dressed); landscape shoes tab had buttons over her
  feet (rows side by side in landscape, glyph-only tabs at max-height 500px,
  LEAST_SHARE 0.2); /wardrobe swept in from the park through blank sky (her own
  camera is snapped to her first if focused > 6 m away). Fixed in a5edde0c6.
- Round 3: running.

## Next

1. Check round 3 frames; post sweep-in, hat and shoes (portrait + landscape)
   to PR #1013 via the qa-screenshots branch (worktree
   `.claude/worktrees/ws-qa-shots`, detached on origin/qa-screenshots; commit
   under a `1013-wardrobe-scene/` folder, push to qa-screenshots, never force).
   Send the same to the coordinator.
2. Run check:hotel (probe 35) under the lock. check:exits is CI-only.
