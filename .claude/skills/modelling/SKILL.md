---
name: modelling
description: Use BEFORE making or changing anything that is drawn in the game - a Sculta model, a .glb, or a mesh made in code (sphere, blob, capsule, tube, lathe, extrusion, instanced scatter, track, terrain). Triangle budgets, segment counts by size on screen, levels of detail, culling, shadows, textures and memory, and what to measure before calling a model done.
---

# Modelling for this game: only the triangles you can see

Jim, 26 December 2026: *"we currently have more polys than pixels on the screen
in many cases!"* One frame of the Rail Race drew
1.68 million triangles at worst, on a phone screen of 1.4 million pixels. No
single model was the cause. Small things were made with the detail of big ones,
then copied hundreds of times, and drawn in full however far off they were:

| Thing | Copies | Triangles each, before | Now |
|---|---|---|---|
| Ball in the ball pit | 1,100 | 192 | 224 close, 80 from there on |
| Fairy-light bulb | 1,179 | 80 | 20 |
| Bush | 1,495 | 180 | 80 |
| Lamp post | 149 | 528 | 316, and fewer far off |
| Her head | 1 | 2,128 | 960 filling the screen, 224 at every other size |
| Library book | thousands | 28 | 8 |

With the rest of that work, a Rail Race lap went from 1,150,114 triangles a
frame to 516,438.

## 1. How round is round

Work out **how many pixels the part covers at the closest view a child can
really get** (walking, a ride, a selfie, the character creator), on an 804 x
1748 screen: about 150 pixels a metre walking, 450 in the creator. Then use
Jim's limits. He chose them on 26 December 2026 from pictures of every size.

| Shape | Triangles |
|---|---|
| A **ball**: round by definition | **80 at least** (10 sides x 5 rings), **224 at most** (16 x 8) |
| Only roughly round: bulb, knob, berry, pebble, bush | down to **20** (5 x 3) if it still reads as itself |
| A tube or post that should look round | 10 to 16 sides |
| A ride's support | may be square |
| Too small to notice | not drawn |

*"Yes 224 is a good maximum."* *"I mean 80 is the minimum for a ball."* *"A ball
by definition is round, but a bulb not so."*

**The one exception is a child's head filling most of the screen.** *"Child's
head needs more polys when up close. Ie when full screen or almost full
screen."* It is 960 triangles there (`HEAD_CLOSE`), her hair's edge and bunches
are finer with it, and all go back to the plain shapes once her head is under
180 pixels across. Use `closeUp(fine, plain)` for anything on her head.

A sphere costs `2 * sides * (rings - 1)` triangles. `blob()` and `stub()` choose
their sides from their size, so do not pass a count. For a sphere of your own,
`sphere(radius, BALL_LEAST)`. **Never take three.js's own defaults.**

## 2. Multiply by the copies

- The number that matters is `triangles x copies on screen`, and again for each
  pass: the picture, the shadow, and the drawn outline.
- Something copied hundreds of times gets the fewest triangles that still read
  as the thing. Look at one and ask what each ring is for.
- Prefer **one cheaper shape used everywhere** to two levels of detail. It costs
  no memory and cannot pop.

## 3. Far away is a different shape, or nothing

- If a cheap shape will not do close up, give it a cheaper one for when it is
  small. There is **one mechanism, `src/core/detail.ts`**. The shape carries its
  own cheaper drawings, and the culler picks one by **size on screen, not
  metres**, with some slack so it does not flicker. You then draw it as any other
  mesh, instanced or not:

  | Call | For |
  |---|---|
  | `ballLevels(radius)` | a ball |
  | `withLevels(full, [{ shape, below }])` | anything; `below` is its radius in pixels, and `shape: null` is not drawn |
  | `farLevels(geometry)` | a model: works out its cheaper shapes from it |
  | `closeUp(fine, plain)` | part of a child's head |
  | `tubeLevels`, `plainTubeLevels`, `mergedTubes` | a rail or cable: changes along its own length, with no crack |

- Compare pictures at the size where it changes. It must not pop.
- Small scatter (flowers, pebbles, sparks) is not drawn at all once it is too
  small to notice. Fade or shrink it out.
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
- **`castShadow = false` is not enough.** three.js also draws whatever
  *receives* shadow into the shadow map. Mark a small thing, or one lying on the
  ground, `userData[NOT_IN_SHADOW_MAP] = true`. Leave the ground by the camera
  in: without it every shadow's edge goes hard.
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

## The check

`pnpm run check:triangle-budget` builds the park and fails on anything with more
triangles than its size on screen and its number of copies are worth. What was
over when it was written is in `scripts/triangle-budget-debts.mts`, each with a
reason. That list may only get shorter. If a model was built too fine,
`pnpm run simplify:glb <file> <metres>` takes out what does nothing for its
shape. It took the glasses from 19,812 triangles to 9,247.

## Before you call it done

Put these in the pull request:

1. Triangles each, copies, and the total on screen in the busiest view.
2. A picture at the closest view, and one at play distance.
3. What happens to it far away: a cheaper shape, or not drawn.
4. Frame time before and after, if it is copied more than about fifty times.
