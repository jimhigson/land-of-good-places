# Knights' shadows, and doors the track goes through

On top of feat/skyride-all (#1334): this branch is the whole Skyride release.

- `castleShow/KnightShadows.ts`: one 512x256 picture of the lit knight (two, in a cross-fade) as his lamp sees him, two draws, drawn from the park's `onBeforeRender` only while the hall is drawn and a knight is lit. `core/hallLightShader.ts` asks it of that lamp's light only.
- Lamps hang 1.25 m to the track side of each knight, so the shadow falls out beside him where riders see it.
- `castleShow/trackSlot.ts`: each door leaf's slot, worked out from the drawn rails and ties over the whole swing. `CastleDoors.ts` `carrier()`: the beam across the hole that carries the rails; no collider, as the track has none and she walks out there.
- The old check missed the overlap because it asked the physics world, where the track does not exist. `check:castle-show` 6b now tests drawn triangles. MUTATE=slab, shadow, stiff go red.
