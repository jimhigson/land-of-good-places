# The arcade asset contract (#791)

The seam between the 3D Artist (branch `art/arcade-building`) and the Engineer
(branch `feat/arcade-791`). The Artist owns shape; the Engineer owns
placement, colliders, materials, lighting and behaviour.

**Every number below is owned by `src/world/arcade/dimensions.ts`** (a leaf,
plain literals). The Blender scripts read it through `art/blend/arcade_constants.py`;
the game imports it. Nobody types a figure twice. If a number must change,
change it there and re-run `pnpm run blend:arcade`; the build asserts every
figure against the vertices it emits.

## Files the Artist ships

| File | What | Loaded |
| --- | --- | --- |
| `src/world/arcade/dimensions.ts` | the shared numbers and the cabinet slots | anywhere (leaf) |
| `src/art/models/arcadeStyles.ts` | node → colour / outline / glow / painted table | anywhere (leaf, palette only) |
| `src/art/assets/arcade.glb` → `arcadeGlb.ts` | the exterior | with the park |
| `src/art/assets/arcadeRoom.glb` → `arcadeRoomGlb.ts` | the room shell and every cabinet model | lazy, when she goes in (`LazyPart`) |
| `art/blend/arcade_*.py`, `scripts/pack-arcade-*.mts`, `blend:arcade` / `render:arcade` in `package.json` | the authoring source | — |

The Engineer writes the loader (`src/art/models/arcadeAssets.ts` or similar),
the colliders, the bands, the space and everything else. **Do not create a
second `dimensions.ts`**; put the Engineer's own derived numbers (arrival
spot, stand spots, exit band) in a separate `layout.ts` that imports this one.

## Exterior — `arcade.glb`

A giant, chunky arcade cabinet you walk into: a "coin-door" doorway at the
bottom, the control deck (giant joystick, three giant buttons) jutting out
over the doorway as its canopy, a big glowing screen above, and a light-up
marquee spelling **ARCADE** in 3D letters ringed with chaser bulbs, a star on
top.

- **Footprint:** body 12.0 m wide (x ±`ARCADE_HALF_X` = ±6.0) × 7.6 m deep
  (z from `ARCADE_BACK_Z` −4.8 to `ARCADE_FRONT_Z` +2.8). The deck canopy
  overhangs to z +4.4 at x ±6.3, but only above y 4.4. Height to the star tip
  ≈ 11.4 m (≤ `ARCADE_TOP_Y` 11.6, asserted).
  **Plot:** `ARCADE_FOOTPRINT_RADIUS` 8.0 (every vertex in plan, asserted);
  `ARCADE_BOUNDING_RADIUS` 8.4.
- **Origin and facing:** building-local — origin on the ground at the plot
  centre, **+Z out through the front door**, +X across the facade, +Y up.
  Every node at an identity transform, placement baked into vertices. Stand
  it with `cameraFacing: true`, like the hotel, Reptile House and library.
  The body is sunk 0.3 m below y 0 for uneven ground; it has no bottom faces.
- **Door:** centred on x 0 in the facade plane z = `ARCADE_FRONT_Z` (2.8).
  Clear opening **3.0 m wide** (±`ARCADE_DOOR_HALF` 1.5; the player is
  1.24 m) × **3.6 m tall** (`ARCADE_DOOR_HEIGHT`), top corners rounded at
  `ARCADE_DOOR_CORNER_RADIUS` 0.5, so 3.1 m clear right at a jamb (over
  `TALLEST_CHILD_HEIGHT` 2.97). Behind it a **vestibule** 1.6 m deep
  (`ARCADE_VESTIBULE_DEPTH`) with straight jambs at x ±1.5 and the drawn inner
  doors (`ext-door`) as its back wall at **z 1.2**. No floor in the vestibule —
  pave it (`pavedTo` ≈ 1.2) or let the ground show. Put the entry band in
  the vestibule.
- **What is solid at child height (below y 4.4), exactly:** the body box
  x [−6, 6] × z [−4.8, 2.8] minus the vestibule x [−1.5, 1.5] × z [1.2, 2.8];
  plus the two door-frame posts, x [±1.5, ±2.1] (`ARCADE_DOOR_FRAME_HALF`) ×
  z [2.8, 3.0] (`ARCADE_DOOR_FRAME_PROUD` 0.2). Nothing else stands below
  4.4 m outside that (asserted by the build). Above 4.4 m the deck, screen
  and marquee are out of reach and need no collider.
- **Doormat / path:** the paving arrives at the facade's door-frame front,
  z = 3.0, on the door axis.

### Exterior nodes

| Node | Role |
| --- | --- |
| `ext-body` | the cabinet shell: base, screen housing, marquee housing, roof, vestibule jambs |
| `ext-trim` | the "T-moulding" rails round each side panel's profile |
| `ext-side-art` | big stars on the side panels (above the deck) |
| `ext-deck` | the control-deck canopy over the door |
| `ext-stick`, `ext-stick-ball` | giant joystick shaft and ball, on the deck |
| `ext-button-a/b/c` | three giant buttons, on the deck |
| `ext-bezel` | the screen surround |
| `ext-screen` | **painted** — the big screen; UVs 0..1 across its face (u left→right, v top→bottom, `planarUvCanvasTexture` convention). Glows its colour until painted |
| `ext-pixels-star`, `ext-pixels-heart` | a chunky pixel-art star and hearts standing 3 cm proud of the screen (hide them if you paint the screen) |
| `ext-marquee` | the marquee light box face (glow) |
| `ext-letters` | **the ARCADE sign**: 3D letters on the marquee (glow) |
| `ext-bulbs-a`, `ext-bulbs-b` | chaser bulbs round the marquee, alternating — animate the two materials out of phase for a chase |
| `ext-neon` | neon tube round the door frame (glow) |
| `ext-door-frame` | the chunky frame round the doorway (the only child-height thing proud of the facade) |
| `ext-door`, `ext-door-windows` | the inner swing doors at the vestibule back, and their porthole windows (glow) |
| `ext-coin-lamps` | two glowing "insert coin" slots on the door-frame posts |
| `ext-topper` | the star on the roof |

