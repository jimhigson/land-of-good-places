# Asset Manifest — Land of Good Places

Draft 1, by the Artist. **This is a negotiation document** — Architect and Builder
should edit priorities freely. Derived from `GAME_DESIGN.md`.

Style rules for every item live in `ART_DIRECTION.md`. Reference implementations
of the P0 characters live in `art/models/` and are visible in `art-samples.html`.

---

## The shared contract (applies to EVERY asset)

Every visual asset is a **factory function** that returns a fresh `THREE.Group`.
No classes unless the thing animates itself; no singletons; no shared mutable
geometry across instances that need different colours.

```ts
export interface AssetHandle {
  /** Root group. Parent it anywhere. */
  readonly root: THREE.Group;
  /** Total height in world units (metres). Used to place name labels. */
  readonly height: number;
  /** Called once per frame by whoever owns it. Optional. */
  update?(dt: number, elapsed: number): void;
  /** Frees geometry/materials this asset created. Optional but preferred. */
  dispose?(): void;
}

export function createThing(options?: ThingOptions): AssetHandle;
```

| Convention | Rule |
| --- | --- |
| **Units** | 1 unit = 1 metre. The player kid is **2.12 m** tall (`KID_HEIGHT`, `src/art/models/kid.ts`), and **2.97 m** in the tallest hair and hat (`TALLEST_CHILD_HEIGHT`, same file). **Import them; never type them.** |
| **Origin** | At the **feet / base**, centred on X and Z. `root.position.y = groundHeight` must sit it on the ground with no fudge. |
| **Facing** | Forward is **+Z**. `root.rotation.y = 0` means "looking at the camera in the default 45° iso view". Rotate the root only. |
| **Up** | +Y. Nothing is authored lying down. |
| **Scale** | `root.scale` left at 1. Bake size into the geometry so callers can use scale for squash-and-stretch. |
| **Shadows** | Every solid mesh sets `castShadow = true; receiveShadow = true`. Face decals, eye shines and glow sprites set both `false`. |
| **Naming** | `root.name` = the asset key, e.g. `'ripika'`, `'balloon.corgi'`, `'prop.lollipopTree'`. Sub-parts an animator needs are exposed as named fields, not looked up by string. |
| **Colour** | Only via `PALETTE` (`src/core/palette.ts`) or `ART.*` (`art/style/artPalette.ts`). No inline hex in model files. |
| **Materials** | `toonMaterial()` / `softMaterial()` from `art/style/materials.ts`. Never `MeshBasicMaterial` for anything solid. |
| **Randomness** | Seeded `Rng` from `src/core/mathUtils.ts`. Never `Math.random()` in a builder — the park must look the same on reload. |
| **Textures** | Canvas-drawn only, cached by key (follow `src/core/textures.ts`). Budget below. |

> **Both numbers were wrong here until 29 August 2026**, and this table said
> **1.86 m** — the pre-restyle height, which `ART_DIRECTION.md` §4 had already
> recorded as superseded on the same day the models grew. Nothing detected it,
> because a wrong number in a contract is not a failing test; it is a fact
> everyone builds on.
>
> It did real damage. A Blender render script typed the same 1.86 into the
> **scale post** its author stands beside every asset to judge its size — so the
> reference object in the picture was a quarter too short, and every human and
> agent who looked at those renders drew a confident wrong conclusion. A 2.60 m
> suit of armour was judged "towering" while actually being **shorter than a
> child in a tall hat**.
>
> The rule that follows is not "be careful with this number". It is: **an asset
> script must read a height out of `src/art/models/kid.ts` at build time, the
> way `art/blend/hotel_build.py` already reads `TALLEST_CHILD_HEIGHT` and
> `RIDER_HEADROOM`.** A typed copy in a `.py` file is invisible to `tsc`, to
> every check, and to the reader of the picture it distorts.

**Texture budget:** face patches 512², body/decal maps 256², tiling world maps
512² max, sign boards 512×288. Target: under 40 distinct canvas textures in the
whole game. Anything that is a flat colour must be a material colour, not a map.

