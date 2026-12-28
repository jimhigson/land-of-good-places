import {
  BoxGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  Quaternion,
  SphereGeometry,
  Vector3,
  type BufferGeometry,
  type Material,
} from 'three';
import { PALETTE } from '../../../core/palette';
import { toonMaterial } from '../../../art/style/materials';
import { createNameBoard } from '../../../art/models/nameBoard';
import { interiorMaterial } from '../parts';
import { markSolid } from '../solidMarks';
import { MARKET_STALL, SHOP_SCALE, type ShopUnitDefinition } from '../layout';
import { boardPicture, warmBoardPictures } from './boardPictures';
import type { ShopId } from './catalogue';

/**
 * # What makes one stall different from the next (#444)
 *
 * Jim, looking at the market: *"the shopping hall now has stalls that are all
 * identical, whereas before they were different — they were better before."*
 *
 * So each trade has a roof of its own shape, colours of its own, and a board
 * over it with its name in words and two of its things painted beside it.
 * Which is which is a table by `ShopId` ({@link STALL_STYLES}), never a seed:
 * "the stripy one is ice cream" is still true tomorrow.
 *
 * **There was a giant piece of its stock on each roof instead of the board**: a
 * bear, a cone, a bobble hat. Jim, 27 December 2026: *"having one of the
 * produce as a sign doesn't really work because it is too easily mistaken for
 * just a fake product for sale. Let's change them to have actual signs with
 * words on them instead"*, and *"the signs can have large pictures of the
 * products, for example, a flat 2-D representation of two or three of the
 * products, maybe either side of the writing."* Do not put a model of anything
 * up there again.
 *
 * All of it is in the stall's own metres, `SHOP_SCALE` of the world's. Nothing
 * may leave {@link FOOTPRINT_HALF}: past it is the aisle.
 */

// --------------------------------------------------------------- the envelope

/** Half a stall's floor footprint. Past it is the aisle `check:shop-spacing` measures. */
const FOOTPRINT_HALF = MARKET_STALL / 2 / SHOP_SCALE;

/**
 * How wide a canopy may be: exactly the footprint. Its eave is not far over the
 * tallest child's hat, and the slot between two stalls is floor she walks
 * through (`check:stall-shape`).
 */
const CANOPY_HALF = FOOTPRINT_HALF;

/** The top of every canopy, and the foot of the board over it. */
const CANOPY_TOP = 2.3;

/** The board: its size, how thick it is, and how far its foot is over the top of what it is on ({@link signFoot}). */
export const BOARD_WIDTH = 3.34;
export const BOARD_HEIGHT = 1.02;
const BOARD_THICK = 0.11;
const BOARD_LIFT = 0.08;
/** How far a post goes up into the board, and down into the roof it stands on: they hold, from every side. */
const INTO = 0.05;

/**
 * # The stall envelope — the numbers `kiosk.ts` and this file both build to
 *
 * These live here, at the bottom of the two, rather than in `kiosk.ts`, purely
 * so there is no import cycle: `kiosk.ts` calls {@link buildStallDress}, so
 * this file cannot call back into it. `kiosk.ts` re-exports the two that
 * `fitouts.ts` has always taken from it, so nothing outside had to move.
 *
 * They are written once because a skirt has to sit flush on a counter face and
 * a back dressing flush on a back panel, and "two numbers a comment promises
 * agree" is the bug this repo keeps a whole CLAUDE.md section about.
 */
/** Middle of the counter box, and where a child stands to be served. */
export const COUNTER_Z = 1.15;
export const COUNTER_DEPTH = 0.7;
/** Top of the counter: the good place to stand stock, in front of everything. Low, so she is seen over it. */
export const COUNTER_TOP_Y = 0.86;
/**
 * The pale plank across the counter: its middle's height and its thickness.
 * Its top is the counter's real top.
 */
export const COUNTER_BOARD_Y = 0.82;
export const COUNTER_BOARD_THICKNESS = 0.12;
const COUNTER_FRONT_Z = COUNTER_Z + COUNTER_DEPTH / 2;

/** Shelf boards sit just in front of the back panel; see `kiosk.ts`. */
export const SHELF_Z = -0.05;
export const SHELF_HALF_WIDTH = 1.55;

/** The shelving's back panel: its middle, its thickness, and how tall it is. */
export const BACK_PANEL_Z = SHELF_Z - 0.25;
export const BACK_PANEL_THICKNESS = 0.1;
export const BACK_PANEL_HEIGHT = 1.34;

