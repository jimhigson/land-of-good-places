# The arcade asset contract (#791)

The seam between the 3D Artist (branch `art/arcade-building`) and the Engineer
(branch `feat/arcade-791`). The Artist owns shape; the Engineer owns
placement, colliders, materials, lighting and behaviour.

**Every number below is owned by `src/world/arcade/dimensions.ts`** (a leaf,
plain literals). The Blender scripts read it through `art/blend/arcade_constants.py`;
the game imports it. Nobody types a figure twice. If a number must change,
change it there and re-run `pnpm run blend:arcade`; the build asserts every
figure against the vertices it emits.

**Frozen (2 Dec, placement re-solves all 16 parks from them):**
`ARCADE_FOOTPRINT_RADIUS`, `ARCADE_BOUNDING_RADIUS`, and every door number —
`ARCADE_FRONT_Z`, `ARCADE_DOOR_HALF`, `ARCADE_DOOR_HEIGHT`,
`ARCADE_DOOR_CORNER_RADIUS`, `ARCADE_VESTIBULE_DEPTH`,
`ARCADE_DOOR_FRAME_HALF`, `ARCADE_DOOR_FRAME_PROUD`. Changing one needs the
Overseer first.

## Files the Artist ships

| File | What | Loaded |
| --- | --- | --- |
| `src/world/arcade/dimensions.ts` | the shared numbers and the cabinet slots | anywhere (leaf) |
| `src/art/models/arcadeStyles.ts` | node → colour / outline / glow / painted table, and optional per-slot liveries | anywhere (leaf, palette only) |
| `src/art/assets/arcade.glb` → `arcadeGlb.ts` (`ARCADE_GLB_BASE64`) | the exterior | with the park |
| `src/art/assets/arcadeRoom.glb` → `arcadeRoomGlb.ts` (`ARCADE_ROOM_GLB_BASE64`) | the room shell and every cabinet model | lazy, when she goes in (`LazyPart`) |
| `art/blend/arcade_{constants,build,export,render}.py`, `scripts/pack-arcade-asset.mts`, `blend:arcade` / `pack:arcade` / `render:arcade` | the authoring source | — |

The Engineer writes the loader (e.g. `src/art/models/arcadeAssets.ts`), the
colliders, the bands, the space and everything else. **Do not create a second
`dimensions.ts`**: put the Engineer's own derived numbers (arrival spot, stand
spots, exit band) in a separate `layout.ts` that imports this one.
`readGlbParts` (`art/style/glb.ts`) reads both files as is.

## Exterior — `arcade.glb` (28 nodes, 6 026 triangles, 166.5 KB)

A giant, chunky arcade cabinet you walk into: a "coin-door" doorway at the
bottom, the control deck (giant joystick, three giant buttons) jutting out
over the doorway as its canopy, a big glowing screen with a pixel-art star and
hearts, and a dark marquee spelling **ARCADE** in glowing 3D letters ringed
with chaser bulbs. Rainbow stripes run over the roof and a star stands on top.

- **Footprint:** body 12.0 m wide (x ±`ARCADE_HALF_X` 6.0) × 7.6 m deep
  (z from `ARCADE_BACK_Z` −4.8 to `ARCADE_FRONT_Z` +2.8). The deck canopy
  overhangs to z +3.9 (`ARCADE_DECK_FRONT_Z`) at x ±6.3, but only above
  y 4.6 (`ARCADE_DECK_UNDERSIDE_Y`). Height to the star's tip **12.10 m**
  (≤ `ARCADE_TOP_Y` 12.2, asserted). Measured reach in plan **7.73 m**:
  inside `ARCADE_FOOTPRINT_RADIUS` 8.0 (asserted); `ARCADE_BOUNDING_RADIUS`
  8.4 leaves room for the ink outlines.
- **Origin and facing:** building-local — origin on the ground at the plot
  centre, **+Z out through the front door**, +X across the facade, +Y up.
  Every node at an identity transform, placement baked into vertices. Stand
  it with `cameraFacing: true`, like the hotel, Reptile House and library.
  The body is sunk 0.3 m below y 0 (the door frame and inner doors too); it
  has no bottom faces.
- **Door:** centred on x 0 in the facade plane z = `ARCADE_FRONT_Z` (2.8).
  Clear opening **3.0 m wide** (±`ARCADE_DOOR_HALF` 1.5; the player is
  1.24 m) × **3.6 m tall** (`ARCADE_DOOR_HEIGHT`), top corners rounded at
  `ARCADE_DOOR_CORNER_RADIUS` 0.5, so 3.1 m clear right at a jamb (over
  `TALLEST_CHILD_HEIGHT` 2.97). Behind it a **vestibule** 1.6 m deep
  (`ARCADE_VESTIBULE_DEPTH`) with straight jambs at x ±1.5 and the drawn inner
  doors (`ext-door`) as its back wall at **z 1.2**. No floor in the vestibule:
  pave it (`pavedTo` ≈ 1.2) or let the ground show. Put the entry band in
  the vestibule.
