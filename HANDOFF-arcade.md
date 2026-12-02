# HANDOFF — Arcade placement + keychain (#791)

Branch `feat/arcade-791`, worktree `.claude/worktrees/arcade`, draft PR #792 ("Closes #791").
Engineer (Opus). **Scope changed (Jim): two engineers.**

- **Me (this branch):** the arcade in the park — procgen placement with backtracking,
  the `test/procgen/invariants.ts` invariant, re-solving rejected parks, collision +
  outside probes, the doorway (crossed-band), the lazy interior (`LazyPart`, `interiors.ts`),
  `DrawnSpaces`, wiring the Artist's building (`art/blend/ARCADE_CONTRACT.md` on
  `art/arcade-building`), the playable cabinet with rainbow highlight that opens the game;
  the exclusive keychain (awarded once, only on finishing, survives reload, celebration,
  never sold); the save fields for game progress + keychain; `/arcade`, and `/keeb-kerb`
  pointed at the cabinet.
- **NOT me:** the game itself. Another engineer owns `src/minigames/keebKerb/` on
  `feat/keeb-kerb-791` (its own PR). Its `src/minigames/keebKerb/api.ts` defines how the
  host opens it, passes saved progress and hears progress/completion. Merge that branch
  (or main) in when needed. Never edit `src/minigames/keebKerb/`.
- No game code was written on this branch before the scope change.

Dev server/preview: port 5831 `--strictPort`, kill by PID. Headless playwright-core only.

## Milestones (mine)
1. [x] Draft PR #792
2. [ ] Save fields (progress + keychain) + exclusive keychain design, never in the shop
3. [ ] Arcade in the park: manifest plot, placement w/ backtracking, invariant, re-solve parks
4. [ ] Exterior (placeholder per contract → Artist's glb), shell collision, outside probes, doorway
5. [ ] Lazy interior space, DrawnSpaces, cabinets, playable cabinet (rainbow highlight) → game
6. [ ] Keychain award + celebration on completion
7. [ ] Deep links /arcade, /keeb-kerb (at the cabinet)
8. [ ] Checks (proved red first): collision+doorway, invariant, keychain award, no mid-play programs

## State
- Studied: Library (#716 placement commit 88ecdce3 is the template: parkManifest entry,
  anchors copy, spaces.ts/spaceOrigins.ts disjoint space, paths.ts distanceToBuiltSolids,
  coaster/route.ts tallObstacles), SpaceManager.changeToFurnished, interiors.ts, MiniGameHost.

## Preview URLs
- (per milestone)