/**
 * Half the counter's width, unit-local — and the **one owner** of that number.
 *
 * `kiosk.ts` builds the box, `ShopUnits.registerCounter` builds the collision
 * segment that has to land on its ends, and the placeholder unit draws a third
 * copy. All three used to write `3.5` and `1.75` out separately, which is this
 * repo's most-repeated bug in miniature. They import this instead.
 */
export const COUNTER_HALF_WIDTH = 1.65;

/** Where a skirt's outermost surface sits: flush on the counter's front face. */
const SKIRT_FACE_Z = COUNTER_FRONT_Z + 0.04;

/**
 * Where a roof's two posts stand: at its back, the roof reaching out over the
 * counter from them. An upright phone looks along the counter from one end
 * (`stallShot.ts`), and a post any further forward is in front of the goods.
 */
const POST_Z = -0.2;

/** How deep a `'picket'` skirt's rail is, front to back — its deepest part. */
const PICKET_RAIL_DEPTH = 0.1;

/** Where a picket's pales and rail stand, front to back: a hair inside the skirt's face. */
const PICKET_Z = SKIRT_FACE_Z - 0.02;

/**
 * **The inside face of a `'picket'` skirt** — the back of its rail, the
 * innermost thing it stands on the counter top. A display on the counter
 * behind it (the sticker shop's pets) keeps clear of this rather than of a
 * number of its own: when that pen had its own front posts, they stood in the
 * picket, cap to cap.
 */
export const PICKET_INSIDE_Z = PICKET_Z - PICKET_RAIL_DEPTH / 2;

/** The outward face of that panel — where the back dressing lies flush. */
const BACK_PANEL_FACE_Z = BACK_PANEL_Z - BACK_PANEL_THICKNESS / 2;

// ------------------------------------------------------------------ the table

/** The shape of the thing over the counter. One per trade. */
export type CanopyKind =
  /** A pitched cottage roof — the toy shop's little wooden house. */
  | 'gable'
  /** No roof at all: two poles and the board, so the balloons float free. */
  | 'open'
  /** A round fairground parasol on a centre pole. */
  | 'parasol'
  /** A striped barrel vault, like the roof of an ice cream van. */
  | 'barrel'
  /** A flat plank on tall legs — a hatter's shady verandah. */
  | 'plank'
  /** Two poles and a swag of triangular flags. */
  | 'bunting'
  /** A deep header with a sawtooth valance hanging off it. */
  | 'sawtooth';

/** How the front of the counter is dressed — what a child sees at eye height. */
export type SkirtKind = 'planks' | 'scallops' | 'picket' | 'plain';

/** The legs, if any. Derived from the canopy: it says how tall they must be. */
export type PostKind = 'square' | 'round' | 'none';

export interface StallStyle {
  readonly canopy: CanopyKind;
  readonly skirt: SkirtKind;
  readonly post: PostKind;
  /**
   * The stall's second colour — the stripe, the scallops, the ridge cap.
   *
   * Its accent is already its own (`SHOP_UNITS`); this is what the accent is
   * striped *against*, and it is the difference between "a pink stall" and "the
   * pink-and-cream stripy one".
   */
  readonly trim: number;
}

/**
 * Seven trades, seven silhouettes.
 *
 * Read this table as the answer to "what would this shop's stall look like at a
 * real market?", not as a spread of the options above. Two stalls sharing a
 * canopy kind would have been fine if the trades wanted it; none of them did.
 */
export const STALL_STYLES: Readonly<Record<ShopId, StallStyle>> = {
  // A toy shop is a little wooden house.
  toy: { canopy: 'gable', skirt: 'planks', post: 'square', trim: PALETTE.blossomWhite },
  // No canopy: a balloon wants the air over it.
  balloon: { canopy: 'open', skirt: 'scallops', post: 'none', trim: PALETTE.markerLemon },
  // A parasol, because a floss cart at a fair has one.
  candyFloss: { canopy: 'parasol', skirt: 'scallops', post: 'none', trim: PALETTE.buildingWall },
  // Mint-and-cream barrel stripes: an ice cream van's roof.
  iceCream: { canopy: 'barrel', skirt: 'planks', post: 'round', trim: PALETTE.blossomWhite },
  // Tall legs and a flat plank, so the hats stand in shade under an open frame.
  hat: { canopy: 'plank', skirt: 'plain', post: 'round', trim: PALETTE.woodDark },
  // A picket rail for the pen and party bunting overhead: the stall that reads
  // as animals rather than as a shop.
  stickerPet: { canopy: 'bunting', skirt: 'picket', post: 'square', trim: PALETTE.markerSky },
  // A spiky sawtooth valance: the one jagged outline in the market.
  surpriseEgg: { canopy: 'sawtooth', skirt: 'planks', post: 'square', trim: PALETTE.markerLemon },
};

