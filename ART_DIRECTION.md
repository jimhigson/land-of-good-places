# Art Direction — Land of Good Places

The style bible. If you are about to add anything the player can see, read this
first. Reference implementations live in `art/models/`; you can look at all of
them at once by running `pnpm run dev` and opening **`/art-samples.html`**.

The client is Eleri, age 6. The bar is not "looks nice" — it is **"CUTE!"** said
out loud on sight.

---

## 1. The one-paragraph version

Everything in this park is a **painted wooden toy**. Chunky rounded shapes, no
sharp edges, no thin parts, no realistic proportions. Colours are bright but
softened towards cream, and the darkest value anywhere is a warm plum
(`PALETTE.ink`, `0x4a3a52`) — **there is no black in this game**. Toys are
toon-shaded with a gentle four-band ramp; ground, water and glass are not.
Faces are painted onto a curved patch, not built out of geometry. Every
character has eyes far bigger than anatomy allows, and a blush.

---

## 2. Materials — the decision

**Everything is cartoon-shaded.** Jim, 26 December 2026: *"everything should use
cartoon shading with no exceptions."*

| Thing | Material | Why |
| --- | --- | --- |
| Characters, creatures, props, buildings, rides, walls, trees, wires | `toonMaterial()`: `MeshToonMaterial` and the shared 4-band ramp | Flat, sticker-bright, holds its colour at distance |
| Lawns, paths, ballast, wide floors, glass | `groundMaterial()`: the same shader, its steps blended into each other | A hard band edge sweeping over a 140-metre lawn looks like a fault |
| Water | `waterMaterial()` in `art/style/water.ts`: the ground's blended steps, or the toys' for water that pours | No light of its own, day or night: `check:water-light`. What the fountain and the log flume reflect has one owner, `world/parkWater/ParkWater.ts` |
| Anything that lights itself: bulbs, lamps, screens, lit signs, painted floor rings | `toonMaterial(colour, { glow: GLOW })` | Gives out that share of its own colour, picture or instance colour, so it reads as lit after dark, and is shaded for the rest |
| No surface light falls on: sky, glow round a lamp, sparks, labels, rainbow highlight, ink lines, screen fades | `notToon('<why>', …)` in `art/style/notToon.ts` | Must not shade. The sky is approved; each file that uses one is listed in `check:all-toon` |

`check:all-toon` fails on a three.js material made any other way. No roughness,
no metalness: a toy in this park is matte painted wood, not plastic.

### The toon ramp

`TOON_RAMP = [0.42, 0.64, 0.85, 1.0]` (linear light space, in
`art/style/materials.ts`). Four bands, boundaries at N·L = −0.5, 0, +0.5.
Perceived brightness comes out around 68% / 82% / 94% / 100%.

It is **deliberately gentle**. Hard two-tone cel shading reads as "anime
action", not "soft plush toy". The lit side must stay the true palette colour
and the shadow side must obviously be the same colour, only cosier.

> Do not darken the first band. Every time someone drops it below ~0.35 the
> whole park looks like it is under a storm cloud.

### Outlines

