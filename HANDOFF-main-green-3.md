# Handoff: main green 3

- castleDoor test: it loads its own models, and since #1204 the ferris wheel needs the ticket booth's. Loaded there. The game loads it in `loadGame()` before the park is built, so no player meets it.
- collider-fit: #1195 made each bookcase's lamp solid as a box, 0.30 m of solid air over the case. Lamps are now their own triangles (`SHELF_LAMP_SOLID`).
- held-balloons: (a) a balloon let through a wall had no walls until the hand saw it, so beside a tower it stayed inside for good; it is now eased out once over her. (b) a string coming off her was drawn short for a frame. Both in `test/entities/balloonBunch.test.ts`.
