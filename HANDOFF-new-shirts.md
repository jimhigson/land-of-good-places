# New shirts and skirts

Branch `feat/new-shirts`. Shirts: `src/art/models/shirtPictures.ts` (the drawings, as paths) and
`shirts.ts` (one shared sheet, printed by the torso's own shader from where a point is on her body).
Skirt: `src/art/models/skirt.ts`, follows her legs by itself. State: `shirtKind`, `bottomKind`, `skirtColour`.

- No RiPika shirt: that likeness is too near a well-known character that is not ours. A storm cloud is
  drawn (`stormCloud()`) but not offered; it waits on Jim. Badges on the football shirts are our own too.
- Link: `/wardrobe?shirt=<keebKerb|castle|ferris|arsenal|lionesses>&skirt=1`; both work on any link.
- In a football shirt the wardrobe turns her round every four seconds, back first, bag off.

Done: state, save, kid model, creator, wardrobe, link, bus, dodgems, face painting.
To do: look at it in a browser; crowd (`kidCrowd.ts`, chooser in `kidLooks.ts`); tests and a check; measurements.
