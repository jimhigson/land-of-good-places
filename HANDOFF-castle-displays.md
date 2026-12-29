# Castle displays for the Skyride

- Look: `/skyride-castle` boards the Skyride and sets off 24 m short of the castle.
- Code: `src/world/building/castleShow/` (floor and placing, sight rule, kit), kit `art/sculta/castle_show.sculta`, `pnpm run sculpt:castle-show`.
- Pass on seed 5: 98.5 to 128 m along, 8.6 m/s, castle-local y 5.6, west to east.
- Drawn only when `RoomSight.by(camera)` says so, asked in `Game.draw`; hidden while the castle is glass.
- Sculta trap: two lone boxes or posts share one mesh in the .glb and are drawn in each other's place. Give each a second piece.
- Steps: 1 floor and suits (done), 2 waving knights, 3 the rest, then solids, checks, frame times.
- Solids add floors to the walking map, so `parks/5.json`'s saved answers change (`save:park-answers`): ask the caller first.
