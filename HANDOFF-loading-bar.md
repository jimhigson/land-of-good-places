# The loading bar goes on until the park is on screen (fix/loading-bar-to-the-end)

Jim, 31 Dec: after the loading bar a pale blue screen shows for a long time; what
runs then belongs in the loading bar.

- Cause: `boot()` hid the splash as the script ran, and links and games carried on
  with had nothing else to show until the park was built and its shaders made.
- `src/boot/loadingBar.ts`: the bar, its steps and their measured shares.
- `World` is built by a generator (`World.build`), `buildPark` in `Game.ts` runs it:
  `main.ts` gives it 40 ms at a time behind the bar, a share of a frame behind the bus.
- `ahead` in `main.ts`: the last-played game's park, begun behind the slot picker.
- `check:served-loading-bar` films a link, a new game and that game carried on with.
