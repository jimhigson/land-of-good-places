# Snowballs (branch feat/snowballs)
- Rule owners: `src/world/lyingSnow.ts` `snowAbout()` (0.3), `src/world/bareLawn.ts` `onSnowyGrass()`.
- `src/entities/SnowArm.ts`: scoop, hold, throw; on `Player` and `NpcCharacter`.
- `src/world/snowballs/Snowballs.ts`: balls, flight, splats, the fight's clock. In the weather chunk.
- `src/world/SnowPrompt.ts`: the two actions. `npc/activities/snowballFight.ts`: the children.
- Link: `/snowballs` (snow and children come with it).
- Secret `secret.snowball`: two seconds after her first hit on a child, in `Snowballs.ts`.
