# Castle displays for the Skyride

- Look: `/skyride-castle` boards the Skyride and sets off 24 m short of the castle.
- Code: `src/world/building/castleShow/` (floor and placing, sight rule, kit), kit `art/sculta/castle_show.sculta`, `pnpm run sculpt:castle-show`.
- Pass on seed 5: 98.5 to 128 m along, 2.7 m/s (`HALL_SPEED` in `Coaster.ts`, eased over `HALL_EASE` either side; a lap is 77 s), castle-local y 5.6, west to east.
- Drawn when `RoomSight.by(camera)` says so (asked in `Game.draw`), and always while she is within 3 m of the room, upstairs. Hidden while the castle is glass and she is not in there.
- Few triangles: `scripts/lib/dropHidden.mts` drops what nobody can see; normals are rounded under 64 degrees so few sides still look round. The floor is one mesh: cut in lengths, ink lines show at the cuts.
- Solid, always: every display from its own geometry (`CastleShow`), and the cars while in the castle (`SolidCars`). `pnpm run check:castle-show` holds clearance, drawing, ways out and cars.
- Sculta trap: two lone boxes or posts share one mesh in the .glb and are drawn in each other's place. Give each a second piece.
- **parks/5.json: do not merge by hand.** Its answers are worked out from the code and the layout, so whichever branch goes in later runs `pnpm run save:park-answers` again after merging and commits that. `validate:parks` first; nothing may solve the park afresh.
