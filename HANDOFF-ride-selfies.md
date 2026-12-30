# Selfies on rides and with fireworks (feat/ride-selfies)

- `src/selfie/rideSeat.ts`: what a seat tells the selfie, and the lens for each ride (`RIDE_LENSES`). `Game.selfieRide()` says which ride she is on; null is no selfie there.
- On a ride nothing pauses: `Selfie.followSeat` measures her face, up and lens afresh every frame. On foot the park still waits.
- `Game.view` is what is drawn: the selfie's own view, else the ride's (`cameraOverride`, never written by the selfie).
- Fireworks: `world/fireworks/selfieMoment.ts` picks when the flash goes; `FireworksShow.makeRoomFor` takes the children in the way out of the picture. The secret needs sparks to change pixels of the photo (`Selfie.take`).
- Not on: the Rail Race before the line, ride and castle lifts, Water Fight, Spooky House, Keeb-Kerb's house, stories and game, the cat bus.
- Links: `?selfie=1` on any ride's link takes one by itself, `/rollercoaster?selfie=1`, `/fireworks?selfie=1`.
- On the hilly park the wheel's spot in check:selfie is on its launch pad, under the cars: she may be hidden for the first quarter there. Others on a ride who are in the way are not drawn (`NpcSystem.makeRoom`).
