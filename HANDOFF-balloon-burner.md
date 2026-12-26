# Balloon: burner, light, four views, real-physics flight

Branch `feat/balloon-burner`, off `feat/fairy-glow` (PR 1121). Try it at `/balloon`.

- Burner model `src/art/models/balloonBurner.ts`; flame, light and roar `src/world/balloon/BurnerFire.ts` (light through `BulbLight.flame`, no three.js light).
- Route (waypoints and heights) `balloon/route.ts`; flight (two Rapier bodies in a small world of its own, fixed 1/60 step, pilot, homing wind) `balloon/BalloonFlight.ts`. Rapier only learns a body's centre of mass on its first step: hence the empty step in the constructor.
- Gusts `src/world/wind.ts`: `windAt(x, z, seconds)`, for flags and trees later.
- Views `balloon/views.ts`: eyes, close, wide (far, then near), above (at the two straightest stretches). "Change view" is `second: true` (F / pad X) so its key never becomes the parachute's.
- Checks: `check:balloon-flight` (a hundred flights; `--csv file` for a graph), `check:balloon-views` (every frame of two flights, the press, the parachute from each view). Both print their controls.
- The pilot: blasts of 1.5 to 3 s, about 8 to 16 s apart in the cruise; the balloon drifts 2 to 5 m over its height and may sag `SAG` (3 m) under its way, which the route allows for.
