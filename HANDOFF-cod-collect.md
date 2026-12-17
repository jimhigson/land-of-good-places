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
- CI on 39246c1 was red in shards 9, 12, 15, 16 and 17. All five were this branch, all fixed:
  - dom-churn: the rays and hint animations ran on the hidden layer. They are now gated
    on data-phase.
  - camera-framing desktop/iphone and map-indoors: her first sprint finds `secret.dust`,
    so a reveal froze every walk after it ("walked 0.0 m"). Both checks now find
    the dust secret quietly at boot. `?pets=` and `?pet=` deep links now grant quietly.
  - book-reader: the reveal covered the bookmark it clicks. The patch is applied:
    `sendRevealsHome` helper, assertions that the bookmark is shown off, quiet 85-entry stocking.
- Local hang: check:pet-slide ran 7.5 h under load 100+. CI passed shard 2 in 14 min, so
  this was load, not the branch. Run full gates under the shared lock:
  `lockf /private/tmp/claude-501/s/721454580087/scratchpad/check.lock pnpm run check`
  (use the same lock for test:procgen).
- [ ] CI green on head; local check + procgen under the lock; preview screenshots.