- **What is solid at child height (below y 4.6), exactly** (asserted over
  every vertex): the body box x [−6, 6] × z [−4.8, 2.8] minus the vestibule
  x [−1.5, 1.5] × z [1.2, 2.8]; plus the two door-frame posts, x [±1.5, ±2.1]
  (`ARCADE_DOOR_FRAME_HALF`) × z [2.8, 3.0] (`ARCADE_DOOR_FRAME_PROUD` 0.2).
  The frame's lintel arches over the opening, no lower than the doorway's own
  head (3.1 m at the jamb), so it needs nothing the doorway's head does not.
  Nothing else stands below 4.6 m outside that. The deck, screen and marquee
  are out of reach even at the top of a jump and need no collider.
- **Doormat / path:** the paving arrives at the door frame's front,
  z = 3.0, on the door axis.

### Exterior nodes

| Node | Role |
| --- | --- |
| `ext-body` | the cabinet shell: base, screen housing, marquee housing, roof, vestibule jambs, two porthole recesses |
| `ext-trim` | the fat rail round each upper side panel (the cabinet's "T-moulding") |
| `ext-side-art` | a big star on each side panel |
| `ext-stripe-a/b/c/d` | rainbow racing stripes over the roof (what the game camera sees most of) |
| `ext-topper` | the star on the roof |
| `ext-deck` | the control-deck canopy over the door |
| `ext-stick`, `ext-stick-ball` | the giant joystick: washer and shaft, and its ball |
| `ext-button-a/b/c` | three giant domed buttons |
| `ext-coin-lamps` | two glowing "insert coin" slots on the deck's front edge (glow) |
| `ext-bezel` | the screen surround |
| `ext-screen` | **painted**: the big screen, 9.90 × 1.71 m (≈ 5.8 : 1), leaning back 12°. Glows its colour until painted |
| `ext-pixels-star`, `ext-pixels-heart` | a chunky pixel-art star and two hearts standing proud of the screen (glow; hide them if you paint the screen) |
| `ext-neon` | a neon tube round the screen bezel (glow) |
| `ext-marquee` | the marquee's dark backing board |
| `ext-letters` | **the ARCADE sign**: 3D letters in the game's fallback display face, Arial Rounded MT Bold (glow) |
| `ext-bulbs-a`, `ext-bulbs-b` | chaser bulbs round the marquee, alternating; animate the two out of phase for a chase (glow) |
| `ext-door-frame` | the fat round frame round the doorway, and the stile between the inner doors |
| `ext-door`, `ext-door-windows` | the inner swing doors at the vestibule's back, and their porthole windows (glow) |
| `ext-windows` | the panes of the two porthole windows beside the door (glow) |

## Interior — `arcadeRoom.glb` (55 nodes, 7 488 triangles, 256.1 KB)

### The room (`room-*`, room-local; 13 nodes, 2 648 triangles)

- **Floor plate:** 20 × 14 m to the walls' centre lines
  (`ARCADE_ROOM_HALF_X` 10, `ARCADE_ROOM_HALF_Z` 7); floor top at y 0 (slab
  0.3 m thick). Walls 0.6 m thick (`ARCADE_ROOM_WALL_HALF` 0.3, inner faces
  at x ±9.7, z ±6.7), `ARCADE_ROOM_WALL_HEIGHT` 4.2 m. The floor slab runs to
  the walls' outer faces (x ±10.3, z ±7.3), so the threshold has floor under it.
- **Doorway:** in the south wall (z +7), centred on x 0, the same
  3.0 × 3.6 m hole with the same rounded head as outside.
- **The way out is marked**: `room-door-frame` is the exterior's own frame,
  standing 0.2 m proud of the south wall's inner face. **Solid at child
  height: two posts, x [±1.5, ±2.1] × z [6.5, 6.7]**. It is the room's own
  door frame, so the room does not want a `doorFrames.ts` frame as well.
- **No ceiling** (the camera looks in from above). Lighting fixtures are
  spotlight cans on the north and west wall tops, plus neon zigzags on those
  walls, all above 3.3 m.
- **Each wall is its own node**, so the south and east walls (between the
  camera and her) can be faded on their own.

| Node | Role |
| --- | --- |
| `room-floor` | the carpet's base colour, the floor slab |
| `room-confetti-a/b/c` | arcade-carpet confetti (stars, dots, squiggles), flat shapes 2 cm over the floor, decorative only; none under a cabinet slot |
| `room-wall-n/e/s/w` | the four walls; the south one has the doorway |
| `room-door-frame` | the frame round the way out (see above) |
| `room-neon-pink`, `room-neon-blue` | neon zigzags on the north and west walls (glow) |
| `room-lamps`, `room-lamp-glow` | spotlight cans on the wall tops, and their lenses (glow) |

### The cabinets (`cab-*`, cabinet-local)

Four cabinet models, each authored about its **own** origin (so in the file
they overlap at the origin, which is expected): origin on the floor at the
centre of the footprint, **screen and controls facing +Z**. Every model
stays inside the same footprint, **1.4 m wide × 1.2 m deep** (x ±0.7,
z ±0.6, the control panel's overhang included; asserted) — collide that box.
The marquee's top is 2.8 m (`ARCADE_CABINET_HEIGHT`); each shape's crest
stands above it (generic tops 2.97–3.15 m; Keeb-Kerb's star topper 3.52 m).
Control panel front edge y 1.05 (`ARCADE_CABINET_PANEL_Y`); screen centre
y 1.75 (`ARCADE_CABINET_SCREEN_Y`, asserted).

- `cab-keeb-*` (1 410 triangles) — **"The Adventures of Keeb-Kerb"**, the
  playable one: sky blue with a soft cloud crest, a glowing star topper, and
  stars and bubbles up its sides. Abstract and original: no character art on
  it.
- `cab-a-*` (1 122, rounded top), `cab-b-*` (1 234, scalloped top),
  `cab-c-*` (1 074, crown top) — three cheerful generic shapes for the
  "coming soon" cabinets.

Per model `<m>`: `cab-<m>-body`, `-trim`, `-bezel`, `-screen` (**painted**),
`-marquee` (**painted**), `-panel`, `-stick`, `-ball`, `-buttons`, `-art`;
Keeb-Kerb adds `-bubbles` and `-topper`.

- **`cab-keeb-screen` is the screen to draw the game onto** (1.00 × 0.74 m,
  tilted back 7° to meet her eye); `cab-keeb-marquee` (1.19 × 0.32 m) takes
  the game's title. The generic cabinets' screens and marquees carry the same
  UVs, so one shared "coming soon" canvas can go on all of them.
- **UVs:** only `painted` nodes carry them (the export asserts it). The front
  face spans 0..1 (u left → right as she faces it). `v` is written
  `(top − z) / height` to cancel the exporter's `1 − v`, exactly as the
  library and Reptile House faces are: **paint through
  `planarUvCanvasTexture` (flipY = true), not `glbCanvasTexture`**. Every
  other face of a painted node is parked at (0.02, 0.02) — glTF (0.02, 0.98),
  the canvas's top-left corner — which the canvas must keep as plain fill.
  **The build asserts this on the emitted mesh** (`assert_painted`): the
  canvas sits only on the face pointing out of the panel, and every corner
  holds the UV its position asks for, so nothing is mirrored or turned. Before
  2b9a5b18 it sat on the back face, turned a quarter.

**Slots:** `ARCADE_CABINET_SLOTS` in `dimensions.ts`: seven, backs 0.1 m off
the north and west walls, screens facing into the room (the walls the camera
looks towards). **Keeb-Kerb is slot `keeb-kerb` at (0, −6), facing 0**,
straight ahead of the doorway. The east wall is free for later.
`ARCADE_CABINET_LIVERIES` in `arcadeStyles.ts` optionally recolours two
generic slots so no two neighbours match.

## Materials and vertex colours

- The `.glb`s carry **shape only: no materials, no vertex colours**, normals
  on, UVs only on `painted` nodes. Same as every kit on `main`.
- **One node = one colour role**, listed with its colour, outline and glow in
  `src/art/models/arcadeStyles.ts` (palette names only, ART_DIRECTION §5).
  The export asserts that every node has a row and every row a node.
- For draw calls, bake per asset the way `doorFrames.ts`'s `bakeFrame` and
  `libraryRoomAssets.ts`'s `bakeModel` do: every non-glow part into one
  vertex-coloured toon mesh, every outlined part's hull into one back-face
  mesh, every glow part into one glow mesh, and each `painted` node as its own
  mesh with its canvas. Exterior ≈ 4 draw calls; the room ≈ 3; the generic
  cabinets ≈ 3 merged, plus Keeb-Kerb's (kept a separate group so the rainbow
  highlight can measure it whole) and its screen.

## Triangle budget (asserted by the build)

| Asset | Budget | Built |
| --- | --- | --- |
| exterior, `arcade.glb` | ≤ 9 000 | 6 026 |
| room shell (`room-*`) | ≤ 5 000 | 2 648 |
| each cabinet model (`cab-<m>-*`) | ≤ 1 500 | 1 410 / 1 122 / 1 234 / 1 074 |

Seven placed cabinets plus the room come to about 11 000 triangles in the
interior space; the exterior is 6 026 in the park.

## Review renders

`pnpm run render:arcade` writes `art/renders/arcade/*.png` in the game's look
(Eevee, the four-band toon ramp read from `materials.ts`, glow, `inkTint`
outlines), with colours parsed from `arcadeStyles.ts`. Pass
`-- <out-dir> <exterior,room,cabinets> workbench` for the plain Workbench look.
`-- <out-dir> testcard` paints every `painted` node with a test card (an up
arrow, UP, a red top-left square), sampled the way the game samples it.
