# Rainbow highlight as a drawn line

- `src/core/rainbowBand.ts` owns it; `lightUp(owner, targets, swell)` lights things, an empty list puts them out. `InkPass.picture()` draws the lit thing as one flat shape, before the screen is started, with the hidden picture's own shaders (`lit`), so no shader is made mid-walk.
- The band is drawn over water and under labels, starts outside the thing's black line, skips holes closed all round (three small grid passes) and is hidden by what stands in front.
- Width `BAND_POINTS`, by the size on screen `ACROSS`; colours `RAINBOWS` and `RAINBOW_POINTS`.
- A lit instance is placed in `lightUp`: during a frame the item culler packs its mesh.
- The Cute-o-dex still uses the older shell (`buildHighlightShell`), on purpose.
- Known: on main a small separate thing (under 16 px in wide views) is left out of the line picture, so lines behind run through it.
