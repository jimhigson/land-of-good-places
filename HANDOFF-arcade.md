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
2. [x] Save fields: `saveFlags.keebKerbReached` (flags.ts/save.ts, only grows); keychain
   charm `keebKerbKeyring` from `KEEB_KERB_LOOK` (art/models/keychains.ts,
   `EXCLUSIVE_KEYCHAIN_KINDS`); catalogue entry `keychain.keebKerb` with `shopId: 'arcade'`
   (on no rack — `keychainItems` lists only `keychainStall`). Charm NOT yet looked at in a browser.
3. [~] Arcade in the park: manifest entry `arcade` (parkManifest.ts), anchor copy, router
   keep-off (paths.ts), cruiser tall obstacle (coaster/route.ts), `SPACE_ARCADE` at
   (0,-900) r70 (spaces.ts, spaceOrigins.ts). **Parks not yet re-solved** (see Solving).
   Invariant not yet written.
4. [~] Exterior placeholder from primitives to the contract (art/models/arcadeAssets.ts);
   filled-box colliders (world/arcade/shell.ts `arcadeShellBoxes`), crossed entry band in the
   vestibule, `BuildingFrame` shared with the library (world/buildingFrame.ts). Probes not written.
5. [~] Lazy room `ARCADE_ROOM` (interiors.ts → world/arcade/room.ts), 7 placeholder cabinets
   (art/models/arcadeRoomAssets.ts) on the Artist's slots, filled-box colliders, DrawnSpaces
   'arcade', World/Game wiring. Keeb cabinet zone (highlightObject) offered only once
   `Arcade.attachKeebKerb(fn)` is called — **waiting on `MiniGameHost.openGame` from
   feat/keeb-kerb-791** (do not write our own opener). Exit has no door frame (doorwayExits
   not extended).
6. [~] Award: world/arcade/keebKerbKeychain.ts (`awardKeebKerbKeychain` idempotent, wears on
   first award; `keebKerbProgress`). Test test/store/keeb-kerb-keychain.test.ts (in
   procgenShards). **Proved red** 2 Dec: M1 always-wear → case 1 red; M2 award at last level
   → case 2 red; M3 drop `put(flags,'keebKerbReached')` in save.ts → case 3 red; M4 shopId
   keychainStall → case 4 red; M5 grantFree every time → cases 1+3 red; control 4/4 green.
   Celebration moment not yet built (wire in Game when openGame lands).
7. [~] `/arcade`, `/arcade?at=x,z&facing=`, `/arcade-door` (main.ts). `/keeb-kerb` →
   `Arcade.requestPlayKeebKerb` once openGame exists.
8. [ ] Checks: check:arcade (outside probes, doorway, reachability + control), invariant,
   render-budget/cull-audit rows for the 'arcade' space, no mid-play programs.

## Solving
- Solves run in a **snapshot worktree** `.claude/worktrees/arcade-solve` (detached at the
  commit being solved) so edits here don't change the source mid-solve (that happened once:
  restarts died in 1 s on half-written files). Copy `parks/<n>.json` + `parks/manifest.json`
  back, then validate here.
- Seed 5 restart 0 at ae2efb51: rejected — "sky cruiser: every closed loop … missed the
  castle" after decision-zero x16 (193 s). Running `LGP_SEEDS=5 LGP_RESTART_LANES=3`.

## State
- Library (#716) is the template throughout.

## Preview URLs
- (per milestone)
