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

- [ ] store hook + queue
- [ ] reveal view + flight
- [ ] Game.tick gate + input
- [ ] `/cute-o-dex?collect=<id>` deep link
- [ ] check + test:procgen, screenshots
