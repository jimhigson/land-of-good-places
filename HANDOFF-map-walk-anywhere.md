# Handoff: a tap on the map walks her there

Branch `fix/map-walk-anywhere`. Do not merge without the Overseer.

- Cause: `ParkMap.floorAt` asked physics for the floor from her own height, along the planet's up, so for lower ground it landed metres too high and the tap was refused (55% of the park from the middle).
- Now: `ParkMap.pickAt` asks for the ride or door under the finger, then `TapNavigator.navigateNear` → `NavGrid.nearestReachable` (the nearest place her reach flood got to; the ground rather than a slide or track over it, but a path's bridge counts as ground). Only outside `PARK_BOUNDARY` is refused.
- Second fault: the navigator's hop was a virtual `jump` press, which the open map took as "pick here". It is `InputSystem.hopForNavigation` / `navigationHop` now.
- Check: `check:map-walk-anywhere` (shard 12), red with `MUTATE=refuse` and `MUTATE=no-walk`.
- No park file is changed; no part of the park is cut off.