## Interior — `arcadeRoom.glb`

### The room (`room-*`, room-local)

- **Floor plate:** 20 × 14 m to the walls' centre lines
  (`ARCADE_ROOM_HALF_X` 10, `ARCADE_ROOM_HALF_Z` 7); floor top at y 0. Walls
  0.6 m thick (`ARCADE_ROOM_WALL_HALF` 0.3, inner faces at x ±9.7, z ±6.7),
  `ARCADE_ROOM_WALL_HEIGHT` 4.2 m. The floor slab runs to the walls' outer
  faces (the threshold has floor under it).
- **Doorway:** in the south wall (z +7), centred on x 0, the same
  3.0 × 3.6 m hole as outside (`ARCADE_DOOR_HALF`, `ARCADE_DOOR_HEIGHT`,
  `ARCADE_DOOR_CORNER_RADIUS`).
- **No ceiling** (the camera looks in from above). Lighting fixtures are
  spotlight cans on the north and west wall tops, plus neon stripes on those
  walls.
- **Each wall is its own node**, so the south and east walls (between the
  camera and her) can be faded on their own.

| Node | Role |
| --- | --- |
| `room-floor` | the carpet's base colour, the floor slab |
| `room-confetti-a/b/c` | arcade-carpet confetti (stars, squiggles, dots), 2 cm proud of the floor, decorative only |
| `room-wall-n/e/s/w` | the four walls (the south one has the doorway) |
| `room-neon-pink`, `room-neon-blue` | neon stripes on the north and west walls (glow) |
| `room-lamps`, `room-lamp-glow` | spotlight cans on the wall tops, and their lenses (glow) |

### The cabinets (`cab-*`, cabinet-local)

Four cabinet models, each authored about its **own** origin (so in the file
they overlap at the origin, which is expected): origin on the floor at the
centre of the footprint, **screen and controls facing +Z**. Every model has
the same footprint, **1.4 m wide × 1.2 m deep** (x ±0.7, z ±0.6, the control
panel's overhang included — collide that box), **2.8 m tall** to the marquee
(`ARCADE_CABINET_*`); Keeb-Kerb's star topper stands above that. Control
panel front edge at y 1.05, screen centre at y 1.75.

- `cab-keeb-*` — **"The Adventures of Keeb-Kerb"**, the playable one: sky
  blue with a star-and-bubbles motif (original, abstract — no character art
  on it), a star topper.
- `cab-a-*`, `cab-b-*`, `cab-c-*` — three cheerful generic shapes
  (rounded, scalloped and pointed marquees) for the "coming soon" cabinets.

Per model `<m>`: `cab-<m>-body`, `-trim`, `-bezel`, `-screen` (**painted**),
`-marquee` (**painted**), `-panel`, `-stick`, `-ball`, `-buttons`, `-art`;
Keeb-Kerb adds `-bubbles` and `-topper`.

- **`cab-keeb-screen` is the screen to draw the game's attract picture onto**;
  `cab-keeb-marquee` takes the game's title. Both carry UVs 0..1 across their
  face (u left→right, v top→bottom). The generic cabinets' screens and
  marquees carry the same UVs, so one shared "coming soon" canvas can go on
  all of them.

**Slots:** `ARCADE_CABINET_SLOTS` in `dimensions.ts` — seven, backs 0.1 m off
the north and west walls, screens facing into the room (the walls the camera
looks towards). **Keeb-Kerb is slot `keeb-kerb` at (0, −6), facing 0**,
straight ahead of the doorway. The east wall is free for later.

## Materials and vertex colours

- The `.glb`s carry **shape only: no materials, no vertex colours**, normals
  on, UVs only on `painted` nodes. Same as every kit on `main`.
- **One node = one colour role**, listed with its colour, outline and glow in
  `src/art/models/arcadeStyles.ts` (palette names only, ART_DIRECTION §5).
- For draw calls, bake per asset the way `doorFrames.ts`'s `bakeFrame` and
  `libraryRoomAssets.ts`'s `bakeModel` do: every non-glow part into one
  vertex-coloured toon mesh, every outlined part's hull into one back-face
  mesh, every glow part into one glow mesh, and each `painted` node as its own
  mesh with its canvas. Exterior ≈ 4 draw calls; the room ≈ 3; the cabinets
  ≈ 3 for all the generic ones merged, plus Keeb-Kerb's (kept a separate
  group so the rainbow highlight can measure it whole) and its screen.

## Triangle budget (asserted by the build)

| Asset | Budget |
| --- | --- |
| exterior, `arcade.glb` | ≤ 9 000 |
| room shell (`room-*`) | ≤ 5 000 |
| each cabinet model (`cab-<m>-*`) | ≤ 1 500 |

Seven placed cabinets plus the room come to ≤ ~15 500 triangles in the
interior space; the exterior is ≤ 9 000 in the park.
