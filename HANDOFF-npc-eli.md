# Eli, a fixed child in the park

Branch `feat/npc-eli`, on `feat/new-shirts` (#1270); PR base `main`. Eli is one more entry in `PINNED_KIDS`
(`src/entities/npc/NpcSystem.ts`), so the rule of the others holds: not in the park when the player has that name.
Link: `/spawn?pos=-2,9&facing=270&timeOfDay=12:00&meet=eli` (`Game.meetChild`, `NpcSystem.bringToMeet`). Test: `test/entities/eli.test.ts`,
seen red with the entry taken away. When #1270 is on main, merge main in.
