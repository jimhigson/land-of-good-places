# Handoff: her smooth edges in close-ups (#1277, stands on #1270)

- **The shape:** `src/core/rounder.ts` rounds any mesh from its own corners and normals. No second model. Five-sided points stay as built.
- **Who asks:** `src/art/closeUp.ts`. A scene makes a `CloseUp`, calls `update(root)` every frame and `end()`. `ready(root)` waits behind a curtain; `prepare(root)` makes the shapes ahead of a cut and leaves her as built. Nothing measures distance; the crowd never has it.
- **Tolerance:** 2.5 mm, about a pixel and a half in the wardrobe at 390 wide. 1.3 mm looked no better and cost half as many triangles again; 3 mm was slightly wobbly.
- **Kept or freed:** shapes stay while any close-up is open and go when the last one ends.
- **Scenes:** wardrobe, character creator and face paint (`PreviewStage`), Keeb-Kerb's dinner, selfie, the rollercoaster's and log flume's shots facing her, the hotel's breakfast push-in.
- **Left out:** Rail Race finish, balloon, slide (she is too small or too quick to show corners), library book pictures (small pictures).
- **Measured in the wardrobe** (Chromium, 390x844 at 3, this Mac): 173 draws both ways, 32,123 to 55,707 triangles a frame with every pass, frame 4.5 to 5.1 ms plain and 4.4 to 4.7 ms smooth. Made over 12 frames, 2.4 ms at worst. Download: 3 KB more, zipped.
- **To do when #1263 (his stories) meets this:** in `keebStories/KeebStories.ts`, build `her` first, `const closeUp = new CloseUp(); await closeUp.ready(her.root)` before returning, `closeUp.update(her.root)` in `update`, `closeUp.end()` in `dispose`. `KeebDinner.ts` is the pattern.
- **Not measured:** a real phone.
