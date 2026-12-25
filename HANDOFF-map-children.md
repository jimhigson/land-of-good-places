# Children on the park map (#1068)

- Who, where and what size: `src/ui/parkMapChildren.ts`. Layers (ground, faces, rides and their names, children's names, her marker): `ParkMap.compose`.
- A face is a picture of the child's own head: `headPortrait` in `src/entities/npc/npcAvatar.ts`, `KidCrowd.portraitOf` for the instanced crowd. Made behind the boot covers (`queuePictureWarm`).
- Proof: `check:park-map`, assertion 9 (`--mutate=child-*`).
- The map zooms by wheel and pinch only; keys and pad wait for #1067.
