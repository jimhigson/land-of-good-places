# Icon outlines (#1095)

- Done: `src/ui/inkOutline.ts` outlines every picture (`thingIcon`, map places, map faces);
  `src/ui/inkHull.ts` is the same line in 3D for the Cute-o-dex shelf and reveal.
  Models' own hulls are left out of pictures (`modelIcon.ts`) and hidden on found shelf things.
- One owner of colour and thickness: `INK`, `ICON_LINE_EM` in `src/core/icons.ts`.
- Pictures scale with their text, so their line does. The map's line is fixed (`mapIconLinePx`).
- Proof: `pnpm run check:served-icon-outlines` (shard 9).
- After merging main, restart a running dev server before `check:map-indoors`: a stale one gives it NaN taps.