**One black line round everything solid, drawn over the whole picture**
(`src/core/inkPass.ts`; Jim, 26 December 2026: *"Medium black is my favourite
if we can get all items included"*). It goes round each thing, along each hard
fold and where two parts or two colours meet. Its colour and width are one
setting, `src/core/inkLook.ts`.

- **You do nothing to get it.** Anything opaque has it. The ground, water and
  passing effects say why not with `withoutInk(material, reason)`, and
  `check:ink` holds the whole list.
- **A painted face has it too** (`src/art/style/faceLine.ts`): round eyes,
  nose, mouth and hard cheeks, from the face's own painter.
- **Draw a new scene or picture with `renderInked`**, never `renderer.render`.
- Icons and the Cute-o-dex keep their own thicker line round the outside.
- `addOutline` draws nothing while this line is on. Do not add new calls.

## 3. Faces — painted, not built

Every character wears a **face patch**: a thin curved shell hugging the front of
the head sphere, carrying a transparent canvas texture
(`createFacePatch()` in `art/style/faces.ts`).

This is the highest-leverage decision in the whole art direction:

- eyes can be far bigger than sphere geometry allows before they poke out of the
  skull, and big eyes are 80% of cuteness;
- blinking and expressions are a **texture swap**, not an animation rig;
- the shell curves with the head, so eyes wrap correctly at the iso angle
  instead of sliding off the way a flat decal does;
- it costs one draw call and one canvas per expression set.

### Canvas sizes (the whole game sticks to these)

| Use | Size |
| --- | --- |
| Hero heads (player kid, RiPika, Biscuit) | 512² |
| Small creatures, muzzles, balloon animals | 256² |

### Drawing rules

**The governing rule for anything painted:** a texture should look like
something that *could have been* built as geometry, just wasn't — for
curvature, cost, or animation reasons. Flat colour fills, bold well-defined
ink outlines, shapes with a clear silhouette. Not shading, not gradients
across a whole shape, not photographic or painterly rendering — a painted
texture must read in the same visual language as the toon-shaded primitives
sitting right next to it, or the model looks like two different games glued
together. The soft touches below (blush airbrush, iris gradient) are
deliberate, bounded exceptions — a few percent of a small shape — not a
licence for painted detail generally.

- **Ink**: fill with `PALETTE.ink`. Never `#000`.
- **Eyes**: one solid ink oval, **taller than wide** (height ≈ 1.3 × width). No
  white sclera — cartoon toys read cuter with a full dark eye.
- **Size**: `eyeW` ≥ **0.10** of the patch, `eyeH` ≥ 0.13. Anything smaller
  stops reading as an eye at gameplay distance and the character goes dead.
  This was the single biggest fix between v1 and v2 of every model.
- **Catchlights**: always **two**. A big one high and outboard (~0.36 of the eye
  width), a tiny one low and inboard (~0.17). One catchlight looks like a doll's
  eye; two look alive.
- **Iris** (optional, hero characters): a soft coloured pool in the lower eye,
  gradient stopping at 0.95 of the eye radius so **an ink rim always survives**.
  A flooded eye loses its pupil and looks eerie rather than sweet.
- **Blush**: always present. `soft` (airbrushed gradient) for kids and bears,
  `disc` (solid, with a top highlight) for RiPika. Sits just below and outboard
  of the eyes.
- **Mouth**: stroked, round caps, line width ~2.6% of the canvas. `cat` (the "w"
  mouth) for mice and small creatures; `smile` for people and bears; `grin`
  (with two small **rounded** teeth) for mischief.
- **Muzzled animals** (bears, pups, corgis) wear a **second, smaller patch on
  the muzzle** carrying only the mouth, while the eyes stay on the head patch.
  A muzzle patch is a child of the muzzle mesh, so it already inherits the
  muzzle's squash — applying that scale again sinks it inside the snout and the
  smile vanishes.

### Expressions

`paintExpressions()` returns the full set in one call:
`neutral | blink | happy | surprised | sad`. Callers keep the record and swap
`material.map`. **That is the entire expression system** — nothing else in the
game animates a face.

### A face on a worn object goes in that object's own UV map

Everything above is about a face on a **head**, where a transparent patch worn
over the skull is right: the skull is the thing the face belongs to, and the
patch is what lets the eyes be bigger than the geometry allows.

A face painted on something the child *wears* — the critter hoods, and anything
like them — is a different problem, and the decal patch is the wrong answer to
it. **Bake the face into the wearing surface's own UV map instead**
(`paintFaceOnFill`, and `hoodShellGeometry`'s face window as the reference
implementation): paint the object's base colour as the texture's background
fill, then the face on top of it. One surface, one texture.

This is not a preference. Both critter hoods' faces were **invisible in the game
for a fortnight** and no check noticed. The patch mesh was wound the opposite
way round from the shell under it, so its normals pointed at the wearer's skull
and `MeshToonMaterial`'s `FrontSide` culled it outright — and the obvious fix,
floating it further out, could never have worked. A second surface has to be
kept in step with the first by hand, and every property of it is a way to get
that wrong: winding, stand-off distance, and whatever relief the base mesh adds
after you sampled it. There is nothing to keep in step if there is only one
surface.

Three things it costs, all cheap:

- the surface needs real UVs, and a UV that runs with azimuth **cannot close** —
  split the seam column the way `SphereGeometry` does, or one quad interpolates
  across the whole texture and smears the face round the back;
- weld the split seam's normals, or the toon ramp and the outline both draw a
  line down it;
- leave a border of plain base colour round the face (`FACE_FILL_INSET`), wide
  enough to survive mip-mapping. Everything outside the face window clamps to
  it, which is what makes the rest of the object come out the right flat colour
  from the same one texture.

Make it **opt-in** per object: something with no face keeps its flat-colour
material and its exact geometry, and pays nothing.

`pnpm run check:hood-face` holds this in place. It casts a ray in from outside at
each painted feature and checks what the camera would actually hit — which an
inside-out surface fails, and which measuring where the vertices *are* does not.

---

## 4. Proportions — where "cute" actually comes from

Measured consistently as **skull height ÷ total height** — the bare head, not
counting ears, horns or hair. Ratios below are after the **cartoon pass of 26
July 2026**, when the family asked for heads about double the size.

| Character | Head scale-up | Skull as % of total height | Total height |
| --- | --- | --- | --- |
| Player kid | ×1.5 | 45% → **59%** | 1.86 m → **2.12 m** |
| Mini | ×1.3 | 65% → **67%** | 0.56 m → **0.72 m** |
| RiPika | ×1.32 | 49% → **55%** | 1.24 m → **1.46 m** |
| Biscuit | ×1.32 | 59% → **65%** | 0.96 m → **1.15 m** |

Three things about that table are load-bearing:

- **"Double" means ×1.5 linear, not ×2.** A head scaled 1.5× covers 2.25× the
  screen area, and *area* is what the eye reads as "twice as big". A literal
  doubling of the kid's skull makes her 2.5 m tall and she stops fitting under
  her own shopping centre.
- **The creatures got less than the kid, on purpose.** A mini that is already
  two-thirds skull has no room to double; past about 70% the body stops being a
  body and the creature reads as a balloon with feet. Scale each character to a
  *target ratio*, never by a global multiplier.
- **The body shortens when the head grows.** The kid lost 0.08 m of torso and
  0.06 m of leg. A big head on a full-length body reads as wrong; a big head on
  a stumpy body reads as a toy. Nothing else changed about her.

Every model exposes the scale-up as a single module constant called `HEAD`, and
every number inside the head group is written `x * HEAD`. Retuning a character's
head is a one-line change, and the painted face patch — sized from `skullR` —
comes along for free.

### Heads and the isometric camera

The camera looks down at 38°. Past about 55% skull, an upright head presents the
player with the top of a hairstyle and no face at all. Two fixes, and which one
you use depends on whether the character has hair:

- **Hair (the kid):** tip the whole head back ~10° (`HEAD_TILT`) inside a
  `crown` group nested in `head`, so the animator can still rotate `head` on top
  of it. Moving the face patch up instead just slides it under the fringe.
- **No hair (RiPika, Biscuit, the mini):** raise the face patch on the skull with
  the existing `tilt` option on `createFacePatch`. Cheaper, and the patch keeps
  the skull's curvature so the eyes still wrap correctly.

Rules that matter more than the numbers:

- **Head wider than the torso.** If the body is as wide as the head the
  character reads as a lump.
- **Limbs short and fat.** Thin limbs are never cute. Minimum limb radius ~0.06
  on a 1 m creature.
- **Feet oversized.** Big round shoes/paws read as "toy" from the iso camera.
- **Eyes set low and wide** on the skull. Low = baby. Wide = friendly.
- **Nothing is plumb.** Trunks lean a few degrees, ears tilt, tails cant. A
  perfectly symmetrical upright object looks like a placeholder.
- **Squash every sphere.** Uniform spheres look like beach balls; a sphere
  squashed 10–25% on one axis looks sewn and stuffed. Use `blob()`.
- **Break the silhouette.** Every head gets one asymmetric feature — a cowlick,
  a tuft, a bunch — so it is not a perfect circle in outline.

---

## 5. Colour

`src/core/palette.ts` (`PALETTE`) is the world's colour bible and takes
precedence. `art/style/artPalette.ts` (`ART`) **extends** it with character and
prop colours. Never introduce a colour outside these two files, and never
redefine something the world already names — a second definition of "pink stone"
is how a park ends up with two slightly different pinks.

Test for a new colour: *would it look right on a plastic toy?* Bright and
saturated, but softened towards cream rather than white. Never neon. Never
washed out. Never black.

### Markings

Belly patches, spots and blazes are separate meshes laid on the surface. Two
traps, both hit during this run:

1. A patch must **protrude past the body surface**. If its front sits inside the
   body, only the parts that happen to poke through show, and the intersection
   curve reads as a jagged starburst.
2. On an ellipsoid, place it with `stickOnEllipsoid()` (in `balloons.ts`), not by
   eye — `Object3D.lookAt` uses world space and will aim your spot at the floor.

---

### Effects

Effects live in `src/art/effects/` and are the **one** place `MeshBasicMaterial`
is allowed on something you can see through. The rainbow hop ring
(`rainbowRing.ts`) is the reference implementation, and the rules it establishes
apply to every splash, confetti burst and sparkle that follows:

- **Pigment, not light.** Normal blending, never additive. Additive was tried on
  the hop ring first and it blew out to a flat white halo the instant it crossed
  the pale sand path — the rainbow only survived over grass. In a park made of
  painted things, an effect is paint.
- **Colour ramps go in the vertex colours**, baked once into a shared geometry.
  No custom shaders: a shader is one more thing that has to be kept in step with
  the park's lighting, and a gradient is free as an attribute.
- **A fixed pool, allocated at construction.** Never `new` a mesh per trigger.
  A six-year-old will hold the jump button down.
- **Fade on a curve, hold at the start.** A linear fade reads as the effect
  being switched off rather than dissipating.
- Effects are `decal()` — they cast no shadow and catch none — with
  `depthWrite: false` and a `renderOrder` above the world.
- Rainbow colours come from `ART.rainbow`. Six bands, all pulled well towards
  cream. Six is as many as survives being forty pixels wide on a phone.

---

### Icons

Jim, 25 December 2026: *"That icon family looks good, let's use this style
throughout"*. The approved family is `src/core/icons.ts`: a thick ink outline,
rounded shapes, flat palette colours. It is the style for every icon in the game.

- **A game item is shown as a picture of its own model** (`src/ui/thingIcon.ts`).
- **Everything else uses `src/core/icons.ts`.** If the picture you need is not
  there, draw it there in the same style.
- **Never an emoji.** `pnpm run check:thing-icons` fails on one.

## 6. Lighting the art is authored under

Copied from `src/core/Engine.ts` so a sample that looks great in the gallery
looks the same in the game:

- `NeutralToneMapping`, exposure 1. **Not ACES** — ACES desaturates bright
  colours towards white, exactly wrong for a park made of sweets.
- `VSMShadowMap`. Genuinely soft edges, which suits chunky rounded geometry far
  better than hard PCF.
- Hemisphere key (sky `ambientDay`, ground `grass`) + a warm directional sun +
  a cool opposite fill. The ramp handles shape; the fill handles colour
  temperature on the shadow side.

**After dark, lights look lit and colour what is near them** (Jim, 26 December
2026). Bulbs and lanterns have one flare, `src/world/bulbGlow.ts`: use it for any
new light, do not draw another. Fairy lights lay soft pools of their own colour,
`src/world/BulbLight.ts`: strongest on the ground, gentle on people, or a face
goes green. Only the lights right by her cast shadows: bulbs pastel ones, a street
lamp a dark one. The night's own light is low, so that these do the lighting.
The moon casts shadows as the sun does, in the sun's own map.

---

## 7. Contract with builders

**Builder-made and Artist-made assets must be interchangeable.** These are the
exact conventions. Full list in `ASSET_MANIFEST.md`; this is the load-bearing
subset.

Every asset is a **factory function returning a fresh `THREE.Group`**, wrapped in
an `AssetHandle` (`art/style/asset.ts`):

```ts
export interface AssetHandle {
  readonly root: Group;
  /** Total height in metres — the name label goes at `height + 0.42`. */
  readonly height: number;
  update?(dt: number, elapsed: number): void;
  dispose?(): void;
}

export function createThing(options?: ThingOptions): AssetHandle;
```

| Rule | Detail |
| --- | --- |
| **Units** | 1 unit = 1 metre. The player kid is **2.12 m** (`KID_HEIGHT`), **2.97 m** in the tallest hair and hat (`TALLEST_CHILD_HEIGHT`) — both in `src/art/models/kid.ts`. **Import them; never type them** (see §4, and the note in `ASSET_MANIFEST.md`). |
| **Origin** | At the **feet / base**, centred on X and Z. `root.position.y = groundHeight` must seat it with no fudge factor. Balloons are the exception: their origin is the **knot**, where the string is tied; one made with its own string (`createBalloon(kind)`) has it at the **bottom of the string**. |
| **Facing** | Forward is **+Z**. `root.rotation.y = 0` faces the camera in the default view. Rotate the root only. |
| **Scale** | Leave `root.scale` at 1 — it is reserved for gameplay squash-and-stretch. Bake size into geometry. |
| **`height`** | Measure to the **actual top**, including ears and hats. RiPika's is 1.24 (ear tips), not 1.06 (skull). Labels crop otherwise. |
| **Collider** | Anything a child can see, she must not walk through (CLAUDE.md). Nothing derives a collider from a mesh, so the two agree only on purpose: **the radius, half-width or height the collider uses must be the same constant the geometry is built from** — one owner, imported by both — or measured off the built group (`visibleBounds`). Never a second literal typed beside the `addCircle`. The 6 September review found seven colliders that disagree with their own mesh by a hand-typed number (#562), four corner towers with no collider at all (#549), and a deck whose colliders run 90° from its drawn railings (#550). The tell is a literal next to `collision.add*` when the mesh's constant is already in scope. |
| **Shadows** | Solid meshes: `solid(mesh)` (casts + receives). Decals, catchlights, glows, strings: `decal(mesh)` (neither). |
| **Naming** | `root.name` = the asset key: `'ripika'`, `'balloon.corgi'`, `'prop.lollipopTree'`. Parts an animator needs are exposed as typed fields, never looked up by string. |
| **Colour** | Only from `PALETTE` or `ART`. No inline hex in model files. |
| **Randomness** | Seeded `Rng` from `src/core/mathUtils.ts`. **Never `Math.random()`** in a builder — the park must look identical on reload. |
| **Textures** | Canvas-drawn only, cached by key (one exception: the railway bridge's baked maps, below). Budget: face patches 512², decals 256², tiling maps 512², under 40 distinct canvas textures game-wide. Flat colours are material colours, not maps. |
| **Import boundary** | `art/style/bridge.ts` is the **only** file that reaches into `src/`. Everything else imports from it. Relocating `art/style/` → `src/art/` is a one-line change in that one file. |

### Creatures additionally implement

```ts
interface CreatureHandle extends AssetHandle {
  readonly body: Group;   // bob / squash target — everything above ground lives here
  readonly head: Group;   // look-at target; rotating it must not move the body
  readonly limbs: CreatureLimbs | null;
  setExpression(name: Expression): void;
  setWalkPhase(phase01: number, speed01: number): void;
}
```

`setWalkPhase` should call the shared `applyWalk()` so the parade looks like one
family of toys rather than a pile of separately-animated assets. **Assets never
contain follow or AI logic** — the parade system (build step 5) drives them.

### Anchors

Attachment points are empty `Group`s exposed on the handle, never magic offsets:
`hatAnchor` (crown), `holdAnchor` (carried item, in the right hand),
`backpackAnchor` (peeking head).

### Instancing

Trees, bushes and wall segments are the only high-count items and are authored
instancing-friendly: geometry and materials are module-level singletons
(`treeCanopyGeometry()`, `stoneBlockGeometry()`, …). Take those directly for an
`InstancedMesh` with per-instance colour, or call the factory for a one-off.
Never call a factory inside a render loop.

### Primitives vs. authored geometry (e.g. Blender)

Chunky primitive composition — spheres, cylinders, capsules squashed and
combined — is the **preferred** way to build a model, not merely the default:
it is cheap to iterate, trivially hits §1–§4, and needs nothing outside this
repo. Stay with it whenever it can reach the target shape.

It is not an absolute rule, though, and treating it as one is its own
failure mode. **Organic, continuous forms genuinely fight primitive
composition** — hair is the paradigm case: real hair reads as strands, waves
and mass, which a stack of capsules approximates badly, however long you
fight it. For that category, model in Blender instead (31 July 2026 ruling).

**Characters and creatures are never primitive compositions** (2 December 2026
ruling). Anything with a face is modelled in Blender, and so is every variant
of it. See CLAUDE.md, "Characters are modelled in Blender". The preference for
primitives above applies to props and architecture only.

An authored asset gets **no exemption from anything else in this contract**.
It must still look like it came off this pipeline, not visited from another
game: chunky and rounded per §1, the four-band toon ramp or the §2 material
table (no realistic shading, no surface micro-detail), the house palette
only, never photoreal; its line is drawn for it (Outlines, §2). And
it is wrapped in the exact same `AssetHandle` factory function as everything
above: origin at the base, `height` to the true top, seeded randomness if
any is needed. The only thing that changed is where the vertices came from.

**A painted face on an authored surface follows §3's governing rule too:**
bake it into the surface's own UV mapping rather than a second mesh that has
to independently agree with the first's geometry (31 July 2026, after the
RiPika/Trilla hood faces went invisible when a hand-rolled second mesh was
wound the wrong way round — see CLAUDE.md). And it still has to look like
flat appliqué that could have been geometry, not a texture doing shading's
job — §3's rule on that is not relaxed just because the base mesh is
authored.

### The railway bridge's authored textures (an exception, 7 December 2026)

The **Textures** row above says canvas-drawn only. One asset is excepted: the
railway bridge (`src/art/models/bridgeShell.ts`, ASSET_MANIFEST #48) carries
two images **baked by its Blender build script** inside its `.glb` — a 512²
tiling grain and a 512² tiling normal map — rather than canvases painted at
runtime. Jim's ruling of 7 December 2026: one bridge model, authored once in
Blender with its stonework in the surface, **keeping its soft normal-map
swells**. A canvas cannot carry that model's normal map, and a texture painted
in a second place from the surface it lies on is exactly the two-owner drift
this file warns against.

What the exception does **not** relax:

- **The stones are geometry.** Every course, voussoir, quoin and coping block
  is cut into the mesh; the textures only dress the stone faces they sit on.
- **The house palette.** The grain is near-white (a 7% spread); the hue is the
  per-stone vertex colour, and those tones are read from `PALETTE.stonePink*`.
- **The toon ramp.** The material is `toonMaterial()`. The normal map is a few
  broad, gentle swells per stone (slope 0.12), because under the four-band ramp
  any finer detail breaks into hard-edged blotches as the sun crosses a band
  edge.
- **The budget.** Both maps are 512², the tiling-map size, shipped as lossy
  WebP (10 KB the pair), and the bridge is one draw call per crossing.

A second asset wanting the same exception needs its own ruling from Jim; this
is not a precedent for baking textures generally.

### Two surfaces in the same plane will flicker

**Never leave two faces occupying the same plane.** The depth buffer cannot
choose between them, so which one wins changes as the camera moves and the
seam strobes. It looks like a rendering bug in the engine; it is a modelling
mistake, and it has bitten this game repeatedly — the castle roof's floor
edges against its walls (#467) is only the most recent.

It shows up wherever two builders meet: a floor plate and the wall rising from
its edge, a decal on a slab, a patch laid over paving, two quads from
different factories that happen to agree.

**Fix it by removing the hidden face, not by nudging one surface.** Where a
floor meets a wall, the floor's edge is never seen — so do not draw it. A
stand-off offset is a number somebody has to maintain, and it goes stale the
moment either surface moves; geometry that is never visible is free to delete
and stays deleted.

This is the same disease as the hood-face defect in `CLAUDE.md`: a second
surface whose position has to track a first one. The cure is the same — have
one surface.

**And it is now a check you can run, not a rule you have to remember:**

```
pnpm run check:coplanar              # its own workflow, NOT in `pnpm run check`
pnpm run check:coplanar -- --verbose # the whole backlog, worst first
```

`check:coplanar` buckets every world-space triangle in the game by its plane
and reports where two different meshes cover the same area of one. Three things
about it are worth knowing before you read its output:

- **It looks at every space, not just the park, on every seed a child can be
  given.** The castle's floors and the hotel's rooms are hundreds of metres
  away at their own origins; the sweep files each finding under whatever
  `world/spaces.ts` says it is standing in, and sweeps the garden across every
  seed in `parkSeedPool.ts`'s `SUPPORTED_PARK_SEEDS`, each at the restart
  `acceptedRestarts.ts` recorded — every park the game ships. A room added tomorrow is swept the day it exists.
- **It only reports faces that point the same way, and the way the camera
  looks.** Two coplanar faces back to back never fight — culling draws one —
  and the rig has one angle forever, so this is decided rather than guessed.
  Anything buried where no camera can reach it is still listed, but ranked
  last.
- **It reports two tolerances and you must say which you mean.** *Fighting
  now* is under 0.1 mm; *one edit away* is a maintained stand-off under 1 cm,
  which is a smell in itself for the reason two paragraphs up. On the park
  today that is 112 and 169.

It **ratchets**: `scripts/coplanar-baseline.mts` records the 281 seams that
already existed when it was written, and only a new or worse one fails. Do not
add an entry to make it pass — an entry means "this was already wrong", and a
new finding means you have just made another one.

---

### A solid publishes its own radius; the collider asks it

**If a child can see it and lean on it, its collider and its mesh must be built
from one number — and that number belongs to the solid, not to either of them.**

Issue #549 is the worked example. The castle's four corner turrets had **no
collider at all**, so a child walked into 2.2 m of drawn stone and out the other
side. Writing one found the real fault underneath: `TOWER_RADIUS *
TOWER_BASE_FLARE` was being computed in **three separate places** —
`castleMasonry.ts`'s `CylinderGeometry`, `CASTLE_TURRET_FOOTPRINT_RADIUS`, and
`CASTLE_TOWERS`'s `radiusBottom` — and **the mesh did not read the solid at
all.** They agreed only because three copies of one expression happened to be
typed identically. Re-flare the turret and the drawn stone moves while the
collider and the ride that routes around it stay put.

So:

- **The solid owns the number.** `CASTLE_TURRET_BASE_RADIUS` is defined once;
  the geometry, the collider and the layout all ask it. Nothing recomputes the
  product, and a comment promising two numbers agree is not a mechanism.
- **A faceted solid of revolution gives its collider the *circumradius*.** The
  turret shaft is a 16-segment cylinder, and a 16-gon's flats sit at
  `cos(π/16)` = **0.98079** of its circumradius. Taking the circumradius holds a
  child at most 43 mm proud of a flat face and **never inside drawn stone**;
  taking the flat radius would let her into the corners. Round up, always.
- **Take the radius at the height she can actually reach**, not the widest the
  object ever is. Measured off the built mesh, the turret shaft spans y
  0.73–11.33 at radius **2.2140**, and its roof cone spans y 11.33–15.53 at
  **2.4500**. The cone is the wider number and it starts ten metres over her
  head — using it would have stood her 0.236 m off visible stone, which is an
  invisible wall, the same mesh-versus-collider disagreement pointed the other
  way (#562).
- **Prefer a hull to a box for anything round.** A box has corners a child
  catches on, and a mesh collider is a shell round a hollow middle that a mover
  inside is never pushed out of; a hull of the drawn shape is filled and
  follows it, so it has no inside to be trapped in.
- **`topIsAbsolute` only when the answer really differs with height.** The
  turret shaft *narrows* upward (2.2140 at its foot, 2.0500 at its top), so the
  widest stone a child can reach is at her feet and one radius covers every
  height. A banded collider there would be machinery with nothing to do. It
  earns its place on a knee-high prop — solid to feet on the floor, air to feet
  mid-jump (`hotel/place.ts`).

**And the solid's extent is not only the collider's business.** The same #549
omission existed one level out: the castle's *layout* footprint was the
rectangle the turrets stand outside, so on three of the sixteen pool seeds the
solver put the castle's own doormat and path spur **inside a tower**. Anything
that asks "how far does this reach?" — collision, path routing, scenery
exclusion, plot packing — must get the answer from the same owner.

**Prove it by marching, not by reading the collider list.** Assert that
`addCircle` was called and you have proved a call was made. March a
player-sized body at the thing from many bearings at more than one stride —
including `PLAYER_LONGEST_STEP`, because a gap you cannot walk into at 5 cm a
step you may still tunnel into at full sprint — and assert where it stops.
`check:castle-towers` and `check:hotel`'s probe 22 are the pattern, and both
carry a control at each end: a march at known-solid stone and a march across
known-open lawn, so a green run cannot mean the instrument was never
consulting collision.

---

## 8. Quick checklist before you commit an asset

- [ ] The `modelling` skill (`.claude/skills/modelling/SKILL.md`) read first:
      triangles chosen by size on screen, times the copies, with a plan for
      when it is far away
- [ ] Origin at the base, facing +Z, `root.scale` untouched
- [ ] `height` measured to the true top, ears and all — and **re-measured** if
      you touched the head, or the name label will sit in the character's hair
- [ ] Head scale expressed as a single `HEAD` constant, ratio checked against §4
- [ ] Eyes at least 0.10 of the face patch, two catchlights, blush present
- [ ] Has its line (`check:ink`), and no small part is filled in by it
- [ ] Every sphere squashed; one asymmetric feature on the head
- [ ] Markings protrude past the surface
- [ ] No two faces share a plane — the hidden one is deleted, not offset.
      **`pnpm run check:coplanar` answers this**; a rule nobody can run is a
      rule that rots, and this one did, three reports in one week
- [ ] If a child can lean on it, it has a collider built from the **solid's
      own published radius** — not a second copy of the number, and the
      circumradius if the mesh is faceted. **Marched at, not asserted**: a
      probe from many bearings at more than one stride, with a control at each
      end (`scripts/check-castle-towers.mts` is the pattern)
- [ ] If it moves because of weight, wind, water or a push, the physics engine
      moves it: CLAUDE.md, "Use real physics where possible"
- [ ] No `Math.random()`, no inline hex, no `MeshBasicMaterial` on a solid
- [ ] Looked at it in `/art-samples.html` at gameplay distance, not just close up
