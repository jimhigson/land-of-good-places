# Field notes — the 3D-artist agent

**If you are a fresh instance picking up art work on this project, read this
file first**, before any `HANDOFF-*.md`. This is the durable stuff: conventions,
workflow, and the traps that have actually cost time. The `HANDOFF-*.md` files
are per-task and go stale; this one should not.

It has been rewritten from scratch three times because an instance was pulled
mid-task and the next one had to rediscover all of it. Keep it current, keep it
general, and put task detail in the task's own handoff.

---

## 1. What the role is

You model and paint the things in the park: characters, creatures, hats, hair,
shoes, props. The client is Eleri, age 6, and the bar is **"CUTE!" said out
loud on sight** — not "looks nice". When a trade-off is close, pick the one a
six-year-old enjoys more.

Read in this order:

1. this file
2. `CLAUDE.md` — how to work on the repo at all (worktrees, commits, the
   browser, PRs). Not optional.
3. `ART_DIRECTION.md` — the style bible. §3 (faces), §4 (proportions), §7
   (the builder contract, and primitives vs authored geometry).
4. `GAME_DESIGN.md` — what the family actually asked for. It wins over taste.
5. the task's own `HANDOFF-*.md`.

---

## 2. Units: head units, not metres

Anything worn on the head — hats, hoods, hair — is authored in **head units**,
where the origin is the hat anchor (the crown of the skull) and the file's `fit`
group multiplies by `KID_HEAD_SCALE` to get metres. A hat is only ever the right
size *relative to the head under it*, so that is the unit that matters.

Everything else is **metres**, 1 unit = 1 m, origin at the feet, forward is +Z,
`root.scale` left at 1 (it is reserved for gameplay squash-and-stretch).

**The reason this convention exists is a bug worth remembering.** The cartoon
pass took `KID_HEAD_SCALE` from 1 to 1.5. Everything mounted on the head scaled
with it — hair, ears, the face, the hat anchor — except the hats, which lived in
another file holding raw numbers for the old 0.44 m skull. Every hat in the game
spent two days at two thirds of the head it sat on. That is what "the hats are
all much too small" looked like from the sofa.

**So: never copy a number from another model file. Import it.** If two files
need the same measurement, one of them exports it. Most of the checks in
`scripts/` exist because some number got copied.

---

## 3. Modelling in Blender, then hand-porting

