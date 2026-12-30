# Cars move up at the station (branch feat/station-move-up)

A car standing in a station goes when one with somebody in it waits behind: `src/world/moveUp.ts`, asked by
`coaster/Coaster.ts` (`mayLeave`) and `train/Train.ts` (`movesUp`). The rollercoaster and flume already clear
the platform by time (`ThrillRide.due`). Also fixed: children getting off the Skyride jammed its exit platform in a
ring of three or more, each waiting for the next (`cruiserRiders.ts` `waitsOn`); that held every car, hers too.

Check: `pnpm run check:station-move-up` (shard 19).
