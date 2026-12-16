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

## State
- [ ] menu tidy
- [ ] split
- [ ] /map deep link
- [ ] draft PR
- [ ] check + test:procgen