**One stated exception: the library's picture-book reader**
(`src/world/library/reader/`, #717). Each face of an open book is one
**768×1024** canvas texture — the picture and its sentence painted together,
because a page is one surface (`pageFaces.ts`) — sized so the TEXT RULE's
minimum still holds at the page's real height on screen. At most **eight** are
live, and only while a book is open: closing it disposes every one, along with
the rendered pictures behind them (672×576 canvases, one book's worth at most).
They are not cached by key, and none exists while a child is walking about.

**Animation hooks every creature exposes** (so the parade, the rides and Mayhem
can drive any of them with one bit of code):

```ts
interface CreatureHandle extends AssetHandle {
  readonly body: THREE.Group;    // bob / squash target
  readonly head: THREE.Group;    // look-at target
  readonly limbs: { leftArm; rightArm; leftLeg; rightLeg } | null;
  setExpression(name: ExpressionName): void;   // 'neutral' | 'blink' | 'happy' | 'surprised' | 'sad' | 'frown'
  setWalkPhase(phase01: number, speed01: number): void;
}
```

---

## P0 — needed for the next build steps (parade, shops, character select)

| # | Asset | Cx | Notes / interface |
| --- | --- | --- | --- |
| 1 | **Player kid** (`createKid`) | M | Already exists as `src/entities/CharacterModel.ts`. Artist proposes a **restyle in place** (toon material + canvas face + outline), same public API, plus `setSkinColour`, `setExpression`. 1.86 m. |
| 2 | **RiPika** | M | Electric yellow mouse. 1.05 m. Roams the park, rides dodgems, joins the parade, has a Space variant (helmet + tiny jetpack). |
| 3 | **Biscuit** | M | Teddy bear, red jumper, two hearts. 0.95 m. Parade + toy shop shelf + bedroom shelf. |
| 4 | **Balloon: dalmatian pup** | S | A teardrop of 0.93 m with a tied knot, stood on the knot; string separate. See 64. |
| 5 | **Balloon: flying corgi** | S | Pink flying goggles, tiny wings; the same teardrop. Grants high jump + slow fall. |
| 6 | **Balloon: Chicken-looter** | S | White + red chicken. Also needs a **walking** variant for Mayhem (P1). |
| 7 | **Mini** (Mayhem) | S | Lilac gremlin, 0.55 m. Needs `leg-grab` pose + a shout expression. |
| 8 | **Lollipop tree** | S | Exists in `src/world/Scenery.ts`. Artist proposes a variant set: `plain`, `blossom`, `fruit`, `tall`. Seeded. |
| 9 | **Pink stone wall segment** | S | Exists in `src/world/Scenery.ts`. Needs a **capped/coping** top and corner + gateway pieces. |
| 10 | **Wooden wall segment** | S | Three heights (0.8 / 1.4 / 2.2 m) for hide-and-seek. |
| 11 | **Name-label pill** | S | Exists (`src/ui/NameLabel.ts`). Reused verbatim for every creature. |

## P1 — shops, rides, collection

| # | Asset | Cx | Notes |
| --- | --- | --- | --- |
| 12 | Shop kiosk shell (7 skins) | L | One chunky building shell + swappable awning colour and counter props, under a flat name board with a picture either side (`nameBoard.ts`, shared with the ride signs; no product models on the roofs: Jim, 27 Dec 2026). Toy / balloon / candy floss / ice cream / hat / sticker+pet / surprise egg. |
| 13 | Ferris wheel | L | A sun for a hub, 8 rays, 8 space cars, stars that light at night (74). |
| 14 | Dodgem car + arena | M | Car ~1.3 m, chunky bumper torus, pole + ceiling grid. Plus the **fake wooden tree** (wobble + apples + leaves + surprised bird). |
| 15 | Water gun + splash FX | M | Very big water gun prop; splash sprites; drippy-hair overlay; rainbow arc. |
| 16 | Wishing fountain | M | Exists (`src/world/Fountain.ts`). Wants a coin + sparkle burst. |
| 17 | Building exterior + floors | L | Tall pastel tower, glass lift shaft, escalators, stairs, trampoline. (The floating bubble was removed on 30 August 2026, issue #377.) |
| 18 | Ginormous slide + ball pit | L | Swept tube; ball pit = instanced spheres. |
| 19 | Candy floss / ice cream / egg / hat / sticker items | M | ~24 small held props. All ≤ 0.3 m, all with the same `heldOffset`. |
| 20 | Pet followers (bunny, kitten, mouse) | M | Also the "cute animal" player options — one rig, three skins. |
| 21 | Hats (8+) | S | Mount to `head` via a `hatAnchor` empty at the crown. |
| 22 | Backpack + peeking heads | M | Five shapes in `art/models/backpacks.ts` (`satchel`, `bubble`, `heart`, `ripikaHead`, `trillaHead`), chosen in the creator and rolled per NPC. Tagged per kind like hair, not built as separate assets — a bag is part of the body, never bought. The peek slot is `backpackAnchor`, which moves to the mouth of the shape worn. |
| 22b | Jet pack | S | `art/models/jetpack.ts`. Built like a hat, not like a backpack (it is sold, displayed and swapped), so it is a factory + anchor rather than a tagged-part rig. Origin is the **mount point on the back**, so `jetpackAnchor.add(pack.root)` needs no offset maths; `check:assets` knows the `gear.` prefix alongside `hat.`. `createJetpack(scale)` shrinks it for a follower, and `setThrust(0..1)` lights the painted flames. Hides the wearer's own bag while it is on. |
| 23 | Cute-o-dex + bedroom shelves | M | UI-adjacent; needs consistent 3D icon renders. |

## P2 — space show, Mayhem dressing, polish

| # | Asset | Cx | Notes |
| --- | --- | --- | --- |
| 24 | Space set: Earth, Moon, planets, stars | M | Seen from the top of the wheel. |
| 25 | Alien + flying saucer | S | Waves. |
| 26 | Space RiPika (helmet variant) | S | Reuses RiPika + helmet + tether. |
| 27 | Confetti / hearts / sparkles / splash particles | S | **The only billboard sprites in the game.** One shared `Points`/sprite pool. |
| 28 | Surprise eggs + crack FX | S | |
| 29 | Mayhem dressing | M | Boarded shops, bare tree stumps, warning signs, damaged dodgems. |
| 30 | Photo-mode frame | S | 2D overlay, cute border. |
| 31 | Coin | S | Dropped on death, stolen by Chicken-looter. |

---

## Authored geometry — the Blender kits

Most of this game is built from primitives in TypeScript. A few things are not,
because they are *architecture* rather than props: shapes with tracery, mitres,
mouldings and coursed stone that a `BoxGeometry` cannot express and a reader
cannot follow. Those are modelled in Blender, exported to glTF. The game
fetches the `.glb` itself (`src/core/modelFile.ts`); `pnpm run models` cuts the
two big kits into the half the park needs and the half their rooms need, and
holds every file to its budget (`scripts/lib/modelBudgets.mts`).

**The Python is the authoring source. The `.blend` is a build artefact.** Edit
`art/blend/<kit>_build.py` and re-run; never open the `.blend` and save over it,
because the next run will discard whatever you did. `art/blend/blendkit.py` is
the shared toolkit — primitives, scene plumbing, planar UVs, and `ts_const`,
which reads a number out of the game's TypeScript rather than letting a Blender
script keep its own copy of it.

**Not every kit uses it yet, and that is a known debt rather than a choice.**
`blendkit.py` arrived with the castle (29 August 2026); `hotel_build.py`
predates it and carries its own `ts_const`, `reset_scene`, `emit` and `box`
(so did the bridge stone kit's, until the kit was removed on 7 Dec 2026). Two
copies of the same four functions is this repo's most common bug in its purest
form. It was left alone deliberately — it has a shipped `.glb` whose bytes are
asserted by its `pack:` step, so re-pointing it means re-verifying a binary
for no visible change — but **a new kit must import `blendkit`, never copy
from a neighbour.** Folding it in is worth doing on its own PR, where the only
question asked is whether the bytes still match.

| Kit | Build | Bytes | What it is |
| --- | --- | --- | --- |
| `kid.glb` | `npm run blend:kid` | — | the child rig, round-tripped; since 29 December 2026 `pnpm run export:kid` writes it, with the shirt's rim (`collar`) built in Sculta (`art/sculta/shirt_rim.sculta`) |
| `cart.glb` | `npm run blend:cart` | — | the rail-race cart |
| `duckbar.glb` | `npm run blend:duckbar` | — | the duck bar |
| `hotel.glb` | `npm run blend:hotel` | 640 KB | the hotel's 19 interior factories |
| `bridgeShell.glb` | `pnpm run blend:bridge-shell` | 567 KB | the railway bridge: one canonical model, bent onto every crossing by the game — 14 850 triangles under a 512² grain and normal map, and its far level, 1 492 triangles under a baked 1024×512 colour and normal atlas (#48) |
| `castle.glb` | `npm run blend:castle` | 128 KB | the castle interior, batch 1 — 23 nodes, 4 342 triangles |
| `gateArch.glb` | `pnpm run blend:gate-arch` | 63 KB | the park's entrance arch — 5 nodes, 2 492 triangles |
| `reptileHouse.glb` | `pnpm run blend:reptile-house` | 260 KB | the Reptile House's exterior, "Sunny" — 12 nodes, 10 424 triangles |
| `reptileCases.glb` | `pnpm run blend:reptile-cases` | 154 KB | the Reptile House's enclosure masonry — 16 nodes, 5 674 triangles |
| `reptilePlants.glb` | `pnpm run blend:reptile-plants` | 171 KB | the Reptile House's plant kit — 23 nodes, 5 518 triangles |
| `reptileCreatures.glb` | `pnpm run blend:reptile-creatures` | 124 KB | the Reptile House's creature parts — 13 nodes, 4 452 triangles |
| `reptileNoodle.glb` | `pnpm run blend:reptile-noodle` | 112 KB | Noodle the python and her rock — 8 nodes, 4 982 triangles |
| `reptileStall.glb` | `pnpm run blend:reptile-stall` | 73 KB | Scales & Tails' dressing and the Noodle-o-meter — 17 nodes, 2 449 triangles |
| `library.glb` | `pnpm run blend:library` | 439 KB | the Library kit (#715): building, furniture, books, owl, dragon, cat — 65 nodes, 18 568 triangles |
| `displayBook.glb` | `pnpm run sculpt:display-book` (Sculta, not Blender) | 183 KB | a big book on its stand, cover out, for the Library's shelves — 5 nodes, 124 triangles, and one sheet of every book's cover, bright and as it looks once read |
| `storyProps.glb` | `pnpm run blend:story-props` | 449 KB | the story-props kit: every prop the six chapter books' pictures need that the park had no model for — 31 assets, 61 nodes, 17 232 triangles |
| `libraryDen.glb` | `pnpm run blend:library-den` | 80 KB | the Library's secret den kit (#719, Library v2): the den's room, a wall lantern, the pull book — 14 nodes, 2 748 triangles |
| `arcade.glb` | `pnpm run blend:arcade` | 167 KB | the video game arcade's exterior (#791), a giant walk-in arcade cabinet — 28 nodes, 6 026 triangles |
| `arcadeRoom.glb` | `pnpm run blend:arcade` | 256 KB | the arcade's room and its four cabinet models, Keeb-Kerb's included (#791) — 55 nodes, 7 488 triangles |
| `cruiserCar.glb` | `node … scripts/build-cruiser-car.mts` (Sculta, not Blender) | 78 KB | the Sky Cruiser's car (#49) — 4 nodes, 3 274 triangles |
| `fastCar.glb` | `node … scripts/build-fast-car.mts` (Sculta, not Blender) | 81 KB | the fast rollercoaster's train (#61) — 10 nodes, 2 414 triangles |
| `logFlume.glb` | `pnpm run sculpt:log-flume` (Sculta, not Blender) | 211 KB | the log flume's kit (#62): the log, its duck, a length of channel, the lift's belt, the winding house, the beaver and its post — 22 nodes |
| `railwayTrack.glb` | `node … scripts/build-railway-track.mts` (Sculta) | 11 KB (packed 5.6 KB) | the park railway's track pieces (#51): rail head and foot, a length of the stone bed, a sleeper, a stone — 5 nodes, 116 triangles |
| `dragonsBook.glb` | `pnpm run sculpt:dragons-book` (Sculta) | 221 KB | the dragon's long book on its stand, and eleven small things from its story — 31 nodes |
| `catBus.glb` | `pnpm run sculpt:cat-bus` (Sculta, not Blender) | 112 KB (sent as 62 KB) | the cat bus: coat, head, lining, floor, door and its lining, glass, an ear, a wheel and its hub, a seat and a paw's bean — 14 nodes; 18,394 triangles in 14 draws once built. Sizes: `src/world/entrance/catBusSize.ts` |
| `slideSteps.glb` | `pnpm run sculpt:slide-steps` (Sculta) | 44 KB | the steps up to the ginormous slide's start (#59): stringers, platform, rails, a tread, a baluster, a pole and its foot — 7 nodes |
| `railRaceStation.glb` | `pnpm run blend:rail-race-station` | 143 KB | the Rail Race station: five back-and-forth flights up a tower, a bridge over the boundary wall, the platform at the park's edge; a node per flight, landing and level of railings, so each can fade and be solid on its own; each flight one solid, treads on top and a smooth soffit under — 22 nodes, 2 844 triangles |
| `spookyHouse.glb` | `pnpm run blend:spooky-house` | 175 KB | the Spooky House's outside, a purple haunted house after its map icon — 12 nodes, 5 024 triangles |
| `keebHouse.glb` | `pnpm run sculpt:keeb-house` (Sculta) | 85 KB | the outside of Keeb-Kerb's house: dome, arch, stone ring, door, window, chimney, grass — 16 nodes, 2 536 triangles; fetched when she is near |
| `mallStalls.glb` | `pnpm run sculpt:mall-stalls` (Sculta) | 417 KB | the castle mall's eight stalls: the frame they share and what each has of its own; fetched with the castle |
| `spaceAlien.glb` | `pnpm run sculpt:space-alien` (Sculta) | 75 KB | the alien of the Space Ferris Wheel and its flying saucer: suit, one hand and cuff (the game mirrors them), head, ears, feelers, hull — 11 nodes; bent on bones by `src/art/models/spaceAlien.ts` |
| `chipStall.glb` | `pnpm run sculpt:chip-stall` (Sculta) | 103 KB | the chips stall, the carton she eats from and the four bottles as seen from the path — 1 788, 172 and 134 triangles; fetched with the park |
| `sauceBottles.glb` | `pnpm run sculpt:sauce-bottles` (Sculta) | 41 KB | ketchup, mayo, spicy sauce and salt for the chips — 236, 176, 172 and 216 triangles; fetched as she comes within 9 m of it |
| `keebDinner.glb` | `pnpm run sculpt:keeb-house` (Sculta) | 338 KB | his dinner: the round room, its furniture, the dishes, the tablecloth, the biscuit and her pets' bit of it — 78 nodes, 9 176 triangles; fetched when dinner opens |
| `keebStories.glb` | `pnpm run sculpt:keeb-stories` (Sculta) | 790 KB | what his other stories are told with: toys and their one-piece toy box, a pie he fits in whole, before and after it breaks, a cake, what is left of it and her pets' bit, his disguises, a blanket, fizzy juice; fetched when she goes into his house |
| `wardrobe.glb` | `pnpm run sculpt:wardrobe` (Sculta) | 521 KB (174 KB sent) | her walk-in wardrobe, painted, with the game's own ten hats, eight shirts, three skirts, four pairs of shoes and two bags in it, and its two doors — 19 416 triangles, drawn as three meshes; fetched with the hotel's rooms. Run it again when one of those clothes changes |
| `pets.glb` | `pnpm run blend:pets` | 79 KB | the pets (#56): the bunny's, kitten's and mouse's shared plush body and head, and each one's ears and tail; Trilla's curl and feet; RiPika's body, limbs, ears, tuft and tail (both their skulls are the shared head); the wardrobe's attach points — 26 nodes and 13 empties, 7 982 triangles, quantized, stripped |
| `axolotlPet.glb` | `pnpm run sculpt:axolotl-pet` (Sculta) | 87 KB | the axolotl from the fountain (#1070), a pet: skin, fin, tummy, one leg, head, three gills — 6 108 triangles as assembled; a lazy chunk of its own |
| `petClothes.glb` | `pnpm run lighten:pet-clothes` | 162 KB | the pets' clothes (#57): three jackets and two dresses for the critters and RiPika, three pairs of shoes for the critters, Trilla and RiPika — 38 nodes, 13 199 triangles, quantized, normals derived at load; a lazy chunk of its own, outside the boot set |
| `petHats.glb` | `pnpm run sculpt:pet-hats` (Sculta) | 52 KB | the pets' four hats, for a head one unit wide — 8 nodes, 1 816 triangles; fetched with their clothes |

**Two shapes of kit, and the difference matters.** Some are *models* a placer
puts down whole (the castle's furniture, the hotel's fittings); some are **kits
of repeating units a generator assembles itself** (the bridge stonework). Both
obey the shared contract above — metres, origin at the base centred on X/Z, +Z
forward, +Y up, `scale` 1, size baked into the geometry, one named node per
part — and both ship through the same `.glb` pipeline. They differ only in who
decides where the pieces go. (A third shape now exists: **one model the game
bends** onto each place it stands — the railway bridge, #48.)

### 32 — Bridge stonework (removed 7 Dec 2026)

The coping, voussoir and keystone kit (`bridgeStones.glb`) that
`bridgeStonework.ts` laid along each bridge's parapets and round its tunnel
mouths. Removed with the swept shell it was laid on: the bridge is now one
closed model with its stonework cut into its one surface, bent by the game
onto every crossing — see #48. The proportions Jim approved on 29 August 2026
are kept in `art/blend/bridge_shell_constants.py`.

### 33 — Castle interior, batch 1 (issue #363)

Ten assets, built for the castle-interior Engineer against a written size
contract: **armour, plinth, tapestry, tapestry rail, sconce, throne, table,
bench, feast props, chest.** `art/blend/castle_build.py` is the source;
`HANDOFF-castle-assets.md` §2 is the reconciliation log — the measured sizes,
`SCONCE_CUP_OFFSET`, `TABLE_TOP`, `BENCH_SEAT` and the armour's keep-out radius,
each one measured off the built mesh and printed on every run.

Three rules this kit is built to, all of them learned from something that went
wrong before:

- **The GLB carries geometry and nothing else.** No colour, no material, no
  texture. `castleAssets.ts` owns every colour in a `STYLES` table keyed by node
  name, and a node with no entry throws at load rather than rendering grey.
  A `.glb` that carries its own colours is a second palette nobody can grep.
- **Nothing is measured twice.** Every size in the contract is asserted against
  the emitted vertices, so the document and the mesh cannot drift apart in
  silence — which is this repo's most common bug, and the reason the Engineer's
  own check re-derives the same numbers independently. It is the same rule the
  bridge kit follows with `ts_const`, pointed the other way: there, the
  TypeScript owns the number and Blender reads it; here, the mesh owns the
  number and both documents are checked against it.
- **`npm run render:castle` reads the geometry from the `.blend` and the colours
  from `castleAssets.ts`, and copies neither.** It writes review pictures to
  `art/renders/castle/`. This exists because the bridge kit's *build* script
  read its constants from TypeScript properly while its *render* script
  hand-copied them: the two drifted, and five committed renders were of a bridge
  that was not on the branch. A picture of the wrong thing is exactly as
  convincing as a picture of the right one, so no renderer here gets its own
  copy of anything.

**Look at the renders.** Four faults in batch 1 passed every assertion and were
obvious the moment somebody looked: a sword modelled *through* the skirt it hung
beside, a tapestry whose depth allowance made it a flat rectangle, a throne that
read as an armchair, and one render that was a picture of its own preview floor.
A build can prove an asset is the right size. Only a picture can say whether it
is the right shape.

---

## Open questions for the Architect / Builder

1. **Material switch.** Artist recommends `MeshToonMaterial` + a shared 4-step
   gradient ramp for all *toy* objects (characters, props, buildings, rides) and
   keeping `MeshStandardMaterial` for terrain / water / glass. That changes
   existing `softMaterial()` call sites in `Scenery`, `Fountain`,
   `CharacterModel`. Is a one-shot swap acceptable, or should toon be opt-in for
   new assets only?
2. **Where does shared art code live?** Artist proposes moving
   `art/style/{materials,faces,artPalette}.ts` into `src/art/` once the Builder
   is out of those files, so the game can import it. Say the word and the Artist
   will hand over a patch rather than editing.
3. **Faces.** Artist replaces geometric eyes with a **canvas face patch** (a
   curved shell hugging the head). Big win: blinking and expressions are a
   texture swap, and eyes can be much larger and more expressive than spheres
   allow. Confirm the Builder is happy for `CharacterModel` to change internals.
4. **Parade / follow interface.** Who owns it? Artist assumes every creature is
   just an `AssetHandle` and the parade system drives `setWalkPhase`.
5. **What does the Builder need first?** Artist will hand over finished model
   files in the order you name. Current default order: RiPika, Biscuit, kid
   restyle, three balloons, mini.
6. **Instancing.** Trees/bushes/wall segments are the only high-count items.
   Should the Artist author them as `InstancedMesh`-friendly (one geometry, one
   material, per-instance colour) or is per-object fine at current counts?

### 34 — The park entrance arch (`src/art/models/gateArch.ts`)

Nodes: `gate-arch-piers`, `gate-arch-band`, `gate-arch-bobbles`,
`gate-arch-sign`, `gate-arch-medallion`. The gate over the park's main entrance
— Jim, 2026-09-03: *"a decorative arch, designed in Blender, with a project
logo of a ferris wheel and 'LAND OF GOOD PLACES' written onto it"*, and on the
logo: *"yeah it is fine to just be a texture for the design"*.

`art/blend/gate_arch_build.py` → `art/blend/gateArch.blend` →
`art/blend/gate_arch_export.py` → `src/art/assets/gateArch.glb` →
`gateArch.glb`. `createGateArch()` assembles all five nodes at one origin —
**the middle of the gateway, on the ground**, facing **+Z, which is out of the
park at the arriving child**. Renders: `art/renders/gate-arch-{walk-up,
walk-up-near,iso,three-quarter,logo,under,from-inside}.png`, by
`pnpm run render:gate-arch`.

Measured on the built mesh, printed by every build run: **8.16 m** to the top
of the roundel, a **7.00 m** clear opening between the piers, and **0.630 m**
of headroom over `TALLEST_CHILD_HEIGHT` under the sign plank.

**Collider: two circles, one per pier, radius 0.80 m at
`x = ±ENTRANCE_GATE_HALF_WIDTH`, and nothing else.** Everything else in the
asset is over 3.5 m up. `GATE_ARCH_PIER_KEEP_OUT` and `GATE_ARCH_CLEAR_WIDTH`
are derived from the shipped vertices so a placer never types either.

Three things this kit is built to:

- **The gateway's numbers belong to the game.** `ENTRANCE_GATE_HALF_WIDTH`,
  `ENTRANCE_GATE_POST_HEIGHT` and `TALLEST_CHILD_HEIGHT` are read with
  `ts_const` at build time, and `gateArch.ts` re-measures the shipped mesh
  against the same constants **at load** and throws. A rigid `.glb` of a gateway
  the park sizes for itself can go stale; it must not go stale quietly.
- **The lettering and the logo are painted into the arch's own UV space**, on
  the only two nodes that carry UVs. No second mesh tracking a first one's
  surface (`src/art/models/CLAUDE.md`).
- **One renderer, of the real thing.** `scripts/render-gate-arch.mts` drives
  headless Chromium over `gate-arch.html`, which imports `createGateArch()` and
  a real `createKid()` for scale. A Blender render could only show the shape, or
  else keep a second copy of the painting code — which is §32's bug exactly.

**Two traps found by looking at the picture, both invisible to every
assertion.** Worth knowing before painting the next authored surface:

- **UVs authored in Blender arrive with `v` inverted.** The exporter writes
  `1 − v`, because glTF's texture origin is top-left and Blender's is
  bottom-left. The sign shipped upside down and the mesh, the canvas and the UV
  layout were each individually correct.
- **`blendkit.revolve` cannot carry a painted surface.** Its profile closes on
  the axis, leaving degenerate faces at each pole; `Part.emit`'s
  `remove_doubles` collapses them, the polygon indices shift, and `Part`'s
  per-face UV table — keyed by index — lands on the wrong polygons. The roundel
  smeared into radial wedges. The fix is `paint_planar_uvs()`, which computes
  UVs from **where each vertex is**, after emit: a UV that is a function of
  position cannot be given to the wrong face.

### 35 — The Reptile House exterior, "Sunny" (`src/art/models/reptileHouseAssets.ts`)

Nodes: `rh-plinth`, `rh-coil`, `rh-coil-belly`, `rh-coil-spots`, `rh-house-wall`,
`rh-windows`, `rh-head`, `rh-mouth`, `rh-tongue`, `rh-tail`, `rh-tail-bell`,
`rh-sign`. "Sunny, the snake who is the building" — a mint snake coiled 1.86
turns round a cream greenhouse, **her head on the ground in front of the door
with her mouth open: the mouth is the door** (Jim, 2 October 2026: *"Why
beside the door and not the door as its mouth? That sounds cooler so do
that."*), the neck lifting up over the humped first coil and diving into the
back of the crown, the tail curling down beside the head as the signpost
(`docs/design/REPTILE-HOUSE.md` §2). Jim, 2026-10-02: *"The outside of the
building should be snake-themed too."*

`art/blend/reptile_house_build.py` → `art/blend/reptile_house.blend` →
`reptile_house_export.py` → `src/art/assets/reptileHouse.glb` →
`reptileHouse.glb`, by `pnpm run blend:reptile-house`. Renders:
`art/renders/reptile-house/{iso,door,head,back}.png`, by
`pnpm run render:reptile-house`. 12 nodes, 10 424 triangles, 260 464 bytes.

**The porthole panes are closed discs**, 0.03 m thick (`PORTHOLE_PANE_THICKNESS`),
their outer face where the old single-faced pane was (December 2026). The pane
used to be one polygon listed twice, once each way round; `Part.emit`'s
`mesh.validate()` dropped the second as a duplicate and `recalc_face_normals`
faced each lone disc whichever way it chose, so from most bearings a few
portholes showed an empty ring. +336 triangles.

Origin on the ground at the building's centre, facing **+Z** (the door and
the head face +Z; the plot is `cameraFacing`). Measured on the built mesh,
printed by every build run: **12.25 m** to the top of the humped coil,
furthest vertex **11.82 m** from the centre — the tongue's fork — (≤
`REPTILE_BOUNDING_RADIUS` 12), plinth 16-gon circumradius **9.400** =
`REPTILE_SHELL_RADIUS` (flats at 9.219, top at y 0.30), the mouth's bore
**3.40 × 3.60** above the plinth top with the lips 10.60 m out at the top and
10.34 at the floor (≥ `REPTILE_DRAWN_DOOR_ALONG`), the coil's nearest pass
0.27 m off the head's skin, the neck 0.22 m over the first pass, the tail
touching down 0.40 m from the `REPTILE_TAIL_REACH` point (7.20, 8.58 in game
XZ; bearing offset 40°).

The head is an 8.4 × 4.6 × 8.8 m ellipsoid sunk 2.4 m into the ground (so its
chin is wide where the mouth is) with the doorway bored through it by a
boolean; `rh-mouth` is the old snake-hole tunnel intersected with the head
and the bore cut back out — a 0.4 m pink lining that shows on the face as
lips, the head's own hole cut 0.04 m smaller so the lining's skin sits inside
the flesh and no two faces share a plane. `rh-tongue` is the doormat: a flat
ribbon from the mouth's floor on the plinth, over its edge and down onto the
paving, forking at the tip, standing 0.05 m off the plinth top and the paving.

Every shared number is read from `src/world/reptileHouse/layout.ts` through
`art/blend/reptile_constants.py` (plus `snakeFace.ts`'s `SUNNY_FACE_EYE_ROW`,
which the build asserts lands above the lips); the loader re-asserts the
plinth circumradius, the mouth's outer size and the bounding radius at load,
as `gateArch.ts` does. The collider is the closed 16-gon ring at
`REPTILE_SHELL_RADIUS` with one aperture, jambs flush with the bore running
from the back wall to where the lips reach (`reptileHouseLipsReach`, off the
mesh) and the back wall (`world/reptileHouse/shell.ts`), plus discs derived
from every vertex of the head, the mouth, the tail and the sign between the
ground and `TALLEST_CHILD_HEIGHT` outside the ring and outside the doorway
strip (`reptileHouseLowDiscs`) — `check:reptile-house` marches at it from 32
bearings.

Two painted nodes carry UVs: `rh-head` (planar face UVs on the front
hemisphere only, `u` with +X, `v = (hi − z)/h` to cancel the exporter's 1−v
— identical to `gate-arch-sign`'s convention; the back hemisphere is parked
at UV (0.02, 0.02), which the canvas leaves as plain body colour) wearing
Sunny's own face (`snakeFace.ts`'s `sunnyFaceTextures`: eyes and blush, no
painted mouth), and `rh-sign` (a 1.70 × 0.85 plank, planar UVs on all faces)
dressed from the hall's sign atlas. **That convention wants `flipY` on** —
`art/style/glb.ts`'s `planarUvCanvasTexture`, never `glbCanvasTexture`
(which is for kits authored the glTF way, like the hotel's signboard);
painted through the wrong one, the face is upside-down and the plank reads
rotated, which is how the first cut shipped (2 October 2026). `rh-tongue` is
the one node with a transform: a pure translation to its root on the mouth's
floor (0.00, 0.00, 8.00 in game XYZ), so a wag is a yaw on the node.

### 36 — Reptile House: enclosure masonry, the `cases` kit (`src/art/models/reptileCasesAssets.ts`)

Nodes: `rc-case-plinth`, `rc-case-rim`, `rc-case-backboard`,
`rc-case-backboard-relief`, `rc-pier-post`, `rc-pier-vine`, `rc-jar-base`,
`rc-jar-rim`, `rc-round-wall`, `rc-lagoon-wall`, `rc-tortoise-wall`,
`rc-nursery-kerb`, `rc-nursery-rail`, `rc-island-kerb`, `rc-grotto-rock`,
`rc-grotto-moss`. Asset group §2 of `docs/design/REPTILE-HOUSE.md`.

`art/blend/reptile_cases_build.py` → `art/blend/reptile_cases.blend` →
`art/blend/reptile_cases_export.py` → `src/art/assets/reptileCases.glb` →
`reptileCases.glb`. 16 nodes, 5 674 triangles, 154.2 KB (budget 180).
Renders: `art/renders/reptile-cases/{case,case-front,enclosures,grotto,
grotto-front}.png` by `pnpm run render:reptile-cases`.

Every node is authored about its own footprint centre, on the floor, identity
transform, Blender −Y = game +Z (a case's glass front faces +Z; a west-wall
case is the same nodes rotated at the root). Every grounded node is sunk
0.05 m below the floor with **no bottom face**, so nothing shares the floor
plate's plane. No UVs, no colour: one node per colour, the loader's STYLES
table owns every colour. Glass panes and nameplates are TypeScript.

**Every footprint is `layout.ts`'s, read with `ts_const` and asserted off the
emitted vertices on every build, and re-measured by the loader at load** —
the collider always encloses the stone: `rc-case-plinth`/`rc-case-rim` the
stadium `REPTILE_CASE_SEGMENT` × half `REPTILE_CASE_HALF_DEPTH`, plinth top
`REPTILE_CASE_PLINTH_HEIGHT`, rim from `REPTILE_GLASS_TOP`; `rc-pier-post` +
`rc-pier-vine` within `REPTILE_PIER_POST_RADIUS`; the three walls' tops
exactly `REPTILE_ENCLOSURE_WALL_HEIGHT` and reaches `REPTILE_ROUND_WALL_RADIUS`
/ the lagoon and tortoise stadiums; `rc-nursery-kerb` r
`REPTILE_NURSERY_RADIUS`, `rc-nursery-rail` to `REPTILE_NURSERY_RAIL_TOP`
(its XY reach is the nursery glass radius, measured as
`REPTILE_NURSERY_GLASS_RADIUS`); `rc-island-kerb` r `REPTILE_ISLAND_RADIUS`;
`rc-jar-base` foot `REPTILE_JAR_RADIUS + 0.15`. `rc-grotto-rock` is
mesh-owned (6.68 wide × 5.09 deep × 3.54 tall, pool basin at local (+0.30,
+1.30), waterfall lip at (+0.30, +0.45, 2.10)) and stands in the grotto bed,
whose discs are its collider.

### 37 — Reptile House plants (`src/art/models/reptilePlantsAssets.ts`)

Nodes: `rp-palm-trunk`, `rp-palm-frond`, `rp-banana-leaf`, `rp-monstera-stalk`,
`rp-monstera-leaf`, `rp-fern-frond`, `rp-heliconia-stalk`, `rp-heliconia`,
`rp-vine-strand`, `rp-vine-leaves`, `rp-lily-pad`, `rp-rock-a/b/c`,
`rp-log-small`, `rp-log-hollow`, `rp-log-knothole`, `rp-banyan`,
`rp-banyan-canopy`, `rp-banyan-anchor-a/b/c`, `rp-branch`. A kit of
instancing units for the Reptile House's beds (spec §5):
`art/blend/reptile_plants_build.py` → `reptile_plants.blend` →
`reptile_plants_export.py` → `src/art/assets/reptilePlants.glb` →
`reptilePlants.glb`. 23 nodes, 5 518 triangles, 171 KB. Shared numbers
(`REPTILE_LOG_*`, `REPTILE_PALM_HEIGHT`, `REPTILE_BANYAN_HEIGHT`,
`TALLEST_CHILD_HEIGHT`) are read from `src/world/reptileHouse/layout.ts` /
`kid.ts` through `reptile_constants.py`, never typed, and the loader
re-measures the palm, the banyan and the hollow log's bore. Shape only; no
UVs; colours from the loader's STYLES table. Renders:
`art/renders/reptile-plants/*.png`.

Everything stands at origin, base centred on X/Z, bottoms sunk 0.05 m so no
face is coplanar with the floor plate; leaves point along game +Z; logs lie
along game X. Four nodes carry a node translation and nothing else, read with
`reptilePlantAnchor` rather than copied: `rp-log-knothole` (0, 1.25, −1.67)
on the hollow log's north inner wall, where hidden baby #1 peeks; the three
banyan hang points below the canopy skirt. The anchor tetrahedra are never
drawn. `rp-vine-strand`/`rp-vine-leaves` hang from their origin (2.6 m drop).
The hollow log is a sagged, split log: vertical inner walls at exactly
y = ±`REPTILE_LOG_INNER_RADIUS` (the Log Walk's two thick-wall colliders), a
3.30 m clear bore, and the south side cut away so the camera sees her inside.
Rocks' tops 0.65 / 0.42 / 0.52 m and circumradii 1.054 / 0.690 / 1.519 m are
measured in TypeScript (`reptilePlantTop`, `reptilePlantRadius`) for the
hop-on plates and discs; `instancedPlant` makes one `InstancedMesh` plus an
ink-outline `InstancedMesh` sharing its matrices per part.

### 38 — Reptile House creature kit (`src/art/models/reptileCreaturesAssets.ts`)

Thirteen nodes, `docs/design/REPTILE-HOUSE.md` §ASSET GROUPS 4: `rr-snake-head`
(PAINTED), `rr-snake-tongue`, `rr-croc-head`, `rr-croc-jaw`, `rr-croc-body`,
`rr-croc-tail`, `rr-tortoise-shell`, `rr-tortoise-head`, `rr-chameleon-body`,
`rr-frog-body`, `rr-gecko-body`, `rr-skink-body`, `rr-iguana-body`. The
organic parts primitives fight; every animal is otherwise TypeScript
(`snake.ts`, `reptiles.ts`).

`art/blend/reptile_creatures_build.py` → `reptile_creatures.blend` →
`reptile_creatures_export.py` → `src/art/assets/reptileCreatures.glb` →
`reptileCreatures.glb`; `pnpm run blend:reptile-creatures` runs all three.
Renders: `art/renders/reptile-creatures/*.png`. **4 452 triangles, 124.2 KB**
(budget 4 500 / 140 KB). No rig, no bones, no materials: shape only. One
game-owned number, `REPTILE_SNAKE_HEAD_LENGTH` (`layout.ts`, 0.42 m), read
with `ts_const`, asserted off the vertices and re-measured by the loader.

Conventions: 1 unit = 1 m; every creature faces +Z; origin on the floor under
its belly, centred — except the snake head (origin at the **neck joint on the
body axis**, head extending 0.42 m forward) and the four **hinge-origin
nodes**, whose node carries a pure translation: `rr-snake-tongue` at the mouth
(scale along its length to flick); `rr-croc-jaw` (rotate about X to yawn);
`rr-croc-tail` (yaw to sway); `rr-tortoise-head` (translate along +Z to stretch
the neck). Snappy's four nodes assemble to 3.60 m in one group.

**Snake-face UV contract** (shared with `rn-head` and `rh-head` so one canvas
fits all three — `snakeFace.ts`): front faces take u across the head's full X
extent and v down its full height, back faces are parked at (0.02, 0.02). The
other animals' faces are geometry (ink eye blobs, catchlights, blush, a
w-mouth — `reptiles.ts`'s `geometryFace`), so the hall spends no canvas on
them.

### 39 — Noodle, the python, and her rock (`src/art/models/reptileNoodleAssets.ts`)

Parts: `rn-mound`, `rn-coil`, `rn-coil-belly`, `rn-coil-spots`, `rn-head`
(PAINTED), `rn-tongue`, `rn-burrow`, `rn-tail-mound`.
`art/blend/reptile_noodle_build.py` → `art/blend/reptile_noodle.blend` →
`reptile_noodle_export.py` → `src/art/assets/reptileNoodle.glb` →
`reptileNoodle.glb`. 8 nodes,
4 982 triangles, 112 KB. Every shared number is read through
`art/blend/reptile_constants.py` from `src/world/reptileHouse/layout.ts`
(`REPTILE_NOODLE_BODY_RADIUS`, `REPTILE_NOODLE_MOUND_HEIGHT` — the mound peak
is asserted to it in Python and at load — `REPTILE_NOODLE_HEAD_X/Y/Z`,
`REPTILE_ISLAND_RADIUS`, `REPTILE_NURSERY_RADIUS`). Island nodes are baked in
hall-local metres (the island is at the hall origin); `rn-tail-mound` is
authored at its own base origin for the nursery. Two nodes carry a pure
translation as their pivot: `rn-head` at the chin's rest point (2.3, 0.5, 2.3)
— yawed to track a child, lifted to say hello — and `rn-tongue` at the mouth,
scaled 0 → 1 to flick. The head's face is the shared snake canvas in its own
UVs. Her snout reaches 3.90 m from the hall origin, 0.30 m past the island's
collider: the loader measures it (`snoutReach`) and `exhibits.ts` registers
one small disc under it from that measurement. Renders:
`art/renders/reptile-noodle/*.png`.

### 40 — Reptile House stall kit (`src/art/models/reptileStallAssets.ts`)

`art/blend/reptile_stall_build.py` → `art/blend/reptile_stall.blend` →
`reptile_stall_export.py` → `src/art/assets/reptileStall.glb` →
`reptileStall.glb`. Two frames in one file, told apart by prefix. **Stall
dressing** (`rs-awning`, `rs-awning-posts`, `rs-awning-snake`, `rs-finial`,
`rs-sign`, `rs-stall-snake-{face,shine,tongue,spots}`) is authored in
**`kiosk.ts`'s own frame** — origin at the stall base, counter toward +Z — so
it is added to the counter group at its origin with no offset: the scalloped
cloth spans the counter (front eave underside 3.25 m, back 3.85 m, top
3.92 m), its two posts stand through the counter's top plank, the eave snake
lies along the front hem with its head lifted at the near corner, and the
finial coil stands on the awning's back ridge (top 4.87 m). **The
Noodle-o-meter** (`rs-meter-post`, `rs-meter-bands`, `rs-meter-board`,
`rs-meter-snake`, `rs-meter-snake-{face,shine,tongue,spots}`) is authored
about its own base: post 3.20 m (`REPTILE_METER_POST_HEIGHT`, asserted at
load), 6 bands every `REPTILE_BABY_SNAKE_UNIT`, board top 3.59 m, base disc
radius **0.340 m**, measured for its collider. Measured headroom in front of
the counter: **+0.280 m** over `TALLEST_CHILD_HEIGHT` (asserted at load). Only
`rs-sign` (1.50 × 0.50 m) and `rs-meter-board` (1.00 × 0.45 m) carry UVs,
planar, `v = (hi − z)/h` the gate arch's way — so they are dressed with a
`flipY = true` canvas (`planarUvCanvasTexture`) from the hall's sign atlas,
each in a cell painted at the plank's own measured aspect. No rig,
no hinges, no animation, no materials. Renders:
`art/renders/reptile-stall/*.png` by `pnpm run render:reptile-stall`.

### 41 — The Library kit (issue #715, part 1 of epic #714)

Twenty assets in one file, each its own collection with its own origin:
`shell` (the pillared exterior — plinth, steps, six turned columns,
entablature, a pediment carrying an **open** carved book, the round-headed
door in its recess, roof), `shelf` and `secretShelf` (the same bookcase vertex
for vertex, the secret one re-originated on its **hinge**, the vertical line
through its front-left corner), `desk` (top at the kiosk counter height),
`readingLamp`, `floorLamp`, `armchair` and `cushion` (both seats at
`KID_HIP_HEIGHT`, the one seat height the kneeless rig's feet reach the floor
from), six `book-<height>-<thickness>` blocks for instancing (28 triangles
each), `bookPile` (where the cat sleeps), `reader-cover` (the 3D reader's
boards and spine; its pages are code because they bend), `owl` (the
librarian), `dragon` and `dragonNest`, and `cat`. Node names are hyphenated —
`<asset>-<part>`, or just `<asset>` for a one-node asset — because
`GLTFLoader` deletes full stops (ART-AGENT-NOTES §6a).

`art/blend/library_build.py` → `art/blend/library.blend` →
`library_export.py` → `src/art/assets/library.glb` →
`libraryBuilding.glb`; `pnpm run blend:library`
runs all three, and `pnpm run render:library` writes
`art/renders/library/*.png` (32 pictures: one per asset beside a child-height
post, the secret shelf swung fully open seen from behind, the three faces with
eye dots at the shipped anchors, the exterior with children at the door, a
corner of the reading room, the secret shelf swung open onto the den, and
every interior asset in elevation against the rig's hip and reach lines). A
run clears the folder first and writes each picture through a checked
part-file, so the set on disk is always one run's. Budget 450 KB, a hard gate in the pack step; the size on
the day is in `libraryBuilding.glb`'s header. Shape only: no colour, no material.

- **Every CONTRACT figure is asserted against the emitted vertices on every
  build** — sizes, the step rise, the door opening (found by rays), every shelf
  row's clear height (by rays, with a control), the seats, the secret shelf's
  hinge and its sameness to the shelf, `headOverBody` for the owl and the
  dragon, and the owl's `skullOverHeight` (ART_DIRECTION §4). The build also asserts every origin family
  (FLOOR, HINGE, PIVOT), every pivot sits inside the parts it joins, every
  closed piece faces outward, and no creature had to be stretched more than 8%
  to fit its brief.
- **Pivot nodes** carry a pure translation to their joint: `owl-head` (neck;
  `owl-beak` and `owl-glasses` **ride** it), `owl-wingL`/`owl-wingR`
  (shoulders; `owl-heldBook` rides `owl-wingR`), `dragon-head` (neck;
  `dragon-horns` ride it), `dragon-tail`, `cat-head`, `cat-earL`, `cat-earR`,
  `cat-tail`. A rider shares its parent's pivot: turn the two together.
- **Faces in the heads' own UVs**: `owl-head`, `dragon-head`, `cat-head` map
  their front polygons over the head node's own bounds (back faces parked at
  (0.02, 0.02) — keep that canvas corner plain fill), `v` pre-inverted the
  reptile kit's way, so paint them through `planarUvCanvasTexture`. The
  figures a painter needs **travel in the asset** as node extras —
  `face_eyes_uv`, `face_window_m`, and the owl's `face_rim_uv` (the room inside
  her glasses) — measured off the geometry by the build, and copied by the
  packer into the typed `LIBRARY_FACES` in `libraryBuilding.glb`, which is what the
  game imports. Nobody types them.
- **`pnpm run check:library-glb`** (in the gate) reads the shipped bytes: the
  module is the file, the export's rules hold, texcoords appear exactly where
  face figures do, `LIBRARY_FACES` is exactly the file's extras, `v` climbs
  with height on every face, and `readGlbParts` and `GLTFLoader` agree on
  every node. The CONTRACT is the
  build's to assert; the Engineer's `check:library` (#716) re-measures what the
  game builds against with `visibleBounds()`.

### 42 — The story-props kit (the chapter books' pictures; branch `art/story-props`)

Jim, 22 October 2026: *"model in Blender as much as is needed, in preference
to coding geometric primitives to create items in the world."* The six chapter
books (`docs/library-build/chapter-books/final.json` on
`feat/library-714-books2`) name, page by page, the props their pictures are
drawn with. Every one the park had no model for — and the one picture-book
primitive the chapter books reuse, the closed storybook — is in this kit.
Thirty-one assets in one file, each its own collection with its own base-centred
origin (HANDOFF-art-story-props.md lists the pages each one serves):

`storm-cloud` (Nimbus — a round face puff carrying the face, a ring of puffs
behind; grey or white is the loader's), `fluffy-cloud` (faceless, long and low,
so nobody takes it for Nimbus), `rainbow-arch` (the Rail Race finish, one node
per band, as many bands as `ART.rainbow` has colours — read, not typed),
`queue-posts`, `rubber-duck` (a round head carrying a face, a separate beak),
`park-bench` (seat at `KID_HIP_HEIGHT`, open underneath), `magnifying-glass`,
`pancake-footprint` and `giant-footprint`, `spoon`, `flat-stone`, `stick`,
`open-book`, `loose-page`, `closed-book`, `flower` (the nibbled yellow one is
its stem node alone) and `petal`, `picnic-blanket` (gingham checks a second
node), `sandwich`, `sandwich-tower` (sixteen) and `sandwich-heap` (Nimbus's
forty-one), `jam-tart`, `cake`, `puddle`, `window-frame`, `umbrella-inside-out`,
`battlement` (merlons at `CASTLE_MERLON_HEIGHT`), `story-wheel` (a toy stand-in
for the Space Ferris Wheel, not the ride: rim, spokes, cars, legs, an **empty**
star bracket and a ring of lights the loader hides or lights), `feather`,
`twig-nest` and `biscuit-treat`. Node names are hyphenated, `<asset>-<part>` or
just `<asset>`.

`art/blend/story_props_build.py` → `art/blend/story_props.blend` →
`story_props_export.py` → `src/art/assets/storyProps.glb` →
`storyProps.glb`; `pnpm run
blend:story-props` runs all three, and `pnpm run render:story-props` writes
`art/renders/story-props/*.png` (one per asset beside a child-height post, the
two faces with eye dots at the shipped anchors, the picnic cross and saved, the
finish line, the library floor, the footprint trail, the hotel-roof nest, the
castle roof in the storm, the wheel lit and dark, and a lineup against the hip
rule), clearing the folder first and writing each picture through a checked
part-file. Budget 480 KB, a hard gate in the pack step. Shape only: no colour,
no material.

- **Every CONTRACT figure is asserted against the emitted vertices on every
  build** — every size; the bench's seat; the merlon height (off the node's
  flat tops); the band count and every band's foot on the ground; the counts
  of toes, petals, checks, sandwiches (16 and 41), cars, lights, twigs and
  chips (connected pieces of the node); the rope's sag; the duck's head over
  its body; the face puff over the widest puff; the wheel's socket open by
  rays (with a control at a star point). The build also asserts every origin
  is on the floor, centred and inside its footprint, every closed piece faces
  outward, and no asset was stretched more than 8% to meet its brief.
- **No pivots**: these are picture props and nothing turns in a still picture.
- **Faces in the node's own UVs**: `storm-cloud-face` and `rubber-duck-head`
  carry `library_build.py`'s face windows (imported, one owner of the
  convention), built **round** so the painter's square canvas lands
  undistorted. The figures travel as node extras (`face_eyes_uv`,
  `face_window_m`), copied by the packer into the typed `STORY_FACES`; the
  build also casts a ray at Nimbus's mouth row and asserts it lands on the face
  puff, not a puff below.
- **The loader** is `src/world/library/reader/storyProps.ts`: one decode on
  first use, the `STORY_PROPS_STYLES` table (every node dressed; the render
  reads its colour keys), and a factory per asset — `createStoryCloud` (the
  house expression set through `createBakedFace(...).applyTo(mesh, {
  uvsAuthored: true })`, colour a parameter), `createRainbowArch`,
  `createRubberDuck`, …, `createStoryWheel({ lit })`. Every height is
  `visibleBounds(root).top`; `check:assets` measures all 32 subjects (the
  nibbled flower too) and found no drift.
- **`pnpm run check:story-props-glb`** (in the gate, beside `check:library-glb`)
  runs the same four questions through the shared `scripts/lib/check-glb-kit.mts`:
  the module is the file, the export's rules hold, texcoords appear exactly where
  face figures do, `STORY_FACES` is exactly the file's extras, `v` climbs with
  height on both faces, and both readers agree on every node.

### 43 — The Library den kit (Library v2, epic #714 part 5, #719)

Three assets in one file, `libraryDen.glb` (80 KB, 14 nodes, 2 748
triangles; budget 100 KB, a hard gate in `pack-library-den-asset.mts`) — **a
kit of its own** because `library.glb` ships 11 KB under its 450 KB budget.
Jim, 22 October 2026: *"model in Blender as much as is needed, in preference
to coding geometric primitives to create items in the world"* — so every
visible thing the den track drew, or would have drawn, from three.js
primitives is authored here: the den's floor, its three walls, the lintel
over its doorway, and the pull book, plus the dressing that makes the den a
room of its own.

- **`den`** — the secret room behind the reading room's west wall, nine
  nodes: `den-floor` (the slab, 6.8 × 5.9 × 0.5 m, its top the floor she
  walks on), `den-wallWest` and `den-wallNorth` (the far walls, 0.6 m thick
  and 5.2 m tall, each cut with **three book niches** 1.5 m wide between
  0.275 m piers, 0.34 m deep, five rows at the library kit's own shelf
  heights — 0.180, 0.756, 1.332, 1.908 and 2.484 m above the floor, 0.516 m
  clear each, the figures `library_build.py` owns), `den-wallSouth` (plain:
  the camera's near side, which the game draws hidden), `den-lintel` (over
  the doorway, 4.0 × 0.6 × 2.0 m, from the shut shelf's top at 3.2 m to the
  wall's top), `den-shelves` (thirty boards), `den-nicheBacks`, `den-stars`
  (nine) and `den-moon`, reliefs 25 mm off the far walls above the niches.
  **Origin: the middle of the doorway on the wall's centre line, at the
  bottom of the floor slab** — the slab is the den's plinth, the way the
  exterior's plinth stands under its door; the doorway faces +Z, the den runs
  to −Z, its longer run past the doorway on +X. Inner plan 5.6 × 5.6 m, read
  from `layout.ts` at build time (`LIBRARY_DEN_DEPTH`,
  `LIBRARY_DEN_DOOR_HALF`, `DEN_NORTH_PAST_DOOR`, `LIBRARY_WALL_HALF`,
  `LIBRARY_WALL_HEIGHT`) and from `library_build.py` (`SHELF_LENGTH` for
  the doorway, `SHELF_HEIGHT` for the lintel's base), and measured back by
  `libraryDenKit.ts`'s `LIBRARY_DEN_PLAN` (floor top and plan, wall half and
  height, door half, lintel base and top, depth, the far walls' inner faces,
  every niche's rows in a case's own terms). In the room it stands at
  `(-LIBRARY_HALF_X, 0, LIBRARY_SECRET_BOOKCASE.at.z)`, `rotation.y = +π/2`.
- **`denLantern`** — a glowing paper lantern (`denLantern-glow`, the part the
  Engineer lights) on a brass bracket (`denLantern-bracket`): 0.62 m tall,
  0.28 m wide, standing 0.415 m off its wall. Back on z 0, bottom at 0,
  facing +Z. No `PointLight`: the ball glows on its own.
- **`secretBook`** — the pull book on the secret shelf: 0.46 m tall (taller
  than any kit book, `TALL_BOOK` 0.42, and under a row's 0.516 m clear height
  with `BOOK_PULL_MARGIN` to spare, asserted), 0.11 m thick, its boards
  `BOOK_DEPTH` (0.26 m) deep, the spine 1 cm proud with a raised star
  (`secretBook-star`, 12 mm proud, its own node so the twinkle can drive its
  glow). Base-centred, thickness along X, spine on +Z, like the kit's six
  blocks. 184 triangles.

`art/blend/library_den_build.py` → `art/blend/libraryDen.blend` →
`library_den_export.py` → `src/art/assets/libraryDen.glb` →
`libraryDen.glb`; `pnpm run
blend:library-den` runs all three, and `pnpm run render:library-den` writes
`art/renders/library-den/*.png` (eight pictures: each asset beside a
child-height post; the den as she finds it, 405 of the kit's books shelved in
its niches with the nest, the dragon, the swung-open shelf and two lanterns
placed as the game will; a plan of the same; the doorway from the reading room
with the lintel over the shut shelf between its neighbours and the pull book
proud on its second row; that row close up; and the lantern and the book in
elevation against the rig's hip and reach lines). Shape only: no colour, no
material, no UV, no pivot, no face. Colours are `LIBRARY_DEN_GLB_STYLES` in
`src/art/models/libraryDenAssets.ts`, read back by the render script.

- **Every CONTRACT figure is asserted against the emitted vertices on every
  build**: the inner depth and the runs past the doorway (by rays off the far
  walls' piers), the doorway's width and the lintel's base, the wall height
  and thickness, the floor's top, the niche count, rows per niche and every
  row's clear height (by rays, `library_build.m_shelf_rows`'s way), the
  niches' usable depth, the reliefs' stand-off and their lowest point, the
  lantern's back on its wall, the book's boards' depth; and the pieces that
  must meet — the floor's apron edge, the side walls abutting the room wall
  and the far wall, the lintel's span — are measured off the emitted nodes.
- **`pnpm run check:library-glb`** walks this kit beside `library.glb`: the
  module is the file, the export's rules hold, **no node carries texcoords or
  extras** (asserted of all 14, not passed over an empty list), and
  `readGlbParts` and `GLTFLoader` agree on every node. `check:assets`
  measures all three assets' height, origin and scale.
- **Nothing drawn here is a collider.** The den's walls, the lintel's band
  and the nest's disc are the game's (`shell.ts`, `props.ts`), built from
  `LIBRARY_DEN_PLAN` and `layout.ts`; the niches recess into the walls'
  thickness, so no collider moves and no keep-out is touched; the reliefs
  stand 25 mm off a wall, inside an ink outline's own thickness, above every
  reach. The south wall and the lintel are hidden or faded by the game's own
  rules, not shortened.
- **In the game** (Library v2 track C, plan Step den-art, 23 Oct 2026):
  `shell.ts`'s `buildLibraryDenShell` draws `createLibraryDen` in the reading
  room's own paint, where `libraryDenPlacement()` stands it — and refuses to
  build unless every drawn figure (the doorway, the three inner faces, the
  walls, the lintel's band, the floor slab's edges) is `layout.ts`'s within
  5 mm. `den-lintel` is moved into the west wall's group in that wall's faded
  material; the niches hold 476 of the library kit's book blocks
  (`furnish.ts`'s `shelveDenNiches`, a seed of the den's own); the two
  lanterns hang over a pier of each far wall with their bottoms at the
  reading room's sconce height (3.9 m), out of every reach as the sconces are,
  with no body. The secret shelf's pull book is `secretBook`
  (`secretShelf.ts`), its star winking with the shelf's twinkle. The copies
  of the faces a part rests on are deleted from its ink outline
  (`src/art/style/outlineHiddenFaces.ts`: the lantern's back plate on its
  wall, the book's underside on its board), so the kit adds no coplanar seam.
  `check:library`'s THE DEN, DRAWN measures the drawn den against its bodies.

### 44 — Doorway frames round every interior's way out (`src/art/models/doorFrames.ts`)

Jim, 11 November 2026: *"in the game when in interior spaces the exit to
outside is usually a door in a hidden wall, with no visual indicator where the
door is ... model a doorway (no door, just a frame) appropriate stylistically
to each setting."* Four frames, one per interior with a way out to the park:
`hotel` (the lobby: painted cream trim, plinths and capitals, a panelled
lintel, a pink fan bonnet with a gold star), `library` (stacked chunky books,
a lintel of upright spines, an open book on top), `reptile` (mossy stacked
sandstone, a fat green snake for the lintel with its head resting on the
front, looking out, tongue and all), `castle` (ashlar quoins, stone blocks, a
keystone, and a crenellated gatehouse top with a pink shield).

`art/blend/doorframes_build.py` → `art/blend/doorframes.blend` →
`doorframes_export.py` → `src/art/assets/doorframes.glb` →
`doorframes.glb`; `pnpm run
blend:doorframes` runs all three, `pnpm run render:doorframes` writes
`art/renders/doorframes/<style>.png` (assembled as the game assembles it, a
tallest-child post in the opening, colours read from the loader). Budget
400 KB, 122 KB on the day. Shape only.

- **Parts, not doors.** Nodes are `doorframe-<style>-post|lintel|crest[-variant]`,
  each with its origin at its role's base centre. The kit knows **no opening**:
  each room hands `buildDoorFrame` its own gap from its own owner
  (`DOOR_HALF`, `reptileDoorGap()`, `libraryDoorGap()`,
  `INTERIOR_DOOR_MIN_X..MAX_X`); the loader stands a post either side with its
  inner face on the gap edge, tiles the lintel post to post (whole tiles,
  stretched a little to fit) and sets the crest in the middle. Every figure
  about the frame — post footprint (moss included), post height, tile width and
  height — is measured off the geometry; the build's `CONTRACT` owns them and
  asserts them against the emitted vertices.
- **Heights from the game**: every lintel's underside stands over her head
  at the top of a jump — `KID_HEIGHT` + `JUMP_SPEED`² / 2 `GRAVITY` + 0.10 m
  (3.50 m), read from `kidHeight.ts` and `constants.ts` — so a hop through any
  doorway goes straight through. The castle's frame stands in its wall's line
  (posts under the 3.60 m wall top), with a crenellated gatehouse top and a
  pink shield over the lintel that clears the porch roof (whose height and
  thickness `Shell.ts` exports and the build reads).
- **No shared planes**: posts are deeper than every room's wall, lintels never
  as deep as their posts, and each room draws its wall back from the gap by
  the post's measured width (`drawnClearOfFrame`) so the post's outer face
  meets the wall's end face back to back.
- **Solid**: `registerDoorFrameSolids` — each post a box on its drawn
  footprint to the lintel's top, the lintel a box banded from its underside
  (a walker and a jump pass under). `pnpm run check:doorframes` measures all
  of it on the built park, marches at every post, and walks lanes through every
  opening both ways with and without the frame, with a narrowed-frame control;
  `pnpm run check:doorframes-glb` runs the shared GLB-kit questions.

### 45 — The video game arcade (#791; `art/blend/ARCADE_CONTRACT.md`)

Jim, 2 December 2026: *"A new building - a video game arcade, which will
contain playable sub-games ... Building modeled in blender."* The building is
a **giant walk-in arcade cabinet**: the doorway where the coin door would be,
the control deck (a giant joystick and three buttons) as the canopy over it,
a leaning screen with a pixel-art star, a dark marquee with glowing 3D ARCADE
letters and chaser bulbs, rainbow stripes over the roof and a star on top.
Inside: a 20 × 14 m room with arcade-carpet confetti, neon zigzags and
spotlight cans, and four cabinet models: **"The Adventures of Keeb-Kerb"**
(sky blue, cloud crest, star topper, stars and bubbles up its sides; abstract,
no character art) and three cheerful generic shapes (rounded, scalloped and
crown tops) for the "coming soon" cabinets.

`art/blend/arcade_build.py` → `arcade.blend` → `arcade_export.py` →
`src/art/assets/arcade.glb` (exterior, with the park) and `arcadeRoom.glb`
(room and cabinets, a lazy chunk) → `arcade.glb`, `arcadeRoom.glb`. `pnpm run blend:arcade` runs all three;
`pnpm run render:arcade` writes `art/renders/arcade/*.png` in the game's look
(Eevee with the toon ramp read from `materials.ts`, glow, `inkTint` outlines).
Budgets 240 KB and 340 KB.

- **One owner for every shared number**: `src/world/arcade/dimensions.ts`, a
  leaf of plain literals the game imports and `arcade_constants.py` reads with
  `ts_const` (and a one-line-per-slot regex for `ARCADE_CABINET_SLOTS`). The
  plot radii and the door numbers are frozen: the parks are solved from them.
- **Colours**: `src/art/models/arcadeStyles.ts`, a palette-only leaf, one row
  per node (colour, outline, glow, painted). Shape-only `.glb`s; the export
  asserts every node has a row and every row a node, and that only painted
  nodes (the screens and marquees) carry UVs, in the library's
  `planarUvCanvasTexture` convention.
- **Asserted against the emitted vertices**: the plot reach (7.73 m of 8.0),
  the top (12.10 m of 12.2), the exact solid at child height (the body box
  less the vestibule, plus the door-frame posts), a clear vestibule and a
  clear inner doorway, the walls' faces, each cabinet inside its 1.4 × 1.2 m
  footprint with its screen centred at 1.75 m, and every triangle budget.
- **No shared planes**: recess bottoms the cutters leave are deleted where a
  door or a pane stands; east and west walls stand between north and south
  with their hidden end faces dropped; confetti is 2 cm over the floor.

### 46 — Keeb-Kerb, modelled (issue #791; branch `art/keeb-kerb-blender`)

Jim, 2 December 2026: *"keeb-kirb's arms look like just rounded cylinders - are
you modelling from primatives again instead of using blender? ... new models in
blender that are expressive and not geometric shapes, for the character with
copy abilities too"*. Keeb-Kerb is our own puffball: four quarters, pink,
yellow, red and green clockwise from the top left (Jim, 29 December 2026;
yellow and pink checks until then, re-cut by `pnpm run quarter:keeb-kerb`), a
cream face, long pink ears, a green sprout, mint boots. She is the game's hero
in the arcade and the pet. She is modelled here as continuous soft forms:

- a pear-shaped body with its quarters and face oval cut into one topology;
- swept, cupped ears that arch off the head and hang;
- stubby mitten arms, added so the ears never read as arms;
- lofted boots and a two-leaf sprout.

**Four copy-ability forms** remodel her rather than hat her: Bubble (wand),
Spark (bolt ears, storm cloud), Leaf (leaf ears, flower, watering can) and
Boing (coil ears with poms, springs under the boots, ball). Each look has a
**persona**, a rest face and pose, so Boing is excitable, Spark cross,
Bubble dreamy and Leaf shy. The keychain charm keeps the primitive figure
(Jim: *"the keychain as a geometric shape is fine"*).

The pipeline:

- `art/blend/keeb_kerb_build.py` (with `keeb_kerb_forms.py`) builds
  `art/blend/keeb_kerb.blend`.
- `keeb_kerb_export.py` writes `src/art/assets/keebKerb.glb` (hero, about
  1 MB) and `keebKerbLow.glb` (the pet, about 220 KB, the same names).
- `keeb_kerb_render.py` writes `art/renders/keeb-kerb/` (base views,
  `form-*.png`, `face-atlas.png`).
- `pnpm run blend:keeb-kerb` runs the build and the export, and `pnpm run
  render:keeb-kerb` runs the render.
- `keeb_kerb_constants.py` owns every number, the slot table, the atlas
  layout and the personas. `keeb_kerb_face.py` paints the atlas, and
  `keeb_kerb_pose.py` poses a persona for both the render and the export.

**The contract** is `art/blend/KEEB_KERB_CONTRACT.md`. Its measured block is
rewritten by every export from the file it has just read back.

- **Rig**: a skinned ear chain per side, `body` → `middle` →
  `ear-{L,R}-0..3` → `ear-*-tip`, every rest rotation the identity, so the
  game can ragdoll the ears.
- **Morphs**: `cheekPuff`, `inhale` and `mouthOpen` on the body and every ear mesh.
- **Mouth** (Jim, 29 December 2026: *"use mesh deformation here"*): a real slit
  along his smile, with a hollow and a tongue in the body's own mesh, opened by
  `mouthOpen` from 0 to 1. The face, cheeks and chin move with it. Sculta has no
  shape keys, so `pnpm run quarter:keeb-kerb` makes it, with
  `scripts/lib/keebMouth.mts`; its shape is `src/minigames/keebKerb/mouth.ts`.
  Body, eyes and mouth are 4,008 triangles in the big file (as many as before) and 622 in the small
  one; the files are 1,137 KB and 248 KB. `check:keeb-kerb` holds that no line
  crosses his face and nothing cuts through anything, shut to wide open.
- **Colour**: COLOR_0 carries slot keys, which the game paints from
  `look.ts` and `outfits.ts`.
- **Face**: separate eyes and mouth primitives in one embedded atlas, with
  13 eye frames and 11 mouth frames, so a frame is a UV offset.
- **Rigid parts**: top-level nodes at their pivots, with sockets.
- **Proved on every build**: the hinge range of 0 to 2.4 rad and every
  persona keep every ear clear of the head.
- **Proved on every export**:
  - the joints, skin, morph names, primitives and COLOR_0 keys (within
    0.02) are read back;
  - the body is 1 wide, with the soles on y = 0;
  - check:keeb-kerb's front-silhouette metric is ≥ 0.25 for every pair of
    looks.
- **Khronos glTF validator**: 0 errors. The only warning is
  `NODE_SKINNED_MESH_NON_ROOT`: the skinned meshes sit under the
  identity-transform rig node.

### 47 — The arcade claw machine (#825, part of #791; branch `art/claw-machine`)

A freestanding claw machine, four-sided, that stands mid-room in the arcade.
It has a pink cabinet with stars on every face and a glass case with lemon
posts and glass shine. Inside are a gantry and a three-prong claw over a pit
of two-tone prize capsules, with a mint chute well front-left and a prize door
beneath it. The control ledge has a joystick, a drop button and a coin lamp.
An indigo marquee sits on top, with glowing panels the game paints, bulbs, a
star at each corner and a star topper.

The pipeline:

- `art/blend/claw_machine_build.py` → `claw_machine.blend` →
  `claw_machine_export.py` → `src/art/assets/clawMachine.glb` →
  `clawMachine.glb`.
- `pnpm run blend:claw-machine` runs all three.
- `pnpm run render:claw-machine` writes `art/renders/claw-machine/*.png` in
  the game's look, including the room camera, the zoom, and the capsule open.

It is about 18 000 triangles: 443 KB against a 560 KB budget. It has no coplanar faces (`check:coplanar`, #829). Shape only. The
colours are in `src/art/models/clawMachineStyles.ts`, and the numbers are in
the leaf `src/world/arcade/clawMachineDimensions.ts`. Nodes, pivots and how to
drive them are in `art/blend/CLAW_MACHINE_CONTRACT.md`.

- **One filled box** of 1.6 × 1.6 × 2.8 m. Every vertex is inside it
  (asserted), including the prize door at its open limit.
- **Moving parts are nodes whose origin is their pivot**: the stick and its
  ball, the button, the prize door, the x-rail, the carriage, the cable
  (scaled), the claw and its three prongs. The prongs carry a rest yaw and
  close about their local X. The build measures the angles at which they grip
  a capsule and at which they meet, and asserts them against the leaf. It also
  asserts the claw's margins to the glass and over the pile at every corner of
  the play area.
- **The grabbable capsule is generic.** It is two cups, with the lid hinged at
  the back, so any prize can be revealed inside. Its room for a prize and how
  far the lid opens are measured and asserted.
- **The pile** is 36 capsules dropped by simulation (seed 825). They are
  exact spheres, so no capsule overlaps another, the glass or the chute.

### 48 — The railway bridge: one model, bent onto every crossing (`src/art/models/bridgeShell.ts`)

Jim, 7 Dec 2026: the old bridge was "a mess of intersecting solids that only
renders correctly due to z-buffer", and then: *"how can a bridge's RENDERING be
so tied into the park's DATA?"* / *"so we need a deformable mesh, right?"* /
*"stretching the stones is fine, they are just stones"*. So the bridge is
**one model, authored once in Blender, that the game bends onto each crossing**
— its curve, its lean, its ramps, its hump. No per-park asset; no park
regenerated.

- `src/world/train/bridgeCanonical.ts` is the canonical bridge: the game's own
  `bridgeShape`, straight and on level ground. `pnpm run export:bridge-canonical`
  writes it out (`art/blend/bridge_shell/canonical.skeleton.json`), with the
  seams the bend needs (`bridgeDeform.ts`'s `bendSeams`).
- `art/blend/bridge_shell_build.py` builds one closed, manifold shell from it:
  coursed flanks, a voussoir ring with a keystone, quoins, coping blocks and
  barrel courses all carved as relief *into* the one surface, inward of the
  envelope the colliders stop at, with one continuous metric UV layout. It
  prints its own closure, relief and fold readings on every run.
- `art/blend/bridge_shell_export.py` writes `src/art/assets/bridgeShell.glb`:
  one node, `COLOR_0` per-stone tone, a 512² grain and a 512² normal map
  (WebP), and in its extras the `skeletonSha256` it was built from. It ships
  in the boot set (`check:boot-chunk`, 5 MiB), so it is packed tight
  (`KHR_mesh_quantization`): 16-bit positions and texture coordinates, byte
  colours, no normals (each copy's smoothing fan rides in the colour's alpha,
  which is all the game read normals for) — 1099 KB as Blender writes it,
  567 KB shipped (417 KB the model up close, 149 KB the far level).
  `pnpm run models` holds it to an 800 KB budget.
  `pnpm run blend:bridge-shell` runs all four.
- **Triangles, cut without losing a stone** (7 Dec 2026, 25 590 → 14 850):
  rings are kept only where a section point would otherwise leave the
  skeleton by more than 1 mm (`CHORD_TOLERANCE`), the arch's own rings
  separately from the rest; cut lines no longer run on through a stone as
  seams; where two grooves meet they mitre instead of squaring off. The
  build prints the spend by feature (`FEATURES`): coping 4676, coursed flanks
  4225, inner face 1695, voussoirs 1622, barrel 1375, quoins 292, keystones 83.
- **Its far level**, `bridge-far`, built in the same run: the same envelope
  thinned to 1 cm (`FAR_CHORD_TOLERANCE`) — the arch ring, the coping line and
  the ramps stay geometry, one closed piece, with an edge loop on its outer
  faces at the road bed's height, where the game's bend stands the wall up
  along the planet's up (#891; without it the crease turned 1 cm slivers over
  on every bridge, 11 Dec 2026) — unrolled into one atlas by the
  same unrolling the model up close is textured by, and the model up close
  baked onto it in Cycles (colour, and a tangent normal map of the grooves).
  25 texels a metre. `src/world/train/bridgeLod.ts` draws it once the
  bridge's sphere is under 0.52 of the picture's height (back above 0.62),
  where a texel is one device pixel on a 900-px window at DPR 2 — about 77 m
  from the camera. `?bridgeLod=off|low` draws one level everywhere.
- `src/world/train/bridgeDeform.ts` bends it: plan through the crossing's own
  spine frame, height piecewise-linear between levels the game owns
  (foundation, soffit, road bed, parapet top). The colliders and the walk
  surface are the ones the bridge has always had, on the same shape
  (`bridgeShape.ts`); the parapet's top is carried onto the parapet line its
  colliders stand to (`parapetLineOf`). The model's coping is laid where the
  canonical parapet is a block tall, which is not everywhere a real
  parapet's coping is: there the drawn top stands up to 0.2 m off the
  collider. Jim accepted that on 7 Dec 2026 until colliders come from
  meshes under Rapier (`check:collider-fit`'s `top|bridge parapet`).
  At each ramp's toe the top dives up to 5 cm under the road, so the
  masonry crosses the grass at an angle instead of lying on it.
- `bridge_shell_constants.py` owns only what the art owns (joint depth,
  recesses, stone proportions, texture scale); every number a child stands on
  or bumps into is read from the game.

Measured (`pnpm run check:bridge-shell`, in the check chain): every bridge of
all 16 shipped parks is **1 piece, 0 open edges, 0 edges shared by more than
two faces, 0 faces turned over against the bend**, least face cosine 0.250,
14 850 triangles in 1 draw call each, and so is its far level (least cosine
0.968); the instrument's fold and hole controls
fire on every park; a model built from a stale skeleton is refused.
Independently, `art/blend/bridge_shell_check.py` on the game's own exported
seed-5 bridge reads 1 piece, 0 boundary, 0 multi-face, 0 inconsistently wound
edges; on main 676cba47's bridge it read 4 meshes, 148 pieces, 453 boundary,
171 multi-face and 94 inconsistently wound edges.

**Its textures are authored, under ART_DIRECTION §7's exception for this
bridge**: a tiling grain and a normal map of soft swells, both baked by the
build script. Open art question, Jim's call: under the game's hard four-band
toon ramp a normal map can draw hard-edged patches where N·L sits near a band
edge; this one is tuned to a few broad, gentle swells per stone.

### 49 — The Sky Cruiser's car, modelled in Sculta (`src/art/models/cruiserCar.ts`)

Jim, 17 Dec 2026: *"remodel the roller coaster car for the sky cruiser - this
time, use sculta, not blender"*, and *"we want the free one only, yes download
it via npm"*. The first asset not built in Blender: **Sculta**, the free GPL
CLI from npm, **`sculta-3d@0.4.7`** exactly, run through `pnpm dlx`. It is not
a dependency, not in `package.json`, and not an MCP server; do not use
sculta.org (an unofficial paid site), a fork, or the old `forma-3d` package.

A chunky pink tub with a rounded nose, a padded lemon rim, a lemon bumper round
the nose and a lemon star on each side, two rows of padded mint seats, and four
ink toy wheels running just outboard of the rails. It replaced a pink box with a
lemon box on its front.

- `art/sculta/cruiser_car.sculta` is the source: Sculta-Pipe, Z-up, written
  front along +Y and turned half a turn at the end, which the `.glb` export
  (`[x, z, -y]`) makes the game's +Z forward. It owns only the car's looks.
- `art/sculta/cruiser_car_constants.sculta` is **generated**, from the game:
  the car's size and seat rows (`CART_BODY_*`, `CART_ROWS` in
  `world/coaster/cart.ts`), the cushion top (`cartSeatTop(KID_HIP_HEIGHT)`),
  the rails (`RAIL_GAUGE`, `RAIL_RADIUS` in `cruiserDimensions.ts`) and the
  four `PALETTE` colours. Sculta cannot read TypeScript, so it is given the
  numbers rather than keeping copies.
- `node --no-warnings --import ./scripts/ts-extension-resolver-register.mjs
  scripts/build-cruiser-car.mts [--render out.png]` writes the constants, runs
  Sculta `--strict` (a car that is not watertight is refused), **measures the
  `.glb` it wrote** and only then holds `src/art/assets/cruiserCar.glb` to its budget. The
  measurement: inside `CART_ENVELOPE` and `CART_BODY_LENGTH`; a ray dropped
  through each row's rider lands on the cushion at the seat top, to 5 mm; the
  wheels outboard of the rails and above the ties. The output is byte-for-byte
  reproducible.
- Four parts, one material each: `tub` (casts the car's shadow), `trim`,
  `seats`, `wheels` (`CRUISER_CAR_PARTS`). Outlines on the first three,
  `addSmoothOutline`, because Sculta's normals are split at hard edges.

Measured at build: 1.50 m wide, 2.195 m long, from 0.03 m under the track's
centre line to the backrests' tops at 1.00 m, both cushion tops at 0.410 m;
the wheels' inner faces at 0.645 m against the rails' outer sides at
0.625 m, their bottoms at -0.030 m against the ties' tops at -0.080 m.

### 50 — The welcome sign, authored in Sculta (`src/art/models/welcomeSign.ts`)

Jim, 17 Dec 2026, on PR #931: *"new sign looks ok, but why do the posts go
through its face? Maybe model this in our new software ... to look less weird
and also more fun"*, and on the first render: *"new sign also looking better"*.

**Sculta, not Blender.** `art/sculta/welcome_sign.sculta` is the source. Its
header gives the exact `pnpm dlx sculta-3d@0.4.7 eval --scene --strict …`
line, which writes `src/art/assets/welcomeSign.glb`. After that,
`pnpm run models` writes `welcomeSign.glb`, with a 150 KB budget
(it ships at 130 KB). Sculta is run only through `pnpm dlx` at that pinned
version: it is not a dependency in `package.json` and not an MCP server in
any config. Studio renders, by the same tool:
`art/renders/welcome-sign-{front,iso}.png`.

Nodes: `board`; `post_l`/`post_r` with `stripe_l`/`stripe_r` (a candy-cane
spiral); `foot_l`/`foot_r`; `knob_l`/`knob_r` (a collar and a lollipop ball);
`bar`; `ropes`; `rainbow_0`…`rainbow_4`, outermost first; `cloud_l`/`cloud_r`;
`bulb_0`…`bulb_6`. Each left/right pair shares one mesh and differs only in
its node translation, so the loader applies every node's transform. Origin:
the middle of the sign, on the ground, facing +Z.

- **Nothing passes through the lettered face.** The posts stand 0.1 m clear of
  the board's edges, and the board hangs from the bar on two ropes that enter
  only its top edge.
- **The board keeps #931's painted face**: `welcomeSignTexture`, in the gate
  arch's lettering, on the board's own front and back. Sculta writes no UVs, so
  `welcomeSign.ts` maps them from position, triangle by triangle. The back is
  mirrored so that it reads left to right from behind. The edges land on the
  painted wood margin. The board is square-edged on purpose, because a bevel
  would smooth the face's normals and shade a gradient across the words.
- **Shape numbers belong to the `.sculta` file; colour and solidity belong to
  `welcomeSign.ts`'s `STYLES`.** The board's size, the footprint the placer
  keeps off the railway (`WELCOME_SIGN_REACH_X/Z`) and the bulb positions are
  all measured off the shipped `.glb`. The `.glb`'s materials are only for the
  studio preview and are never read.
- **Colliders: one per node, each built from its own drawing.** The board is a
  box. Each post is a hull of the post and its stripe. The feet, knobs, bar and
  clouds are hulls. The rainbow bands and ropes are their own triangles, so the
  air under the rainbow stays air. The bulbs twinkle by scale, so they are
  decals, as before. Every node has to be listed in `STYLES`, or the game
  throws at load.

Measured on the `.glb`: board 4.40 × 1.90 m, from 1.60 m to 3.50 m. The sign
reaches 2.80 m either side of its middle and 0.30 m in front of and behind
it. The bar is at 3.76 m, the knobs top out at 4.58 m, and the rainbow and
its bulbs at 5.28 m.

### 51 — The park railway's track, its pieces modelled in Sculta (`src/world/train/track.ts`)

Jim, 17 Dec 2026: *"the train tracks don't actually look much like train
tracks - they need two metal rails, with wooden sleepers, sitting on a raised
bed made from grey stones"*, and *"use our new modelling software pls to make
assets here"*. Sculta as for #49: `sculta-3d@0.4.7` through `pnpm dlx`, never
a dependency.

- `art/sculta/railway_track.sculta` is the source. **A kit, not a track**:
  five pieces in the frame `track.ts` lays them in (x across the centre line,
  up from the ground under it, +Z along), which it bends along the loop or
  instances per bay.
- `art/sculta/railway_track_constants.sculta` is **generated** from
  `src/world/train/trackDimensions.ts`, the one owner of the track's sizes (the
  rail head at `RAIL_HEIGHT`, where the train's wheels are drawn; the sleeper;
  the bed's top, shoulders and toes) and from `PALETTE`/`ART` for the studio
  colours.
- `node --no-warnings --import ./scripts/ts-extension-resolver-register.mjs
  scripts/build-railway-track.mts` writes the constants, runs Sculta
  `--strict`, **measures the `.glb`** (the rail's head at 0 and foot at
  `-RAIL_DEPTH`; the sleeper's top at 0 and its size; the bed's shoulders,
  the stones between the sleepers at `BALLAST_TOP`, and nothing but its toes
  at or under the ground; the bent pieces one unit long; the stone centred)
  and only then writes `src/art/assets/railwayTrackPieces.glb`, which the game reads — **positions and
  triangles only**: the normals, materials and Sculta's notes stay in
  `railwayTrack.glb`, because the kit loads before the park does and the boot set is held
  to a budget (`check:boot-chunk`; the first cut, 20.7 KB of module, took it
  to 5131 KB of 5120). `track.ts` works the normals out from the corners
  Sculta shared (smooth on the rail's rounded head, flat elsewhere) and
  colours every piece from the palette. The cut is read back and compared
  with the `.glb`, corner for corner, before it is packed.
- Pieces: `rail_head` (polished, `ART.castleSteel`) and `rail_foot` (web and
  foot, `ART.castleIron`), bent along the loop bay by bay, both rails one mesh
  with vertex colours; `ballast`, the bed's section, bent the same way, its
  toes (every vertex at or under 0) laid on the ground in their own column so
  the sides meet it on a hillside; `sleeper`, an `InstancedMesh`, its wood
  UVs projected in code (Sculta writes none); `stone`, turned, squashed,
  sized and tinted per instance and scattered over the bed's sides, shoulders
  and between the sleepers, an `InstancedMesh`. The bed's small gravel is a
  canvas texture, `ballastTexture`.
- **One of each per ~24 m section of track** (the park's instance tile,
  `DEFAULT_TILE_SIZE_M`): four draw calls a section, so the camera skips the
  sections it cannot see. One of each for the whole loop had a bound the size
  of the park and was drawn whole from anywhere (`check:cull-audit`: 191,130
  triangles a frame off the screen from the Rail Race).
- **Everything is laid in the carriage's frame** (`rideFrame`: the centre-line
  ground, the planet's up, the heading), so the rail heads are where the
  wheels are. The train is not raised.
- **The bed is solid as drawn** (`physics.solid(bed, 'mesh', 'railway
  ballast')`, one per section): she stands on the stones between the rails
  0.075 m up and on the shoulders 0.095 m up. Rails and sleepers are not
  solids.

Measured on the `.glb`: rail 0.11 m across the foot, 0.075 m deep; sleeper
1.50 × 0.22 × 0.08 m; bed 2.10 m across at its toes, its shoulders 0.095 m up
out to ±0.86 m, the stones between the sleepers at 0.075 m; the stone about
0.10 × 0.06 × 0.09 m before each is sized ×0.9–1.7. Sleepers square-edged and
the rail head's corners three points each: neither a bevel nor a finer round
shows at 1–3 cm from where the camera stands.

### 52 — The Sky Cruiser's station (`src/art/models/cruiserStation.ts`)

Jim, 16 Dec 2026: *"the sky cruiser should look like an actual roller coaster
start/end, modelled in blender. Currently it looks like a stall at a faire."*
So the cruiser boards from **raised platforms 3 m up**, level with the car's
floor, one each side of the track (Jim, 17 Dec: *"two platforms - one on each
side of the track for entry and exit"*), each reached by **a switchback
staircase** (two flights of six risers and a landing between them, smooth
underneath). The ticket booth first built at the stairs' foot went the next
day. On the entry platform the car standing there is offered to her —
"Ride Skyride", rainbow-outlined (Jim, 18 Dec) — and the exit's stairs have a
one-way gate at their head (`cs-gate`). The decks' track-side railings are
closed: riders hop over them, a cartoon hop.

- `art/blend/cruiser_station_build.py` builds it headless; `cruiser_station_export.py`
  writes `src/art/assets/cruiserStation.glb`; `pnpm run models`
  holds it to its budget (173.1 KB under 200 KB — most of
  it the three words). `pnpm run blend:cruiser-station` runs all three.
- **Every number she stands on comes from the game**: `cruiser_station_constants.py`
  reads `src/world/coaster/cruiserStationDimensions.ts` (deck height, flight
  width, risers, treads, landing, soffit, rails, posts, roof clearance, the
  gate, the arches) through `blendkit.ts_const`; the build asserts each step's
  top against the game's own `stationFloorAt`, and the staircase a closed
  surface, before it writes anything.
- Nodes `cs-*`: one side's deck, stairs, posts, roof, railings, finials and
  `cs-arch` (posts and a beam over the stairs' foot); the SKYRIDE sign and
  letters; one gate leaf about its hinge; and, about the arch's own upright,
  `cs-arch-board` with `cs-entrance-letters` / `cs-exit-letters`. Colours are
  not in the file: the export writes no materials, and the style rows live in
  `cruiserStation.ts`, which the export checks node for node. 3928 triangles
  against a 14 000 budget.
- **Mirrored in the game, not in Blender**: the exit side is the same geometry
  cloned with x negated and its winding turned (the Rail Race's precedent;
  never a negative node scale). Words are never mirrored: the roof sign's
  letters are turned 180°, and each arch's board stands whole on its beam,
  **turned to face the camera** (`CAMERA_FACING_YAW`, as every sign in the
  park) whichever way the station stands; its head clearance is asserted over
  every way it could turn.
- **Solid as drawn**: `stationBuild.ts` makes the station (the stairs and the
  words aside) Rapier `mesh` solids from its own triangles, after it has been
  stood on the planet (`standOnSphere`), so the collider is the drawn mesh;
  the stairs are climbed as ramps, the gate's leaves are moving solids.


### 53 — The Spooky House (`src/art/models/spookyHouse.ts`)

Jim, 16 December 2026: *"the spooky house should look like it looks on the
map, currently it looks again like a stall, nothing like what it is - model in
blender please"*. The reference is the map's own drawing (`drawSpookyHouse`,
`src/ui/parkMapArt.ts`): a purple two-storey house, 7 × 6 m, its steep roof
gabled to the front (ridge 10 m), warm yellow windows on every side and a
round one in each gable, crooked shutters, a boarded brown door under a little
pointed hood, scalloped bargeboards, a leaning chimney, and the map's white
ghost floating by the door.

`art/blend/spooky_house_build.py` → `spooky_house.blend` →
`spooky_house_export.py` → `src/art/assets/spookyHouse.glb` →
`spookyHouse.glb`.
`pnpm run blend:spooky-house` runs all three. Budget 200 KB.

- **One owner for the shared numbers**: `src/world/spookyHouse/dimensions.ts`,
  a leaf of literals the build reads with `ts_const` and asserts against the
  emitted vertices (plan reach 5.15 of 5.2 m; at child height inside the walls
  plus 0.3 m; ridge; the ghost floats from 2.64 m, over her head, and 2.09 m
  beside the door's axis, clear of its paving; nothing else reaches past the
  porch, `SPOOKY_HOUSE_PORCH_FRONT`, which the door is paved to). The game
  derives the house's ground claim (`boothFootprint.ts`), its plot, its doormat
  and its stand point (`spookyHouse/layout.ts`, `parkManifest.ts`,
  `stallPlacement.ts`) from the same numbers; the doormat and the stand are one.
- **Colours**: `art/models/spookyHouse.ts`, one row per node; shape-only
  `.glb`, no UVs. New `PALETTE.spookyPurple*` and `spookyWindow`.
- **Solid as drawn**: the door is a box; walls, window trim, roof, roof trim,
  hood, chimney and ghost are hulls, all owned by `'booth'` (`minigames/stalls.ts`).
- Only the outside changed: it is still the `spookyHouse` stall, and pressing
  at its door drops the curtain on the same mini-game.

### 54 — The wheelchair, authored in Sculta (`src/art/models/wheelchair.ts`)

Jim, 19 Dec 2026: *"some NPCs should be wheelchair users, and also in the
character select screen, can choose a wheelchair. The backpack should be on
the chair in this case."*

A sky-blue tube frame with pink grips, a stone-pink seat and backrest, two big
wheels with ink tyres, lemon rims, six spokes and push rims, two little ink
casters at the front, and a footrest. Sized round the kid rig, not the other
way round: the seat's top is at 0.22 m, just under her torso, so she sits in
it with her hips where they always are (`KID_HIP_HEIGHT`) and nothing sized to
her body moves; her hands meet the push rims; it is 1.09 m across the tyres,
inside `PLAYER_RADIUS` and inside a Rail Race lane.

- `art/sculta/wheelchair.sculta` is the source and owns every shape number. Its
  header has the build line: `pnpm dlx sculta-3d@0.4.7 eval --scene --strict
  --out src/art/assets/wheelchair.glb art/sculta/wheelchair.sculta`, then
  `pnpm run models` (budget 160 KB; ships at 136 KB). Render:
  `art/renders/wheelchair-iso.png`.
- Nodes: `frame`, `footrest`, `grips`, `seat`, `back`, and `tyre_0/1`,
  `wheel_0/1`, `caster_0/1` — each pair one mesh, placed by its node, pivoted
  on its axle so code turns it (`wheelchairRoller`). Origin on the ground under
  her, facing +Z.
- Colours in `wheelchair.ts`, one row per node; a node without a row, or a row
  without a node, throws at load.
- Her bag hangs on the back: `bagMount`, moved back by however far puts the
  front of the bag she wears against the backrest (`BackpackRig.frontOf`).

### 55 — The face-painting stall's designs, authored in Sculta (`src/art/style/faces.ts`)

Jim, 19 December 2026: *"make more decorative face paint, it should take up
the player's whole face, like a full-face tiger or spiderman etc, the others
too should be much larger, more artistic, and have full face coverage (not
eyes, but all skin)"*, in Sculta, which the repo already uses (#49–#51).

Nine designs, in the picker's order: **Tiger**, **Butterfly**, **Kitty**
(`catWhiskers`), **Unicorn**, **Spider Web**, **Rainbow** (`rainbowCheeks`),
**Flower Garden** (`flowerCheeks`), **Star and Moon** (`starEye`) and
**RiPika** (`ripikaCheeks`). Tiger, Unicorn and Spider Web are new; the other
six replace the old cheek stickers under their saved ids. The spider web is
our own: spun in from one top corner with a cartoon spider dangling down the
other cheek, never radiating from the nose and never red with white eyes.
RiPika follows the park's own critter (`ripika.ts`): tomato cheeks, a cocoa
nose, no pointed ears and no lightning edge.

`art/sculta/face_paint_<design>.sculta` is each design's source, after the
shared helpers in `face_paint_lib.sculta` and the **generated**
`face_paint_constants.sculta`. `pnpm run sculpt:face-paints`
(`scripts/build-face-paints.mts`) writes the constants, runs
`sculta-3d@0.4.7` `--strict` through `pnpm dlx` once per design, reads each
layer's outline back off the top face of its slab in the `.glb`, and packs
`src/art/assets/facePaintArt.ts` (45 KB, 16 KB gzipped, about 4 500 points in
all). `-- --render` also redraws the studio previews,
`art/renders/face-paint-<design>.png`. The `.glb`s are scratch; only the
packed outlines ship.

- **Flat art as slabs.** A design is layers of `extrude2d` slabs stacked in z,
  one per colour, named `<design>_<layer>_<colour>`. Overlapping shapes in one
  layer are unioned by Sculta, so a layer's outline is its real silhouette and
  the game fills it even-odd. Coordinates are face-window percent (x -50..50,
  y 50 at the top), on the kid's own face window (`FACE_PAINT_AUTHORED`).
- **One owner each.** Shapes belong to the `.sculta` files. Colours belong to
  `FACE_PAINT_COLOURS` in `faces.ts`, every one a `PALETTE`/`ART` entry under a
  paint-box name; the build writes them into the preview and refuses any
  other. Her eyes and smile (`KID_FACE`, now carrying `mouthW`/`mouthDrop`)
  and the reach (`FACE_PAINT_REACH`, `FACE_FILL_INSET`) reach the designs only
  through the generated constants.
- **Whole face, never her eyes.** A worn design's base colour becomes the
  baked face's background fill, so every texel of skin on her head is painted;
  its artwork is drawn *under* her face (`FaceFillLayers.under`), so her eyes,
  mouth and brows stay on top in every expression; her own blush is off while
  she is painted. Paint stops at `REACH` (55), clear of the canvas edge the
  rest of her head clamps to; the build fails on any point past it. Ears and
  neck are their own meshes and stay skin.
- **The crowd** still wears a floating overlay decal (`NPC_PAINT_DESIGNS`, now
  tiger, butterfly and unicorn): the artwork without its base, with the
  child's own eyes (`KID_FACE`) cut back out of it.
- **Her fringe covers her forehead** down to about y = 22, so every design
  lives from the eyes down: round the eyes, the nose bridge, the cheeks, the
  muzzle and the chin.

### 56 — The pets, modelled (`src/art/models/petAsset.ts`, `art/blend/pets_*.py`)

Jim, 20 December 2026: *"the pets choose their own clothes themselves ... Model
it all as real model meshes and re-model any pets which are currently made
from geometric primitives."* The pets were spheres and cones in `pets.ts`. They
are being remodelled a few at a time, so the clothes can then be fitted to
real bodies. **Done: the Little Bunny, the Little Kitten, the Little
Mouse, Trilla (the puff) and RiPika** — every pet that was primitives.
Keeb-Kerb was already authored (`keebKerb.glb`). Their clothes are #57.

The three share **one body and one head**, so one set of clothes fits all
three. They differ in ears, tail and colour.

- **The body** is one fused plush form: a round tummy, two little arms at its
  sides and two big feet poking forward. It is a metaball field polygonised
  finely, decimated to about 2 200 triangles, relaxed, and then every vertex is
  pulled back onto the true field surface. Its normals are the field's own
  gradient, so the toon bands run smooth. The cream belly is **cut into the
  same surface** along a clean ellipse (its own node, `critter-belly`), not
  a patch laid on top.
- **The head** is a squashed sphere with baby-fat cheeks. Its UVs are the face
  window, so the face is **painted into the head's own texture**
  (`sharedBakedFace`, `src/art/models/CLAUDE.md`). There is one canvas per
  kind and expression, shared, with a material per pet.
- **Ears.**
  - **The kitten's** are #988's pointed ears, as Jim approved them (*"The
    kitten looks better now. Use that."*), rebuilt vertex for vertex from the
    old `pointedEars()`.
  - **The bunny's** are long cupped leaves, the right tip drooping forward (the
    one asymmetry, ART_DIRECTION §4).
  - **The mouse's** are round dishes.
  - The bunny's and the mouse's pink is cut into the same surface as the fur,
    like the belly.
- **Tails.**
  - The bunny has a lumpy cotton puff.
  - The kitten's tail is a tapering question mark up her back.
  - The mouse's is long and thin, pink, curled at the end.

**Trilla, the singing puff.** One pink ball, a curl of hair, two little feet.

- **Her ball is the critter's head**, scaled to her (0.2 m, squashed
  1 × 0.92 × 1.04, as the old sphere was). The scale and her ball's centre are
  an empty in the file, `puff-ball`, so the game reads them rather than typing
  them. Her face is baked into the ball's own texture like the others', which
  retires the floating face patch.
- **Her tummy is painted** into that texture **under** the face
  (`FaceFillLayers.under`): a pale oval under her smile. It was a protruding
  decal over the lower half of her face. Her singing face is the same canvas
  with the singing paint.
- **The curl** (`puff-curl`) is a tapering tube from her crown that hooks
  forward, off-centre. Its top stands where the old curl's did, so she is as
  tall for her width as before: measured in the game, she is 1.235 m wide to
  the old 1.234 m at the same height, so the sizer gives her the same ball and
  Keeb-Kerb (sized to the widest companion) is unchanged.
- **The feet** (`puff-feet`, the pet only) are two fused lobes under the front
  of the ball, in place of one flat blob. The hat-sized puff (the Trilla
  backpack) has none, as before.

**RiPika** (`ripika.ts`), built from her primitives' own numbers so she kept
her proportions — measured, she stands 1.471 m tall and 0.917 m wide to the
old 1.471 m and 0.911 m, so she still builds to `PET_RENDER_HEIGHT` as the
pet the others are sized to.

- **Her skull is the critter head again**, scaled to hers by the
  `ripika-skull` empty, her face baked into its UVs. Her face paint is tuned
  to that window (`RIPIKA_FACE_PAINT`).
- **Her body** (`ripika-body`, `ripika-tummy`) is an ellipsoid meshed in rings
  round the middle of her tummy, so the cream is a cap of whole rings with a
  clean edge and nothing to snap. The cream collar flash went: it sat behind
  her chin, where no camera in the game saw it.
- **Arms and legs** swing in the walk, so each is hinged at its own pivot. Arm
  and mitten (`ripika-arm`, `ripika-paw`), thigh and foot (`ripika-thigh`,
  `ripika-foot`) are each one fused surface with the cocoa cut into it along a
  plane. Only the right of each pair is in the file; the left is its mirror,
  made once at load (`petMirroredMesh`).
- **Ears** are a lathe each with the cocoa tip cut at a whole ring
  (`ripika-ears`, `ripika-ear-tips`); **the tuft** a small lathe
  (`ripika-tuft`). All hinged at her head pivot and authored at
  `RIPIKA_HEAD_SCALE`, which the build reads from `ripika.ts`, so
  `buildRipikaHead(scale)` scales the head as one (the RiPika backpack).
- **The tail** is the three rounded slabs (`ripika-tail-root/-mid/-tip`),
  hinged at its mount, in the tail's frame before its cant, which stays in
  `ripika.ts` with the wag.
- The stone statue, the wild green one and space RiPika are the same model in
  other palettes, as before. The statue's static face now bakes onto authored
  UVs (`applyStaticBakedFace(…, { uvsAuthored: true })`).

**Where clothes go.** Each body plan carries the wardrobe's attach points as
empties, `critter.attach.{hat,torso,foot.L,foot.R}` and
`puff.attach.{hat,foot.L,foot.R}` and `ripika.attach.{hat,torso,foot.L,foot.R}`
(`pets_constants.py`'s `CRITTER_ATTACH`, `PUFF_ATTACH`, `RIPIKA_ATTACH`). `pets.ts` hangs an `Object3D` named `attach.<slot>` at each,
the hat's on the head so it nods with her, the rest on the body. This is the
contract `petClothes.ts`' `measurePetFit` reads (feat/pet-wardrobe); it
prefers these to measuring. All empties are top-level in the pet's own space:
under a quantized mesh node they would inherit its tiny step scale.

**Nodes** (one per colour, as `readGlbParts` wants):

- `critter-body` and `critter-belly`, at the origin;
- `critter-head` (UVs: the face window) and `{bunny,kitten,mouse}-ears` /
  `-ears-inner`, **hinged at the head pivot**: the node translation is the
  pivot, which the game reads off the file (`petPart('critter-head').position`);
- `{bunny,kitten,mouse}-tail`, at the origin;
- `puff-curl`, hinged at the puff's head pivot, and `puff-feet`, at the origin;
- RiPika's: `ripika-body`, `ripika-tummy` at the origin; `ripika-ears`,
  `ripika-ear-tips`, `ripika-tuft` at her head pivot; `ripika-arm`,
  `ripika-paw`, `ripika-thigh`, `ripika-foot` and the three tail slabs each at
  its own hinge;
- empties (`readGlbEmpties`): `puff-ball`, `ripika-skull` and the
  `*.attach.*` points.

`critter-head` carries its face window as glTF `extras` (`faceWindow`:
spread round, spread down, tilt), so `check:baked-face` asks the asset where a
painted feature should land rather than keeping a copy of the numbers.

The file carries shape only. `pets.ts` paints every node from `PALETTE`/`ART`
and sizes the pet to `PET_RENDER_HEIGHT` by measuring it, as before.

**The ink outline** of a surface cut into pieces is the hull of the whole
(`petOutlineGeometry`: merged, welded, built once per kind). Outlining the fur
alone drew its cut edge as a ragged line under the tummy, and a recessed pink
panel showed its hull through as hairlines. The ears catch shadow but cast
none, as the primitive ears did.

**The pipeline:**

- `art/blend/pets_build.py` builds `art/blend/pets.blend`.
- `pets_export.py` writes `src/art/assets/pets.glb`, then **quantizes** it
  (`art/blend/glb_quantize.py`, `KHR_mesh_quantization`: 16-bit positions by a
  uniform node scale, byte normals, byte indices for a part under 256
  vertices), then lays every part's indices as a **triangle strip** where
  that is shorter (`glb_strip.py`, proved to unroll to exactly the list; the
  game unrolls it at load), packs each kind of data into one buffer view, and
  ships **no normals** for a part whose own vertex normals, derived at load
  by `petAsset.ts`, are near enough what it would have shipped
  (`DERIVED_NORMALS` lists them with the measurements). Stripping changed no
  pixel of the line-up of every pet; the derived normals changed 65 of its
  3.8 million. The pets ship in the boot set. `expandQuantizedPart`
  (`glb.ts`) turns it back into plain floats once, at load.
- `pnpm run models` holds `pets.glb` to its budget.
- `pnpm run blend:pets` runs all three.
- Every number lives in `art/blend/pets_constants.py`. The face canvas's guard
  band is read from `faces.ts` (`ts_const`).

The build asserts the node set and a 9 000-triangle budget. The export asserts
that only head nodes carry a translation, that nothing is scaled or rotated,
and that only the head carries UVs.

**Renders:** `art/renders/pets/critters-before-after-*.png`, old above and new
below. They come from the frozen line-up page `pet-samples.html?pets=…&yaw=…&pitch=…`
(dev server only; `?debug=no-ink,no-shadow` strips the outlines or the shadows
to tell an ink artefact from a modelling one).
Trilla's are `art/renders/pets/puff-before-after-*.png` (old left, new right),
with `puff-creator-preview.png` and `puff-parade.png` from the production build.
RiPika's are `ripika-before-after-*.png` and `ripika-statue.png`.

### 57 — The pets' clothes (`src/art/models/petClothesKit.ts`, `art/sculta/pet_hats.sculta`)

Jim, 20 December 2026: *"They don't start with clothes but they can choose
jackets and hats in their wardrobe. And where suitable, shoes. They can also
choose dresses. Model it all as real model meshes."* The wardrobe, the
choosing and the saving are the engineer's (`petClothes.ts`, feat/pet-wardrobe);
this is what the pets put on. Every garment in `PET_GARMENTS`, as a mesh
fitted to the body it goes on, in place of the primitive stand-ins.

**What suits whom** is `petClothes.ts`' `SHAPE_SLOTS`, and the file follows it:

| | hats | jackets | dresses | shoes |
|---|---|---|---|---|
| the bunny, kitten and mouse (one body) | ✓ | ✓ | ✓ | ✓ |
| RiPika | ✓ | ✓ | ✓ | ✓ |
| Trilla | ✓ | | | ✓ |
| Keeb-Kerb | ✓ | | | (its own boots) |
| the snakes | ✓ | | | |

Keeb-Kerb never takes off the mint boots with the cream cuffs, which are part
of who Keeb-Kerb is, so its body suits a hat only.

- **Hats** — bobble hat, top hat, sun hat, party hat. One of each, for a head
  **one unit wide**, its origin on the band; the game scales it by the head
  it sits on (`PetFit.headWidth`), so the same four fit every pet. Lathes,
  with a turned-up rib, a band, a flower, a pompom.
- **Jackets** — raincoat, puffy jacket, cardigan; **dresses** — party dress,
  sun dress. Each is the body it goes on **pushed out**: the same lobes the
  pet's own surface is made of (`pets_constants.py`, read, never retyped),
  inflated by a few millimetres, polygonised, cut at the neck and the hem and
  made into cloth with a thickness. So a coat cannot cut into the fur — the
  build measures it, and every one is 0.000 m into the body. The collar's
  edge is tucked up under the chin, out of sight from every side, and the
  build proves it is. A dress flares from the waist; the build widens the
  flare until the hem clears the shod feet (critter 0.079–0.080 m, RiPika
  0.075–0.094 m). The puffer is quilted in bands; the cardigan has a button
  band and three buttons cut into it; the party dress a frilled hem and dots;
  the sun dress flowers.
- **Shoes** — wellies, trainers, slippers. Each is the foot pushed out, its
  sole flat on the floor, cut at the ankle: wellies with a turned-over top,
  trainers with a white sole, slippers with a pompom. Built for the right
  foot; the left is its mirror, made once at load.

**One coat fits three animals.** Body garments are in each body plan's own
metres **before the sizer**, about the plan's attach point (#56's
`critter.attach.*`, `ripika.attach.*`, `puff.attach.*`), which the node carries
as its translation. The game scales each by the part it hangs on — the
inverse of the attach frame's scale, which is that pet's sizer — so the same
raincoat fits the bunny, the kitten and the mouse though each is sized
differently. `petClothesKit.ts` checks every body garment's translation
against the pets' file's attach empty by name at load, so a rebuild of one
file without the other is caught there rather than by a coat floating off a
kitten.

**Nodes:** `<style>.main` and `<style>.trim` for a hat (`topHat.main`);
`<style>.<plan>.main` / `.trim` for the rest (`raincoat.critter.main`,
`wellies.puff.trim`). The game paints `main` and `trim` from the garment's
`colour` and `trim` in `PET_GARMENTS`, so the wardrobe owns the colours and
the file owns the shapes; `style` is the name both use. The ink outline is the
welded hull of each piece, a darker shade of its own cloth.

**Not in the boot set.** No pet starts with anything on, so the clothes are a
lazy chunk of their own (`petClothes.ts`' `PET_CLOTHES`, `check:boot-chunk`'s
`LAZY_MODULES`). Importing it registers every garment. `main.ts` fetches it
with the game while the clothes are on, so the wardrobe's rail and the
backpack peek have it from the first frame; a parade pet handed an outfit
before it arrives wears nothing until it does, then puts on the newest one.

**Cost.** A dressed pet draws each garment piece and its outline: a hat, a
coat and shoes is 8 pieces and 8 outlines, 16 draw calls, more than the pet
itself. Every piece's geometry and material is shared between all the pets
wearing it.

**The pipeline:** the hats are `art/sculta/pet_hats.sculta`, built, checked and
packed by `pnpm run sculpt:pet-hats`. The coats, dresses and shoes were first
shaped by `pet_clothes_build.py`, as cloth with a lining. 29 December 2026:
`scripts/lighten-pet-clothes.mts` took the linings out and simplified each piece
by at most 1.2 mm (RiPika 2.4 mm), and the kit paints both sides of the cloth
instead. All of it together went from 27 740 triangles to 15 015.

**Renders** (`art/renders/pets/`): `clothes-lineup-{front,back,iso}.png`,
every pet dressed; `clothes-{hats,jackets,dresses,shoes}.png`, each garment on
each body it suits; `clothes-snakes.png`, the four hats on the snakes; `clothes-in-game.png`, the kitten in what she chose at the
wardrobe (left) and then with RiPika in sun hats, cardigans and wellies
(right), from the game; `clothes-wardrobe-rail.png`, the rail. The line-ups
are `pet-samples.html?pets=…&wear=…` (dev server only).

### 58 — Her glasses, modelled (`src/art/models/glasses.ts`, `art/sculta/glasses.sculta`)

Jim, 21 December 2026: *"we also need better sunglasses - the star glasses
aren't even transparent or even novelty glasses-shaped - model them in
modelling software pls. The sunglasses should be like normal sunglasses with
their frame colour choosable. In fact, all should have frame and lens colour
choosable, and have transparent lenses."* The three kinds she can wear, in
place of the primitive pairs.

- **Sunglasses** — wayfarer-ish: a flat brow bar thicker than the rest of the
  rim, the outer top corner lifted, tapering to a rounder bottom.
- **Star glasses** — a party pair: a fat five-pointed star round each lens,
  tips rounded like a toy's.
- **Heart glasses** — a heart round each lens, its dip and point rounded.

Each is one joined frame (two rims, a bridge arched clear of the nose
and two arms) and a lens surface (both lenses), worn on `kid.glassesAnchor`
with no offset or scale. Each lens faces mostly out of the eye it covers, so the
front wraps round her face. The arms run back along her head, about 3 cm off the
skull, over the top of each ear, and hook down behind it.

**Down over her eyes** (Jim, 29 December 2026: *"make sunglasses sit lower on
the player's face"*). Remade in Sculta: the first ones were fitted to eyes
measured at half their size, and stopped 2.8 cm above the bottoms of the real
ones. `DROP` in `glasses.sculta` is how far down her face all three sit; her head
is round, so it turns them too.

**Fitted to her measured head.** `pnpm run export:glasses-fit`
(`scripts/lib/glassesFit.mts`) builds `createKid()` and writes her skull, eyes
and ears in the anchor's frame to `art/sculta/glasses_constants.sculta`.
`check:glasses-fit` fails if the file and the kid disagree.

**Colours are the game's, by name.** `PlayerState.glassesFrameColour` and
`glassesLensColour` name entries of `GLASSES_FRAME_COLOURS` (8) and
`GLASSES_LENS_COLOURS` (8) in `state/types.ts`; the hex and each lens's opacity
are `glasses.ts`' `GLASSES_FRAME_SWATCHES` / `GLASSES_LENS_SWATCHES`, all
from `PALETTE`/`ART`. Each kind has its own default pair
(`GLASSES_DEFAULT_COLOURS`): sunglasses cherry/smoke, star sunshine/lemon,
heart pink/rose. A save from before the colours takes its kind's defaults.
The file holds shape and lens UVs only; the game paints both nodes.

**See-through lenses.** Each lens is one double-sided surface with
`depthWrite: false`. Its edge is buried in the middle of the rim, so there is
no gap round it and no lens edge to z-fight with the frame. The opaque frame
and her face, drawn first, occlude it correctly from every side. A painted
glint, two white streaks, sits in the lenses' own UV space as an emissive
map and an alpha map: one surface, no floating decal (`src/art/models/CLAUDE.md`).

**Proved** on the shipped bytes by `check:glasses-fit`:

- nothing of a pair is within 6 mm of her skin, and its arms rest over her ears;
- **her eyes**: from a camera level with her and from the game's, the bottom of
  the rim is 3 cm or more below the bottom of her eyes, the lower half of each
  eye is all seen through glass and at least half the outline of the upper;
- no fringe buries more than 12% of the front of a frame (`LEAN` tips the tops out
  over the hair and the bottoms in to her cheeks);
- **The arms.** Behind each hinge,
  no arm vertex sits outside a hair or hat surface that carries on round it.
  This covers every hair style × (no hat + each hat she may wear with it) ×
  kind: 300 combinations.
- **Controls.** Each run also checks that the arms pushed 12 cm out under long
  hair are caught, and that her eyes moved off the lenses are not counted as
  seen.

**Not in the boot set.** The pairs ship as a lazy chunk of their own
(`GLASSES_GLB`, `check:boot-chunk`'s `LAZY_MODULES`), fetched with the game
(`main.ts`' `loadGame`). A pair built before the chunk lands fills in when it
arrives. `thingIcon` waits for it before drawing a picture of one.

**The pipeline** is `pnpm run sculpt:glasses`: it measures her head, runs Sculta,
keeps the lenses' front surface alone, and simplifies to within 1.5 mm. The lenses'
UVs are worked out as the file is read. Totals: 7 512 triangles, 156 KB.
`art/blend/glasses_*` and `art/renders/glasses/` are the old Blender pairs.

### 59 — The slide's steps (`src/art/models/slideSteps.ts`, `art/sculta/slide_steps.sculta`)

Playground slide steps from the castle's roof up to where the ginormous slide
starts (#1045): two stringers with treads let into them, handrails both sides,
and a small railed platform on two poles. A kit, because each park's slide
starts at its own height (2.9 to 5.7 m over the roof): the stringers and rails
are drawn 2 m high with no vertex in the middle of their slope, and
`createSlideSteps` lengthens them there, then repeats the tread, the baluster
and the pole. The same builder stands them on the castle in the park and in the
roof garden, at `src/world/slide/steps.ts`'s one height. Sizes:
`src/world/slide/stepsSize.ts`. The flight is solid as its hull, a smooth slope.

### 61 — The dragon's long book (`src/art/models/dragonsBook.ts`, `art/sculta/dragons_book.sculta`)

The one very long book in the library's secret den, shut on a sloping stand with
gold corners and a ring to lift, and one small thing for each chapter she
finishes: a sign, a cheese roll, a ball of blue wool, a lunch box, a tin of
beans, a telephone, a hay bale, a toy hang-glider, a plan, a tray of chips and a
small spaceship. Every part and its paint: `dragonsBookParts.ts`; where each
stands: `library/layout.ts`. All solid as drawn, and all but the book lower than
a step. The things are our own models of objects the story names; whatever in
them counts as adapted from the book is shared under its licence (CC BY-SA 4.0).

### 60 — The fireworks' picnic area, authored in Sculta (`src/art/models/picnicArea.ts`)

Jim, 25 December 2026: *"in a new outside seated area with picknic benches,
which is used to trigger the fireworks."* Seven pieces in one file, laid out by
`src/world/fireworks/picnicPlan.ts`: the picnic **table** with its two benches,
the **food** on it (a jug, two cups, a plate of melon), the **lantern**, the
**sign** (three bursts on a night-blue board), the **rockets** in their crate
(also the picture on the "Watch Fireworks" prompt), the striped **rug** and the
**basket**.

- Source: `art/sculta/picnic_area.sculta`; build with `pnpm run sculpt:picnic-area`,
  which writes `src/art/assets/picnicArea.glb`, `picnicArea.glb` and the render
  `art/renders/picnic-area.png`. Colours by name in `picnicAreaStyles.ts`.
- Every node is solid with a shape of its own (`PicnicArea.ts`' `SOLIDS`), but the
  rug: a rug is cloth on the grass, and she stands on it.
- Normals are split at hard edges, so each mesh asks for a joined rainbow outline
  (`userData.smoothShell`).

---

## Keeb-Kerb's house (`src/art/models/keebHouse.ts`, `src/minigames/keebStories/`)

Jim, 26 December 2026: *"A new building please - Keeb-Kirb's house"*, a round
white house after a picture he sent, in our own shapes and colours, and *"this
house scene should be a non-interactive scripted event that happens inside"*.

- **Outside**: `art/sculta/keeb_house.sculta`, sizes in
  `src/world/keebHouse/dimensions.ts`, colours in `keebHouseStyles.ts`. The dome
  is cut away behind the arch and the ring behind the hall's back, so that no two
  faces lie on one plane.
- **Inside**: `art/sculta/keeb_dinner.sculta`, sizes in
  `src/minigames/keebStories/sizes.ts`. The dishes are its own: the banquet's are
  in the castle's chunk, which dinner does not otherwise need.
- **His mouth** is his own (the shape key `mouthOpen`, entry 46), and opens as
  wide as the dish in it; `test/keebDinnerFits.test.ts` measures that
  every dish goes in through it, and that her biscuit is in her palms.

## The mall's stalls (`src/art/models/mallStalls.ts`, `src/world/building/shops/`)

Jim, 28 December 2026: *"these stalls are also too reliant on geometric
primaries"*, and *"it is ok for them to share a common frame/base but the details
on top of that should be custom per stall"*.

- **Shapes**: `art/sculta/mall_stalls.sculta`, sizes from `shops/stallSizes.ts`.
  `frame_*` is the frame all eight stand on; every other part is one stall's.
- **Colours**: `mallStallStyles.ts`. Which parts make which stall: `PLANS` in
  `shops/kiosk.ts`.
- **Ornament is of the stall's making** (cloth, wood, trim), never lumps of what
  it sells: *"candy floss blobs on the roof/umbrella is not necessary"*.
- `check:stall-shape` holds that a piece is in all eight or in one, and that
  nothing but the sign's two painted faces is made as the game runs.

## The chips stall (`src/art/models/chipStall.ts`, `src/world/chipStall/`)

Jim, 27 December 2026: *"let's also add a new stall for fries/chips ... with a new
eating animation as soon as the character has bought them they eat them"*. The
building is a giant carton of chips, after a picture he sent, in our own shapes.

- **Shapes**: `art/sculta/chip_stall.sculta`. Sizes in
  `src/world/chipStall/dimensions.ts` (the stall) and `src/art/models/chipsPlan.ts`
  (the carton, and where each chip stands in it), the giant chips one by one in
  `chipHeap.ts`, colours in `chipStallStyles.ts`.
- **Triangles**: 1 788 for the stall, its table and parasol; 172 for a full
  carton, and 12 fewer for each chip gone.
- **Sauce bottles**: `art/sculta/sauce_bottles.sculta`, sizes in `saucePlan.ts`. Told
  apart by shape and by the picture on the label as well as by colour: round with a
  tomato, square with an egg, thin-necked with a chilli. The salt is a shaker: a
  metal top with holes, and a white crystal on its label. They stand on the counter all
  the time, one draw together with the carton while nobody is at it: 306 triangles, or
  972 with their labels when she is within 9 m. Without labels they are `far_*` in
  `chip_stall.sculta`.
- **The sauce** is made as she squeezes it (`sauceShape.ts`): 198 triangles a rope,
  never more than about 1 600. Salt is 16 grains of three triangles a shake, and
  never more than 288 triangles. Where each lies on the chips is `saucePile.ts`'s.
- **Eaten** by `src/entities/chipsPose.ts`: a real chip fewer each time, never scaled
  (`test/entities/eating.test.ts`).

## Santa hat (#1042)

Jim, 25 December 2026: *"a santa hat should be available, and also the NPCs
should all be wearing santa hats, and also the pets by default"*.

**Sculta.** `art/sculta/santa_hat.sculta` is the source and
`art/sculta/santa_hat_constants.sculta` is generated from the game's palette.
`node --import ./scripts/ts-extension-resolver-register.mjs scripts/build-santa-hat.mts`
builds, checks and packs it into `src/art/assets/santaHat.glb` (21 KB) and
`santaHat.glb`. 1052 triangles, two nodes: `felt` and `fur`.

It is made for a head **one unit wide**, its origin in the middle of the band, so
`createSantaHat(headWidth)` in `src/art/models/santaHat.ts` fits her, the crowd,
the pets and the RiPika statues with one shared geometry.

## Flower Crown

Jim, 29 December 2026: *"the flower crown flowers don't really look like
flowers - make them use actual petals etc, not blobs, modelled"*.

**Sculta.** `art/sculta/flower_crown.sculta` is the source;
`node --import ./scripts/ts-extension-resolver-register.mjs scripts/build-flower-crown.mts`
builds and checks `src/art/assets/flowerCrown.glb` (18 KB: its normals are worked out by the game). One closed mesh,
`crown`, of 1240 triangles, painted in tags: red for the primroses' petals,
green for the daisies', blue for the centres, black for the band and leaves.

`flowerCrownGeometry(colours)` in `src/art/models/flowerCrown.ts` turns the tags
into the colour she chose, a paler shade of it, yellow and green: one draw.

## Parachute pack (#1046)

Jim, 25 December 2026: *"they should be wearing a parachute normally and the
strings come from a pack on their back"*.

**Sculta.** `art/sculta/parachute_pack.sculta` is the source and
`art/sculta/parachute_pack_constants.sculta` is generated from
`src/art/models/parachutePackDimensions.ts`.
`node --import ./scripts/ts-extension-resolver-register.mjs scripts/build-parachute-pack.mts`
builds it, measures that the risers clear her head and end where the strings
are tied, and packs it into `src/art/assets/parachutePack.glb` and
`parachutePack.glb`. Nodes: `pack`, `flap`, `straps`, `buckle`, `risers`.

`createParachutePack(scale, colour)` in `src/art/models/parachutePack.ts` puts it
on her back at `jetpackAnchor`, and on each pet smaller in its own colour. The
canopy is no model: it is a cloth (`src/world/balloon/chuteCloth.ts`).

### 61 — The fast rollercoaster's train, modelled in Sculta (`src/art/models/fastCar.ts`)

Issue #1073. Jim: *"Make the car more streamlined for this one."* One car's
parts, then the first car's long nose and low screen, and the last car's
tapered tail and fins.

- `art/sculta/fast_car.sculta` is the source; `fast_car_constants.sculta` is
  **generated** by `scripts/build-fast-car.mts` from
  `src/world/fastCoaster/dimensions.ts` and `PALETTE`.
- The script measures the `.glb` it wrote (envelope, nose, both cushions)
  and only then holds `src/art/assets/fastCar.glb` to its budget.
- In the game each car is one mesh, its parts' colours on its corners.

### 62 — The log flume, modelled in Sculta (`src/world/flume/kit.ts`)

Issue #1073. The log and its seats, the duck that has a log to itself, one bay
of the wooden channel, the lift's strap and cleat, the winding house, and the
beaver with the post it is gnawing through.

- `art/sculta/log_flume.sculta` is the source; `pnpm run sculpt:log-flume`
  hands it the sizes in `src/world/flume/dimensions.ts`, checks what it wrote
  against the budget and writes `src/art/assets/logFlume.glb`.
- The `.glb` is shape only: `kitStyles.ts` gives each node its `PALETTE` colour,
  painted on its corners, so everything that stands still is one mesh.
- The trestles, the pool, the water and the splash are built in code beside it.
- Picture: `art/renders/log-flume.png`.

## Baby snake (#1071)

Jim, 25 December 2026: *"on finding baby snakes, make the camera zoom right into
show them up close"*. The five hidden babies were four spheres in a row, which
did not stand up to that.

**Sculta.** `art/sculta/baby_snake.sculta` is the source.
`node --import ./scripts/ts-extension-resolver-register.mjs scripts/build-baby-snake.mts`
builds, checks and packs it into `src/art/assets/babySnake.glb` (63 KB) and
`babySnake.glb`. 3028 triangles, four nodes: `coil`, `coil_bands`, `neck` and
`neck_bands`; the neck's origin is its foot, so the game folds it down into the
coil and rears it up.

`createBabySnake(colourway)` in `src/art/models/babySnake.ts` paints it in the
snakes' own colourways and gives it the head, face and tongue every snake has.

## Axolotl pet (#1070)

Jim, 25 December 2026: *"Let's put an axolotl that lives in the fountain in the
middle of the lake and be captured as your pet!"*

**Sculta.** `art/sculta/axolotl_pet.sculta` is the source and
`art/sculta/axolotl_pet_constants.sculta` is generated from the game's palette.
`pnpm run sculpt:axolotl-pet` builds, checks and packs it into
`src/art/assets/axolotlPet.glb` and `axolotlPet.glb`.

`src/art/models/axolotlPet.ts` assembles it: the leg four times over, the gills
mirrored, and the same painted face as the other pets baked into the head. There
are no bones; the wave of the tail, the walk and the flutter of the gills bend
the geometry itself. It is not the telly's axolotl
(`src/art/models/axolotl.ts`), which is made for a film's close-ups.

## Statue spotlight

Jim, 26 December 2026: *"Around the central statue there should be a spotlight
aimed at it to illuminate it"*.

**Sculta.** `art/sculta/statue_light.sculta` is the source; its sizes are read
from `src/world/statueLightSize.ts`. `pnpm run sculpt:statue-light` builds, checks
and packs it into `src/art/assets/statueLight.glb` (22 KB, 576 triangles).
`src/art/models/statueLight.ts` colours it; `src/world/StatueLights.ts` stands it
on the grass round the plaza and lights the statue.

### 63 — The Library's big books, modelled in Sculta (`src/art/models/displayBook.ts`)

Every book she can read stands cover out on a little wooden stand, 1.1 m by
1.35 m: far bigger than a real book, on purpose, so a child sees from across
the room which ones are hers. `art/sculta/display_book.sculta` is the shape,
its sizes from `src/art/models/displayBookPlan.ts`.

The covers are not painted by hand: `pnpm run sculpt:display-book` opens the
game in a silent browser and has the picture-book reader draw each book's own
title picture (`scripts/lib/coverSheetPage.ts`), bright on the left of one
sheet and grey with a gold star and ribbon on the right. Reading a book to its
end moves its picture to the right half: one mesh, one draw, no new shader.
**Run it again when a book is added or its cover or title picture changes**;
`check:library` goes red until you do.

### 64 — The toy balloons, modelled in Sculta (`src/art/models/balloons.ts`)

One teardrop with a neck and a tied knot, and each animal's own ears, beret,
goggles, wings, comb and tail, from `art/sculta/toy_balloons.sculta`; its
sizes are `src/art/models/balloonShape.ts`, the one owner, written out for it
by `pnpm run sculpt:toy-balloons`, which packs `src/art/assets/toyBalloons.glb`.
The snake (29 Dec 2026) is a skin of its own, one closed mesh from knot to nose:
966 triangles, its bands and tongue colours of it. Each balloon
is two draws, a baked skin and its painted face, and 1146 to 1456 triangles.
Keeb-Kerb's is no model of its own: its head, off the game's own figure
(`minigames/keebKerb/figure.ts`), over a neck and the same knot.

The balloon seller's bunch (`BalloonSellersBunch.ts`): ten plain round ones in
one draw, and one of each character.

A balloon's origin is its **knot**. The string is not part of it: every string
in a bunch is one mesh (`src/entities/balloonString.ts`, 96 triangles each)
through the points the physics has it at (`src/entities/balloonBunch.ts`), and
it lies against a child as she is drawn (`src/entities/kidShape.ts`, measured
off the model, so a new hat or hair style needs nothing).

### 65 — The ticket booth and the ride's name board (`src/art/models/ticketBooth.ts`)

Jim, 26 December 2026: *"If there's an entrance it needs to be more obvious like
a ticket booth and right next to the attraction itself."* One booth for the
Dodgems, the Water Fight and the balloon, in each ride's own colour, 204
triangles without its keeper; the ferris wheel wears the same board on the
beam of its gate (74). `art/sculta/ticket_booth.sculta` is the shape, its sizes from
`src/world/ticketBooth/dimensions.ts`; `pnpm run sculpt:ticket-booth` builds it.
Names, icons and colours are `src/world/ticketBooth/booths.ts`.

### 66 — The older readers' room and the bookcase lamps, modelled in Sculta (`src/art/models/olderRoom.ts`, `shelfLamp.ts`)

The room off the reading room where the chapter books live has three pieces of
its own: a window seat, a tall night window and a globe on a stand.
`art/sculta/older_room.sculta` is their source, `olderRoomPlan.ts` their sizes;
`pnpm run sculpt:older-room` builds `src/art/assets/olderRoom.glb`.

Every bookcase has a slim dark brass lamp along its top, its glass showing as a
glowing line along both edges (down the middle of a free-standing one): `art/sculta/shelf_lamp.sculta`, `shelfLampPlan.ts`,
`pnpm run sculpt:shelf-lamp`, `src/art/assets/shelfLamp.glb`. It is baked into
its bookcase, so no lamp is a draw of its own. The floor lamps standing about
are in the same file: the nook lamp's outline in 180 triangles for its 676. The light it gives is not a
light either: `src/world/library/shelfLamps.ts` works out one picture of them
all, the den's and the floor lamps standing about (`LIBRARY_STANDING_LAMPS`) with them, and the fairy lights' shader (`BulbLight.ts`) shows it while she is inside.

### 67 — Everything anybody eats, bitten away in Sculta (`src/art/models/foods.ts`)

Jim, 27 December 2026: *"we need animations of all the foods, which are just a
few meshes with bites taken out, for example, the triple ice cream could
disappear one scoop at a time, the candy floss would disappear one bite at a
time with the stick staying there"*. `art/sculta/foods.sculta` cuts the bites,
`foodPlan.ts` owns the sizes and where each bite is, `pnpm run sculpt:foods`
builds `src/art/assets/foods.glb`. One mesh in the hand at a time, never scaled,
its flavour in its corners. Triangles before each bite, and after the last:

| Food | Triangles, step by step |
| --- | --- |
| `floss.pink` | 490 → 558 → 558 → 540 → 28 |
| `ice.minty` | 268 → 342 → 224 → 280 → gone |
| `ice.rainbowTriple` | 604 → 372 → 204 → 224 → 280 → gone |
| `candy.jellySnakes` | 934 → 632 → 330 → 28 |
| `feast.roast` | 222 → 330 → 442 → 552 → 132 |
| `feast.pie` | 44 → 80 → 150 → gone |
| `feast.loaf` | 168 → 242 → 200 → gone |
| `breakfast.cheerios` | 216 → 216 → 216 → 216 → 158 |

The other flavours are the same shapes. A spoon goes full, empty, full; what
is in the bowl goes with it (`src/world/hotel/breakfast.ts`; a bowl being eaten holds 240 of
hearts or 252 of squares, against 600 and 396 on the tables): the cereals lose
their own hearts and squares, the top ones first, and yoghurt stands lower at
108 triangles a level. Keeb-Kerb's shared biscuit has the same kind of steps in
`keeb_dinner.sculta` (each half 144–164, 140–174, 120–130).
`src/entities/eatingPose.ts` is how everybody eats them.

### 72 — The shopkeepers (`src/art/models/keeper.ts`, `keeperLooks.ts`)

Jim, 27 December 2026: *"re-model their whole bodies in the style of the
children"*. A shopkeeper is a child's parts (`createKid`) put together as a
grown-up: longer clothes, arms and legs and a smaller head, in an apron felt out
over what they wear. Who each of the sixteen is is a line of `keeperLooks.ts`.
2,250 to 2,570 triangles in four draws (body, head, face, both arms), with far
shapes; `keeperSize.ts` is the room they need.

### 68 — The phone she takes selfies with, modelled in Sculta (`src/art/models/selfiePhone.ts`)

`art/sculta/selfie_phone.sculta`, `selfiePhonePlan.ts`, `pnpm run sculpt:selfie-phone`,
`src/art/assets/selfiePhone.glb` (13.8 KB, 210 triangles, one copy, one draw). A pink case with a
heart and a camera bump on its back. **Its origin is its lens**, at the top of its front glass, looking
along −Z as a camera does: `src/selfie/phoneArm.ts` puts it where the photo is taken from. Fetched with
the selfie, and drawn only until the view goes into it.

### 73 — The snowball (`src/world/snowballs/Snowballs.ts`)

One lump of snow, 80 triangles, built in code: a sphere squeezed out of round. In
a hand, in the air, in bits and stuck to somebody are all instances of it, in one draw.

### 74 — The space wheel and its cars (`src/minigames/ferrisWheel/`)

Jim, 28 December 2026: *"remodel the ferris wheel around a space theme - cars
styled as rockets, flying saucers, etc"*. Built from primitives and lofted
rings, painted in the vertices: `spaceCars.ts` (rocket, flying saucer, ringed
planet, crescent moon; the numbers they share are `carPlan.ts`), `spaceWheel.ts`
(sun, rays, rims, orbits, stars), `launchPad.ts`, and `carRiders.ts` (the
children and pets in them, from the crowd's own models). The wheel in the park
and the one round her in the ride are this one model at one size, and
`carSwing.ts` swings both. Her own car is the same kind built for her seat:
glass from her feet up, thin bars, no ring or crescent before the window. The
boosters every car flies on and the bench inside are modelled in Sculta
(`art/sculta/ferris_car_parts.sculta`); the fire is particles
(`boosterFire.ts`). The planets and the Earth of the show are painted textures on
round shapes (`planetPaint.ts`, `space.ts`). `carPictures.ts` takes the choice's pictures of the cars. 

The way in (29 December 2026) is one model with the ride: the launch pad runs on
as a pier (`kioskProp.ts`) to a gate, at one end the ticket booth, a rocket on
its fins with a ringed planet on its nose, at the other a small rocket, and the
ride's name on the beam between. The booth, the small rocket and the beam are
`art/sculta/ferris_kiosk.sculta`, 1,434 triangles (the smaller kiosk before it
was 880); `pnpm run sculpt:ferris-kiosk` builds it to the sizes in
`wheelPlan.ts`. Its picture is `art/renders/ferris-kiosk.png`.

### 75 — The show in the castle, for the Skyride (`src/world/building/castleShow/`)

Jim, 29 December 2026: *"the castle interior from that perspective looks quite
blank. Add suits of armour etc and displays such as animated knights waving, on a
raised floor"*. Modelled in Sculta (`art/sculta/castle_show.sculta`, `pnpm run
sculpt:castle-show`, `castleShow.glb`, 129 KB): the empty suits and what they hold,
the waving knights, shields, crossed swords, torches, banners, racks, the throne and
the mouse on it, chests of treasure and a rocking horse. The floor, beams and
flags are laid in code along the track. 24 600 triangles in 13 draws at most, drawn
only while they can be seen: the knights and suits one by one, the rest by the length of
the room it stands in.

Its doors (Jim, 30 December 2026: *"make there be doors where the sky ride goes
through the castle … and only draw the inside when the doors are open"*) are the same
file's `door`: planks, two iron straps and a ring, 354 triangles. One shape, four leaves
in one draw, stretched to whatever holes the track makes (`castleShow/CastleDoors.ts`).

### 76 — Icicles (`src/world/icicles.ts`)

Jim, 31 December 2026: *"also make icicles grow and hang down from the library's
porch area when snowing"*, and then from the stations' roofs, the arcade's, and the
platforms she climbs to for a ride. **Sculta**: `art/sculta/icicles.sculta`, one
cluster of five, no two alike, in one joined mesh of 220 triangles
(`pnpm run sculpt:icicles`, `icicles.glb`, 11 KB, fetched after the start). The game
hangs some fifty of them in one draw, each stretched, turned and grown by its matrix.
