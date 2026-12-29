# Smooth player for close-ups

Branch `feat/smooth-player`, standing on `feat/new-shirts` (#1270).

- `src/core/rounder.ts`: a shape with rounder curves, worked out from its own corners and normals. No second model.
- `src/art/closeUp.ts`: `CloseUp`, what a close-up scene makes, updates every frame, and ends. Made shapes are shared between open scenes and freed when the last ends.
- Used by `PreviewStage` (creator, wardrobe, face paint). To do: Keeb-Kerb's dinner and stories (#1263), the library's pictures, selfie; then finish and ride shots where facets show.
- Aim: 30,000 triangles or fewer for all of her; swap in one frame; no hitch.
- The torso's top and rim are being remade on #1270: merge it when it comes. Nothing here names a part of her.
