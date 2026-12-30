# Selfies on rides and with fireworks (feat/ride-selfies)

- `src/selfie/rideSeat.ts`: what a seat tells the selfie, and the lens for each ride (`RIDE_LENSES`). `Game.selfieRide()` says which ride she is on; null is no selfie there.
- Nothing pauses, on a ride or on foot: `Selfie.followSeat` and `followFeet` measure her face, up and lens afresh every frame. Children who come in the way are not drawn (`NpcSystem.makeRoom`).
- The pose is held until the shutter (`Shutter.ts`): the button, Space, A, P and LB by `Selfie.control`, E, Enter and Y by `InteractRouter`. Escape, B and the ✕ leave. The photo is of the frame it was pressed on.
- `Sky.setPicture` lays the sky out in the picture between the bands, so the screen has the photo's own sky.
- `[data-selfie]` on the page's root hides everything else over the picture.
- `Game.view` is what is drawn: the selfie's own view, else the ride's (`cameraOverride`, never written by the selfie).
- Fireworks: `FireworksShow.makeRoomFor` takes the children in the way out of the picture. The secret needs sparks to change pixels of the photo (`Selfie.take`).
- Not on: the Rail Race before the line, ride and castle lifts, Water Fight, Spooky House, Keeb-Kerb's house, stories and game, the cat bus.
- Links: `?selfie=1` on any ride's link holds the phone up by itself, and waits; on foot, `/selfie`, `/rollercoaster?selfie=1`, `/fireworks?selfie=1`.
- On the hilly park the wheel's spot in check:selfie is on its launch pad, under the cars: she may be hidden for the first quarter there. Others on a ride who are in the way are not drawn (`NpcSystem.makeRoom`).

# The flash (feat/selfie-flash)

- `src/selfie/phoneLight.ts` owns when there is one (`photoLight`: outside by night, by `DayNight.isNight`; or her face darker than `DARK` of her own colour, measured in a small picture without the phone's light) and how bright. No flash: the photo is only brightened a little, as before.
- `src/core/phoneLightShader.ts` is the light itself, in every lit material after the castle hall's dark. The same light at a lower level is the screen's glow while she holds the pose: it only fills up what is darker than itself, so by day it is nothing.
- `.selfie-flash` is the lamp's burst and bloom over the picture, once; the photo is shown when it has gone.
- `check:selfie`'s part `flash`, shard 29.