// -------------------------------------------------------------------- helpers

/**
 * Stall dressing receives shadow but never casts one, exactly as the kiosk it
 * belongs to does — see the note on `shopMesh` in `ShopUnits.ts`.
 */
function fitting(geometry: BufferGeometry, material: Material): Mesh {
  const mesh = new Mesh(geometry, material);
  mesh.castShadow = false;
  mesh.receiveShadow = true;
  return mesh;
}

type Place = (index: number, position: Vector3, scale: Vector3, rotation: Quaternion) => void;

function instanced(
  geometry: BufferGeometry,
  material: Material,
  count: number,
  place: Place,
): InstancedMesh {
  const mesh = new InstancedMesh(geometry, material, count);
  mesh.castShadow = false;
  mesh.receiveShadow = true;
  const matrix = new Matrix4();
  const position = new Vector3();
  const scale = new Vector3();
  const rotation = new Quaternion();
  for (let index = 0; index < count; index += 1) {
    position.set(0, 0, 0);
    scale.set(1, 1, 1);
    rotation.identity();
    place(index, position, scale, rotation);
    matrix.compose(position, rotation, scale);
    mesh.setMatrixAt(index, matrix);
  }
  mesh.instanceMatrix.needsUpdate = true;
  return mesh;
}

/** The same, with a colour per instance — for the balloons and the bunting. */
function colouredInstances(
  geometry: BufferGeometry,
  colours: readonly number[],
  place: Place,
): InstancedMesh {
  const mesh = instanced(geometry, toonMaterial(0xffffff), colours.length, place);
  const colour = new Color();
  colours.forEach((hex, index) => mesh.setColorAt(index, colour.setHex(hex)));
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  return mesh;
}

// -------------------------------------------------------------------- canopies

interface Canopy {
  readonly group: Group;
  /** What the board stands over: how high, and how far forward. */
  readonly top: number;
  readonly z: number;
  /** The two posts that hold the board. They reach from here to it: {@link addBoard} makes them. */
  readonly posts: SignPosts;
  /**
   * How high the legs have to reach to meet this canopy — `null` where the
   * canopy carries its own support (a parasol's pole) and
   * corner posts would only clutter the outline.
   */
  readonly eaveY: number | null;
}

interface SignPosts {
  /** Each is this far to one side of the middle. */
  readonly x: number;
  /** What a post stands on, there: the floor, or the roof under it. */
  readonly from: number;
  /** One metre tall, about its middle: stretched to reach. */
  readonly shape: BufferGeometry;
  readonly material: Material;
}

/** Short ones, on a roof that is this high where they stand. */
const onRoof = (from: number, x = BOARD_WIDTH * 0.32): SignPosts => ({ x, from, shape: new BoxGeometry(0.1, 1, 0.08), material: interiorMaterial(PALETTE.wood, 0.72) });

/** **Where the board's foot is**, and so where its posts end. */
const signFoot = (canopy: Pick<Canopy, 'top'>): number => canopy.top + BOARD_LIFT;

/** A pitched cottage roof: two slabs meeting at a ridge, with a cream cap. */
function gableCanopy(accent: Material, trim: Material): Canopy {
  const group = new Group();
  const ridgeY = CANOPY_TOP - 0.14;
  // Behind the toys, whose back pair stands as high as its eave.
  const ridgeZ = -0.2;
  const eaveY = 1.86;
  const overhang = 0.55;

  const slabRun = Math.hypot(overhang, ridgeY - eaveY);
  const pitch = Math.atan2(ridgeY - eaveY, overhang);
  for (const side of [1, -1]) {
    const slab = fitting(new BoxGeometry(CANOPY_HALF * 2, 0.12, slabRun), accent);
    slab.position.set(0, (ridgeY + eaveY) / 2, ridgeZ + (side * overhang) / 2);
    slab.rotation.x = side * pitch;
    group.add(slab);
  }

  const cap = fitting(new BoxGeometry(CANOPY_HALF * 2, 0.16, 0.28), trim);
  cap.position.set(0, ridgeY + 0.06, ridgeZ);
  group.add(cap);

  return { group, top: ridgeY + 0.14, z: ridgeZ, posts: onRoof(ridgeY + 0.14), eaveY };
}

