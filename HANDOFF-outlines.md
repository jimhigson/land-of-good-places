# Outlines: one ink line over the whole picture

Jim chose "F with smoothing". It is `src/core/inkPass.ts`; how it looks is one setting, `src/core/inkLook.ts`.
Until he settles the colour and weight it is off by default: `?lines=off|black|tinted&lineWeight=thin|medium|bold`.

## How it works
`renderInked(renderer, scene, camera, backdrop?)` stands in for `renderer.render`. One `InkPass` per renderer:
1. first in the opaque queue, a hidden picture of the opaque things: facing + part in RGBA8, and depth (8 bytes a pixel);
2. the backdrop (clear, sky), then the solids, as ever;
3. first in the transparent queue, a full-screen quad draws the lines; then glass, water and labels.

Lines fade with the fog and, on a ride camera, with distance; the hidden picture stops where the last of them is gone.
While the lines are on, `outlineGeometry` returns a husk that is never drawn, so the old shells cost nothing.

## For weather and other full-screen effects
Order: scene, lines, **weather**, glass and labels. No second scene draw is needed:
- `const pass = inkPassOf(renderer)`: null while the lines are off, so an effect must cope with that until they are always on.
- `pass.depth`: the `DepthTexture`, same size as the drawing buffer. Null before the first frame; replaced on a resize, so read it each frame. 1 is sky.
- Metres along the view: `near * far / (far - d * (far - near))`, with the camera's own `near`/`far`.
- Hang a full-screen quad (transparent, `depthTest: false`) in a `Group` with `renderOrder = WEATHER_ORDER`. Under the item culler the group needs `userData[CULLS_ITSELF] = '<reason>'`, a string.
- Set `pass.keepFar = true` while the effect is on. Otherwise things past the last line are missing from the depth on rides.
- Glass, water and labels are never in the depth. The ferris car's second view overwrites the picture after the main one.

## Left to do
Face lines (distance field, prototype on `throwaway/f-cost`: `faceInk.ts`, `faceLab.ts`); Cute-o-dex, icons and TV scenes;
warm the hidden programs at boot; delete the shells and this switch once Jim has chosen; ART_DIRECTION.md; a check.

`throwaway/f-cost` and `feat/better-outlines-convert-wip` are never to be merged.
