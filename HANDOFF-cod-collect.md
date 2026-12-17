# HANDOFF — Cute-o-dex collect reveal (branch `feat/cod-collect-reveal`)

Jim, 16 Dec 2026: *"every time you collect something for the cute-o-dex it
should switch to the c-o-d screen with that item shown over the whole page, and
then moving/shrinking down into its compartment space when the user
clicks/presses button etc (or on gamepad)"*

## Decisions

- **One owner of "something was collected"**: `GameStore.collect` tells
  `onCollect` listeners. `CuteODex` queues ids. Character creation's starting kit
  and dev deep links are filed `quietly` (no reveal).
- **When it shows**: `Game.tick` opens the next reveal as soon as nothing else
  has the screen (book, map, mini-game, iris, ride, shop egg hatch / munch).
  A shop panel does not block it: the dex opens **over** the shop, and closing
  the dex puts her back in the shop. `Shopping` ignores keys while covered.
- **Drawing**: `DexReveal.ts` — its own full-page canvas + renderer (lazy, kept),
  drawing the model with the cubby's exact camera so the landing matches the
  cubby. The cubby is held empty while the thing is out.
- Every collect reveals, repeats included.

## State

- [x] store hook + queue
- [x] reveal view + flight
- [x] Game.tick gate + input
- [x] `/cute-o-dex?collect=<id>` deep link (comma-separated for a queue)
- [x] looked at headless (swiftshader): big / mid-flight / landed on desktop and
      phone; queue of two (key, then tap); a buy over the Toy Shop, Escape
      closes only the book. Scratch scripts were in the session scratchpad.
      Swiftshader on `/spawn` draws ~1 frame per 2-4 s at 1280x800: wait, or
      shrink the viewport. In-page time dilation (wrap RAF + performance.now)
      is how the mid-flight frame was caught.
- [x] test:procgen green (exit 0, 72 files, 2551 passed + 1 expected fail) at 39246c1e7
- [ ] check: first run red on check:flat-primitives (fixed, flat-ok on the page-pixel
      lerp). Second run hung 7.5 h in check:pet-slide under machine load 100+ and was
      killed on the coordinator's word (pet-slide builds no Game, so no reveal can
      reach it). **Run full checks under the shared lock**:
      `lockf /private/tmp/claude-501/s/721454580087/scratchpad/check.lock pnpm run check`
      (same lock for test:procgen).
- [ ] check:book-reader needs updating for the reveal: section 6 closes a finished
      book and clicks its bookmark (the reveal is on top); section 8 stocks 85 entries
      with gameStore.collect (would queue 85 reveals) and expects the 100% prize the
      moment the book closes (it now waits for the last bookmark's reveal). Patched
      copy drafted: `sendRevealsHome` helper, section 8 stocks via gameStore.quietly.
      Prove red on the old script first (check:served-book-reader), then green.
- Note: Enter on a focused shop Buy button never clicks it (InputSystem
  preventDefaults Enter as `interact`) — pre-existing, not touched.
