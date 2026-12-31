# Handoff: children with jet packs, and children going about together

Branch `feat/npc-jetpacks`. Jim's ask (30 Dec 2026): about 5% of the park's
children fly by jet pack instead of walking; children sometimes walk side by
side; the flyers sometimes fly together.

- `src/entities/npc/together/outings.ts` — who sets off with whom, and when.
- `outing.ts` — one outing of one to three children, on foot or by air: a point
  moves, each keeps her place beside it, in file where there is no room.
- `flightPath.ts` plans a flight over `airMap.ts` (what stands how high; put
  together by `parkAir.ts`); `openSky.ts` finds where to go up and come down.
- `activities/outTogether.ts` is one child's part in it. `crowdBody.fly` moves her.
- `kidCrowd.ts` draws the pack in the crowd's instancing; everybody's fire is one
  draw, `art/effects/packFires.ts` (the big wheel cars' own sparks).
- `/jetpacks` puts two flyers in front of her (up, round, down again there);
  `/together` two walkers. `NpcSystem.showTogether`.

Only seed 5 is checked in; never solve parks for this.