/** No canopy: a pole at either end, and the board across them. */
function openCanopy(accent: Material): Canopy {
  const group = new Group();
  const posts = { x: FOOTPRINT_HALF - 0.16, from: 0, shape: new CylinderGeometry(0.075, 0.09, 1, 10), material: accent };
  return { group, top: CANOPY_TOP, z: POST_Z, posts, eaveY: null };
}

/** A round fairground parasol on a centre pole, scalloped round its rim. */
function parasolCanopy(accent: Material, trim: Material): Canopy {
  const group = new Group();
  const poleZ = 0.2;
  const rimY = 1.96;
  const apexY = CANOPY_TOP;
  const radius = 1.18;
  /**
   * **Squashed front-to-back, and that is the interesting number here.**
   *
   * A parasol is round, so it reaches as far forward as it does sideways — and
   * a round one wide enough to shelter the counter would hang over the very
   * spot the game walks a child to in order to be served (`SHOP_STAND_Z`). She is 2.12 m tall; she would meet the rim with her head. So it is
   * an oval: wide across the stall, cropped where she stands. From the 38°
   * camera it still reads as round, and the crop is the difference between a
   * canopy and a thing that clips through the customer.
   */
  const spread = new Vector3(1.3, 1, 0.86);

  const pole = fitting(new CylinderGeometry(0.075, 0.09, apexY, 10), trim);
  pole.position.set(0, apexY / 2, poleZ);
  group.add(pole);

  const shade = fitting(new ConeGeometry(radius, apexY - rimY, 16), accent);
  shade.position.set(0, (apexY + rimY) / 2, poleZ);
  shade.scale.set(spread.x, 1, spread.z);
  group.add(shade);

  // The scallops sit on the rim ellipse the cone actually has — same radius,
  // same squash — so re-proportioning the parasol carries them with it.
  const scallops = 16;
  group.add(
    instanced(
      new SphereGeometry(0.2, 10, 5),
      interiorMaterial(PALETTE.blossomWhite, 0.7),
      scallops,
      (index, position, scale) => {
        const angle = (index / scallops) * Math.PI * 2;
        position.set(
          Math.cos(angle) * radius * spread.x,
          rimY,
          poleZ + Math.sin(angle) * radius * spread.z,
        );
        scale.set(1, 0.75, 1);
      },
    ),
  );

    // The cone falls away to either side of its pole: this low where they stand.
  const x = BOARD_WIDTH * 0.32;
  return { group, top: apexY, z: poleZ, posts: onRoof(apexY - ((apexY - rimY) * x) / (radius * spread.x), x), eaveY: null };
}

/**
 * A barrel vault in bold stripes — an ice cream van's roof.
 *
 * Built as slats laid round an arc rather than as a half-cylinder with a
 * striped texture: this is a park of painted wooden toys, and a stripe you can
 * see the thickness of is the chunky version of one (ART_DIRECTION.md §1).
 */
function barrelCanopy(accent: Material, trim: Material): Canopy {
  const group = new Group();
  const slats = 11;
  const radius = 0.56;
  const axisY = CANOPY_TOP - radius - 0.07;
  const axisZ = 0.5;
  // Stops short of the full half-circle at both ends: a vault that reached the
  // counter top would shut the stock in a tunnel from a camera at 38°.
  const from = 0.2 * Math.PI;
  const to = 0.8 * Math.PI;
  const angleAt = (index: number): number => from + ((to - from) * (index + 0.5)) / slats;
  const slatDepth = ((to - from) * radius) / slats + 0.03;

  const slatGeometry = new BoxGeometry(CANOPY_HALF * 2, 0.13, slatDepth);
  // One instanced mesh per stripe colour: every other slat, counted off the
  // same `angleAt` both share, so the two colours cannot drift out of step.
  const stripe = (parity: number, material: Material): InstancedMesh =>
    instanced(
      slatGeometry,
      material,
      Math.ceil((slats - parity) / 2),
      (index, position, _scale, rotation) => {
        const angle = angleAt(index * 2 + parity);
        position.set(0, axisY + Math.sin(angle) * radius, axisZ + Math.cos(angle) * radius);
        rotation.setFromAxisAngle(new Vector3(1, 0, 0), Math.PI / 2 - angle);
      },
    );
  group.add(stripe(0, accent));
  group.add(stripe(1, trim));

  return { group, top: axisY + radius + 0.065, z: axisZ, posts: onRoof(axisY + radius + 0.065), eaveY: axisY - radius * 0.4 };
}

