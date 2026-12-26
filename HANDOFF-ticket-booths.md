# Ticket booths beside their rides (Jim, 26 Dec 2026)

- State: measured and proposed; nothing built. Waiting for the Overseer's answer on the proposal.
- Cause: `parkManifest.ts` asks for `stall.dodgems` and `stall.waterFight` 17 to 22 m from the ride's middle (`near`),
  and `PLOT_RADII` gives both rides 19 m, though the rink reaches 9.5 m.
- `art/sculta/ticket_booth.sculta`: draft of the shared booth, 204 triangles (the market stall is 3,742).
- Jim, 17 Dec 2026: no booth at the Rail Race or Skyride, "just walking up the steps and onto the platform should provide
  a 'ride it' option". Boarding on the platform stays whatever is added at the foot.
- Base: main plus #1156 and #1178 (both edit parks/5.json). Full solves on GitHub only (`solve-parks.yml`).
