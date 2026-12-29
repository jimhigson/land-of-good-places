import {
  Box3,
  BoxGeometry,
  CanvasTexture,
  Color,
  ConeGeometry,
  CylinderGeometry,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  type Object3D,
  OctahedronGeometry,
  PlaneGeometry,
  Quaternion,
  RingGeometry,
  Shape,
  ShapeGeometry,
  Sphere,
  SphereGeometry,
  SRGBColorSpace,
  Vector3,
} from 'three';
import { hexToCss, PALETTE } from '../../core/palette';
import { ART } from '../../art/style/artPalette';
import { Rng, TAU } from '../../core/mathUtils';
import { addOutline, decal, isOutlineMesh, solid, toonMaterial } from '../../art/style/materials';
import { waterMaterial } from '../../art/style/water';
import { BED_MATTRESS_TOP } from '../../art/models/hotelAssets';
import {
  BEDSIDE_TABLE_HALF_X,
  BEDSIDE_TABLE_HALF_Z,
  SUITE_WARDROBE,
  SUITE_WARDROBE_DOOR_REACH,
  SUITE_WARDROBE_FRONT_Z,
  SUITE_PET_WARDROBE,
  SUITE_PET_WARDROBE_DOOR_REACH,
  SUITE_PET_WARDROBE_FRONT_Z,
  petWardrobeFootprint,
  wardrobeFootprint,
} from './layout';
import { displayGarment, garmentsIn } from '../../art/models/petClothes';


/**
 * The furniture that stops a hotel room being a rectangle with a statue in it.
 *
 * Jim, 6 August 2026, having played it: *"make it generally more interesting
 * using the visual look of the game than just rectangular rooms that are mostly
 * empty."* This is the hotel's answer to `world/building/dressing.ts`, which
 * does the same job for the castle's decks, and it is deliberately the same
 * shape of answer: a small kit of chunky props, placed by the room's own
 * dressing method, so "what is in the lobby" is answerable by reading one list.
 *
 * ## Three rules every prop here obeys
 *
 * 1. **Fronts face +Z.** Jim's ruling, and the asset contract's (§7): the
 *    camera sits at focus + (+X, +Y, +Z), so an unrotated prop faces it. A sofa
 *    you can only see the back of is furniture wasted.
 * 2. **Only the silhouette gets an outline** (§4) — the sofa's mass, the
 *    crystal shards, the picture frame. Outlining a cushion as well fills the
 *    prop with internal lines and it stops reading as one object.
 * 3. **Anything flat on the floor is a `decal`**, and lives in a fixed height
 *    ladder so nothing z-fights: mosaic plate 0.02, rugs 0.03, the rainbow ring
 *    0.04, `Hotel.paintArrow`'s chevrons 0.06. Add to the top of the ladder,
 *    never in between.
 *
 * ## Why crystal, and why primitives
 *
 * The tower outside is a cluster of faceted crystal prisms
 * (`art/models/hotelAssets.ts`), so the inside is dressed in the same mineral:
 * hexagonal shards growing out of pots and corners, and little self-lit
 * octahedra for every lamp and sconce. All of it is primitive composition,
 * which ART_DIRECTION §7 calls the *preferred* way to build a model — none of
 * these shapes is the continuous organic form that would send it to Blender.
 */

/**
 * One rung of the floor-decal ladder — the vertical step between any two
 * overlapping horizontal faces on a floor.
 *
 * **Derived, not tuned** (Jim, live play, 8 Aug 2026: *"Rugs etc are coplanar
 * with floors, so they snap in and out and flicker due to z-buffer
 * rounding"*): the camera is orthographic with far = `CAMERA_DISTANCE`·3
 * (270 m) and WebGL guarantees only 16 depth bits on a phone, so one depth
 * step is ~4.1 mm along the view axis — ~6.7 mm of height at the 38° pitch.
 * Faces within about two steps of each other dither per pixel. Three steps —
 * 2 cm — is the rung that keeps every pair safely apart, and `check:hotel`
 * probe 17 measures every overlapping pair in every room against the same
 * derivation.
 *
 * The ladder itself (all rungs, in `DECAL_STEP`s above the floor): mosaic
 * plate 1; a rug's base 2 and its inner panel 3 (a tier-1 rug stacked on
 * another starts at 4); the rainbow ring 4; floor chevrons 4 (6 where they
 * cross a stacked rug). Add to the top, never in between.
 */
export const DECAL_STEP = 0.02;

/**
 * The default crystal palette — the tower's own three pastel tones plus the
 * blush that ties them to the park's masonry.
 *
 * The **first entry is the tallest shard's colour**, so a floor that wants a
 * differently-coloured crystal (Floor 50's are sky blue) passes its own list
 * with the hero tone first rather than repeating this shape of code.
 */
const CRYSTAL_TONES: readonly number[] = [
  PALETTE.glassTint,
  PALETTE.markerLilac,
  PALETTE.bubbleSkin,
  PALETTE.stonePink,
];

/**
 * **A model that is a knot of separate convex pieces says so here**, on its group's `userData`: the hotel's props (`HotelProps`, `placeProps`) then
 * make each piece a solid of its own, where one hull of the lot would bridge the gaps between them — a crystal cluster's hull stands 0.22 m off every
 * shard it spans (`check:solids` clause 2, hotel breakfast room, seed 5, 10 Dec 2026).
 */
export const CONVEX_PARTS = 'convexParts';

/**
 * A knot of faceted crystal shards, growing out of the floor.
 *
 * Six-sided cones, because a cone with a handful of radial segments *is* a
 * crystal prism and a smooth one is a party hat. The tallest shard is gently
 * self-lit so the corner it stands in still reads after dark, when a room whose
 * only other light is a disco ball would otherwise go flat.
 *
 * `seed` is a plain number rather than a shared `Rng`: each cluster is then a
 * pure function of its own seed, so adding one to the lobby cannot silently
 * reshape the one in the suite (`core/mathUtils.ts`'s `candidateRng` header
 * tells the long version of that story).
 */
export function crystalCluster(
  seed: number,
  scale = 1,
  tones: readonly number[] = CRYSTAL_TONES,
): Group {
  const group = new Group();
  group.name = 'hotel.crystals';
  // Each shard is a convex solid of its own, as it is drawn: one hull of the cluster is a bridge across the gaps between them (`CONVEX_PARTS`).
  group.userData[CONVEX_PARTS] = true;
  const rng = new Rng(seed);

  const count = rng.int(3, 4);
  for (let i = 0; i < count; i += 1) {
    const tall = i === 0;
    const height = (tall ? rng.range(1.5, 1.9) : rng.range(0.7, 1.2)) * scale;
    const radius = rng.range(0.2, 0.32) * scale;
    const colour = tall ? (tones[0] ?? PALETTE.glassTint) : rng.pick(tones);
    const shard = solid(
      new Mesh(
        new ConeGeometry(radius, height, 6),
        toonMaterial(
          colour,
          tall ? { emissive: colour, emissiveIntensity: 0.34 } : { emissive: colour, emissiveIntensity: 0.16 },
        ),
      ),
    );
    const angle = (i / count) * TAU + rng.range(-0.4, 0.4);
    const out = tall ? 0 : rng.range(0.24, 0.42) * scale;
    shard.position.set(Math.cos(angle) * out, height / 2, Math.sin(angle) * out);
    // Leaned about its own foot, so it grew rather than got stood up.
    shard.rotation.set(rng.range(-0.16, 0.16), rng.range(0, TAU), rng.range(-0.16, 0.16));
    addOutline(shard, 0.02);
    group.add(shard);
  }
  return group;
}

/**
 * One small self-lit crystal — every lamp, sconce and bedside light here.
 *
 * An octahedron rather than a sphere: eight flat faces each take their own
 * toon band, which is what says "cut gem" without a specular highlight this
 * park has no lighting model for (§2 — metalness is never above 0).
 */
export function glowCrystal(colour: number, radius = 0.16): Mesh {
  return decal(
    new Mesh(
      new OctahedronGeometry(radius, 0),
      toonMaterial(colour, { emissive: colour, emissiveIntensity: 0.95 }),
    ),
  );
}

/**
 * A wall sconce: a stubby bracket with a glowing crystal in it.
 *
 * Built facing **+Z**, i.e. mounted on a wall that is behind it, so the caller
 * puts it against the north wall with no rotation and against the west wall
 * with `rotation.y = Math.PI / 2`.
 */
export function sconce(colour: number = PALETTE.liftFrame): Group {
  const group = new Group();
  group.name = 'hotel.sconce';

  const bracket = solid(
    new Mesh(new BoxGeometry(0.22, 0.5, 0.24), toonMaterial(PALETTE.stonePinkDark)),
  );
  bracket.position.z = 0.1;
  addOutline(bracket, 0.016);
  group.add(bracket);

  const cup = solid(
    new Mesh(new CylinderGeometry(0.2, 0.11, 0.16, 8), toonMaterial(PALETTE.buildingTrim)),
  );
  cup.position.set(0, 0.28, 0.24);
  group.add(cup);

  const light = glowCrystal(colour, 0.17);
  light.position.set(0, 0.44, 0.24);
  group.add(light);
  return group;
}

/**
 * A rug with real depth: a low box whose sides reach the floor, its top two
 * {@link DECAL_STEP}s up, the `accent` inner panel one more — so it reads as
 * woven rather than as a coloured hole in the floor, and no face of it can
 * ever be within a depth-buffer step of the surface it lies on.
 *
 * `tier` stacks rugs: the garden's lawn lies over its sand path, and two
 * rugs on the same rungs are exactly the coplanar flicker the ladder exists
 * to prevent. A tier-1 rug starts two rungs higher; its sides still reach
 * the floor.
 */
export function rug(width: number, depth: number, colour: number, accent: number, tier = 0): Group {
  const group = new Group();
  group.name = 'hotel.rug';

  const baseTop = (2 + 2 * tier) * DECAL_STEP;
  const base = decal(new Mesh(new BoxGeometry(width, baseTop, depth), toonMaterial(colour)));
  base.position.y = baseTop / 2;
  group.add(base);

  const inner = decal(
    new Mesh(new BoxGeometry(width - 0.7, 2 * DECAL_STEP, depth - 0.7), toonMaterial(accent)),
  );
  inner.position.y = baseTop;
  group.add(inner);
  return group;
}

/** A round rug — the same thing in discs, for under a statue or a disco ball. */
export function roundRug(radius: number, colour: number, accent: number, tier = 0): Group {
  const group = new Group();
  group.name = 'hotel.rug.round';

  const baseTop = (2 + 2 * tier) * DECAL_STEP;
  const base = decal(
    new Mesh(new CylinderGeometry(radius, radius, baseTop, 28), toonMaterial(colour)),
  );
  base.position.y = baseTop / 2;
  group.add(base);

  const inner = decal(
    new Mesh(
      new CylinderGeometry(radius - 0.45, radius - 0.45, 2 * DECAL_STEP, 16),
      toonMaterial(accent),
    ),
  );
  inner.position.y = baseTop;
  group.add(inner);
  return group;
}