For organic, continuous forms — hair, a cap crown, anything whose shape is a
*surface* rather than a stack of blobs — model in Blender first
(ART_DIRECTION.md §7's 31 July ruling). Chunky primitive composition is still
**preferred** wherever it can reach the shape; Blender is for where it genuinely
cannot.

**Port the surface's mathematical definition, not a mesh.** `hairShell.ts` and
`hoodShell.ts` are both this: the Blender prototype runs the *same parametric
formulas* the runtime will, so nothing is lost in translation, and the game
still builds every vertex at runtime. That matters because:

- `check:assets`, `check:hat-fit` and the shop's display stands all run in
  **node with no asset pipeline** — a mesh dump would need one;
- a retune is a number, not a re-export;
- the diff is reviewable.

Model against the **reference kid** (`KidRef_*` in the Blender scene): the real
skull radius, the real hat anchor, the real eye line. Look at it from the front,
the side, the back, **and the game's own 38° iso camera** before believing it.
More art has been wrong at iso38 than at any other angle — two separate hats
read fine from the front and turned out to be a bowl from above.

---

## 4. Winding order — the one that cost a fortnight

**Hand-rolled triangulation can be inside out, and inside-out geometry is
invisible, not obviously broken.**

Both critter hoods' faces, and Trilla's bib, were never drawn in the game at
all. `hoodPatchGeometry` wound its triangles `a,b,c / a,c,d` while the shell it
sat on wound `a,c,b / a,d,c`. The normals pointed at the wearer's skull and
`MeshToonMaterial`'s default `FrontSide` culled every fragment. The mesh existed,
the texture was correct, the placement was correct, the code read fine.

Two lessons:

1. **Check the winding of anything you triangulate by hand.** Average
   `normal · outward` over the vertices; it should be near +1, not −1. If you
   are building a closed shell, the outer skin and any patch on it must wind the
   *same way*.
2. **Prefer the library's primitives when they will do.** `SphereGeometry`'s
   winding is guaranteed; yours is not. When the head faces were later baked
   into the skull's UVs, the mapping was written as an **affine remap of
   three.js's own `uv` attribute** rather than a fresh computation — which also
   preserved the seam split three.js had already made.

---

## 5. Faces: bake into the UV, or use a patch?

> **Done for the player kid (31 July 2026).** Her skull's UVs now come out of
> `art/assets/kid.glb` and `remapSphereFaceUv` is not called on that path at
> all — see §6a. Everything below still describes every other head in the game.
>
> **Where this is going (31 July 2026).** Jim has ruled that computing a face's
> position independently of the geometry it is painted on is the root of a whole
> bug class — the hood winding bug, the 72 mm face-paint mismatch and the
> whiskers-on-the-eyes regression are all the same shape: *two independent
> descriptions of one surface, kept in step by hand*. The direction now is to
> author geometry **and** its UVs together in Blender and ship that asset, so
> the agreement is by construction. See `HANDOFF-character-modelling.md`. What
> follows is still correct for everything not yet converted.

Both exist on purpose. The rule:

> **Bake when the texture can carry the surface's own colour. Keep the patch
> when something else has to.**

**Bake** (`createBakedFace` for spheres, `hoodShellGeometry`'s face window for
authored surfaces) when the head or item is a *unique* mesh with a colour of its
own — the player kid, RiPika, Biscuit, Mini, the critter hoods. One surface, one
texture. The face inherits the surface's squash and tilt for free instead of a
`FACE_SQUASH` constant copied next to every call, and there is no second mesh to
point the wrong way or float at the wrong distance.

**Keep the separate patch** where the surface's colour is not its own:

- **`InstancedCrowd` prototypes** (`kidCrowd.ts`, `petBlob.ts`). Skin tone
  reaches an instanced skull as an `instanceColor` multiply against a flat white
  material. Bake the face in and that multiply lands on the eyes — a deep skin
  tone drives the plum ink to near-black, and **there is no black in this game**.
  The crowd's twelve (expression × eye-colour) variants would also have to be
  crossed with every skin tone.
- **`sharedFace.ts`'s cache.** One set of five canvases serves every shopkeeper
  and shop pet; baking would need one set per *body colour*, which is the cache
  deleted.

Three things a bake needs, every time:

1. **A UV that runs with azimuth cannot close.** Split the seam column (three.js
   does this for you on a sphere; `hoodShellGeometry` does it explicitly), or one
   quad interpolates across the whole texture and smears the face round the back.
2. **Weld the split seam's normals** if you built the seam yourself, or the toon
   ramp and the inverted-hull outline both draw a line down it.
3. **Leave a border of plain colour** (`FACE_FILL_INSET`) that everything outside
   the window clamps to, wide enough to survive mip-mapping.

And: **the outline takes its tint from `material.color` when `addOutline` is
called.** A baked face sets the material to white, so either call `addOutline`
*before* applying the face, or pass the real colour explicitly
(`addOutline(mesh, t, inkTint(colour))`). Otherwise you get a grey outline.

---

## 6. Verifying without the browser

You usually will not have the browser (CLAUDE.md: it is a single shared Chrome
profile and the Overseer says who drives it). That is not an excuse for "looks
right in the code". These four techniques are all runnable in node and have each
caught something real:

**Ray-cast from outside.** A ray cast is what the depth test does, and
`Raycaster` honours `material.side` exactly as the rasteriser does — so an
inside-out surface is invisible to it too. Cast in at each painted feature and
assert what answers first, and what UV is there. This is what found the hood bug
after arithmetic had wrongly exonerated it. See `scripts/check-hood-face.mts`
and `scripts/check-baked-face.mts`.

**Diff the generator against `origin/main`.** `git show origin/main:path > tmp.ts`,
import both, build both, compare vertex for vertex. This is how "the Cheery Cap
is byte-identical" was established rather than asserted.

**Record the canvas calls.** Install a recording 2D context *before*
`scripts/headless-canvas.mjs` (it no-ops if `document` already exists) and you
can see exactly what was painted — and diff old against new. Normalise
coordinates by the canvas edge so different canvas sizes compare; **do not
normalise `ellipse`'s last three arguments or a gradient stop's offset**, they
are angles and fractions, and doing so reports differences that are not there.

**Compare before against after in the same process.** If you keep the old code
path alive behind a flag (as `KidOptions.facePatch` does for the crowd), you can
build both and measure the difference directly instead of arguing about it.

### The two ways a verification lies to you

Both of these have happened, on this project, in one session. They are the
reason a check can be green while the game is visibly wrong.

**1. Comparing the new code against itself.** When the face paint was baked in,
I checked the new cheek position against "where her blush is" — computed from
the *same new constants*. It came out at 0.0 mm and I reported the realignment
as verified. It was a tautology. The cat whiskers had in fact moved 76 mm and
were being drawn across her eyes.

> A parity check must compare against **the previous rendering**, reconstructed
> or kept alive behind a flag. If both sides of your comparison come from the
> code you just wrote, you have measured nothing.

**2. Checking one member of a family and generalising.** That same check only
covered the four designs that go through `paintCheekPoint`. `catWhiskers` and
`starEye` compute their own anchors and were never looked at — and they were the
two that broke.

> Enumerate. Loop over `FACE_PAINT_DESIGNS`, over `HAT_KINDS`, over
> `SHOE_KINDS`. A check that names one case will keep passing while its
> siblings rot.

**3. Comparing two blank images and calling them identical.** 31 July 2026,
doing the before/after for the authored kid: I pulled both frames with
`canvas.toDataURL()`, got byte-identical PNGs and an identical SHA-256, and
very nearly reported that as proof. **`toDataURL` on a WebGL canvas returns
blank unless the context was made with `preserveDrawingBuffer`** — the buffer
is cleared at composite. Two empty squares are identical. Caught only by
opening the file and looking at it.

> Look at the picture. Whatever the numbers say, open the image before you
> report on it. This is the third variant of the same mistake and the cheapest
> one to avoid.

### How to actually get a matched before/after screenshot

Run the *old* build and the *new* build as two dev servers and compare the same
page — not the new build against itself with a flag flipped. The problem is
that anything animated will be at a different point on each. For
`art-samples.html` (whose turntable, walk phase and blink all come off one
`elapsed`):

- **Freeze the clock** by stubbing `requestAnimationFrame` to pass a timestamp
  you control. The loop takes `dt` from that timestamp, so a constant one gives
  `dt = 0` and everything holds.
- **Then step it.** `dt` is `min(0.05, (now − last) / 1000)`, so advancing your
  timestamp by up to 50 ms advances `elapsed` by exactly that, and a *negative*
  step winds it back.
- **Search for the offset that minimises the pixel difference.** Five samples
  bracket it; a couple more refine it. Aligned to a millisecond, the two builds
  came to a mean channel difference of 0.006/255.
- **Keep a control in frame.** The kid's hair was not touched by that change,
  so "the residual on the hair is the same size as the residual on the body" is
  what turns a small difference into evidence rather than a hope.
- Size the **canvas** (`style.width/height` plus a `resize` event), not the
  window: `resize_page` acts on the shared browser window, and if another
  agent's tab is in it you have just resized their game.

Whatever you do, **say plainly in the PR what you have and have not seen
running.** The Overseer has been fooled twice by a screenshot that looked right.

---

## 6a. Authored assets: the `.glb` pipeline

Since 31 July 2026 the player kid's **body and head** are an asset, not code:
`art/blend/kid.blend` → `src/art/assets/kid.glb` →
`art/models/kidAsset.ts` → `createKid`. Three commands:

| | |
| --- | --- |
| `npm run blend:kid` | Blender authors the `.glb`. **This is the normal one.** |
| `npm run export:kid` | writes the `.glb` from the *procedural* build. A Stage A bootstrap; you will probably never need it again. |
| `pnpm run models` | cuts the kits that ship in two halves, and holds every `.glb` to its budget. Both of the above end by running it. |

**What the asset owns:** each part's shape, its UVs, and its own local
transform. **What stays in code:** materials, textures, the rig (`body`,
`head`, `crown`, limb pivots, the four anchors) and the outlines. The rig stays
because `KID_HEAD_HEIGHT`, `SKULL_RADIUS` and `KID_HEAD_SCALE` are imported by
hats, hair and three check scripts — a copy in the asset would be a second
description of them, which is the thing this work removes.

**The prize** is that `remapSphereFaceUv` is no longer called: the face window
*is* the authored UV. One surface, one description, nothing left to disagree.

**Still procedural, and staying that way for now** (Jim, 31 July): hair
(`hairShell.ts`), the hood hats (`hoodShell.ts`), the primitive hats
(`hats.ts`), shoes (`shoes.ts`) and backpacks (`backpacks.ts`). All are
candidates for the same pipeline once it is proven on the kid. Not urgent.

### Four traps in this pipeline, all hit on the first day

- **three.js's `GLTFLoader` deletes full stops from node names.** It runs them
  through `PropertyBinding.sanitizeNodeName`, so `arm.upper.l` loads back as
  `armupperl` — the node still has *a* name, just not yours, which is far
  quieter than the `mesh_1` case below. The repo's dotted convention is
  therefore unsafe **inside a `.glb`**; parts are hyphenated (`arm-upper-l`).
- **A Blender round trip drops vertices no triangle references.** three.js's
  `SphereGeometry` emits two (leftovers of the extra pole column). Drawn counts
  and triangle sets are identical. Compare the *surface*, not the buffer.
- **Blender does not store an imported custom normal as a vector.** It stores it
  in a tangent frame built per corner, which is ill-conditioned where a fan of
  triangles meets at a point. Error is 0.03° everywhere and **1.08° at a
  capsule's pole**. Expect it; do not chase it.
- **`GLTFExporter` still cannot write textures headlessly**, and its binary path
  still needs a ten-line `FileReader` shim in Node.

### Comparing two versions of a mesh: how to pair the vertices

This took three attempts and each wrong one *invented* failures:

1. **Round to a key** → any pair straddling a rounding boundary reads as one
   vertex lost and another gained. Eight phantom failures on the skirt hem.
2. **Sort exactly** → worse. Many coordinates on a model are mathematically
   equal (a torus on its side has nine distinct heights across two hundred
   vertices), so noise breaks ties differently on each side. It paired a collar
   vertex with one 623 mm away.
3. **Pair by proximity** — a 1 mm spatial hash, uv breaking the tie between the
   two copies either side of a seam, then assert the pairing is one-to-one and
   measure the exact deltas. This is the one that works.

And check winding by **signed volume**, never by "does the face normal point
away from the centroid" — the latter reports 0.10 on a perfectly good torus,
because a torus's centroid is in its hole.

---

## 7. The `check:*` family

`package.json`'s `build` script runs a dozen of them and each one exists because
something shipped broken. Adding one is cheap and is the main way art knowledge
becomes permanent: one script, one line in `build`.

Two rules, borrowed from the procgen invariants and just as true here:

- **Measure the thing that was built, never the rules that built it.** Walk the
  real vertices, cast a real ray. A check that recomputes the generator's own
  formula proves nothing.
- **Never weaken an assertion to make something pass.** Fix the art, or change
  the input and write down why.

Existing ones worth knowing: `check:assets` (contract + declared height),
`check:hat-fit` (a hat against the head it sits on), `check:hair` (fringes clear
the eyes), `check:hood-face` and `check:baked-face` (faces are on the surface the
camera sees).

---

## 8. Small traps, each of which has bitten

- **`blob()` puts the squash on `mesh.scale`, not in the geometry.** So UVs are
  unaffected by it, and a baked face inherits the squash automatically.
- **`material.map` is `null` when unset, not `undefined`.** A `!== undefined`
  test matches every untextured mesh in the game.
- **Textures are canvas-drawn and budgeted**: face patches 512², decals 256²,
  under 40 distinct canvas textures game-wide. Redraw a canvas in place and set
  `needsUpdate` rather than allocating a new texture — the character creator
  rebuilds on *every tap*.
- **Shared caches must be `markShared`** or `disposeTree` frees them out from
  under every other user. `ownTextures` is for the expression canvases a material
  owns but is not currently pointing at.
- **A shared material cannot take a texture map.** If the skull shares `skinMat`
  with hands and legs, giving the skull a map means splitting the material — and
  then whatever recolours it has to update both.
- **Nothing is plumb** (ART_DIRECTION §4): every head gets one asymmetric
  feature, every sphere gets squashed. A perfectly symmetric upright object reads
  as a placeholder.
- **Artwork is authored in a *space*, not in abstract fractions.** A face-paint
  design's "0.46 of the canvas" means 0.46 of *the window it was drawn against*.
  Hosting it on a different window is a **transform**, never a re-read against
  different constants — see `FACE_PAINT_AUTHORED` in `faces.ts`. Re-reading is
  how the whiskers ended up on the eyes.
- **`GLTFExporter` cannot write textures headlessly** (it needs a real canvas to
  encode an image), and its binary path needs a `FileReader` shim in Node.
  `GLTFLoader.parse(arrayBuffer, '')` however works fine with no DOM at all —
  verified on a 30-mesh, 25,622-vertex kid. So: assets carry geometry and UVs,
  textures stay canvas-painted at runtime.
- **Unnamed nodes come back from a glTF round trip as `mesh_1`, `mesh_2`.**
  Anything the game finds by name — anchors, limb pivots, the face mesh — has to
  be named in the modelling package, and asserted by a check.
- **A stale service worker will make your changes invisible.** If the game is
  behaving as though your edits do not exist, that is why — CLAUDE.md has the
  console snippet.
- **A `CanvasTexture` mip-maps by default, and a periodic pattern (stripes,
  ribs, a repeating bump) averages towards flat grey at any mip level coarser
  than one texel per period.** A bobble hat's knit-rib normal map rendered
  completely smooth — material and texture both provably correct, RGB
  oscillation confirmed by reading the canvas pixels back — until
  `generateMipmaps = false` was set. If a canvas-painted texture has fine
  repeating structure and is going to be viewed smaller than it was painted,
  turn mipmaps off (or choose a frequency low enough that mip washout does not
  matter at the size it will actually render at).
- **This game's toon ramp has four bands (`TOON_RAMP`), and a "physically
  correct" normal-map tilt is invisible under it almost everywhere except the
  sliver of surface near a band boundary.** A bobble hat's ribs, painted at the
  angle a real knit stitch actually has (`normalScale = 1`), read as
  completely flat; `normalScale = 7` was the smallest multiplier that showed
  up in a screenshot. Tune a normal map's strength by rendering at a few
  multipliers and comparing, not by trusting the angle you painted.

---

## 9. Working style that has held up

- Commit as soon as a chunk compiles. The connection drops and an uncommitted
  branch dies with you.
- Write the finding down *when you have it*, not at the end. The root cause of
  the hood bug was recorded and committed before a single line of the fix.
- When you find that the stated cause of a bug is wrong, **say so plainly and
  show the measurement.** It happened once already and the wrong story was
  about to be written into CLAUDE.md as guidance.
- A refactor is not a licence to restyle. If the ask is "move where the pixels
  live", prove the pixels did not change — and flag separately, with numbers,
  anything that genuinely had to move.

---

## 10. "It sits too high" is not always a height number (1 August 2026)

`hats.ts`'s `finish()` grows a hat about its **brow line** — the lowest point
anything in the hat crosses the wearer's eyes — specifically so a bigger hat
never comes a millimetre further down her face (`HANDOFF-hat-sizing.md`,
31 July). That guarantee is still correct and was not touched fixing the
Sparkly Crown's "sits too high" complaint. What actually happened:

The crown's brow contact point (found off to one side, since dead front has no
eye at all — see `kidEyeTopAt`) sits very close to the band's *own* bottom
edge. Scaling almost the whole hat outward from a point barely below its own
base makes its **radius** balloon far faster than its vertical position
drops. Measured: the band's lowest point was *lower* after the ×1.95 scale-up
than before it — this was never a literal height bug. But the band
(`CylinderGeometry`) is an open ring, not a solid disc, and once its radius
passed the skull's actual width at that height, the background showed
straight through the gap between the ring and the hair below it — which is
exactly what "floating above the head" looks like in a screenshot, from a
hat whose every vertex had in fact moved *down*.

