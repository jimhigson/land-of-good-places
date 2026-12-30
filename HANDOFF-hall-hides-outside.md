# In the castle's hall, only what can be seen of the park is drawn (perf/hall-hides-outside)

- `src/core/shutIn.ts` is the one owner of "what can the camera see from in here". `CastleShow.shutInFor(camera)` tells it once a picture (from `Game.noteView`): nothing of the park while no open doorway is in the picture, else the cone from the eye through that doorway. Two open doorways in one picture, glass walls, or a camera outside the hall: as before.
- Asked by the item culler (`itemCull.ts`), the crowd's culling (`InstancedCrowd.cullTo`) and the crowd's slow-when-unseen rule (`simLod.ts`). Sky, mist and the living flowers rest while nothing outside can be seen.
- The sun's shadows are drawn only while daylight from an open door is in the picture (`daylit`).
- No light leaves the scene, so no shader is remade.
- On the Skyride the two doors are never both shut while she is in there: one is still closing as the other opens. The door behind her does not count.
- Things that fill the screen (the ink lines) hang in the scene: `GOES_INSIDE` keeps them. Leaving that out loses every line in the hall; `check:cull-audit`'s `hall` clause sees it (`ONLY=hall`).