/** A flat plank on tall legs: the open, airy one. */
function plankCanopy(accent: Material, trim: Material): Canopy {
  const group = new Group();
  const eaveY = CANOPY_TOP - 0.16;

  const board = fitting(new BoxGeometry(CANOPY_HALF * 2, 0.16, 0.7), accent);
  // Behind the hats, whose stand is as high as it is (`MallStall.ts`).
  board.position.set(0, eaveY + 0.08, -0.35);
  group.add(board);

  // A lip along the front edge only, so the flat roof has an edge to catch the
  // light instead of reading as a floating slab.
  const lip = fitting(new BoxGeometry(CANOPY_HALF * 2, 0.2, 0.14), trim);
  lip.position.set(0, eaveY + 0.02, -0.02);
  group.add(lip);

  return { group, top: eaveY + 0.16, z: -0.3, posts: onRoof(eaveY + 0.16), eaveY };
}

/** Two poles and a swag of triangular flags. */
function buntingCanopy(accent: Material, trimColour: number): Canopy {
  const group = new Group();
  const leftX = 0.2 - FOOTPRINT_HALF;
  const rightX = FOOTPRINT_HALF - 0.2;
  const poleZ = POST_Z;
  const poleTop = CANOPY_TOP;

  const posts = { x: rightX, from: 0, shape: new BoxGeometry(0.14, 1, 0.14), material: accent };

  // The swag: one parabola, and both the cord and the flags read it. Two curves
  // that had to agree would be the exact bug CLAUDE.md keeps a section about.
  // Slight, and the flags small: the back row of pets stands under them.
  const sag = 0.1;
  const flags = 9;
  const at = (t: number): Vector3 =>
    new Vector3(leftX + t * (rightX - leftX), poleTop - 0.06 - sag * 4 * t * (1 - t), poleZ);

  group.add(
    instanced(
      new BoxGeometry(0.05, 1, 0.05),
      interiorMaterial(PALETTE.woodDark, 0.75),
      flags + 1,
      (index, position, scale, rotation) => {
        const a = at(index / (flags + 1));
        const b = at((index + 1) / (flags + 1));
        const span = b.clone().sub(a);
        position.copy(a).addScaledVector(span, 0.5);
        scale.set(1, span.length(), 1);
        rotation.setFromUnitVectors(new Vector3(0, 1, 0), span.clone().normalize());
      },
    ),
  );

  // Flags hang point-down off the same curve, alternating the stall's accent
  // with its trim so the swag reads as party bunting rather than as a fringe.
  const flagColours = Array.from({ length: flags }, (_, index) =>
    index % 2 === 0 ? PALETTE.markerLemon : trimColour,
  );
  group.add(
    colouredInstances(
      new ConeGeometry(0.16, 0.24, 3),
      flagColours,
      (index, position, _scale, rotation) => {
        const point = at((index + 0.5) / flags);
        position.set(point.x, point.y - 0.14, point.z);
        rotation.setFromAxisAngle(new Vector3(1, 0, 0), Math.PI);
      },
    ),
  );

  return { group, top: poleTop, z: poleZ, posts, eaveY: null };
}

