# Handoff: a tap on the map walks her there

Branch `fix/map-walk-anywhere`. Do not merge without the Overseer.

- Cause: `ParkMap.floorAt` asked physics for the floor from her own height, along the planet's up, so for lower ground it landed metres too high and the tap was refused (55% of the park from the middle).
- Now: `ParkMap.pickAt` asks for the ride or door under the finger, then `TapNavigator.navigateNear` → `NavGrid.nearestReachable` (the nearest place her reach flood got to; the ground rather than a slide or track over it, but a path's bridge counts as ground). Only outside `PARK_BOUNDARY` is refused.
- Second fault: the navigator's hop was a virtual `jump` press, which the open map took as "pick here". It is `InputSystem.hopForNavigation` / `navigationHop` now.
- Third fault: a route across the park takes a slow device seconds to find, and the stall clock ran meanwhile, so she gave up on the way. It waits for the route now (`TapNavigator`, `!this.request.pending`).
- Check: `check:map-walk-anywhere` (shard 12), red with `MUTATE=refuse` and `MUTATE=no-walk`, and without the third fix (8 of 12 walks).
- No park file is changed; no part of the park is cut off.
