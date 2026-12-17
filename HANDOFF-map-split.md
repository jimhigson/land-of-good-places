# HANDOFF: map split + menu tidy

Branch `feat/map-split-menu-tidy`, worktree `.claude/worktrees/map-split`.

Jim, 16 Dec 2026:
1. Remove the "Land of Good Places" menu item (the park-name pill, does nothing) and Help.
2. Map splits the screen 50/50 along its longest axis, map one half, game the other,
   edge to edge, an X closes it. Game keeps running and playable in its half.

Another engineer is replacing the backpack pill with a 3D Cute-o-dex shelf at the
same time: touch only the park-name, Help and Map entries in `src/ui/Hud.ts`.

## Decisions
- Layout is CSS only: `body:has(.parkmap[data-open='true']) #app` shrinks `#app`
  (canvas + ui-root) to its half; `.parkmap` is a fixed sibling of `#app` in
  `<body>` taking the other half. `Engine`'s ResizeObserver on `#app` resizes the
  renderer and every camera; nothing else needed for the game half.
- Game first (left / top), map second (right / bottom): the menu button stays
  where it always was, and the map is under the right thumb.
- Map no longer pauses the park. It closes itself (per-frame `ParkMap.update`)
  whenever the park is paused by something else or an attraction has her —
  the same rule that hides the menu (#404).
- A pick still closes the map (existing behaviour; check:map-indoors relies on it).
- Pointers that come down on the map are not tracked by `PointerControls`
  (`ignores` option), so a pinch/drag on the map never zooms/pans the park; the
  old `parkMap.isOpen` guards in Game are gone.

- The ✕'s box is reserved in `iconBoxes` so map names place round it.

## State
- [x] menu tidy (e4c330651)
- [x] split (2fbd27b7c, 4b26ac832) — headless-verified: keyboard + tap walk while
  open, marker follows, map wheel/pinch never zoom the park (control run with
  `holds` broken does zoom it), rotate re-splits, M/✕ close, Cute-o-dex shuts it.
- [x] /map deep link
- [x] draft PR #925
- [x] a94964cd6: Game redraws inside Engine's resize callback (a resized buffer is
  cleared before paint; measured (0,0,0,0) without, park pixels with).
- [x] 52a0ab4ab: portrait split caps the ☰ drawer at 50dvh so it wraps in her half.
- [x] check exit 0 on cd8704646; preview /map checked landscape + portrait, reported.

## Round 2 (Jim liked it; 16 Dec): worked on `feat/map-split-y`, worktree
`.claude/worktrees/map-split-2`, pushed onto the PR branch once cd87046's gate finished.
- Y (pad button 3) toggles the map, edge-detected off `input.gamepadFrame` in
  `Game.tick`. Y was bound to `photo`, which the park never reads; Keeb-Kerb reads
  it as "drop" and keeps it (the map is refused while a mini-game is `frozen`).
- Slide: `.parkmap` slides by `left`/`top` (not `transform` — on the compositor it
  ran ahead of `#app`'s edge while a room loaded: a strip of sky on the hotel door),
  `#app` transitions `right`/`bottom`, same 300 ms + curve. Measured over open+close:
  0 wrong-shaped and 0 black frames; controls (Engine RO cut / redraw off) give
  46 wrong-shaped / 52 black.
- Going into a building shuts an open map (`ParkMap.update`: `inside` changed to a
  building). Opened inside, it stays (`lastInside` set in `openMap`).
- check:map-indoors now runs with `reducedMotion: 'reduce'` (it opens and taps in
  one evaluate; mid-slide the map is still off the edge).
- [x] gate on cd8704646: check 0, test:procgen 0. Touched checks on 79024bf4e all 0
  (typecheck, typecheck:test, hud-during-rides, served-menu-reach, served-keeb-kerb,
  served-map-indoors rooms + rest).
- [x] merged origin/main (#926 Cute-o-dex shelf): menu = dex, Look, Next day, Map;
  check:menu-reach MUST_SHOW = dex, next-day, map. Menu checks 0 on the merge.
- [x] 3235d89 preview checked (/map, Y, indoors) and reported.

## Round 3 (16 Dec): the map turned to match the game; a pick leaves it open
- `parkMapProjection.ts`: `PARK_MAP_FRAME` = `screenBasis(CAMERA_YAW_DEGREES)`;
  framing and the clamp are worked across/down the turned page, and `MapView`
  keeps a world centre. `MapProjection.turn` rotates world-square shapes
  (footprints). The marker's beak and cone go through the projection.
- check:park-map: bearings are compared with the camera's screen axes, and
  `--mutate=unturned` gives 45°, red. Scale is measured per page axis. All 12
  mutations are red.
- `pickAt` no longer closes the map. check:map-indoors reads a refusal from
  its chip and expects the map open after a pick.
- Measured: map up/down/left/right lie within 1.6–8.2° of the game screen;
  diagonals differ by up to 25° (pitch foreshortening, deliberately not copied).
- [ ] touched checks on the head; push; preview screenshots; SendMessage report.

QA scripts (not committed) live in the session scratchpad `qa/`; they use
`chromium.launch({ channel: 'chromium', headless: true })` — the default
headless shell with swiftshader stalls the loop at frame 10.