/** A deep header with a spiky sawtooth valance: the one jagged outline. */
function sawtoothCanopy(accent: Material, trim: Material): Canopy {
  const group = new Group();
  const headerY = CANOPY_TOP - 0.13;
  const headerZ = 0.62;

  const header = fitting(new BoxGeometry(CANOPY_HALF * 2, 0.26, 1.5), accent);
  header.position.set(0, headerY, headerZ);
  group.add(header);

  // Teeth hanging off the header's own front lip, and hanging clear **below**
  // its underside rather than tucked against it: from a camera looking down at
  // 38° a valance flush with the board it hangs from is hidden by that board,
  // which is how the first attempt at this managed to look like a plain slab.
  // Their number comes from the header's width, so a wider header grows more
  // teeth rather than stretching a fixed nine.
  // Small enough to hang clear of the egg and the shopkeeper's face, seen
  // square on (`MallStall.ts`).
  const toothSide = 0.24;
  // A square stood on its corner is `√2` times as wide as its side, and that is
  // what has to fit — the first version spaced the teeth on their *sides* and
  // the outermost one hung 2 cm past the header into the gap a child walks
  // through. `check:stall-shape` caught it; the arithmetic is written out here
  // so it cannot come back.
  const halfDiagonal = (toothSide * Math.SQRT2) / 2;
  const span = CANOPY_HALF - halfDiagonal;
  const teeth = Math.max(2, Math.round((span * 2) / (toothSide * 1.35)) + 1);
  const step = (span * 2) / (teeth - 1);
  group.add(
    instanced(
      new BoxGeometry(toothSide, toothSide, 0.16),
      trim,
      teeth,
      (index, position, _scale, rotation) => {
        position.set(
          -span + step * index,
          headerY - 0.13 - halfDiagonal + 0.1,
          headerZ + 0.74,
        );
        rotation.setFromAxisAngle(new Vector3(0, 0, 1), Math.PI / 4);
      },
    ),
  );

  return { group, top: headerY + 0.13, z: headerZ, posts: onRoof(headerY + 0.13), eaveY: headerY - 0.13 };
}

function buildCanopy(style: StallStyle, accent: Material, trim: Material): Canopy {
  switch (style.canopy) {
    case 'gable':
      return gableCanopy(accent, trim);
    case 'open':
      return openCanopy(accent);
    case 'parasol':
      return parasolCanopy(accent, trim);
    case 'barrel':
      return barrelCanopy(accent, trim);
    case 'plank':
      return plankCanopy(accent, trim);
    case 'bunting':
      return buntingCanopy(accent, style.trim);
    case 'sawtooth':
      return sawtoothCanopy(accent, trim);
  }
}

// ----------------------------------------------------------------------- legs

/**
 * Two posts, as tall as the canopy says they need to be.
 *
 * Inside {@link FOOTPRINT_HALF} in both axes: a post is a thing a child can
 * walk into, so unlike the canopy it may not overhang the aisle.
 */
function buildPosts(style: StallStyle, canopy: Canopy, material: Material): Mesh | InstancedMesh | null {
  if (style.post === 'none' || canopy.eaveY === null) return null;
  const height = canopy.eaveY;
  const x = FOOTPRINT_HALF - 0.13;
  const geometry =
    style.post === 'square'
      ? new BoxGeometry(0.17, height, 0.17)
      : new CylinderGeometry(0.085, 0.095, height, 10);
  return instanced(geometry, material, 2, (index, position) => {
    position.set(index === 0 ? -x : x, height / 2, POST_Z);
  });
}

// --------------------------------------------------------------------- skirts

/**
 * The counter's front face, which is the part of a stall a six-year-old is
 * actually eye-to-eye with. Everything here is flush against that face and
 * inside the footprint.
 */
function buildSkirt(style: StallStyle, accent: Material, trim: Material): Group {
  const group = new Group();
  const faceZ = SKIRT_FACE_Z;

  if (style.skirt === 'planks') {
    // Alternating vertical planks: two instanced meshes, one per colour.
    const count = 11;
    const width = (COUNTER_HALF_WIDTH * 2) / count;
    // From just off the floor to just under the board.
    const high = COUNTER_BOARD_Y - 0.14;
    const geometry = new BoxGeometry(width * 0.8, high, 0.07);
    const stripe = (parity: number, material: Material): InstancedMesh =>
      instanced(geometry, material, Math.ceil((count - parity) / 2), (index, position) => {
        position.set(-COUNTER_HALF_WIDTH + width * (index * 2 + parity + 0.5), high / 2 + 0.05, faceZ);
      });
    group.add(stripe(0, trim));
    group.add(stripe(1, accent));
    return group;
  }

  if (style.skirt === 'scallops') {
    const count = 9;
    const width = (COUNTER_HALF_WIDTH * 2) / count;
    group.add(
      instanced(
        new SphereGeometry(width * 0.52, 10, 8),
        trim,
        count,
        (index, position, scale) => {
          position.set(-COUNTER_HALF_WIDTH + width * (index + 0.5), 0.16, faceZ - 0.02);
          scale.set(1, 1, 0.4);
        },
      ),
    );
    return group;
  }

  if (style.skirt === 'picket') {
    // A low pen rail standing proud of the counter top, plus its pales below.
    const count = 13;
    const width = (COUNTER_HALF_WIDTH * 2) / count;
    group.add(
      instanced(new BoxGeometry(width * 0.42, 0.2, 0.07), trim, count, (index, position) => {
        position.set(-COUNTER_HALF_WIDTH + width * (index + 0.5), COUNTER_TOP_Y + 0.14, PICKET_Z);
      }),
    );
    const rail = fitting(new BoxGeometry(COUNTER_HALF_WIDTH * 2, 0.07, PICKET_RAIL_DEPTH), trim);
    rail.position.set(0, COUNTER_TOP_Y + 0.22, PICKET_Z);
    group.add(rail);
    return group;
  }

  return group;
}

