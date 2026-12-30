# Smaller start

Branch `perf/smaller-start`. PR 1 of a row: the parts nobody sees at once are fetched after the park is up.

- `src/startParts.ts`: what the start waits for. `src/world/laterParts.ts`: what comes after, in order, two at a time, low priority, retried.
- `src/startIsHere.ts`: a first visit's service worker registers only once both are done (it fetches every file there is).
- `src/core/arrivals.ts`: the one way a late thing comes into the picture (`arrive(root)`): readied out of sight, then dissolved in with its line and shadow.
- `check:boot-chunk` prints everything she waits for and everything after; the 5,120 KB limit is still on the old figure (boot code and its models). A new limit is Jim's to say.
- `check:served-late-parts` (shard 27): order, retry, fade, no shader made on a drawn frame. `LATE_PARTS_BREAK=early|pop` breaks it.

Next, a PR each or a few together: bridges' close-up stones, then hotel, log flume, Reptile House, Sky Cruiser station, Rail Race station, planetarium. The castle displays wait for `feat/skyride-all`. farShapes run-length packing on its own.
