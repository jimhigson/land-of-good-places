# Smaller start

Branch `perf/smaller-start`. PR 1 of a row: the parts nobody sees at once are fetched after the park is up.

- `src/startParts.ts`: what the start waits for. `src/world/laterParts.ts`: what comes after, in order, two at a time, low priority, retried.
- With #1342 there is no waiting for the worker: every file comes through it, and it stores the rest whenever the page wants nothing. It cannot see that a late part was asked for quietly, so those go out as urgent as any; they start after the start and two at a time.
- `src/core/arrivals.ts`: the one way a late thing comes into the picture (`arrive(root)`): readied out of sight, then dissolved in with its line, its shadow from half way.
- `check:boot-chunk` is red if a late part is back in the start; its 5,120 KB limit is on the boot code and its models only. The real download is measured by `start-size.yml` (#1337).
- `check:served-late-parts` (shard 27): order, retry, fade, no shader made on a drawn frame. `LATE_PARTS_BREAK=early|pop` breaks it.
- A late model is handed over, never fetched from a cache: `modelPart` gives a `ModelFile<name>` and whatever is drawn with it takes that as an argument (`shops/drawnWith.ts` for what is on sale, `allOf(...)` for a room). Do every new late part so. `scripts/` is not type checked: grep there, and `scripts/lib/lateModels.mts` has them for Node.
- `check:served-late-held` (shard 27): every late model held back while each user is opened.

Second PR, `perf/bridges-later`: `bridgeShell.glb` is split at build time into `bridgeFar.glb` (the start) and `bridgeNear.glb` (late). The far level is the solid. The stones are bent to the park in slices (`src/core/slices.ts`, 1.5 ms a frame) and the far level is dissolved off them.

Next, a PR each or a few together: hotel, log flume, Reptile House, Sky Cruiser station, Rail Race station, planetarium. The castle displays wait for `feat/skyride-all`. farShapes run-length packing on its own.

The bridges' stones have their shaders made in the park's warm-up (`stonesToCome()` in `bridges.ts`): without that, four programs were made as the stones landed. The stones' file is a token too (`BridgeStones`); its bytes are read once and the near shapes kept.

Third PR, `perf/buildings-later`: `hotelShared.glb` (bowls, pet beds, disco ball) is split off `hotelOutside.glb`; only rooms draw it. Its token is `HotelKit`, handed to the hotel, the castle's rooms and the book reader.
