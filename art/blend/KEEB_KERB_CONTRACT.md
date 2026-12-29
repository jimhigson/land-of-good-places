# Keeb-Kerb: the asset contract

What `src/art/assets/keebKerb.glb` (the game's hero) and `keebKerbLow.glb`
(the pet) contain, and how the game drives them. Written by the 3D Artist
(branch `art/keeb-kerb-blender`) for the engineer on #791 (`figure.ts`).

**Every number in this file is measured.** The block at the end, under
"Measured facts", is rewritten by `keeb_kerb_export.py` on every export from
the file it has just written and read back. Above it are only names,
conventions and encodings. If the two ever disagree, the measured block is
right.

The keychain charm keeps the primitive figure (Jim, 2 December: *"the keychain
as a geometric shape is fine"*), so neither file has a charm level of detail.

**Four quarters since 29 December 2026.** The Artist's export had a
checkerboard; `pnpm run quarter:keeb-kerb` (`scripts/quarter-keeb-kerb.mts`)
re-cut both files from it, in Node (the low file's body is the hero's, thinned), and is the last step over them now. An
export below would bring the checks back, so run it after one, with its `FROM`
moved to the commit of that export. The measured body counts below are from before it.

## Rebuilding

```
B=/Applications/Blender.app/Contents/MacOS/Blender
$B --background --factory-startup --python-exit-code 1 --python art/blend/keeb_kerb_build.py   # → art/blend/keeb_kerb.blend
$B --background --factory-startup --python-exit-code 1 --python art/blend/keeb_kerb_render.py  # → art/renders/keeb-kerb/*.png
$B --background --factory-startup --python-exit-code 1 --python art/blend/keeb_kerb_export.py  # → src/art/assets/keebKerb*.glb + the facts below
```

`art/blend/keeb_kerb_constants.py` owns every shape number, the slot table,
the atlas layout and the personas. The other scripts read it and copy nothing.
Colours come from the game's `look.ts`, `outfits.ts` and `palette.ts`.

## Space

- glTF as exported: **+Y up, facing +Z**, metres = **body widths** (the body
  mesh is exactly 1 wide), origin on the ground between the feet, **soles on
  y = 0**.
- **`-L` is +X, her own left** (the viewer's right when she faces you).
  `figure.ts`'s `ears[0]` / `earRaise[0]` is −X, so it is **`-R`** here.
- She is modelled to read at the game's three-quarter turn of ±0.62 rad. The
  review renders use −0.62 (she turns to her right, towards −X).
- **Every node and joint has the identity rotation and unit scale at rest.**
  Only translations position things. A rotation in any table below is local
  to its node and is applied on top of that.

## Nodes

All rigid parts are **top-level nodes at their rest positions**. Parent each
one where the table says, keeping its world transform (`Object3D.attach`):

| node | what | pivot (node origin) | parent it to |
|---|---|---|---|
| `keebKerb-rig` | the armature; its joints are below, and the skinned meshes are its children in the file | origin | the figure's frame |
| `keebKerb-body` | skinned: 100 % on `middle`; 3 primitives (toon, eyes, mouth) | origin | (skinned) |
| `keebKerb-ear-L`, `-R` | plain ears, skinned to their chains | origin (pivot is `ear-*-0`) | (skinned) |
| `keebKerb-ear-{L,R}-{spark,leaf,boing}` | a power's ears: **exactly** the plain ears' hinge, length and chain | origin | (skinned) |
| `keebKerb-arm-L`, `-R` | stubby arms | the shoulder | `middle` |
| ↳ `keebKerb-hand-L`, `-R` | socket: the grip, in the mitten | — | (child of its arm) |
| `keebKerb-sprout` | stem and two leaves | its base, on the crown | `middle` |
| ↳ `keebKerb-sprout-tip` | socket: the top of the stem | — | (child of the sprout) |
| `keebKerb-crown` | socket: the top of the head, for trinkets | — | `middle` |
| `keebKerb-boot-L`, `-R` | boots, **outside the squash** | the middle of the sole, on the ground | the frame |
| ↳ `keebKerb-sole-L`, `-R` | socket: the same point, for what goes under a boot | — | (child of its boot) |
| `keebKerb-coil-{L,R}-boing` | Boing's springs | **its top**, where the sole sits; the coil hangs down the coil rest height | `keebKerb-sole-*` |
| `keebKerb-flower-leaf` | Leaf's flower | its centre, at the sprout's tip | `keebKerb-sprout-tip` |
| `keebKerb-item-{bubble,spark,leaf,boing}` | what each power holds | **the grip**, handle along +Y | `keebKerb-hand-R` |
| `keebKerb-item-bubble-film` | the wand's soap film (slot `film`, see-through) | the same grip | `keebKerb-hand-R` |

**Coils.** Scale a coil along Y from ×0.55 (squashed) to ×1 (rest), and
lift its boot by `coil rest height × scale`, with the body too, so she stands
on the springs.

**Items.** Attach an item to `keebKerb-hand-R` with an identity local
transform, then give it the persona's `item in hand-R` rotation (below). That
holds it as drawn whatever the arm is doing in the persona.

**Hidden by default.** The file shows everything. A look shows the base parts
plus its own (`-spark` etc.). Spark, Leaf and Boing hide the plain ears.
Bubble keeps them.

## Skeleton

One skin. Every joint's rest rotation is the identity, so a joint's local
axes are the figure's axes:

```
keebKerb-rig
└─ body                       at the origin: stretch/squash and lift here (scale (1/√s, s, 1/√s))
   └─ middle                  the ball's middle: nod (about X) and tilt (about Z)
      ├─ ear-L-0 ─ ear-L-1 ─ ear-L-2 ─ ear-L-3 ─ ear-L-tip
      └─ ear-R-0 ─ ear-R-1 ─ ear-R-2 ─ ear-R-3 ─ ear-R-tip
```

- **Ear chains: 4 bones and a tip joint.** The joints sit at 0, ¼, ½ and ¾ of
  the ear's spine and the tip at its end. Each vertex's weight blends smoothly
  between the two nearest bone middles (⅛, ⅜, ⅝, ⅞ of the spine). Every
  form's ear mesh uses the same chain and the same weights rule, measured
  along the plain ear's spine. Boing's pom-pom sits wholly on `ear-*-3`. The
  chain length and every joint position are in the measured facts.
- **The hinge** is `ear-*-0`'s rotation about its local **Z** (the forward
  axis). Positive lifts the L ear out and up; the R ear mirrors it (negative
  Z). At rest (0) each ear arches out over its shoulder for about the first
  45 % of its length and then **hangs along −Y**.
- **Proved on every build** (`keeb_kerb_build.py` fails otherwise): over the
  hinge's whole range, **0 to 2.4 rad**, every vertex of every ear mesh
  (plain, spark, leaf, boing) further than `earClearance.root` from the pivot stays at least
  `earClearance.clear` outside the head, and so does every persona's rest ear
  pose. Both numbers are in `keebKerbPersonas.json`, in body widths
  (`EAR_CLEARANCE_FROM` and `EAR_CLEARANCE` in the constants, scaled).
- **Back** (a persona's ear sweep) is `ear-*-0`'s rotation about local **X**,
  positive sweeping the tip backwards. It is applied after the hinge:
  `q = Rx(back) · Rz(±raise)`.
- **Ragdoll**: rotate `ear-*-1..3` freely. The spring sim's segment lengths
  are the distances between consecutive joints in the facts.

## Shape keys (morph targets)

`cheekPuff` and `inhale`, in that order (`mesh.extras.targetNames`), on
**every skinned mesh**: the body and every ear mesh, in both files. So all
skinned meshes share one shader program. On the ears both targets are zero:
accessors with no `bufferView`, which glTF defines as zeros. Arms, boots and
the other rigid parts are neither skinned nor morphed. Default weights are 0.

- `cheekPuff`: each cheek swells along its normal, up to 0.030 design m.
- `inhale`: the mouth's middle grows ×1.7, fading out over an ellipse round
  the mouth, and pushes forward 1 cm. The painted `bigO` frame sits where this
  stretches it, so `bigO` at weight 1 is the full gasp.

A third, `mouthOpen`, is added by `pnpm run quarter:keeb-kerb`, on the same
meshes (zero on the ears): his mouth from shut to wide open, the face round it
giving way. The hollow (slot `mouth`: 0.5, 0, 0.5) and the tongue (slot
`tongue`: 0, 0.5, 0.5) are in the body's first primitive, so they cost no draw.
The painted mouth goes blank as soon as the real one opens.

## Colour: COLOR_0 carries slot keys

Every primitive has COLOR_0: **VEC4, UNSIGNED_SHORT, normalized, linear**
(no sRGB step), alpha 1. Its value is not a colour but **a key naming a
slot**; the game paints the slot. Each channel of a key is exactly 0, 0.5 or
1 (measured worst error in the facts). Any two keys differ by 0.5 or more in
some channel, so decode by **nearest key**. Anything within 0.25 per channel
is unambiguous.

The slot table is in the measured facts and, for the game, in
`keebKerbPersonas.json` as `slots` (slot name to its key). Each power's
`accentA`, `accentB`, `accentC` and `film` colours are its `accents` there.
Those are **PALETTE key names** from `src/core/palette.ts`, so resolve them
against `PALETTE`: it is the colours' only owner, and the export fails if a
name is not one of its keys. The base slots (quarters, ears, boots, cuffs,
sprout, paws) are painted from `look.ts` and `outfits.ts`; `face` stays
white so the atlas shows unmultiplied, and `film` is see-through.

- **Vertices are split at every slot edge** (COLOR_0 is per face corner in
  Blender, so the exporter duplicates them), so keys never blend across a
  cut. The split copies share position and normal, so the ink hull pushed
  out along normals stays closed.
- **Every part is watertight with smooth normals** (closed sweeps, closed
  lofts, poles at the ends). The ink hulls are built in code.
- The **four quarters** meet at x = 0 and at y = 0.536 (the `middle` joint, the middle of his body), each an edge loop, so
  they are crisp and recolourable with no material per form. A sleeve is the
  quarter its arm grows out of.

## The face atlas

One embedded PNG: **2048 × 1024, 8 × 4 cells of 256 px.** Its name and
sampler are in the measured facts.
Rows 0–1 (top) are eye frames; rows 2–3 are mouth frames. Frame k of a kind
is at **column k % 8, row k // 8** of that kind. Every cell maps the same
square of the face, so:

- the body's **eyes primitive** (material `keebKerb-eyes`: eyes, brows,
  blush) and **mouth primitive** (`keebKerb-mouth`) both have UVs pointing at
  **frame 0** of their kind;
- **a frame is a whole-cell UV offset**: add `(col / 8, row / 4)` in glTF UV
  (v down: `texture.offset` with GLTFLoader's `flipY = false`). Give each
  primitive its own material (or texture) instance so the eyes and the mouth
  can sit on different frames;
- the two islands are split along a smooth curve between the eyes and the
  mouth, and every cell paints the same cream and blush under its feature, so
  the seam never shows;
- **mouth frame 15 (column 7, row 3) is pure white**, and every non-face
  primitive's UVs point at its middle. A shared material that samples the
  atlas leaves their slot colours untouched;
- **Mipmaps are not stored** (a glTF image is a plain PNG). The sampler asks
  for `LINEAR_MIPMAP_LINEAR`, and 2048 × 1024 is a power of two, so let the
  loader generate them (`generateMipmaps`, three's default). Each island sits
  at least 9 px inside its cell, and each cell paints cream ground 10 % past
  the island's edge. So filtering stays inside one frame down to the 32 px
  mip, and below that only the face's rim lightens a little.
- The atlas is sRGB (`texture.colorSpace = SRGBColorSpace`), and glTF UVs
  want `flipY = false`, as GLTFLoader sets.

**Eye frames**, in order:

0. `open`
1. `halfLid`
2. `shut` (no shine)
3. `wide`
4. `happy` (^ ^)
5. `ouch` (> <)
6. `determined` (brows)
7. `fierce` (slanted lids, steep brows)
8. `dreamy` (Bubble: soft smiling arcs, a sparkle)
9. `cross` (Spark: narrowed under V brows)
10. `crossShut` (Spark's blink)
11. `sparkly` (Boing)
12. `shy` (Leaf: closed curves, blush lines)

Cells 13–15 are plain ground.

**Mouth frames**, in order:

0. `smile`
1. `smallSmile`
2. `wideGrin` (closed)
3. `openGrin` (tongue)
4. `wideOpenGrin` (no tongue)
5. `flat`
6. `smallO`
7. `bigO` (the inhale)
8. `pout`
9. `teeth`
10. `hugeGrin`

Cells 11–14 are plain ground; 15 is white.

**Faces by expression.** `EXPRESSIONS` in `keeb_kerb_constants.py` gives
each of `figure.ts`'s expressions (plus `inhaling`) its eye frame, mouth frame,
cheekPuff, inhale and blink frame. A face whose eyes are already closed
blinks with itself, and `cross` blinks with `crossShut`. The measured facts
list the table, and `keebKerbPersonas.json` carries it to the game (below).

## Personas: each look's attitude

Jim, 2 December: *"boing should be excitable, spark angry etc, their pose and
face should represent this"*. Each look has a **rest attitude**, its face and
its pose. The code holds it as the base it animates on top of. The values
are `PERSONAS` in `keeb_kerb_constants.py`, and the measured facts list them
with ready-made glTF quaternions.

**At runtime, read `src/art/assets/keebKerbPersonas.json`.** The export
writes it, so never copy a number out of this file. It holds:

- `atlas`: the layout. A frame's UV offset is
  `((k % cols) / cols, (row + floor(k / cols)) / rows)`, where `row` is
  `eyeRow` or `mouthRow`.
- `eyeFrames` and `mouthFrames`: frame name to index.
- `expressions`: the face table above.
- `earClearance`: `{root, clear}`, the hinge-clearance proof's terms (above).
- `slots`: each COLOR_0 slot's [r, g, b] key.
- `accents`: each power's accent and film colours, as PALETTE names.
- `coilRestHeight`.
- `personas`, one per look, each with:
  - `expression`, and its face spelled out (`eyes`, `mouth`, `cheekPuff`,
    `inhale`, `blink`);
  - `nod`, `tilt`, `stretch`, `bodyScale`, `lift`, `coils`;
  - `ears`, `arms` and `item` as below, with `{L, R}` pairs;
  - `quaternions`, composed for `middle`, `ear-L-0`, `ear-R-0`,
    `keebKerb-arm-L`, `keebKerb-arm-R` and `itemInHandR`.

The values:

- **nod**: `middle` about X, positive leans forward (`figure.ts`'s `nod`).
- **tilt**: `middle` about Z, positive tips the top towards −X.
- **stretch** `s`: `body` scale (1/√s, s, 1/√s), from the feet.
- **lift**: `body` and both boots, up, in body widths. Boing (`coils`) also
  stands on her springs, so add `coilRestHeight` × the coils' current Y
  scale to the lift as they squash.
- **ears** `(raise, back)`: `ear-*-0` as above.
- **arms** `(raise, forward)`: the arm node turns about the shoulder. Raise
  is about the forward axis (positive lifts the paw out and up). Forward
  then swings it about the vertical (positive brings the paw forward). The
  R arm mirrors the L arm.
- **item** `(pitch, roll)`: the held item against the body's upright. The
  facts give it already composed as `item in hand-R`.
- **eyes / mouth / cheekPuff / inhale**: the resting face.

| look | attitude |
|---|---|
| base | cheerful, curious: open grin, a little head tilt, arms relaxed, ears soft |
| bubble | dreamy, giggly: smiling closed eyes, leans back, floats, wand held up, ears drifting |
| spark | cross (never scary): V brows, pout, puffed cheeks, leans in, ears stiff up and back, cloud raised to throw |
| leaf | calm, shy: closed-eye smile, blush lines, head tilted, can held in front, ears out like relaxed wings |
| boing | excitable: sparkly eyes, huge grin, stretched tall, mid-bounce on her springs, arms up, ball held high |

## What stays in code

- The ragdoll spring sim.
- The ink hulls and the toon ramp.
- Particles, crackle, shines and steam puffs.
- The animation on top of each persona.
- Showing and hiding each look's parts.
- The materials. The file's three materials are placeholders that carry
  only their names (`keebKerb-toon`, `keebKerb-eyes`, `keebKerb-mouth`) and
  the atlas.

## Levels of detail

- `keebKerb.glb`, the game's hero: the base and all four powers.
- `keebKerbLow.glb`, the pet: the base only.

The pet has the same node names, the same joint names, the same morph set
and the same embedded atlas as the hero. Each file is scaled to its own body
width of 1. Every node the two share sits within 0.004 body widths of the
hero's position (measured 2 December), so the facts below serve both.

## Gates checked on every build and export

- Every ear and every persona's ears stay clear of the head (above).
- On export the file is **read back** and checked:
  - one skin with exactly the joints above, every rest rotation the
    identity;
  - every skinned mesh has JOINTS_0, WEIGHTS_0 and both morph targets by
    name;
  - every primitive has POSITION, NORMAL, TEXCOORD_0 and COLOR_0, and every
    COLOR_0 value is within 0.02 of a slot key;
  - the body has the three primitives;
  - the body is 1 wide, with the soles on y = 0.
- check:keeb-kerb's front-silhouette metric is measured on this model, each
  look in its persona, for every pair (facts below; the gate is 0.25).
- Khronos glTF validator (2.0.0-dev.3.10), 2 December: **0 errors** on both
  files. The only warning is `NODE_SKINNED_MESH_NON_ROOT`: Blender puts the
  skinned meshes under `keebKerb-rig`, whose transform is the identity, and
  glTF ignores a skinned mesh's parents anyway.
- Round trip, 2 December: the hero file was imported back into Blender and
  every ear chain (plain, leaf, boing) was bent bone by bone. The ears
  deform smoothly along the chain and Boing's pom rides its last bone.

<!-- facts:start (written by keeb_kerb_export.py; do not edit by hand) -->

Measured on the export of src/art/assets/keebKerb.glb and src/art/assets/keebKerbLow.glb.

| fact | value |
|---|---|
| design metres → body widths | ×1.19684 |
| body width (POSITION x extent) | 1.0 |
| body y range (soles on 0) | 0.1053 … 0.967 |
| soles | y = 0.0 |
| `middle` (nod pivot) height | 0.5362 |
| ear chain length (spine arc, root → tip) | 0.6859 |
| ear tip from its pivot (L, glTF) | (0.4719, -0.3591, 0.2112) |
| Boing coil rest height | 0.1077 |
| COLOR_0 | VEC4, componentType 5123, normalized True; worst distance from a key 1e-05 |
| triangles | hero file 23980 (base look ≈ 8964), low file 1620 |
| file sizes | hero 1013 KiB, low 223 KiB |
| face atlas | image `face-atlas`, image/png, 2048×1024; sampler magFilter 9729, minFilter 9987; no mipmaps stored |
| runtime tables | `src/art/assets/keebKerbPersonas.json` |

**Joints** (world position at rest, glTF; every rest rotation is the identity):

| joint | position |
|---|---|
| `body` | (0.0, 0.0, 0.0) |
| `middle` | (0.0, 0.5362, 0.0) |
| `ear-L-0` | (0.1802, 0.8627, 0.0714) |
| `ear-L-1` | (0.335, 0.8411, 0.1407) |
| `ear-L-2` | (0.4688, 0.755, 0.2006) |
| `ear-L-3` | (0.5459, 0.6079, 0.2351) |
| `ear-L-tip` | (0.6521, 0.5037, 0.2826) |
| `ear-R-0` | (-0.1802, 0.8627, 0.0714) |
| `ear-R-1` | (-0.335, 0.8411, 0.1407) |
| `ear-R-2` | (-0.4688, 0.755, 0.2006) |
| `ear-R-3` | (-0.5459, 0.6079, 0.2351) |
| `ear-R-tip` | (-0.6521, 0.5037, 0.2826) |

**Rigid nodes and sockets** (world position at rest, glTF; rotations identity):

| node | position |
|---|---|
| `keebKerb-arm-L` | (0.4176, 0.4022, 0.1377) |
| `keebKerb-arm-R` | (-0.4176, 0.4022, 0.1377) |
| `keebKerb-boot-L` | (0.1975, 0.0, 0.0748) |
| `keebKerb-boot-R` | (-0.1975, 0.0, 0.0748) |
| `keebKerb-coil-L-boing` | (0.1975, 0.0, 0.0748) |
| `keebKerb-coil-R-boing` | (-0.1975, 0.0, 0.0748) |
| `keebKerb-crown` | (0.0, 0.967, 0.0) |
| `keebKerb-flower-leaf` | (0.0383, 1.1047, 0.0) |
| `keebKerb-hand-L` | (0.6052, 0.2962, 0.2538) |
| `keebKerb-hand-R` | (-0.6052, 0.2962, 0.2538) |
| `keebKerb-item-boing` | (-0.6052, 0.2962, 0.2538) |
| `keebKerb-item-bubble` | (-0.6052, 0.2962, 0.2538) |
| `keebKerb-item-bubble-film` | (-0.6052, 0.2962, 0.2538) |
| `keebKerb-item-leaf` | (-0.6052, 0.2962, 0.2538) |
| `keebKerb-item-spark` | (-0.6052, 0.2962, 0.2538) |
| `keebKerb-sole-L` | (0.1975, 0.0, 0.0748) |
| `keebKerb-sole-R` | (-0.1975, 0.0, 0.0748) |
| `keebKerb-sprout` | (0.0, 0.967, 0.0) |
| `keebKerb-sprout-tip` | (0.0383, 1.1047, 0.0) |

**Personas** — the rest attitude of each look. Quaternions are glTF (x, y, z, w), local to the named node:

- **base**: expression `cheerful` (eyes `open`, mouth `openGrin`, cheekPuff 0.0, inhale 0.0, blink `shut`); nod 0.0, tilt 0.07, stretch 1.0 (`body` scale (1.0, 1.0, 1.0)), lift 0.0 (body widths, boots too); ears (raise, back) L (0.18, 0.0) R (0.12, 0.0); arms (raise, forward) L (0.3, 0.15) R (0.3, 0.15); item (pitch, roll) (0.0, 0.0).
  `middle` (0.0, 0.0, 0.03499, 0.99939); `ear-L-0` (0.0, 0.0, 0.08988, 0.99595); `ear-R-0` (0.0, 0.0, -0.05996, 0.9982); `keebKerb-arm-L` (-0.0112, -0.07409, 0.14902, 0.98599); `keebKerb-arm-R` (-0.0112, 0.07409, -0.14902, 0.98599); `item in hand-R` (0.0112, -0.07409, 0.14902, 0.98599)
- **bubble**: expression `dreamy` (eyes `dreamy`, mouth `smile`, cheekPuff 0.2, inhale 0.0, blink `dreamy`); nod -0.17, tilt -0.08, stretch 1.0 (`body` scale (1.0, 1.0, 1.0)), lift 0.0838 (body widths, boots too); ears (raise, back) L (0.62, 0.3) R (0.4, 0.38); arms (raise, forward) L (0.35, 0.1) R (2.05, 0.45); item (pitch, roll) (0.25, 0.15).
  `middle` (-0.08483, -0.00339, -0.03984, 0.99559); `ear-L-0` (0.14231, -0.04559, 0.30163, 0.94164); `ear-R-0` (0.18509, 0.03752, -0.19509, 0.96243); `keebKerb-arm-L` (-0.0087, -0.04922, 0.17389, 0.9835); `keebKerb-arm-R` (-0.19069, 0.11581, -0.83317, 0.50601); `item in hand-R` (0.12494, -0.23708, 0.84579, 0.46134)
- **spark**: expression `cross` (eyes `cross`, mouth `pout`, cheekPuff 0.75, inhale 0.0, blink `crossShut`); nod 0.2, tilt 0.0, stretch 0.95 (`body` scale (1.026, 0.95, 1.026)), lift 0.0 (body widths, boots too); ears (raise, back) L (2.3, 0.22) R (2.3, 0.22); arms (raise, forward) L (-0.1, -0.3) R (1.95, -0.6); item (pitch, roll) (0.5, 0.0).
  `middle` (0.09983, 0.0, 0.0, 0.995); `ear-L-0` (0.04484, -0.1002, 0.90725, 0.40602); `ear-R-0` (0.04484, 0.1002, -0.90725, 0.40602); `keebKerb-arm-L` (-0.00747, 0.14925, -0.04942, 0.98754); `keebKerb-arm-R` (0.2446, -0.16584, -0.79073, 0.5361); `item in hand-R` (-0.36963, -0.03495, 0.80718, 0.45892)
- **leaf**: expression `shy` (eyes `shy`, mouth `smallSmile`, cheekPuff 0.0, inhale 0.0, blink `shy`); nod 0.1, tilt 0.17, stretch 1.0 (`body` scale (1.0, 1.0, 1.0)), lift 0.0 (body widths, boots too); ears (raise, back) L (1.15, 0.12) R (1.15, 0.12); arms (raise, forward) L (0.55, 1.2) R (0.55, 1.2); item (pitch, roll) (0.0, 0.0).
  `middle` (0.0498, -0.00424, 0.08479, 0.99514); `ear-L-0` (0.05032, -0.03261, 0.54286, 0.83768); `ear-R-0` (0.05032, 0.03261, -0.54286, 0.83768); `keebKerb-arm-L` (-0.15333, -0.54343, 0.22412, 0.79432); `keebKerb-arm-R` (-0.15333, 0.54343, -0.22412, 0.79432); `item in hand-R` (0.15333, -0.54343, 0.22412, 0.79432)
- **boing**: expression `gleeful` (eyes `sparkly`, mouth `hugeGrin`, cheekPuff 0.0, inhale 0.0, blink `shut`); nod -0.1, tilt -0.06, stretch 1.12 (`body` scale (0.9449, 1.12, 0.9449)), lift 0.1197 (body widths, boots too) and on her coils (coil rest height × the coils' Y scale); ears (raise, back) L (2.2, 0.1) R (1.95, 0.0); arms (raise, forward) L (1.7, 0.3) R (1.85, 0.3); item (pitch, roll) (0.0, 0.0).
  `middle` (-0.04996, -0.0015, -0.02996, 0.9983); `ear-L-0` (0.02267, -0.04454, 0.89009, 0.45303); `ear-R-0` (-0.0, -0.0, -0.8277, 0.56117); `keebKerb-arm-L` (-0.11227, -0.09863, 0.74284, 0.65257); `keebKerb-arm-R` (-0.11934, 0.08994, -0.78965, 0.59508); `item in hand-R` (0.11934, -0.08994, 0.78965, 0.59508)

**COLOR_0 slots** (`SLOTS`; JSON `slots`). Accents per look are JSON `accents`, PALETTE names:

| slot | key (r, g, b) | base look paints it with | bubble | spark | leaf | boing |
|---|---|---|---|---|---|---|
| `topLeft` | 1, 0, 1 | `quarters[0]` |  |  |  |  |
| `topRight` | 1, 1, 0 | `quarters[1]` |  |  |  |  |
| `bottomRight` | 0, 1, 0 | `quarters[2]` |  |  |  |  |
| `bottomLeft` | 0.5, 0, 0 | `quarters[3]` |  |  |  |  |
| `face` | 1, 1, 1 | white (atlas unmultiplied) |  |  |  |  |
| `ear` | 1, 0, 0 | `bodyShade` |  |  |  |  |
| `earInner` | 1, 0.5, 0 | `earInner` |  |  |  |  |
| `boot` | 0, 1, 0.5 | `boot` |  |  |  |  |
| `cuff` | 0, 0.5, 1 | `bootCuff` |  |  |  |  |
| `stem` | 0, 0.5, 0 | `sproutStem` |  |  |  |  |
| `leaf` | 0.5, 1, 0 | `sproutLeaf` |  |  |  |  |
| `paw` | 0.5, 0.5, 1 | `face` |  |  |  |  |
| `accentA` | 0, 0, 1 | — | `fairyPink` | `stoneGreyLight` | `fairyBlue` | `ballPitA` |
| `accentB` | 0, 1, 1 | — | `blossomWhite` | `flowerYellow` | `markerLemon` | `markerLemon` |
| `accentC` | 0.5, 0, 1 | — | `fairyPink` | `woodLight` | `blossomPink` | `stoneGreyLight` |
| `film` | 0, 0, 0 | — | `bubbleSkin` | `bubbleSkin` | `bubbleSkin` | `bubbleSkin` |

**Expressions** (`EXPRESSIONS`; `figure.ts`'s names, plus `inhaling`):

| expression | eyes | mouth | cheekPuff | inhale | blink |
|---|---|---|---|---|---|
| `calm` | `open` | `smile` | 0.0 | 0.0 | `shut` |
| `cheerful` | `open` | `openGrin` | 0.0 | 0.0 | `shut` |
| `happy` | `happy` | `openGrin` | 0.0 | 0.0 | `happy` |
| `determined` | `determined` | `smallSmile` | 0.0 | 0.0 | `shut` |
| `surprised` | `wide` | `smallO` | 0.0 | 0.0 | `shut` |
| `full` | `open` | `flat` | 1.0 | 0.0 | `shut` |
| `ouch` | `ouch` | `smallO` | 0.0 | 0.0 | `ouch` |
| `puffy` | `open` | `smallO` | 0.75 | 0.0 | `shut` |
| `fierce` | `fierce` | `wideOpenGrin` | 0.0 | 0.0 | `shut` |
| `cross` | `cross` | `pout` | 0.75 | 0.0 | `crossShut` |
| `dreamy` | `dreamy` | `smile` | 0.2 | 0.0 | `dreamy` |
| `shy` | `shy` | `smallSmile` | 0.0 | 0.0 | `shy` |
| `gleeful` | `sparkly` | `hugeGrin` | 0.0 | 0.0 | `shut` |
| `inhaling` | `wide` | `bigO` | 0.0 | 1.0 | `shut` |

**Front silhouettes** (check:keeb-kerb's metric: 1 − IoU of 10 cm cells, body width 1, each look in its persona):

| pair | change |
|---|---|
| base / bubble | 0.349 |
| base / spark | 0.282 |
| base / leaf | 0.375 |
| base / boing | 0.535 |
| bubble / spark | 0.309 |
| bubble / leaf | 0.295 |
| bubble / boing | 0.429 |
| spark / leaf | 0.278 |
| spark / boing | 0.503 |
| leaf / boing | 0.447 |

<!-- facts:end -->
