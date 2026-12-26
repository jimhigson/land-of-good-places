---
name: modelling
description: Use BEFORE making or changing anything that is drawn in the game - a Sculta model, a .glb, or a mesh made in code (sphere, blob, capsule, tube, lathe, extrusion, instanced scatter, track, terrain). Triangle budgets, segment counts by size on screen, levels of detail, culling, shadows, textures and memory, and what to measure before calling a model done.
---

# Modelling for this game: only the triangles you can see

Jim, 26 December 2026: *"we currently have more polys than pixels on the screen
in many cases!"* One frame of the Rail Race drew 1.64 million triangles on a
phone screen of 1.4 million pixels. No single model was the cause. Small things
were made with the detail of big ones, then copied hundreds of times, and drawn
in full however far off they were:

| Thing | Triangles each | Copies |
|---|---|---|
| Ball in the ball pit | 192 | 1,100 |
| Fairy-light bulb | 80 | 1,179 |
| Bush | 180 | 1,495 |
| Lamp post | 528 | 149 |
| Head of a child far away | 1,752 | the crowd |

## 1. Work out the size on screen first

Before choosing a segment count, find **how many pixels the part covers at the
closest view a child can really get** (walking, a ride, photo mode, the
character creator, the Cute-o-dex), on an 804 x 1748 screen.

A circle of `N` sides is wrong by `r * (1 - cos(PI / N))` pixels at its worst,
where `r` is its radius on screen. Keep that under about one pixel:

| Radius on screen | Sides round |
|---|---|
| 100 px | 23 |
| 50 px | 16 |
| 20 px | 10 |
| 10 px | 7 |
| 5 px | 5 |
| 2 px or less | 3, or do not draw it |

A sphere needs about half as many rings, top to bottom, as it has sides round.
It costs `2 * sides * (rings - 1)` triangles: 24 x 18 is 816, 10 x 6 is 100 and
6 x 4 is 36.

**Never take the default.** `blob()` gives every ball 24 x 18 whatever its size,
and three.js's own defaults are higher still. Pass the count, every time.

## 2. Multiply by the copies

- The number that matters is `triangles x copies on screen`, and again for each
  pass: the picture, the shadow, and the drawn outline.
- Something copied hundreds of times gets the fewest triangles that still read
  as the thing. Look at one and ask what each ring is for.
- Prefer **one cheaper shape used everywhere** to two levels of detail. It costs
  no memory and cannot pop.

## 3. Far away is a different shape, or nothing

- If a cheap shape will not do close up, it needs a cheaper one for when it is
  small. Choose by **size on screen, not metres**: the walking camera is about
  90 m off with a narrow lens, and ride cameras are near with a wide one.
- Leave some slack between the two sizes at which it changes, so it does not
  flicker, and compare pictures at the change. It must not pop.
- Small scatter (flowers, pebbles, sparks) is not drawn at all once it is too
  small to notice. Fade or shrink it out.
- Long things (rails, tubes, tracks, fences) need fine steps only near the
  camera. Joins must not show a crack, or a line in the outline.
- Everything static is filed with `src/world/itemCull.ts`, which skips what is
  off screen or below the horizon. Do not opt out of it, and do not write a
  second one.

## 4. Do not draw what cannot be seen

- No faces inside other shapes: the end of a tube buried in a wall, the back of
  a plaque, the underside of something standing on the ground.
- No parts swallowed by their neighbours. Twinkle Star's face sat inside the
  star, and Biscuit's collar inside his head, for months. Place a part by asking
  the shape where its surface is (`frontOf` in `src/art/style/shapes.ts`), not
  with a number copied from how it was made.
- Flat faces need no subdivision. Divide only where the shape bends.

## 5. Shadows, colour and memory

- Cast the shadow from the simplest shape that gives the same shadow. Tiny
  things cast none.
- No UVs on a part with no texture, and no vertex colours on a part of one
  colour. Use 16-bit indices below 65,536 points. Copies share one geometry.
- One flat colour is a material, not a texture. A texture needs about one texel
  for each pixel it covers at its closest, and no more.
- Everything uses cartoon shading, through `toonMaterial`. Jim: *"everything
  should use cartoon shading with no exceptions"*. The sky is the one approved
  exception; ask him before adding another.
- A model is a real binary `.glb` file, imported through Vite. Never paste it
  into a script as text.
- Models are made in code or with Sculta (`art/sculta/`), never Blender.

## 6. Corners show now

The drawn outline (ART_DIRECTION.md, Outlines) follows the real silhouette and
sharp inside edges, so check every simplified shape **with the outline on**. A
low count is fine if the shape is meant to look faceted, and bad if a circle
looks like a mistake. Colliders follow the drawn mesh, so check those too.

## Before you call it done

Put these in the pull request:

1. Triangles each, copies, and the total on screen in the busiest view.
2. A picture at the closest view, and one at play distance.
3. What happens to it far away: a cheaper shape, or not drawn.
4. Frame time before and after, if it is copied more than about fifty times.
