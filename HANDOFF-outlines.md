# Outlines: one ink line over the whole picture

Jim chose "F with smoothing". It is `src/core/inkPass.ts`; how it looks is one setting, `src/core/inkLook.ts`.
He settled on medium black for everything solid (26 Dec 2026), then: "paths should have an outline too". There is no switch.

## How it works
`renderInked(renderer, scene, camera, backdrop?)` stands in for `renderer.render`. One `InkPass` per renderer:
1. first in the opaque queue, a hidden picture of the opaque things: facing + part in RGBA8, and depth (8 bytes a pixel);
2. the backdrop (clear, sky), then the solids, as ever;
3. first in the transparent queue, a full-screen quad draws the lines; then glass, water and labels.

Lines fade with the fog and, on a ride camera, with distance; the hidden picture stops where the last of them is gone.
Everything opaque has a line unless its material says why not (`withoutInk`); `check:ink` holds that list by name.
Paths are `laidOnGround`: a line round their outside only. `LAID` in `inkLook.ts` has roads and gravel at 0 (off).
Painted faces draw their own line (`art/style/faceLine.ts`). `outlineGeometry` and `addOutline` make nothing visible now;
the ~300 calls to them can go in a later change.

## For weather and other full-screen effects
Order: scene, lines, **weather**, glass and labels. No second scene draw is needed:
- `const pass = inkPassOf(renderer)`: never null.
- `pass.depth`: the `DepthTexture`, same size as the drawing buffer. Null before the first frame; replaced on a resize, so read it each frame. 1 is sky.
- Metres along the view: `near * far / (far - d * (far - near))`, with the camera's own `near`/`far`.
- Hang a full-screen quad (transparent, `depthTest: false`) in a `Group` with `renderOrder = WEATHER_ORDER`. Under the item culler the group needs `userData[CULLS_ITSELF] = '<reason>'`, a string.
- Set `pass.keepFar = true` while the effect is on. Otherwise things past the last line are missing from the depth on rides.
- Glass, water and labels are never in the depth. The ferris car's second view overwrites the picture after the main one.

## Settled by Jim, 26 Dec
The look is done. Rides have the same black line: `inkMetres` widens it with the lens, and past the reach of a line on foot
things under 16 px in radius (`INK_SMALLEST`) go without. Roads and gravel stay without a line.

## Memory: open, not on a phone
On this Mac the line's own target costs what it should (8 bytes a pixel). Drawing anything at all into it in the game adds one
fixed step of 80-95 MB of graphics memory, whatever is drawn and at any size; on a bare page it never appears. Cause unknown.

## Seated child
`check:library` judges only the head-on push. Sliding round her onto the cushion happens on main too: issue #1131.

## Merging with feat/all-toon (it goes first)
Keep `withoutInk` / `laidOnGround` round its materials in every conflict; losing the terrain's mark draws a grid on the lawn
(`check:ink` fails). Worked example: `git show bacb3735f:<file>`, local. `check:all-toon` wants `notToon('ink', ...)` on
the ShaderMaterials in `inkPass.ts` and the basic material in `addOutline`.

`throwaway/f-cost` and `feat/better-outlines-convert-wip` are never to be merged.