// ------------------------------------------------------------------ the board

/** The stall's name and two of its things, on a board over the roof, the same from behind. */
function addBoard(unit: ShopUnitDefinition, canopy: Canopy, into: Group): void {
  const [left, right] = unit.pictures;
  const { root, board, texture } = createNameBoard(
    {
      name: unit.sells,
      colour: unit.accent,
      width: BOARD_WIDTH * SHOP_SCALE,
      height: BOARD_HEIGHT * SHOP_SCALE,
      pictureHigh: 0.86,
      left: () => boardPicture(left),
      right: () => boardPicture(right),
    },
    BOARD_THICK * SHOP_SCALE,
  );
  warmBoardPictures([...new Set(unit.pictures)], texture);
  root.name = `stall-board:${unit.id}`;
  root.scale.setScalar(1 / SHOP_SCALE);
  root.position.set(0, signFoot(canopy), canopy.z);
  markSolid(board, 'box', 'stall name board');
  into.add(root);
  const { x, from, shape, material } = canopy.posts;
  const foot = from === 0 ? 0 : from - INTO;
  const high = signFoot(canopy) + INTO - foot;
  const posts = instanced(shape, material, 2, (index, position, scale) => {
    position.set((index * 2 - 1) * x, foot + high / 2, canopy.z);
    scale.set(1, high, 1);
  });
  posts.name = `stall-board-posts:${unit.id}`;
  into.add(posts);
}

// ------------------------------------------------------------------- assembly

/**
 * Everything about a stall that is not the counter and the shelves: its skirt,
 * its legs, its canopy and its board.
 *
 * `kiosk.ts` owns what all seven share; this owns what makes each one itself.
 * Splitting it that way is what stops the family resemblance being an accident:
 * the counter, its pale top plank and the shelving behind are built once for
 * everybody, so seven very different roofs still sit on one recognisable shop.
 */
export function buildStallDress(unit: ShopUnitDefinition): Group {
  const style = STALL_STYLES[unit.id as ShopId] ?? STALL_STYLES.toy;
  const group = new Group();
  group.name = `stall-dress:${unit.id}`;

  const accent = interiorMaterial(unit.accent, 0.66);
  const trim = interiorMaterial(style.trim, 0.68);

  group.add(buildSkirt(style, accent, trim));

  /**
   * **And the same skirt again, on the back — because the front row of
   * stalls is only ever seen from behind.**
   *
   * The park's camera is fixed: it looks along (−0.56, −0.62, −0.56), so what
   * it shows of any object is that object's +X and +Z faces. The market's back
   * row faces +Z into the aisle and presents its front; the front row faces −Z
   * into the same aisle and therefore presents its **back**, from every
   * position a child can stand in, for ever. It is not a thing she can walk
   * round.
   *
   * That did not matter while all seven stalls were one shell — the back looked
   * exactly like the front, because both were plain. It matters a great deal
   * now, and it is the difference between "seven stalls a child can tell apart"
   * and "four stalls a child can tell apart and three cream panels". So the
   * back panel wears the same dressing, mirrored onto its outer face; the
   * offset is worked out from where `buildSkirt` puts things rather than
   * written down, so the two cannot drift.
   */
  const backDress = buildSkirt(style, accent, trim);
  backDress.rotation.y = Math.PI;
  backDress.position.z = BACK_PANEL_FACE_Z + SKIRT_FACE_Z;
  group.add(backDress);

  const canopy = buildCanopy(style, accent, trim);
  group.add(canopy.group);

  const posts = buildPosts(style, canopy, interiorMaterial(PALETTE.woodDark, 0.74));
  if (posts) group.add(posts);

  addBoard(unit, canopy, group);

  return group;
}