**The lesson: when a hat "floats", check whether it is a height problem or a
radius-vs-silhouette problem before reaching for the obvious fix.** A ring- or
band-shaped mesh (anything with an open centre) can look like it is hovering
purely because it has grown wider than whatever is supposed to fill it, with
its vertical position never having been wrong at all. The fix here was an
*additional*, hat-specific sink applied to the pre-scale geometry
(`CROWN_LOWER`/`SUN_LOWER` in `hats.ts`) — deep enough that the enlarged
ring's lower half sits inside the *hair's* silhouette (wider than the bare
skull `check:hat-fit` measures), not a change to the brow-anchoring formula
itself, which would have reopened the face-covering bug it exists to prevent.
There is no `check:*` gate for this — "does the background show through the
gap" is a rendering question a bounding-box or vertex check cannot see — so it
was tuned by eye against a frozen-clock screenshot and the reasoning recorded
next to the constant, the same way every hand-tuned number in this codebase
is supposed to be.

## 11. Six-panel construction needs raised geometry, not just relief

`hoodShellGeometry` already had a `panels`/`seamR`/`seamSharp` mechanism that
creates a real `cos(panels·φ)` radius relief with sharpened creases at each
seam. On the Cheery Cap (`panels: 6, seamR: 0.045, seamSharp: 6`) this does
not read as a six-panel cap at any distance — it is a shallow, continuously
shaded bump under a four-band toon ramp, and `computeVertexNormals` smooths
straight across it. The fix that actually works is real raised geometry: six
thin tubes swept down the shell's own panel-seam azimuths (the troughs of that
same `cos(panels·φ)` relief), converging near the crown button, in a
contrasting trim colour. See `hoodPanelSeamsGeometry` in `hoodShell.ts` — it
reuses `hoodShellSampler` so the seams ride the real surface, the same
discipline `hoodHemRollGeometry` and the peak already follow, just swept
**vertically** (fixed azimuth, varying height) rather than **around**
(fixed height, varying azimuth), which changes which two basis vectors the
tube's cross-section is built from.

**The general lesson: a subtle relief that is geometrically real can still be
invisibly subtle once it goes through toon shading.** If a construction detail
needs to *read*, not just be technically present, verify it by rendering — the
same rule as everywhere else in this file, and the reason the cap's seams grew
from a first pass that was still too faint (`tube: 0.014`) to one that
actually shows in a screenshot (`tube: 0.022`).

## 12. A shop-swappable hat is not a bake-vs-patch decision

The bake-vs-patch rule (§5) is about a worn item with **one fixed identity**
needing its own painted face — a specific hood, permanently that hood. A hat
in a shop is the opposite shape of problem: one head wears **many** freely
swapped hat kinds, shown and hidden by `entities/WornHat.ts`. Baking any hat
into the character's own UV would need either one shared UV window fought
over by eight unrelated shapes, or a UV variant per hat kind on the character
asset — which is exactly the `InstancedCrowd` blow-up (§5's "deliberate
exclusions") this codebase has already ruled out once, for the same reason.
**Not every "should this be baked in" question has the same answer** — check
whether the thing being drawn actually has one fixed identity before applying
the pattern that was built for hoods.