/**
 * Concentric rainbow bands inlaid in the floor — the ring the giant RiPika
 * stands in the middle of.
 *
 * `RingGeometry` rather than six stacked discs: a ring is genuinely an annulus,
 * and drawing it as one avoids six coplanar surfaces fighting each other for
 * the same depth. Colours are `ART.rainbow`, the park's own six bands, so the
 * lobby floor and the hop ring are unmistakably the same rainbow.
 */
export function rainbowRing(innerRadius: number, band: number): Group {
  const group = new Group();
  group.name = 'hotel.rainbowRing';
  ART.rainbow.forEach((colour, index) => {
    const inner = innerRadius + index * band;
    const ring = decal(
      new Mesh(new RingGeometry(inner, inner + band * 0.94, 44), toonMaterial(colour)),
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 4 * DECAL_STEP;
    group.add(ring);
  });
  return group;
}

/**
 * The height of a sofa's seat — the surface a child who jumps onto one stands
 * on (plinth 0.3 + cushion 0.2). Named because two other files need the same
 * number: `Hotel` registers it as every sofa's collider top and standing
 * plate, and `check:hotel` probes a sofa at exactly this height.
 */
export const SOFA_SEAT_TOP = 0.5;

/** A sofa's depth, front to back — its plinth's, and so its whole plan's. */
const SOFA_DEPTH = 0.95;
/** The seat cushion: its inset from the sofa's width, its depth, and how far it sits forward. */
const SOFA_CUSHION_INSET = 0.3;
const SOFA_CUSHION_DEPTH = 0.85;
const SOFA_CUSHION_FORWARD = 0.03;
/** The back: how thick, how tall, and where its middle stands (back of the plan on −Z). */
const SOFA_BACK_DEPTH = 0.26;
const SOFA_BACK_HEIGHT = 0.62;
const SOFA_BACK_Y = 0.61;
const SOFA_BACK_Z = -0.35;
/** The arms: how wide, how tall, and where their middle stands. */
const SOFA_ARM_WIDTH = 0.26;
const SOFA_ARM_HEIGHT = 0.34;
const SOFA_ARM_Y = 0.47;
/** The pillows: a squashed sphere's radius and squash, how far in from each end, where. */
const SOFA_PILLOW_RADIUS = 0.22;
const SOFA_PILLOW_SQUASH = { x: 1.15, y: 0.72, z: 0.5 } as const;
const SOFA_PILLOW_IN = 0.55;
const SOFA_PILLOW_Y = 0.62;
const SOFA_PILLOW_Z = -0.19;

/**
 * A chunky sofa, seat at {@link SOFA_SEAT_TOP}, facing **+Z**. `Hotel` stands
 * it on {@link sofaPlan}: its drawn footprint, solid to the seat.
 */
export function sofa(width: number, colour: number, cushion: number): Group {
  const group = new Group();
  group.name = 'hotel.sofa';
  const body = toonMaterial(colour);

  const plinth = solid(new Mesh(new BoxGeometry(width, 0.3, SOFA_DEPTH), body));
  plinth.position.y = 0.15;
  addOutline(plinth, 0.018);
  group.add(plinth);

  const seat = solid(new Mesh(new BoxGeometry(width - SOFA_CUSHION_INSET, 0.2, SOFA_CUSHION_DEPTH), toonMaterial(cushion)));
  seat.position.set(0, 0.4, SOFA_CUSHION_FORWARD);
  group.add(seat);

  const back = solid(new Mesh(new BoxGeometry(width, SOFA_BACK_HEIGHT, SOFA_BACK_DEPTH), body));
  back.position.set(0, SOFA_BACK_Y, SOFA_BACK_Z);
  addOutline(back, 0.018);
  group.add(back);

  // The arms run from the front back to the backrest's face and stop there.
  // Run on through it, as they once did, and each arm's outer side lay in the
  // same plane as the back's own end — two faces of one colour fighting over
  // the same square, ink hull and all (`check:coplanar`, ART_DIRECTION "two
  // surfaces in the same plane"). Stopped at the face, the arm's end and the
  // back's front are back to back, and the arm's side meets the back's at an
  // edge rather than overlapping it.
  const armBack = SOFA_BACK_Z + SOFA_BACK_DEPTH / 2;
  const armFront = SOFA_DEPTH / 2;
  for (const side of [-1, 1]) {
    const arm = solid(new Mesh(new BoxGeometry(SOFA_ARM_WIDTH, SOFA_ARM_HEIGHT, armFront - armBack), body));
    arm.position.set(side * (width / 2 - SOFA_ARM_WIDTH / 2), SOFA_ARM_Y, (armFront + armBack) / 2);
    addOutline(arm, 0.018);
    group.add(arm);
  }

  // Two squashed pillows, because a straight line of upholstery reads as a
  // bench and this is meant to look sat-in.
  for (const side of [-1, 1]) {
    const pillow = solid(
      new Mesh(new SphereGeometry(SOFA_PILLOW_RADIUS, 14, 8), toonMaterial(PALETTE.blossomWhite)),
    );
    pillow.scale.set(SOFA_PILLOW_SQUASH.x, SOFA_PILLOW_SQUASH.y, SOFA_PILLOW_SQUASH.z);
    pillow.position.set(side * (width / 2 - SOFA_PILLOW_IN), SOFA_PILLOW_Y, SOFA_PILLOW_Z);
    group.add(pillow);
  }
  return group;
}

/**
 * **Everything a sofa's placement needs to know about its shape** — the
 * drawn sofa's own footprint, so every call site stands the sofa it draws
 * (the suite's had a 2.2 × 2.6 m footprint under a 3.2 × 0.95 m sofa, swept
 * to its axis-aligned box, and the census stood her on its air corners) —
 * and its top, the seat's.
 *
 * **One solid, to the seat.** Not its parts: her body is `PLAYER_RADIUS`
 * (0.62 m) round, and the seat in front of the back is 0.7 m deep, so with
 * the back solid to its own 0.92 m there is nowhere on the seat her body
 * fits — measured, the seat pushed every stand off it, and she stood on the
 * back instead. So the back above the seat is open to her jump, as this
 * file's own rule has always had it ("sailing over the backrest on the way is
 * a visual graze a six-year-old reads as bouncing onto the cushions").
 *
 * **The physics world has it as drawn** (#891, `shape: 'mesh'`): seat,
 * back, arms and pillows, each where it is. A capsule stands on the seat's
 * front edge with its back against the backrest, which the old engine's
 * footprint could not express; the seat is a step up, the back a jump.
 */
export function sofaPlan(width: number): { readonly halfX: number; readonly halfZ: number; readonly top: number; readonly shape: 'mesh' } {
  return {
    halfX: width / 2,
    halfZ: Math.max(SOFA_DEPTH / 2, -(SOFA_BACK_Z - SOFA_BACK_DEPTH / 2)),
    top: SOFA_SEAT_TOP,
    shape: 'mesh',
  };
}

/**
 * A framed picture, front on **+Z**, origin at the middle of the frame.
 *
 * The picture itself is *geometry*, not a canvas: three or four flat chunky
 * shapes standing a centimetre proud of the mount. ART_DIRECTION §3's rule for
 * painted things is that a texture should look like something that could have
 * been built as geometry — at which point, for four discs and a triangle, it is
 * cheaper and truer to simply build them. It also keeps the game's canvas
 * budget (§7: under 40 distinct textures) for the things that genuinely need
 * one.
 */
export function picture(width: number, height: number, seed: number): Group {
  const group = new Group();
  group.name = 'hotel.picture';
  const rng = new Rng(seed);

  const frame = solid(
    new Mesh(new BoxGeometry(width, height, 0.1), toonMaterial(PALETTE.woodLight)),
  );
  addOutline(frame, 0.016);
  group.add(frame);

  const mount = decal(
    new Mesh(
      new BoxGeometry(width - 0.16, height - 0.16, 0.06),
      toonMaterial(PALETTE.blossomWhite),
    ),
  );
  mount.position.z = 0.04;
  group.add(mount);

  const inks = [
    PALETTE.markerPink,
    PALETTE.markerMint,
    PALETTE.markerSky,
    PALETTE.markerLemon,
    PALETTE.markerLilac,
  ];
  const shapes = rng.int(3, 4);
  for (let i = 0; i < shapes; i += 1) {
    const r = rng.range(0.1, 0.2) * Math.min(width, height);
    const colour = inks[i % inks.length] ?? PALETTE.markerPink;
    // A disc or a triangle, both as **thin cylinders** — 18 sides or 3. A
    // `ConeGeometry` triangle would have been a spike sticking half a metre out
    // of the picture towards the viewer: a cone's radius runs perpendicular to
    // its axis, so tipping one flat does not flatten it (the same trap
    // `sunburst` fell into). A three-sided cylinder is a triangle with a
    // thickness you choose.
    const shape = decal(
      new Mesh(new CylinderGeometry(r, r, 0.04, rng.chance(0.5) ? 18 : 3), toonMaterial(colour)),
    );
    shape.rotation.x = Math.PI / 2;
    shape.position.set(
      rng.range(-1, 1) * (width / 2 - r - 0.2),
      rng.range(-1, 1) * (height / 2 - r - 0.2),
      0.08,
    );
    group.add(shape);
  }
  return group;
}

/**
 * **The hotel's five paintings.** Real pictures, painted once, hung everywhere.
 *
 * Jim, 7 August 2026: he wanted actual artwork on the walls rather than the
 * abstract discs-and-triangles {@link picture} composes out of geometry.
 *
 * ## Five, shared, and 256²
 *
 * ART_DIRECTION §7 caps the whole game at forty distinct textures, and this
 * round has already spent three (the lift dial's face, the television and the
 * Game Boy). So there are **five** canvases in total and every frame in the
 * hotel draws one of them — thirteen pictures, five textures. They are built
 * on first use and cached in {@link artworks}, so a hotel nobody visits pays
 * nothing and a hotel visited twice pays once.
 *
 * 256² because these are seen from across a room at an oblique angle under a
 * toon ramp. 512² would be four times the memory for detail the camera cannot
 * resolve, and it is the same reasoning behind everything else here being
 * chunky.
 *
 * ## Why these are canvases when `picture` is geometry
 *
 * §3's test for anything decorative is whether it *could* have been built as
 * geometry, and a painting is the one thing where the honest answer is no: a
 * painting is a flat image by definition, which is exactly what a texture is.
 * Drawing a rainbow, a cat and a ferris wheel out of primitives would be
 * thirty meshes per frame to imitate a picture.
 */
const artworks: (CanvasTexture | null)[] = [null, null, null, null, null];

/** How many there are. Callers index modulo this, so a hotel cannot run out. */
export const ARTWORK_COUNT = 5;

function artworkTexture(index: number): CanvasTexture {
  const slot = ((index % ARTWORK_COUNT) + ARTWORK_COUNT) % ARTWORK_COUNT;
  const cached = artworks[slot];
  if (cached) return cached;

  const SIZE = 256;
  const canvas = document.createElement('canvas');
  canvas.width = SIZE;
  canvas.height = SIZE;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('2D canvas context unavailable');

  const fill = (colour: number): void => {
    ctx.fillStyle = hexToCss(colour);
  };
  const disc = (x: number, y: number, r: number): void => {
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  };

  // Every one starts as paper, so a picture always reads as a picture.
  fill(PALETTE.blossomWhite);
  ctx.fillRect(0, 0, SIZE, SIZE);

  switch (slot) {
    case 0: {
      // A rainbow over a green hill — the game's own six bands.
      fill(PALETTE.skyDayBottom);
      ctx.fillRect(0, 0, SIZE, SIZE * 0.72);
      ctx.lineWidth = 15;
      ART.rainbow.forEach((colour, i) => {
        ctx.strokeStyle = hexToCss(colour);
        ctx.beginPath();
        ctx.arc(SIZE / 2, SIZE * 0.78, 40 + i * 15, Math.PI, 0);
        ctx.stroke();
      });
      fill(PALETTE.grass);
      ctx.beginPath();
      ctx.ellipse(SIZE / 2, SIZE * 0.95, SIZE * 0.62, SIZE * 0.24, 0, Math.PI, 0);
      ctx.fill();
      break;
    }
    case 1: {
      // A cat's face, filling the frame — a portrait, so it reads at a glance.
      fill(PALETTE.markerLemon);
      ctx.fillRect(0, 0, SIZE, SIZE);
      fill(ART.biscuitFur);
      for (const side of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(SIZE / 2 + side * 62, 92);
        ctx.lineTo(SIZE / 2 + side * 86, 26);
        ctx.lineTo(SIZE / 2 + side * 24, 58);
        ctx.closePath();
        ctx.fill();
      }
      disc(SIZE / 2, SIZE * 0.56, 88);
      fill(PALETTE.eyeDark);
      disc(SIZE / 2 - 32, SIZE * 0.5, 13);
      disc(SIZE / 2 + 32, SIZE * 0.5, 13);
      fill(PALETTE.markerPink);
      disc(SIZE / 2, SIZE * 0.6, 11);
      ctx.strokeStyle = hexToCss(PALETTE.ink);
      ctx.lineWidth = 4;
      for (const side of [-1, 1]) {
        for (const dy of [-8, 6]) {
          ctx.beginPath();
          ctx.moveTo(SIZE / 2 + side * 26, SIZE * 0.62 + dy);
          ctx.lineTo(SIZE / 2 + side * 104, SIZE * 0.62 + dy * 2.2);
          ctx.stroke();
        }
      }
      break;
    }
    case 2: {
      // The big wheel against a sunset.
      fill(PALETTE.skySunsetBottom);
      ctx.fillRect(0, 0, SIZE, SIZE);
      ctx.strokeStyle = hexToCss(PALETTE.markerSky);
      ctx.lineWidth = 11;
      ctx.beginPath();
      ctx.arc(SIZE / 2, SIZE * 0.45, 84, 0, Math.PI * 2);
      ctx.stroke();
      ctx.lineWidth = 6;
      for (let i = 0; i < 8; i += 1) {
        const angle = (i / 8) * Math.PI * 2;
        ctx.beginPath();
        ctx.moveTo(SIZE / 2, SIZE * 0.45);
        ctx.lineTo(SIZE / 2 + Math.cos(angle) * 84, SIZE * 0.45 + Math.sin(angle) * 84);
        ctx.stroke();
        fill(ART.rainbow[i % ART.rainbow.length] ?? PALETTE.markerPink);
        disc(SIZE / 2 + Math.cos(angle) * 84, SIZE * 0.45 + Math.sin(angle) * 84, 13);
      }
      fill(PALETTE.grassDark);
      ctx.fillRect(0, SIZE * 0.82, SIZE, SIZE * 0.18);
      break;
    }
    case 3: {
      // Flowers in a jug — the still life every hotel corridor has one of.
      fill(PALETTE.stonePinkLight);
      ctx.fillRect(0, 0, SIZE, SIZE);
      ctx.strokeStyle = hexToCss(PALETTE.leafDeep);
      ctx.lineWidth = 7;
      const blooms: readonly (readonly [number, number, number])[] = [
        [SIZE * 0.32, SIZE * 0.3, PALETTE.flowerRed],
        [SIZE * 0.5, SIZE * 0.22, PALETTE.flowerYellow],
        [SIZE * 0.68, SIZE * 0.32, PALETTE.markerLilac],
      ];
      for (const [x, y] of blooms) {
        ctx.beginPath();
        ctx.moveTo(SIZE / 2, SIZE * 0.66);
        ctx.quadraticCurveTo(SIZE / 2, y + 30, x, y);
        ctx.stroke();
      }
      for (const [x, y, colour] of blooms) {
        fill(colour);
        for (let i = 0; i < 6; i += 1) {
          const angle = (i / 6) * Math.PI * 2;
          disc(x + Math.cos(angle) * 20, y + Math.sin(angle) * 20, 15);
        }
        fill(PALETTE.markerLemon);
        disc(x, y, 13);
      }
      fill(PALETTE.buildingRoofDeep);
      ctx.beginPath();
      ctx.moveTo(SIZE * 0.38, SIZE * 0.66);
      ctx.lineTo(SIZE * 0.62, SIZE * 0.66);
      ctx.lineTo(SIZE * 0.58, SIZE * 0.94);
      ctx.lineTo(SIZE * 0.42, SIZE * 0.94);
      ctx.closePath();
      ctx.fill();
      break;
    }
    default: {
      // A little boat — the one the ocean floor deserves.
      fill(PALETTE.skyDayBottom);
      ctx.fillRect(0, 0, SIZE, SIZE * 0.6);
      fill(PALETTE.waterTop);
      ctx.fillRect(0, SIZE * 0.6, SIZE, SIZE * 0.4);
      fill(PALETTE.flowerYellow);
      disc(SIZE * 0.8, SIZE * 0.18, 30);
      fill(PALETTE.blossomWhite);
      ctx.beginPath();
      ctx.moveTo(SIZE * 0.5, SIZE * 0.16);
      ctx.lineTo(SIZE * 0.5, SIZE * 0.58);
      ctx.lineTo(SIZE * 0.24, SIZE * 0.58);
      ctx.closePath();
      ctx.fill();
      fill(PALETTE.markerPink);
      ctx.beginPath();
      ctx.moveTo(SIZE * 0.53, SIZE * 0.2);
      ctx.lineTo(SIZE * 0.76, SIZE * 0.58);
      ctx.lineTo(SIZE * 0.53, SIZE * 0.58);
      ctx.closePath();
      ctx.fill();
      fill(PALETTE.flowerRed);
      ctx.beginPath();
      ctx.moveTo(SIZE * 0.2, SIZE * 0.6);
      ctx.lineTo(SIZE * 0.8, SIZE * 0.6);
      ctx.lineTo(SIZE * 0.68, SIZE * 0.74);
      ctx.lineTo(SIZE * 0.32, SIZE * 0.74);
      ctx.closePath();
      ctx.fill();
      break;
    }
  }

  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 4;
  artworks[slot] = texture;
  return texture;
}

/**
 * A framed painting, front on **+Z** — one of the five {@link artworkTexture}s
 * in a chunky frame with a mount.
 *
 * The same construction as {@link picture} (which stays, because its abstract
 * shapes are right where a *pattern* is wanted) with the middle replaced by a
 * real image on a `decal` plane. `decal` rather than `solid` for the canvas
 * itself: a painting hangs flat against a wall, and a lit-from-the-side
 * painting reads as a poster peeling off.
 */
export function paintedPicture(width: number, height: number, art: number): Group {
  const group = new Group();
  group.name = 'hotel.artwork';

  const frame = solid(
    new Mesh(new BoxGeometry(width, height, 0.1), toonMaterial(PALETTE.woodLight)),
  );
  addOutline(frame, 0.016);
  group.add(frame);

  const mount = decal(
    new Mesh(new BoxGeometry(width - 0.14, height - 0.14, 0.06), toonMaterial(PALETTE.blossomWhite)),
  );
  mount.position.z = 0.04;
  group.add(mount);

  const canvasPlane = decal(
    new Mesh(
      new PlaneGeometry(width - 0.3, height - 0.3),
      toonMaterial(PALETTE.blossomWhite, {
        map: artworkTexture(art),
        // A gentle self-lift so a painting on a far wall is still legible at
        // dusk, in the same spirit as the mosaic floor's.
        emissive: PALETTE.blossomWhite,
        emissiveIntensity: 0.22,
      }),
    ),
  );
  canvasPlane.position.z = 0.075;
  group.add(canvasPlane);
  return group;
}

/**
 * A pot with crystal growing out of it — the hotel's houseplant.
 *
 * Jim asked for "crystal planters/clusters in corners", and a crystal in a pot
 * is the version of that which can stand in the middle of a room as well as in
 * a corner without looking like scenery that fell over.
 */
export function crystalPlanter(
  seed: number,
  potColour: number = PALETTE.stonePink,
  tones: readonly number[] = CRYSTAL_TONES,
): Group {
  const group = new Group();
  group.name = 'hotel.planter';

  const pot = solid(
    new Mesh(new CylinderGeometry(0.42, 0.34, 0.62, 12), toonMaterial(potColour)),
  );
  pot.position.y = 0.31;
  addOutline(pot, 0.018);
  group.add(pot);

  const rim = solid(
    new Mesh(new CylinderGeometry(0.46, 0.46, 0.12, 12), toonMaterial(PALETTE.stonePinkDark)),
  );
  rim.position.y = 0.6;
  group.add(rim);

  const cluster = crystalCluster(seed, 0.62, tones);
  cluster.position.y = 0.58;
  group.add(cluster);
  return group;
}

/**
 * A tall faceted crystal column, floor to near the wall line.
 *
 * The lobby's theme is "grand crystal welcome", and a column is the one prop
 * that says *grand* on its own: it is the only thing in the hotel taller than
 * a grown-up that a child can walk between. Six radial segments, exactly like
 * the shards and the tower outside — a smooth cylinder would read as a pipe.
 */
export function crystalColumn(height: number, colour: number = PALETTE.glassTint): Group {
  const group = new Group();
  group.name = 'hotel.column';

  const shaft = solid(
    new Mesh(
      new CylinderGeometry(0.36, 0.44, height, 6),
      toonMaterial(colour, { emissive: colour, emissiveIntensity: 0.22 }),
    ),
  );
  shaft.position.y = height / 2;
  addOutline(shaft, 0.022);
  group.add(shaft);

  for (const [y, r, h, tone] of [
    [0.16, 0.6, 0.32, PALETTE.markerLilac],
    [height - 0.16, 0.58, 0.32, PALETTE.markerLilac],
  ] as const) {
    const collar = solid(new Mesh(new CylinderGeometry(r, r, h, 6), toonMaterial(tone)));
    collar.position.y = y;
    addOutline(collar, 0.02);
    group.add(collar);
  }
  return group;
}

/**
 * A chunky flat five-point star, front on **+Z**.
 *
 * A real ten-vertex outline through `Shape`, not a texture: it is the single
 * shape Floor 50 repeats most, ART_DIRECTION §7 puts primitive composition
 * first, and the "yours" door already wears a solid star — so the corridor's
 * stars and the door's are unmistakably the same star.
 */
export function flatStar(radius: number, colour: number, lit = true): Mesh {
  const shape = new Shape();
  for (let i = 0; i < 10; i += 1) {
    const angle = (i / 10) * TAU - Math.PI / 2;
    const r = i % 2 === 0 ? radius : radius * 0.44;
    const x = Math.cos(angle) * r;
    const y = Math.sin(angle) * r;
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  shape.closePath();
  return decal(
    new Mesh(
      new ShapeGeometry(shape),
      toonMaterial(colour, lit ? { emissive: colour, emissiveIntensity: 0.55 } : {}),
    ),
  );
}

/**
 * One floor chevron — a real arrow, pointing along **+Z** before it is yawed.
 *
 * It used to be a `BoxGeometry(0.7, 0.04, 0.28)`, and QA's note on 6 August was
 * that from the play camera it read as "plain rectangles": a rectangle rotated
 * to lie along a direction says *there is a line here*, not *go that way*. This
 * is the notched chevron every wayfinding arrow in the world is, traced as one
 * `Shape` — six points, a flat fill, no texture — so it reads as a direction at
 * the one camera angle this game has.
 *
 * The tip is authored at **−Y** so that laying the shape flat (`rotation.x =
 * −π/2`, which is also what turns its +Z normal into +Y up) leaves it pointing
 * at +Z, ready for an ordinary yaw. The yaw has to be applied *after* that
 * tip-down rotation, hence `YXZ` — with the default `XYZ` order the arrow is
 * yawed in its own upright frame first and every chevron comes out pointing
 * the same way.
 */
export function floorChevron(colour: number, width = 1.05, length = 0.62): Mesh {
  const halfW = width / 2;
  const nose = length / 2;
  const thickness = length * 0.62;
  const shape = new Shape();
  shape.moveTo(0, -nose);
  shape.lineTo(halfW, nose - thickness);
  shape.lineTo(halfW, nose);
  shape.lineTo(0, -nose + thickness);
  shape.lineTo(-halfW, nose);
  shape.lineTo(-halfW, nose - thickness);
  shape.closePath();

  const arrow = decal(
    new Mesh(
      new ShapeGeometry(shape),
      toonMaterial(colour, { emissive: colour, emissiveIntensity: 0.4 }),
    ),
  );
  arrow.rotation.order = 'YXZ';
  return arrow;
}

/**
 * A cloud: three squashed spheres in a row, floating.
 *
 * Rooms here are open-topped, which is normally just how the iso camera gets
 * to look in — on Floor 50 it is also the reason a cloud can hang *above* the
 * wall line and be seen. `decal`, because a cloud that cast a shadow across
 * the corridor would be a cloud a child tries to walk under.
 */
export function cloud(seed: number, scale = 1): Group {
  const group = new Group();
  group.name = 'hotel.cloud';
  const rng = new Rng(seed);
  const material = toonMaterial(PALETTE.blossomWhite, {
    emissive: PALETTE.blossomWhite,
    emissiveIntensity: 0.3,
  });
  for (const [dx, dy, r] of [
    [-0.72, -0.06, 0.5],
    [0, 0.12, 0.68],
    [0.74, -0.04, 0.52],
  ] as const) {
    const puff = decal(new Mesh(new SphereGeometry(r * scale, 14, 8), material));
    puff.scale.set(1, 0.7, 0.86);
    puff.position.set(dx * scale, dy * scale + rng.range(-0.05, 0.05), rng.range(-0.1, 0.1));
    group.add(puff);
  }
  return group;
}

/**
 * A sun inlaid in the floor: two discs and a ring of chunky triangular rays.
 *
 * Floor 1's theme is "a sunny morning", and this is the thing that says so
 * from the lift doors. It is flat floor inlay in the same ladder as the rugs
 * (see this file's header) rather than a picture of a sun: sunlight on the
 * floor of a breakfast room is a shape the room could genuinely have, which
 * is §3's test for anything decorative.
 */
export function sunburst(radius: number): Group {
  const group = new Group();
  group.name = 'hotel.sunburst';

  // All twelve rays as **one flat `Shape`** — a twelve-point star.
  //
  // They were twelve `ConeGeometry(r, h, 3)` wedges first, which is wrong
  // twice over: a cone's radius runs perpendicular to its axis in *both*
  // directions, so laying one flat leaves it standing a third of a metre proud
  // of the floor rather than inlaid in it — and it cost twelve draw calls to
  // do that. One outline traced round alternating radii is genuinely flat,
  // genuinely one draw call, and is the same construction `flatStar` uses.
  const points = 12;
  const shape = new Shape();
  for (let i = 0; i < points * 2; i += 1) {
    const angle = (i / (points * 2)) * TAU;
    const r = i % 2 === 0 ? radius : radius * 0.66;
    const x = Math.cos(angle) * r;
    const y = Math.sin(angle) * r;
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  shape.closePath();
  const rays = decal(new Mesh(new ShapeGeometry(shape), toonMaterial(PALETTE.flowerYellow)));
  rays.rotation.x = -Math.PI / 2;
  rays.position.y = DECAL_STEP;
  group.add(rays);

  // Each piece one whole DECAL_STEP over the one below it — the first cut
  // spaced them 4 mm apart, which a 16-bit depth buffer cannot tell apart.
  const disc = decal(
    new Mesh(
      new CylinderGeometry(radius * 0.72, radius * 0.72, 2 * DECAL_STEP, 40),
      toonMaterial(PALETTE.markerLemon),
    ),
  );
  disc.position.y = DECAL_STEP;
  group.add(disc);

  const core = decal(
    new Mesh(
      new CylinderGeometry(radius * 0.4, radius * 0.4, 2 * DECAL_STEP, 32),
      toonMaterial(PALETTE.flowerYellow),
    ),
  );
  core.position.y = 2 * DECAL_STEP;
  group.add(core);
  return group;
}

/**
 * The suite's rainbow rug: a cream middle inside the park's six bands.
 *
 * Reuses {@link rainbowRing} rather than restating it, so the lobby's inlaid
 * rainbow and Eleri's bedroom rug can never drift into two different rainbows.
 */
export function rainbowRug(innerRadius: number, band: number): Group {
  const group = new Group();
  group.name = 'hotel.rainbowRug';
  // Top one DECAL_STEP under the ring's own rung, because the disc runs a
  // couple of centimetres under the innermost band.
  const middle = decal(
    new Mesh(
      new CylinderGeometry(innerRadius + 0.02, innerRadius + 0.02, 3 * DECAL_STEP, 32),
      toonMaterial(ART.cream),
    ),
  );
  middle.position.y = (3 * DECAL_STEP) / 2;
  group.add(middle);
  group.add(rainbowRing(innerRadius, band));
  return group;
}

/**
 * The blanket a napping child is tucked under — built with each suite bed,
 * hidden until `Hotel.nap` shows it (Jim, 8 August 2026: *"they should lie in
 * a bed visibly with a blanket on them"*).
 *
 * Bed-local, origin at the bed's origin: a chunky quilt over the body half of
 * the 1.4 × 2 m bed (the pillow end stays open — her head lies there, in the
 * air) with a folded-back sheet at the chest. Sized a whisker wider than the
 * mattress so its sides drape past the bed's own flat blanket rather than
 * sharing a face with anything, and every horizontal face is a step of its own
 * (the decal-ladder rule in this file's header, writ soft).
 *
 * **It is two boxes, not one, and that is the fix for Jim's second complaint
 * on 21 Aug 2026**: *"[the character] clips into the sheets"* — the body
 * poking out through the covers. The old quilt was a single 0.38 m slab whose
 * top face sat at y = 0.97 m, and this game's children are 2.12 m tall and
 * built out of chunky cartoon boxes: measured lying flat on the suite's own
 * mattress, her chest reaches 1.00 m, her collar 1.02 m and her shirt hem
 * 1.07 m. Every one of those stood proud of the covers. A duvet that is
 * merely *thicker* everywhere fixes that and reads as a mattress laid on top
 * of her, so instead the quilt is shaped like what is under it: a **mound**
 * over her torso and hips, and a **lower run** over her legs, which is what a
 * bed with somebody in it actually looks like. `check:hotel` probe 16 fires a
 * grid of rays straight down at the covers and asserts none of them reaches
 * the child, so these numbers are held against the real rig rather than by
 * this paragraph.
 *
 * `decal` because it exists only mid-nap: a shadow popping in and out with it
 * would read as a glitch, and nothing about a quilt needs one.
 */
export function napBlanket(colour: number): Group {
  const group = new Group();
  group.name = 'hotel.napBlanket';

  // The mound, over her torso and hips — the deep part.
  const moundTop = BED_MATTRESS_TOP + 0.57;
  const moundBottom = BED_MATTRESS_TOP + 0.02;
  const mound = decal(
    new Mesh(new BoxGeometry(1.5, moundTop - moundBottom, 0.84), toonMaterial(colour)),
  );
  mound.position.set(0, (moundTop + moundBottom) / 2, 0.06);
  addOutline(mound, 0.018);
  group.add(mound);

  // The lower run, over her legs and feet, down to the foot of the bed.
  const legsTop = BED_MATTRESS_TOP + 0.47;
  const legs = decal(
    new Mesh(new BoxGeometry(1.5, legsTop - moundBottom, 0.6), toonMaterial(colour)),
  );
  legs.position.set(0, (legsTop + moundBottom) / 2, 0.72);
  addOutline(legs, 0.018);
  group.add(legs);

  // The sheet, folded back over the top of the mound at her chest. Sits proud
  // of the mound's own top face so it reads as a fold rather than a stripe.
  const hem = decal(
    new Mesh(new BoxGeometry(1.54, 0.26, 0.28), toonMaterial(PALETTE.blossomWhite)),
  );
  hem.position.set(0, moundTop - 0.03, -0.28);
  group.add(hem);
  return group;
}

/**
 * A flat "Z" — the little sleep glyph that rises and fades off a napping
 * sleeper (issue #279's follow-up, Jim: *"animated z symbols float off the
 * player and all their pets"*).
 *
 * Traced as one ten-point outline, the same construction `flatStar` and
 * `floorChevron` use for exactly the same reason: a real shape reads as a
 * "Z" at a glance, where three thin boxes stacked and rotated would read as
 * three thin boxes until you squinted. Front on **+Z**, unrotated, per this
 * file's own rule. `transparent: true` because `Hotel.updateNapGlyphs`
 * fades each instance's own `material.opacity` as it rises — every glyph
 * gets its **own** material rather than a shared one for exactly that reason,
 * so one glyph mid-fade never dims its neighbours.
 */
export function napZGlyph(size: number, colour: number): Mesh {
  const half = size / 2;
  const stroke = size * 0.34;
  const shape = new Shape();
  shape.moveTo(-half, half);
  shape.lineTo(half, half);
  shape.lineTo(half, half - stroke);
  shape.lineTo(-half + stroke, -half + stroke);
  shape.lineTo(half, -half + stroke);
  shape.lineTo(half, -half);
  shape.lineTo(-half, -half);
  shape.lineTo(-half, -half + stroke);
  shape.lineTo(half - stroke, half - stroke);
  shape.lineTo(-half, half - stroke);
  shape.closePath();
  return decal(
    new Mesh(
      new ShapeGeometry(shape),
      toonMaterial(colour, {
        emissive: colour,
        emissiveIntensity: 0.6,
        transparent: true,
        depthWrite: false,
      }),
    ),
  );
}

/** The flat top of a buffet counter, metres — the reception desk's own height. */
export const BUFFET_TOP = 1.02;

/**
 * A long buffet counter, serving side on **+Z**.
 *
 * Built in the reception desk's language rather than by repeating the desk
 * itself: `createReceptionDesk` bows toward its customer and carries a key
 * board on its back, neither of which a twelve-metre run of hot food should
 * inherit. What it *does* borrow is the one number that matters — the counter
 * top at `RECEPTION_COUNTER_TOP`, so a child who has learnt to reach reception
 * can reach the cereal — and the violet-front / crystal-top colour pairing, so
 * the two obviously belong to the same hotel.
 */
export function buffetCounter(length: number): Group {
  const group = new Group();
  group.name = 'hotel.buffet';

  const front = solid(
    new Mesh(new BoxGeometry(length, 0.86, 0.72), toonMaterial(PALETTE.flowerViolet)),
  );
  front.position.y = 0.43;
  addOutline(front, 0.02);
  group.add(front);

  const top = solid(
    new Mesh(new BoxGeometry(length + 0.24, 0.16, 0.94), toonMaterial(PALETTE.glassTint)),
  );
  top.position.y = BUFFET_TOP - 0.08;
  addOutline(top, 0.02);
  group.add(top);

  // The tray rail — two chunky rods along the customer's side. It is the one
  // detail that says "buffet" rather than "wall with food on it".
  for (const y of [0.62, 0.84]) {
    const rail = solid(
      new Mesh(new CylinderGeometry(0.05, 0.05, length - 0.4, 8), toonMaterial(PALETTE.liftFrame)),
    );
    rail.rotation.z = Math.PI / 2;
    rail.position.set(0, y, 0.5);
    group.add(rail);
  }
  return group;
}

/**
 * The sparkle on a mirror ball: facet glints that twinkle as it turns, and a
 * slow drift of motes falling through the light under it.
 *
 * Jim, 7 August 2026: the lobby's ball should be *"as sparkly as possible"*.
 * The five `SpotLight`s (`Hotel.hangDiscoBall`) are the beams going round the
 * room; this is the ball itself catching the light, which is the half a real
 * one does with its own surface.
 *
 * ## Two `InstancedMesh`es and not one particle system
 *
 * Ninety glints and forty motes is a hundred and thirty little objects, and as
 * separate `Mesh`es that is a hundred and thirty draw calls hanging in the
 * middle of the lobby. Instanced, it is two. This is the same idiom the
 * dodgems' arena and the park's own crowd use, and the reason it is worth
 * naming here is the second half of it: **nothing is allocated per frame.**
 * The matrix, the vectors and the quaternion below are built once and written
 * over, and every random the animation needs was drawn at construction into a
 * `Float32Array` of phases. A twinkle that allocated a `Vector3` per instance
 * per frame would be 7,800 objects a second for the garbage collector, in a
 * game that already has a note in ORDER-OF-WORK about exactly that
 * (the balloon strings).
 *
 * Glints are **not** lit and cast nothing: they are `decal`, self-lit chips of
 * colour. A glint that took the toon ramp would go dark on the side of the
 * ball facing away from the key light, which is precisely the half a mirror
 * ball is *most* interesting on.
 */
export interface DiscoSparkle {
  /** Add to the ball's rotating group — they turn with the facets. */
  readonly glints: InstancedMesh;
  /** Add to the room, at the ball's height — these drift on their own. */
  readonly motes: InstancedMesh;
  update(elapsed: number): void;
}

/** Chips of light on the ball's surface, and specks drifting below it. */
const SPARKLE_GLINTS = 90;
const SPARKLE_MOTES = 40;
/** A glint's size: this much when dark, up to {@link GLINT_FLARE} more at the top of its twinkle. */
const GLINT_DIM = 0.25;
const GLINT_FLARE = 1.5;
/** A mote's size: this much at either end of its fall, up to {@link MOTE_FADE_IN} more in the middle. */
const MOTE_FADED = 0.25;
const MOTE_FADE_IN = 0.95;
/** How far below the ball a mote has fallen by the end of its run. */
const MOTE_FALL = 5.2;
/** Where a glint sits, as a multiple of the ball's radius: just proud of the facets. */
const GLINT_ORBIT = 1.015;

/**
 * How far one instance of `geometry` reaches from its own origin at scale 1:
 * what three's per-instance sphere (`geometry.boundingSphere` through the
 * instance matrix) can cover, with no rotation to rely on.
 */
function reachOf(geometry: SphereGeometry | OctahedronGeometry): number {
  if (geometry.boundingSphere === null) geometry.computeBoundingSphere();
  const sphere = geometry.boundingSphere!;
  return sphere.center.length() + sphere.radius;
}

export function createDiscoSparkle(ballRadius: number, seed: number): DiscoSparkle {
  const rng = new Rng(seed);
  const tones: readonly number[] = [
    PALETTE.blossomWhite,
    PALETTE.markerPink,
    PALETTE.markerSky,
    PALETTE.markerMint,
    PALETTE.markerLemon,
  ];

  // --- the glints ----------------------------------------------------------
  const glints = new InstancedMesh(
    new OctahedronGeometry(ballRadius * 0.085, 0),
    toonMaterial(PALETTE.blossomWhite, {
      emissive: PALETTE.blossomWhite,
      emissiveIntensity: 1,
    }),
    SPARKLE_GLINTS,
  );
  decal(glints);
  glints.name = 'hotel.disco.glints';

  // Where each one sits on the ball, and when it twinkles. Drawn once.
  const glintAt = new Float32Array(SPARKLE_GLINTS * 3);
  const glintPhase = new Float32Array(SPARKLE_GLINTS);
  const glintRate = new Float32Array(SPARKLE_GLINTS);
  const colour = new Color();
  for (let i = 0; i < SPARKLE_GLINTS; i += 1) {
    // Evenly over the sphere: `acos(1 - 2u)` rather than a uniform angle, or
    // they bunch at the poles and the ball's equator looks bald.
    const theta = rng.range(0, TAU);
    const phi = Math.acos(1 - 2 * rng.unit());
    const r = ballRadius * GLINT_ORBIT;
    glintAt[i * 3] = Math.sin(phi) * Math.cos(theta) * r;
    glintAt[i * 3 + 1] = Math.cos(phi) * r;
    glintAt[i * 3 + 2] = Math.sin(phi) * Math.sin(theta) * r;
    glintPhase[i] = rng.range(0, TAU);
    glintRate[i] = rng.range(1.7, 3.4);
    colour.setHex(rng.pick(tones));
    glints.setColorAt(i, colour);
  }
  if (glints.instanceColor) glints.instanceColor.needsUpdate = true;

  // --- the motes -----------------------------------------------------------
  const motes = new InstancedMesh(
    new SphereGeometry(0.055, 6, 5),
    toonMaterial(PALETTE.blossomWhite, {
      emissive: PALETTE.blossomWhite,
      emissiveIntensity: 0.85,
    }),
    SPARKLE_MOTES,
  );
  decal(motes);
  motes.name = 'hotel.disco.motes';

  const moteRadius = new Float32Array(SPARKLE_MOTES);
  const moteAngle = new Float32Array(SPARKLE_MOTES);
  const moteSpin = new Float32Array(SPARKLE_MOTES);
  const moteFall = new Float32Array(SPARKLE_MOTES);
  const moteDrop = new Float32Array(SPARKLE_MOTES);
  for (let i = 0; i < SPARKLE_MOTES; i += 1) {
    moteRadius[i] = rng.range(0.6, 4.6);
    moteAngle[i] = rng.range(0, TAU);
    moteSpin[i] = rng.range(0.06, 0.2) * (rng.chance(0.5) ? 1 : -1);
    // How long one mote takes to fall its whole run, and where in that run it
    // starts — so they are not a curtain descending in unison.
    moteFall[i] = rng.range(7, 15);
    moteDrop[i] = rng.range(0, 1);
    colour.setHex(rng.pick(tones));
    motes.setColorAt(i, colour);
  }
  if (motes.instanceColor) motes.instanceColor.needsUpdate = true;

  // **Bounds that hold for good.** three caches an instanced mesh's bound the
  // first time it culls it and never looks again, and both of these move
  // every frame: on CI a mote drifted outside the bound cached for it a couple
  // of seconds in, after which three was free to cull all forty while one was
  // on screen (`check:cull-audit`'s stale-bound clause). So each is given the
  // whole of where it can ever be, once, here — nothing a frame. A glint sits
  // on the ball and only grows; a mote circles the ball's axis at its own
  // radius and falls the length of `MOTE_FALL`.
  glints.boundingSphere = new Sphere(new Vector3(), ballRadius * GLINT_ORBIT + (GLINT_DIM + GLINT_FLARE) * reachOf(glints.geometry));
  const moteReach = (MOTE_FADED + MOTE_FADE_IN) * reachOf(motes.geometry);
  motes.boundingSphere = new Sphere(
    new Vector3(0, -MOTE_FALL / 2, 0),
    Math.hypot(Math.max(...moteRadius) + moteReach, MOTE_FALL / 2 + moteReach),
  );

  // Written over every frame, never replaced. See this function's header.
  const matrix = new Matrix4();
  const position = new Vector3();
  const quaternion = new Quaternion();
  const scale = new Vector3();

  return {
    glints,
    motes,
    update(elapsed: number): void {
      for (let i = 0; i < SPARKLE_GLINTS; i += 1) {
        // Twinkle: a sine sharpened by squaring, so each glint is dark most of
        // the time and briefly very bright — which is what catching the light
        // looks like, where a gentle pulse reads as a row of fairy lights.
        const wave = Math.sin(elapsed * glintRate[i]! + glintPhase[i]!);
        const bright = wave > 0 ? wave * wave : 0;
        const size = GLINT_DIM + bright * GLINT_FLARE;
        position.set(glintAt[i * 3]!, glintAt[i * 3 + 1]!, glintAt[i * 3 + 2]!);
        scale.setScalar(size);
        matrix.compose(position, quaternion, scale);
        glints.setMatrixAt(i, matrix);
      }
      glints.instanceMatrix.needsUpdate = true;

      for (let i = 0; i < SPARKLE_MOTES; i += 1) {
        // A sawtooth down: reaches the floor, reappears at the ball. `%` on a
        // rising number is the whole particle system.
        const t = (moteDrop[i]! + elapsed / moteFall[i]!) % 1;
        const angle = moteAngle[i]! + elapsed * moteSpin[i]!;
        position.set(
          Math.cos(angle) * moteRadius[i]!,
          -t * MOTE_FALL,
          Math.sin(angle) * moteRadius[i]!,
        );
        // Fading in and out at both ends of the fall, so nothing pops.
        const fade = Math.min(1, Math.min(t, 1 - t) * 6);
        scale.setScalar(MOTE_FADED + fade * MOTE_FADE_IN);
        matrix.compose(position, quaternion, scale);
        motes.setMatrixAt(i, matrix);
      }
      motes.instanceMatrix.needsUpdate = true;
    },
  };
}

// ----------------------------------------------------- Floor 12, the garden

/**
 * A tuft of meadow: a low dome of leaves with a few flower heads poking out.
 *
 * The garden floor's smallest unit and the one it repeats most, so it is one
 * group of four or five squashed spheres rather than anything cleverer. Flower
 * heads are `decal` — they are little self-lit dots of colour, and a shadow
 * from a 6 cm daisy is a shadow nobody has ever seen.
 */
export function flowerTuft(seed: number, scale = 1): Group {
  const group = new Group();
  group.name = 'hotel.tuft';
  const rng = new Rng(seed);

  const leaves = toonMaterial(rng.pick([PALETTE.leafMid, PALETTE.leafLight, PALETTE.grass]));
  for (let i = 0; i < 3; i += 1) {
    const r = rng.range(0.22, 0.34) * scale;
    const dome = solid(new Mesh(new SphereGeometry(r, 12, 8), leaves));
    dome.scale.set(1.15, 0.72, 1.05);
    dome.position.set(rng.range(-0.22, 0.22) * scale, r * 0.6, rng.range(-0.22, 0.22) * scale);
    group.add(dome);
  }

  const blooms: readonly number[] = [
    PALETTE.flowerYellow,
    PALETTE.blossomPink,
    PALETTE.flowerRed,
    PALETTE.markerLilac,
  ];
  for (let i = 0; i < rng.int(2, 4); i += 1) {
    const colour = rng.pick(blooms);
    const head = decal(
      new Mesh(
        new SphereGeometry(0.09 * scale, 10, 8),
        toonMaterial(colour, { emissive: colour, emissiveIntensity: 0.3 }),
      ),
    );
    head.position.set(
      rng.range(-0.3, 0.3) * scale,
      rng.range(0.34, 0.52) * scale,
      rng.range(-0.3, 0.3) * scale,
    );
    group.add(head);
  }
  return group;
}

/**
 * A clipped hedge with flowers growing along the top of it, front on +Z.
 *
 * The garden floor's answer to the other rooms' crystal clusters: the thing
 * that fills a corner and gives the eye something with a *shape* in it. Its
 * footprint is registered by the caller as a rectangle, the way the buffet's
 * is — you walk along a hedge, you do not walk round a single fat disc of it.
 */
export function hedge(width: number, seed: number): Group {
  const group = new Group();
  group.name = 'hotel.hedge';
  const rng = new Rng(seed);

  const body = solid(
    new Mesh(new BoxGeometry(width, 0.78, 0.62), toonMaterial(PALETTE.leafDeep)),
  );
  body.position.y = 0.39;
  addOutline(body, 0.02);
  group.add(body);

  // Bobbly top — a straight-edged box is a wall painted green.
  const bobbles = Math.max(2, Math.round(width / 0.55));
  for (let i = 0; i < bobbles; i += 1) {
    const dome = solid(
      new Mesh(new SphereGeometry(rng.range(0.26, 0.34), 12, 8), toonMaterial(PALETTE.leafMid)),
    );
    dome.scale.set(1.1, 0.66, 1);
    dome.position.set(-width / 2 + ((i + 0.5) / bobbles) * width, 0.8, rng.range(-0.08, 0.08));
    group.add(dome);
  }
  return group;
}

/**
 * A rose arch: two posts, a curved top, and blossom growing over it.
 *
 * The one prop on the garden floor taller than a grown-up, and the reason the
 * room reads as a garden the moment the lift doors open rather than as a green
 * room. You walk **through** it — the footprint the caller registers is the two
 * posts, never the span.
 */
export function trellisArch(width: number, height: number, seed: number): Group {
  const group = new Group();
  group.name = 'hotel.arch';
  const rng = new Rng(seed);
  const timber = toonMaterial(PALETTE.woodLight);

  for (const side of [-1, 1]) {
    const post = solid(new Mesh(new CylinderGeometry(0.09, 0.11, height, 8), timber));
    post.position.set((side * width) / 2, height / 2, 0);
    addOutline(post, 0.018);
    group.add(post);
  }

  // The curve, as a shallow ring segment — chunky, flat, and one draw call.
  const arch = solid(
    new Mesh(new CylinderGeometry(width / 2 + 0.1, width / 2 + 0.1, 0.18, 14, 1, true), timber),
  );
  arch.rotation.x = Math.PI / 2;
  arch.rotation.z = Math.PI / 2;
  arch.position.y = height;
  arch.scale.set(1, 1, 0.42);
  group.add(arch);

  for (let i = 0; i < 7; i += 1) {
    const t = (i + 0.5) / 7;
    const angle = Math.PI * t;
    const tuft = flowerTuft(seed + i * 31, 0.62);
    tuft.userData.archRoses = true;
    tuft.position.set(
      -Math.cos(angle) * (width / 2 + 0.1),
      height + Math.sin(angle) * 0.42 - 0.1,
      rng.range(-0.12, 0.12),
    );
    group.add(tuft);
  }
  return group;
}

/**
 * **A {@link trellisArch}'s timber** — its two posts and its hoop, without
 * the roses on it: what is solid of it (#891). Flowers are air.
 */
export function trellisArchTimber(arch: Group): Object3D[] {
  return arch.children.filter((child) => child.userData.archRoses !== true);
}

/**
 * A little pond, inlaid in the floor: water, a foam rim and two lily pads.
 *
 * Flat floor inlay in the same height ladder as the rugs (see this file's
 * header), so a child walks straight over it — a pond you can fall into is a
 * pond that needs a whole swimming system behind it, and this is scenery.
 */
export function lilyPond(radius: number, seed: number, tier = 0): Group {
  const group = new Group();
  group.name = 'hotel.pond';
  const rng = new Rng(seed);

  // The same rung arithmetic as `rug`: rim two steps (plus the tier's lift)
  // over whatever it sits on, water one more, pads one more again — the
  // garden's pond lies half across its tier-1 lawn, so it rides at tier 2.
  const rimTop = (2 + 2 * tier) * DECAL_STEP;
  const rim = decal(
    new Mesh(new CylinderGeometry(radius, radius, rimTop, 32), toonMaterial(PALETTE.stonePinkLight)),
  );
  rim.position.y = rimTop / 2;
  group.add(rim);

  const water = decal(
    new Mesh(
      new CylinderGeometry(radius - 0.26, radius - 0.26, 2 * DECAL_STEP, 32),
      waterMaterial(PALETTE.waterTop, { banded: true }),
    ),
  );
  water.position.y = rimTop;
  group.add(water);

  // The pads share one rung, so two overlapping pads would be coplanar —
  // probe 17 caught exactly that on the first roll. They keep a pad's width
  // apart instead; with three pads in a two-metre pond the rejection loop
  // cannot realistically fail, and a fourth overlapping pad is simply skipped.
  const placed: { x: number; z: number }[] = [];
  for (let i = 0; i < 3; i += 1) {
    for (let attempt = 0; attempt < 20; attempt += 1) {
      const angle = rng.range(0, TAU);
      const out = rng.range(0, radius - 0.7);
      const x = Math.cos(angle) * out;
      const z = Math.sin(angle) * out;
      if (placed.some((other) => Math.hypot(x - other.x, z - other.z) < 0.65)) continue;
      const pad = decal(
        new Mesh(new CylinderGeometry(0.3, 0.3, 2 * DECAL_STEP, 10), toonMaterial(PALETTE.leafMid)),
      );
      pad.position.set(x, rimTop + DECAL_STEP, z);
      group.add(pad);
      placed.push({ x, z });
      break;
    }
  }
  return group;
}

// ------------------------------------------------------ Floor 33, the ocean

/**
 * A chunky flat fish, nose on **+X**, front face on **+Z**.
 *
 * Traced as one `Shape` for the same reason `flatStar` and `floorChevron` are:
 * it is the shape this floor repeats most, it is genuinely flat, and one
 * outline is one draw call where a body-plus-two-fins assembly would be three.
 * Nose on +X rather than +Z because a fish is drawn side-on — you see a fish by
 * looking at its flank, which is exactly what the camera does to anything hung
 * on the north wall.
 */
export function fishShape(length: number, colour: number): Mesh {
  const h = length * 0.42;
  const shape = new Shape();
  shape.moveTo(length * 0.5, 0);
  shape.quadraticCurveTo(length * 0.1, h, -length * 0.18, h * 0.52);
  shape.lineTo(-length * 0.5, h * 0.86);
  shape.lineTo(-length * 0.34, 0);
  shape.lineTo(-length * 0.5, -h * 0.86);
  shape.lineTo(-length * 0.18, -h * 0.52);
  shape.quadraticCurveTo(length * 0.1, -h, length * 0.5, 0);
  shape.closePath();
  return decal(
    new Mesh(
      new ShapeGeometry(shape),
      toonMaterial(colour, { emissive: colour, emissiveIntensity: 0.36 }),
    ),
  );
}

/**
 * A brass-ish ring hung round a window, front on **+Z** — a porthole.
 *
 * **It is a frame and nothing else.** The glass is the room's own declared
 * window (`layout.ts`'s `WindowWall`, built by `Hotel.glazeWall`), and this
 * goes round it. That split is deliberate and it is CLAUDE.md's hood-face rule
 * in a different costume: a second self-lit disc floated in front of the real
 * pane would be a surface whose position has to independently agree with the
 * pane's, for ever, and the moment somebody edits `at` by half a metre the
 * porthole is a brass ring round a bit of wall.
 */
export function porthole(radius: number, colour: number = PALETTE.liftFrame): Group {
  const group = new Group();
  group.name = 'hotel.porthole';

  const ring = solid(new Mesh(new CylinderGeometry(radius, radius, 0.14, 16, 1, true), toonMaterial(colour)));
  ring.rotation.x = Math.PI / 2;
  addOutline(ring, 0.018);
  group.add(ring);

  // Four rivets, at the compass points. It is the detail that says *ship*.
  for (let i = 0; i < 4; i += 1) {
    const angle = (i / 4) * TAU + Math.PI / 4;
    const rivet = decal(
      new Mesh(new SphereGeometry(0.055, 8, 5), toonMaterial(PALETTE.stonePinkDark)),
    );
    rivet.position.set(Math.cos(angle) * radius, Math.sin(angle) * radius, 0.05);
    group.add(rivet);
  }
  return group;
}

/**
 * A frond of seaweed: three tapering blades leaning off a common foot.
 *
 * The ocean floor's crystal cluster — the corner-filler with a silhouette.
 * Leaned about their own feet exactly the way `crystalCluster`'s shards are,
 * because "grew here" and "was stood up here" look completely different and
 * only one of them is right for a plant.
 */
export function seaweed(seed: number, scale = 1): Group {
  const group = new Group();
  group.name = 'hotel.seaweed';
  const rng = new Rng(seed);
  const greens: readonly number[] = [PALETTE.leafBlue, PALETTE.markerMint, PALETTE.buildingTrimDeep];

  for (let i = 0; i < rng.int(3, 4); i += 1) {
    const height = rng.range(0.9, 1.7) * scale;
    const colour = rng.pick(greens);
    const blade = solid(
      new Mesh(
        new ConeGeometry(rng.range(0.13, 0.2) * scale, height, 5),
        toonMaterial(colour, { emissive: colour, emissiveIntensity: 0.2 }),
      ),
    );
    const angle = rng.range(0, TAU);
    blade.position.set(Math.cos(angle) * 0.2 * scale, height / 2, Math.sin(angle) * 0.2 * scale);
    blade.rotation.set(rng.range(-0.3, 0.3), rng.range(0, TAU), rng.range(-0.3, 0.3));
    addOutline(blade, 0.018);
    group.add(blade);
  }
  return group;
}

/**
 * **A bedside table with a crystal lamp on it**, and the meshes it is solid
 * as (`PropPlan.drawn`): the table, the lamp's stem and the crystal. Front on
 * +Z, {@link BEDSIDE_TABLE_HALF_X} by {@link BEDSIDE_TABLE_HALF_Z} either
 * side of its middle.
 *
 * The crystal is drawn as a glow (`glowCrystal`, a decal: it casts no
 * shadow) but she can see it, so it is solid too: as a stack of turned
 * squares that holds it and follows its point (`crystalTiers` in `place.ts`).
 * Without it a jump carried her legs through the lamp (#870's review: 52 of
 * 180 run-ups).
 *
 * The table's top is no floor for her: the lamp stands in its middle, and
 * nowhere on it is she clear of the lamp (`roomOnTop` in `place.ts`), so she
 * is held at the table's face.
 *
 * The collider used to be one disc 0.72 m across standing to the crystal's
 * tip, 1.0 m, over a table drawn 0.5 m tall: its rim was a floor half a metre
 * over the table, and from it, in the suite, a jump cleared the 2.2 m
 * partition onto the bathroom nook's roof (#832, found on #854).
 */
export function bedsideTable(): { readonly model: Group; readonly solids: readonly Mesh[] } {
  const group = new Group();
  group.name = 'hotel.bedside';

  const box = solid(new Mesh(new BoxGeometry(BEDSIDE_TABLE_HALF_X * 2, 0.5, BEDSIDE_TABLE_HALF_Z * 2), toonMaterial(PALETTE.woodLight)));
  box.name = 'hotel.bedside.table';
  box.position.y = 0.25;
  addOutline(box, 0.018);
  group.add(box);

  const drawer = decal(
    new Mesh(new BoxGeometry(0.42, 0.16, 0.04), toonMaterial(PALETTE.wood)),
  );
  drawer.position.set(0, 0.3, 0.26);
  group.add(drawer);

  const stem = solid(
    new Mesh(new CylinderGeometry(0.05, 0.07, 0.18, 8), toonMaterial(PALETTE.liftFrame)),
  );
  stem.name = 'hotel.bedside.stem';
  stem.position.y = 0.59;
  group.add(stem);

  const lamp = glowCrystal(PALETTE.markerLemon, 0.19);
  lamp.name = 'hotel.bedside.lamp';
  lamp.position.y = 0.82;
  group.add(lamp);
  return { model: group, solids: [box, stem, lamp] };
}

/**
 * **Her walk-in wardrobe** (`layout.ts`'s {@link SUITE_WARDROBE}, which owns
 * every number): a little cut-away room, twice the height of the suite's
 * partitions since it doubled in size (20 Dec 2026),
 * cream outside and lilac in, its two pink doors swung wide open, a rail of
 * rainbow clothes along the back, a shelf of hats over them, shoes under them,
 * a mirror inside the left door and a rainbow along the tops of its walls.
 * Open to +Z, like every prop here; its origin is the middle of
 * `wardrobeFootprint()` (doors included), which is where `dressSuite` stands
 * it, so the footprint it is placed with is the one it is drawn in.
 *
 * **Drawn at its first design's size and scaled up** by `SUITE_WARDROBE.scale`
 * — the numbers below are that design's, so the clothes, the mirror and the
 * knobs grow with the walls. Its walls are not the first design's 2.2 m
 * (twice that would stand over the room's), so the shelf and the rail hang a
 * fixed drop under their tops, as they did, and the mirror and the knobs stand
 * at the same share of the doors' height. Its solids come out the size it stands at: a
 * solid is built through the matrix it is drawn with (`drawnPieces`). Its ink
 * is drawn at the scale's inverse, so its outlines stay the game's weight.
 *
 * **No roof**, like every room in this hotel, so the camera looks down into it.
 * And nothing spans its mouth: a lintel low enough to read as one would be
 * lower than she is tall (2.12 m), and she would bump her head walking in.
 *
 * Returns the meshes it is solid as (`PropPlan.drawn`) — **every one she can
 * see, inside and out**: the walls, both doors and their knobs, the rail, each
 * garment, the shelf and its hats, and the shoes. Only the flat appliqués (the
 * mirror, the rainbow trim) are not, as on every prop. The floor between its
 * walls is empty on purpose: it is where she walks in.
 */
export function walkInWardrobe(): { readonly model: Group; readonly solids: readonly Mesh[]; readonly top: number } {
  const stands = SUITE_WARDROBE;
  const scale = stands.scale;
  // Its first design's sizes: the ones it stands at, over the scale.
  const w = {
    width: stands.width / scale,
    depth: stands.depth / scale,
    height: stands.height / scale,
    panel: stands.panel / scale,
    door: stands.door / scale,
    rail: stands.rail / scale,
  };
  const reach = SUITE_WARDROBE_DOOR_REACH / scale;
  const foot = wardrobeFootprint();
  // Everything below is drawn about the footprint's middle, in the design's own metres.
  const ox = (foot.minX + foot.maxX) / 2;
  const oz = (foot.minZ + foot.maxZ) / 2;
  const back = (stands.backZ - oz) / scale;
  const front = (SUITE_WARDROBE_FRONT_Z - oz) / scale;
  const halfW = w.width / 2;
  const inside = halfW - w.panel;
  const centreX = (stands.x - ox) / scale;

  const group = new Group();
  group.name = 'hotel.wardrobe';
  const solids: Mesh[] = [];
  const body = toonMaterial(PALETTE.blossomWhite);
  const lining = toonMaterial(PALETTE.markerLilac);
  const doorPaint = toonMaterial(PALETTE.markerPink);

  const part = (name: string, geometry: BoxGeometry | CylinderGeometry | ConeGeometry, material: ReturnType<typeof toonMaterial>, x: number, y: number, z: number, outline = 0): Mesh => {
    const mesh = solid(new Mesh(geometry, material));
    mesh.name = `hotel.wardrobe.${name}`;
    mesh.position.set(centreX + x, y, z);
    if (outline > 0) addOutline(mesh, outline / scale);
    group.add(mesh);
    solids.push(mesh);
    return mesh;
  };

  // The walls: two sides the full depth, the back between them.
  for (const side of [-1, 1] as const) {
    part(side < 0 ? 'side-left' : 'side-right', new BoxGeometry(w.panel, w.height, w.depth), body, side * (halfW - w.panel / 2), w.height / 2, (back + front) / 2, 0.022);
  }
  part('back', new BoxGeometry(inside * 2, w.height, w.panel), lining, 0, w.height / 2, back + w.panel / 2, 0.022);

  // The rainbow along the tops of the walls, a band per colour, on the faces the camera sees.
  // The back's stops 4 cm short of each side wall: flush, its ends would be the
  // same faces as the shelf's, which runs wall to wall through it, and a hair
  // short is a stand-off (`check:coplanar`, ART_DIRECTION §7) — a margin is not.
  const bands = ART.rainbow.length;
  const bandHeight = 0.05;
  ART.rainbow.forEach((colour, index) => {
    const y = w.height - (index + 0.5) * bandHeight;
    const paint = toonMaterial(colour);
    const onBack = decal(new Mesh(new BoxGeometry(inside * 2 - 0.08, bandHeight, 0.02), paint));
    onBack.position.set(centreX, y, back + w.panel + 0.012);
    group.add(onBack);
    const onSide = decal(new Mesh(new BoxGeometry(0.02, bandHeight, w.depth), paint));
    onSide.position.set(centreX + halfW + 0.012, y, (back + front) / 2);
    group.add(onSide);
  });

  // Where things hang, in the design's metres. The first design was 2.2 tall
  // with its shelf 0.2 under the top and its rail 0.08 under that; the mirror
  // and the knobs at a share of its height. Everything on the shelf and the
  // rail is placed off those two, so what sits on what still sits on it.
  const FIRST_HEIGHT = 2.2;
  const share = w.height / FIRST_HEIGHT;
  const shelfY = w.height - 0.2;
  const railY = shelfY - 0.08;

  // The doors, swung open square to the front, hinged at its two corners.
  const doorHeight = w.height - 0.08;
  for (const side of [-1, 1] as const) {
    const name = side < 0 ? 'door-left' : 'door-right';
    part(name, new BoxGeometry(w.door, doorHeight, reach), doorPaint, side * (halfW - w.door / 2), 0.04 + doorHeight / 2, front + reach / 2, 0.02);
    // A knob on the face that looks into the opening, near the door's free edge.
    const knob = glowCrystal(PALETTE.markerLemon, 0.06);
    knob.name = `hotel.wardrobe.${name}.knob`;
    knob.position.set(centreX - side * (-halfW + w.door + 0.06), 1.1 * share, front + reach - 0.14);
    group.add(knob);
    solids.push(knob);
  }

  // A mirror on the inside of the left door — the face the camera sees.
  const mirrorX = centreX - halfW + w.door + 0.012;
  const mirror = decal(new Mesh(new BoxGeometry(0.02, 1.1 * share, 0.56), toonMaterial(0xdff3ff, { emissive: 0xdff3ff, emissiveIntensity: 0.25 })));
  mirror.name = 'hotel.wardrobe.mirror';
  mirror.position.set(mirrorX, 1.35 * share, front + reach / 2 - 0.08);
  group.add(mirror);
  const gleam = decal(new Mesh(new BoxGeometry(0.02, 0.46 * share, 0.06), toonMaterial(0xffffff, { emissive: 0xffffff, emissiveIntensity: 0.6 })));
  gleam.position.set(mirrorX + 0.022, 1.5 * share, front + reach / 2 - 0.2);
  gleam.rotation.x = 0.5;
  group.add(gleam);

  // The rail of clothes along the back: shirts and dresses in the rainbow.
  const railZ = back + w.panel + w.rail / 2;
  part('rail', new BoxGeometry(inside * 2, 0.05, 0.05), toonMaterial(PALETTE.liftFrame), 0, railY, railZ);
  const hangAt = [-0.72, -0.24, 0.24, 0.72];
  hangAt.forEach((x, index) => {
    const colour = ART.rainbow[(index * 2 + 1) % bands] ?? PALETTE.markerSky;
    const cloth = toonMaterial(colour);
    if (index % 2 === 0) {
      part(`shirt-${index}`, new BoxGeometry(0.42, 0.15, 0.3), cloth, x, railY - 0.11, railZ, 0.014);
      part(`shirt-${index}-body`, new BoxGeometry(0.3, 0.58, 0.28), cloth, x, railY - 0.475, railZ, 0.014);
    } else {
      // A dress: a cone, tip at the hanger, skirt out at the hem.
      part(`dress-${index}`, new ConeGeometry(0.21, 0.92, 10), cloth, x, railY - 0.49, railZ, 0.014);
    }
  });

  // A shelf of hats over the rail, and two pairs of shoes under the clothes.
  part('shelf', new BoxGeometry(inside * 2, 0.04, w.rail - 0.05), body, 0, shelfY, back + w.panel + (w.rail - 0.05) / 2);
  part('hat-top-brim', new CylinderGeometry(0.18, 0.18, 0.03, 10), toonMaterial(PALETTE.markerSky), -0.5, shelfY + 0.035, railZ);
  // Both under the walls' tops: nothing of it stands over its own walls.
  part('hat-top', new CylinderGeometry(0.11, 0.11, 0.14, 10), toonMaterial(PALETTE.markerSky), -0.5, shelfY + 0.12, railZ, 0.012);
  part('hat-party', new ConeGeometry(0.13, 0.17, 10), toonMaterial(PALETTE.markerMint), 0.5, shelfY + 0.105, railZ, 0.012);
  for (const [x, colour] of [[-0.45, PALETTE.markerPink], [0.35, PALETTE.markerLemon]] as const) {
    for (const offset of [-0.08, 0.08]) {
      part(`shoe-${x}-${offset}`, new BoxGeometry(0.12, 0.1, 0.26), toonMaterial(colour), x + offset, 0.05, railZ);
    }
  }

  group.scale.setScalar(scale);
  return { model: group, solids, top: stands.height };
}

/**
 * **Where a garment is drawn**, in its parent's space: its meshes' own vertices,
 * not the ink hulls round them (an outline is meant to stand proud), and not a
 * bounding box turned with the mesh, which overstates a tilted one.
 */
function drawnExtent(root: Object3D): Box3 {
  root.parent?.updateWorldMatrix(true, false);
  root.updateWorldMatrix(false, true);
  const box = new Box3();
  const point = new Vector3();
  const toParent = new Matrix4().copy(root.parent?.matrixWorld ?? new Matrix4()).invert();
  root.traverse((object) => {
    if (!(object instanceof Mesh) || isOutlineMesh(object)) return;
    const position = object.geometry.getAttribute('position');
    const toHere = new Matrix4().multiplyMatrices(toParent, object.matrixWorld);
    for (let i = 0; i < position.count; i += 1) box.expandByPoint(point.fromBufferAttribute(position, i).applyMatrix4(toHere));
  });
  return box;
}

/**
 * **The pets' wardrobe** — a pet-sized cabinet with its doors standing open,
 * the little clothes inside: hats on a shelf along the top, jackets and dresses
 * on a rail under it, shoes in pairs along the bottom (Jim, 20 Dec 2026). Where
 * it stands and every size is `layout.ts`'s ({@link SUITE_PET_WARDROBE}); this
 * draws it, with its origin on the floor under its footprint's middle, the way
 * `HotelProps.place` stands it. Built the same way as her own
 * ({@link walkInWardrobe}), panel for panel.
 *
 * What hangs inside is {@link displayGarment} — the very garments a pet comes
 * away wearing, so an authored one replaces the one on the rail too.
 */
export function petWardrobe(): { readonly model: Group; readonly solids: readonly Mesh[]; readonly top: number } {
  const w = SUITE_PET_WARDROBE;
  const foot = petWardrobeFootprint();
  const ox = (foot.minX + foot.maxX) / 2;
  const oz = (foot.minZ + foot.maxZ) / 2;
  const back = w.backZ - oz;
  const front = SUITE_PET_WARDROBE_FRONT_Z - oz;
  const reach = SUITE_PET_WARDROBE_DOOR_REACH;
  const halfW = w.width / 2;
  const inside = halfW - w.panel;
  const centreX = w.x - ox;

  const group = new Group();
  group.name = 'hotel.petWardrobe';
  const solids: Mesh[] = [];
  const body = toonMaterial(PALETTE.markerMint);
  const lining = toonMaterial(PALETTE.blossomWhite);
  const doorPaint = toonMaterial(PALETTE.markerLemon);

  const part = (name: string, geometry: BoxGeometry | CylinderGeometry, material: ReturnType<typeof toonMaterial>, x: number, y: number, z: number, outline = 0): Mesh => {
    const mesh = solid(new Mesh(geometry, material));
    mesh.name = `hotel.petWardrobe.${name}`;
    mesh.position.set(centreX + x, y, z);
    if (outline > 0) addOutline(mesh, outline);
    group.add(mesh);
    solids.push(mesh);
    return mesh;
  };

  // The carcass: two sides the full depth, the back between them, no roof —
  // the camera looks down into it, as it does into hers.
  for (const side of [-1, 1] as const) {
    part(side < 0 ? 'side-left' : 'side-right', new BoxGeometry(w.panel, w.height, w.depth), body, side * (halfW - w.panel / 2), w.height / 2, (back + front) / 2, 0.018);
  }
  part('back', new BoxGeometry(inside * 2, w.height, w.panel), lining, 0, w.height / 2, back + w.panel / 2, 0.018);

  // The doors, standing open square to the front, one each side.
  const doorHeight = w.height - 0.06;
  for (const side of [-1, 1] as const) {
    part(side < 0 ? 'door-left' : 'door-right', new BoxGeometry(w.door, doorHeight, reach), doorPaint, side * (halfW - w.door / 2), 0.03 + doorHeight / 2, front + reach / 2, 0.016);
  }

  // Inside, from the back panel's face forward.
  const inner = back + w.panel;
  const deep = front - inner;
  // The hat shelf: a board along the top, its ends buried in the sides.
  const shelfY = w.height - 0.3;
  part('shelf', new BoxGeometry(inside * 2 + 0.06, 0.04, deep - 0.04), lining, 0, shelfY, inner + (deep - 0.04) / 2);
  // The rail under it, its ends buried in the sides too.
  const railY = shelfY - 0.12;
  const railZ = inner + deep / 2;
  part('rail', new CylinderGeometry(0.018, 0.018, inside * 2 + 0.06, 8), toonMaterial(PALETTE.liftFrame), 0, railY, railZ).rotation.z = Math.PI / 2;

  // **Each garment is measured into the cabinet, not set at a point.** What
  // hangs here is what a pet wears, sized to the pets and not to this, so a
  // slot's middle is only where a garment starts: it is then measured (its
  // drawn meshes, not the ink round them) and moved in off a side, out of the
  // back, and — standing, a shoe — up onto its rack; shrunk only if it is
  // wider than the whole inside. Set at fixed points, the authored clothes
  // stood a sun dress 128 mm out through the right side, a raincoat 67 mm out
  // through the left, and every shoe's sole 13-16 mm into the floor.
  const clear = 0.01;
  const hang = (id: string, x: number, y: number, z: number, scale: number, side: -1 | 1 = 1, standing = false): void => {
    const garment = displayGarment(id, side);
    if (!garment) return;
    garment.scale.setScalar(scale);
    garment.position.set(centreX + x, y, z);
    group.add(garment);
    let box = drawnExtent(garment);
    const room = 2 * (inside - clear);
    if (box.max.x - box.min.x > room) {
      garment.scale.multiplyScalar(room / (box.max.x - box.min.x));
      box = drawnExtent(garment);
    }
    garment.position.x += Math.max(0, centreX - inside + clear - box.min.x) - Math.max(0, box.max.x - (centreX + inside - clear));
    garment.position.z += Math.max(0, inner + clear - box.min.z);
    // flat-ok: the wardrobe's own frame, before it is placed in a suite (indoors, where up is the model's +Y)
    if (standing) garment.position.y += y - box.min.y;
  };
  const across = (count: number, index: number): number => -inside + ((index + 0.5) * inside * 2) / count;

  const hats = garmentsIn('hat');
  hats.forEach((garment, index) => hang(garment.id, across(hats.length, index), shelfY + 0.02, railZ, 0.4));
  const hanging = [...garmentsIn('jacket'), ...garmentsIn('dress')];
  hanging.forEach((garment, index) => hang(garment.id, across(hanging.length, index), railY - 0.03, railZ, 0.42));
  const shoes = garmentsIn('shoes');
  // A shoe rack: two bars across the cabinet, their ends buried in its sides,
  // the shoes standing on them clear of the floor.
  const shoeZ = railZ + 0.04;
  const barR = 0.012;
  const barY = 0.06;
  for (const [name, z] of [['shoe-bar-back', shoeZ - 0.05], ['shoe-bar-front', shoeZ + 0.05]] as const) {
    part(name, new CylinderGeometry(barR, barR, inside * 2 + 0.06, 8), toonMaterial(PALETTE.liftFrame), 0, barY, z).rotation.z = Math.PI / 2;
  }
  shoes.forEach((garment, index) => {
    for (const side of [-1, 1] as const) {
      hang(garment.id, across(shoes.length, index) + side * 0.07, barY + barR, shoeZ, 0.55, side, true);
    }
  });

  return { model: group, solids, top: w.height };
}
