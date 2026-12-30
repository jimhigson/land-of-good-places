import { BufferAttribute, BufferGeometry, Color, Float32BufferAttribute, Group, Matrix4, Mesh, Object3D, Quaternion, Vector3, type MeshToonMaterial } from 'three';
// @ts-expect-error three ships this one without types.
import { MeshoptSimplifier } from 'three/addons/libs/meshopt_simplifier.module.js';
import { mergeGeometries, mergeVertices, toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';
import { buildBackpacks, type BackpackKind } from '../../src/art/models/backpacks.ts';
import { hatDisplayScale, type HatKind } from '../../src/art/models/hats.ts';
import { anyHat } from './lateModels.mts';
import { createShoe, type ShoeKind } from '../../src/art/models/shoes.ts';
import { skirtGeometry } from '../../src/art/models/skirt.ts';
import {
  BAG_PEG_IN, BAG_PEG_Y, DOOR_FOOT, DOOR_HIGH, DOOR_MID, DOOR_STILE, HAT_SHELF_SIDE, HAT_SHELF_TOP, HOOK_UP, HUNG_SHIRT_WIDE,
  LOW_PEG_Y, PEG_OUT, PEG_XS, RAIL_IN, RAIL_Y, SHOE_SHELF_DEEP, SHOE_SHELF_TOP,
} from '../../src/art/models/wardrobePlan.ts';
import { FACED, FRONT, LINING, MIRROR, NOWHERE, SHIRTS, faceCell, inCell, shirtCell, type Cell, type Uv } from '../../src/art/models/wardrobeSheet.ts';
import { isOutlineMesh, toonMaterial } from '../../src/art/style/materials.ts';
import { levelsOf } from '../../src/core/detail.ts';
import { simplifyWithin, triangleCount } from '../../src/core/instancedLod.ts';
import { PALETTE } from '../../src/core/palette.ts';
import { SUITE_WARDROBE as size } from '../../src/world/hotel/layout.ts';

/**
 * **Fills her wardrobe**, for `scripts/sculpt-wardrobe.mts`: paints what Sculta
 * made and stands her game's own clothes in it. Every hat is `createHat`'s,
 * every shoe `createShoe`'s, every bag `buildBackpacks`' and the skirts
 * `skirt.ts`'s, each cut to what shows at its size; the shirts carry
 * `shirtFront`, the picture on their own buttons. Done here and not as the
 * suite is built because the cutting is half a second of a fast Mac.
 *
 * A test (`test/hotel/wardrobe-holds-her-clothes.test.ts`) makes the clothes
 * again and fails if the ones in the file are no longer the game's.
 */

export interface Piece {
  /** What it is, and a number of its own. */
  readonly name: string;
  readonly geometry: BufferGeometry;
}
/** A shape out of Sculta's own file, by name. */
type Sculpted = (name: string) => BufferGeometry;

const inX = size.width / 2 - size.panel;
const backZ = -(size.depth - size.panel);
const EDGE = 0.004;

const _tint = /* @__PURE__ */ new Color();
interface Corner {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}
/** What a triangle is painted: a colour, and where on the sheet each of its corners is, if anywhere. */
interface Paint {
  readonly colour: number | Color;
  readonly at?: (corner: Corner, index: number) => Uv;
}

/** `shape` stood by `stood`, its own triangles, painted: `paint` is asked for each by its middle and its facing, before it is stood. */
function painted(shape: BufferGeometry, stood: Matrix4, paint: (middle: Vector3, facing: Vector3) => Paint): BufferGeometry {
  const flat = shape.index ? shape.toNonIndexed() : shape.clone();
  for (const name of Object.keys(flat.attributes)) if (name !== 'position' && name !== 'normal') flat.deleteAttribute(name);
  flat.userData = {};
  const position = flat.getAttribute('position');
  const colours = new Float32Array(position.count * 3);
  const uvs = new Float32Array(position.count * 2);
  const corners = [new Vector3(), new Vector3(), new Vector3()] as const;
  const middle = new Vector3();
  const facing = new Vector3();
  const side = new Vector3();
  for (let i = 0; i < position.count; i += 3) {
    corners.forEach((corner, k) => corner.fromBufferAttribute(position, i + k));
    middle.copy(corners[0]).add(corners[1]).add(corners[2]).divideScalar(3);
    facing.copy(corners[1]).sub(corners[0]).cross(side.copy(corners[2]).sub(corners[0])).normalize();
    const { colour, at } = paint(middle, facing);
    _tint.set(colour);
    corners.forEach((corner, k) => {
      _tint.toArray(colours, (i + k) * 3);
      uvs.set(at ? at(corner, i + k) : NOWHERE, (i + k) * 2);
    });
  }
  flat.setAttribute('color', new Float32BufferAttribute(colours, 3));
  flat.setAttribute('uv', new Float32BufferAttribute(uvs, 2));
  return flat.applyMatrix4(stood);
}

/** A model's shape at the cheapest level it carries, cut a little further if it is still a heavy one. */
function cheapest(shape: BufferGeometry, scale: number, pictured: boolean): BufferGeometry {
  const levels = levelsOf(shape);
  let least = shape;
  if (levels) {
    let level = levels.count.length - 1;
    while (level > 0 && levels.count[level] === 0) level -= 1;
    least = shape.clone();
    least.userData = {};
    least.setIndex(Array.from(levels.index.array.slice(levels.start[level]!, levels.start[level]! + levels.count[level]!)));
  }
  if (triangleCount(least) <= PLENTY) return least;
  if (pictured) return simplifyWithin(least, CUT_WITHIN / scale) ?? least;
  // Nothing but its corners: a seam in what it is not painted with is no edge to keep.
  const bare = new BufferGeometry().setAttribute('position', least.getAttribute('position'));
  bare.setIndex(least.index);
  const whole = mergeVertices(bare);
  whole.computeVertexNormals();
  return simplifyWithin(whole, CUT_WITHIN / scale, false) ?? whole;
}
/** More triangles than this in one part are cut, to within this many metres as it stands: three dots of a phone's picture of all of her. */
const PLENTY = 60;
const CUT_WITHIN = 0.01;

await MeshoptSimplifier.ready;
/** What is left of a shape painted by its corners: petals are too thin and sharp for {@link simplifyWithin} to touch. The Flower Crown's stay within 2 cm. */
const PAINTED_MOST = 368;

/** A shape painted corner by corner, one colour to a triangle, thinned; and each triangle's colour. */
function thinned(from: BufferGeometry): { shape: BufferGeometry; colours: Color[] } {
  const bare = new BufferGeometry().setAttribute('position', from.getAttribute('position')).setAttribute('color', from.getAttribute('color'));
  bare.setIndex(from.index);
  // Corners of two colours stay two, so no colour runs into the next.
  const whole = mergeVertices(bare, 1e-5);
  const at = whole.getAttribute('position');
  const paint = whole.getAttribute('color') as BufferAttribute;
  const [left] = MeshoptSimplifier.simplifyWithAttributes(
    new Uint32Array(whole.index!.array), at.array as Float32Array, 3, paint.array as Float32Array, 3, [0.3, 0.3, 0.3], null, PAINTED_MOST * 3, 1,
  );
  const shape = new BufferGeometry().setAttribute('position', at);
  shape.setIndex(Array.from(left));
  return { shape: toCreasedNormals(shape, Math.PI / 3.6), colours: Array.from({ length: left.length / 3 }, (_, t) => new Color().fromBufferAttribute(paint, left[t * 3]!)) };
}

/** A model from one of the game's own builders, all its parts as one shape in its own paint; `scale` is about how big it will stand. */
function modelShape(model: Object3D, scale: number, face?: Cell): BufferGeometry {
  model.updateMatrixWorld(true);
  const parts: BufferGeometry[] = [];
  model.traverse((part) => {
    if (!(part instanceof Mesh) || !part.visible || isOutlineMesh(part)) return;
    const paint = part.material as MeshToonMaterial;
    const { map } = paint;
    if (paint.vertexColors) {
      const { shape, colours } = thinned(part.geometry as BufferGeometry);
      let triangle = 0;
      parts.push(painted(shape, part.matrixWorld, () => ({ colour: colours[triangle++]! })));
      return;
    }
    const shape = cheapest(part.geometry as BufferGeometry, scale, map !== null);
    if (!map || !shape.getAttribute('uv')) {
      parts.push(painted(shape, part.matrixWorld, () => ({ colour: paint.color })));
      return;
    }
    if (!face) throw new Error('wardrobeFill: something with a picture on it that the sheet has no cell for');
    const uv = (shape.index ? shape.toNonIndexed() : shape).getAttribute('uv');
    parts.push(painted(shape, part.matrixWorld, () => ({ colour: paint.color, at: (_corner, i) => inCell(face, uv.getX(i), uv.getY(i)) })));
  });
  return joined(parts);
}

function joined(parts: BufferGeometry[]): BufferGeometry {
  const whole = mergeGeometries(parts);
  if (!whole) throw new Error('wardrobe: its parts would not join');
  whole.computeBoundingBox();
  whole.computeBoundingSphere();
  return whole;
}

/** Corners shared, and all but where they are in small numbers. */
function packed(shape: BufferGeometry): BufferGeometry {
  const small = <A extends Int8Array | Uint16Array>(name: string, make: (n: number) => A, most: number): void => {
    const from = shape.getAttribute(name);
    const to = make(from.count * from.itemSize);
    for (let i = 0; i < to.length; i += 1) to[i] = Math.round(from.array[i]! * most);
    shape.setAttribute(name, new BufferAttribute(to, from.itemSize, true));
  };
  small('normal', (n) => new Int8Array(n), 127);
  small('color', (n) => new Uint16Array(n), 65535);
  small('uv', (n) => new Uint16Array(n), 65535);
  return mergeVertices(shape);
}

const stand = (x: number, y: number, z: number, turn = 0, scale = 1): Matrix4 =>
  new Matrix4().compose(new Vector3(x, y, z), new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), turn), new Vector3(scale, scale, scale)); // flat-ok: in the wardrobe's own frame

/** A hat, how far along its shelf. The back shelf's from her right to her left as she faces out, then each side's from the back. */
const BACK_HATS: readonly HatKind[] = ['snake', 'ripikaHat', 'crown', 'puff', 'party'];
const RIGHT_HATS: readonly HatKind[] = ['santa', 'cap', 'flower'];
const LEFT_HATS: readonly HatKind[] = ['bobble', 'sun'];
const HAT_STEP = 0.76;
/** The widest and tallest a hat may be on its shelf. */
const HAT_ROOM = { wide: 0.68, high: 0.58 } as const;

/** A pair, its colour, how far along, and whether it is on the floor. */
const SHOES: readonly (readonly [ShoeKind, number, number, boolean])[] = [
  ['sparkle', PALETTE.markerPink, -0.9, false],
  ['ripika', PALETTE.markerLemon, -0.64, true],
  ['sandal', PALETTE.flowerViolet, 0.64, true],
  ['plain', PALETTE.shoe, 0.9, false],
];
const SHOE_SCALE = 0.62;
const SKIRTS = [PALETTE.markerLemon, PALETTE.markerPink, PALETTE.markerMint, PALETTE.markerSky] as const;
const BAGS: readonly (readonly [BackpackKind, number])[] = [['heart', PALETTE.markerPink], ['satchel', PALETTE.backpack]];

/** The case and the clothes on hangers in it. */
export function wardrobeCase(sculpted: Sculpted): Piece[] {
  const pieces: Piece[] = [];
  const put = (what: string, geometry: BufferGeometry): void => void pieces.push({ name: `${what} ${pieces.length}`, geometry: packed(geometry) });
  // The case: cream, lilac inside with a rainbow along the top, its rails and pegs brass.
  put('case', painted(sculpted('case'), new Matrix4(), (at, facing) => {
    const lining = (Math.abs(Math.abs(at.x) - inX) < EDGE && at.x * facing.x < 0) || (Math.abs(at.z - backZ) < EDGE && facing.z > 0.5);
    if (lining) return { colour: 0xffffff, at: (corner) => inCell(LINING, 0.5, corner.y / size.height) };
    const within = Math.abs(at.x) < inX - EDGE && at.z > backZ + EDGE;
    const railX = Math.abs(Math.abs(at.x) - (inX - RAIL_IN)) < 0.05 && at.y > RAIL_Y - 0.05 && at.y < HAT_SHELF_TOP - 0.05 - EDGE;
    const peg = at.z > backZ + 0.045 && (Math.abs(at.y - RAIL_Y) < 0.045 || Math.abs(at.y - LOW_PEG_Y) < 0.045) && Math.abs(at.x) < inX - RAIL_IN;
    const bagPeg = Math.abs(at.y - BAG_PEG_Y) < 0.045 && at.x > inX - 0.25;
    return { colour: within && (railX || peg || bagPeg) ? PALETTE.liftFrame : PALETTE.blossomWhite };
  }));

  // The shirts, each printed from its own button's picture.
  const shirt = sculpted('shirt');
  const scale = HUNG_SHIRT_WIDE / FRONT.wide;
  const hang = (i: number, x: number, z: number, turn: number): void => {
    const cell = shirtCell(i);
    const { kind, kit } = SHIRTS[i]!;
    put(`shirt ${kit === 'lionesses' ? kit : kind}`, painted(shirt, stand(x, RAIL_Y, z, turn), () => ({
      colour: 0xffffff,
      at: ({ x: across, y: up }) => inCell(cell, across / HUNG_SHIRT_WIDE + 0.5, 1 - (FRONT.over + (-HOOK_UP - up) / scale + 10) / (FRONT.high + FRONT.over)),
    })));
  };
  PEG_XS.forEach((x, i) => hang(i, x, backZ + PEG_OUT * 0.72, 0));
  const rail = inX - RAIL_IN;
  hang(3, -rail, -0.95, 0.12);
  hang(4, -rail, -1.75, 0.16);
  hang(5, -rail, -2.55, 0.1);
  hang(6, rail, backZ + 0.98, -0.14);
  hang(7, rail, backZ + 0.5, -0.1);

  // The skirts, clipped under the shirts.
  const clips = sculpted('skirt_hanger');
  const skirt = skirtGeometry();
  PEG_XS.forEach((x, i) => {
    const z = backZ + PEG_OUT * 0.72;
    put('skirt', joined([
      painted(clips, stand(x, LOW_PEG_Y, z), () => ({ colour: PALETTE.liftFrame })),
      painted(skirt, new Matrix4().makeTranslation(x, LOW_PEG_Y - 0.225, z).scale(new Vector3(0.68, 1.05, 0.24)), () => ({ colour: SKIRTS[i]! })),
    ]));
  });
  return pieces;
}

/** What stands in it that is all the game's own: hats, shoes, bags. */
export function wardrobeGoods(): Piece[] {
  const pieces: Piece[] = [];
  const put = (what: string, geometry: BufferGeometry): void => void pieces.push({ name: `${what} ${pieces.length}`, geometry: packed(geometry) });
  // The hats.
  const hat = (kind: HatKind, x: number, z: number, turn: number): void => {
    const faced = FACED.indexOf(kind);
    const shape = modelShape(anyHat(kind).root, hatDisplayScale(kind), faced < 0 ? undefined : faceCell(faced));
    const box = shape.boundingBox!;
    const wide = Math.max(box.max.x - box.min.x, box.max.z - box.min.z);
    const k = Math.min(hatDisplayScale(kind), HAT_ROOM.wide / wide, HAT_ROOM.high / (box.max.y - box.min.y)); // flat-ok: a hat's own box, stood upright
    put(`hat ${kind}`, shape.applyMatrix4(stand(x, HAT_SHELF_TOP - box.min.y * k, z, turn, k))); // flat-ok: a hat's own box, stood upright
  };
  BACK_HATS.forEach((kind, i) => hat(kind, (i - 2) * HAT_STEP, backZ + 0.36, (2 - i) * 0.1));
  const sideX = inX - HAT_SHELF_SIDE / 2 - 0.04;
  RIGHT_HATS.forEach((kind, i) => hat(kind, -sideX, backZ + 1.12 + i * HAT_STEP, 0.6));
  LEFT_HATS.forEach((kind, i) => hat(kind, sideX, backZ + 1.12 + i * HAT_STEP, -0.6));

  // The shoes, in pairs: two along the low shelf, where they show past her, and
  // two on the floor either side of her heels, where the camera comes down for them.
  SHOES.forEach(([kind, colour, x, onFloor]) => {
    const shoe = modelShape(createShoe(kind, colour).root, SHOE_SCALE);
    const [y, z] = onFloor ? [0.012, -2.95] : [SHOE_SHELF_TOP, backZ + SHOE_SHELF_DEEP / 2 + 0.02];
    for (const side of [-1, 1]) put(`shoe ${kind}`, shoe.clone().applyMatrix4(stand(x + side * 0.125, y, z, side * 0.1, SHOE_SCALE)));
  });

  // The bags, on their pegs by the door.
  BAGS.forEach(([kind, colour], i) => {
    const bag = new Group();
    const dark = new Color(colour).multiplyScalar(0.82).getHex();
    buildBackpacks({ body: bag, bagMaterial: toonMaterial(colour), bagDarkMaterial: toonMaterial(dark), kind });
    const k = 1.15;
    const shape = modelShape(bag, k);
    const box = shape.boundingBox!;
    // Its back to the wall, its strap over the peg.
    const at = stand(inX - 0.012 - box.max.z * k, BAG_PEG_Y + 0.03 - box.max.y * k, -BAG_PEG_IN[i]!, Math.PI / 2, k); // flat-ok: a bag's own box, stood upright
    put(`bag ${kind}`, shape.applyMatrix4(at));
  });
  return pieces;
}

/** The two doors, hers to the right as she faces out first, each about its own hinge. */
export function wardrobeDoors(sculpted: Sculpted): Piece[] {
  const leaf = sculpted('door');
  leaf.computeBoundingBox();
  const reach = leaf.boundingBox!.min.x;
  return ([-1, 1] as const).map((side) => ({
    name: side < 0 ? 'door-right' : 'door-left',
    geometry: packed(painted(side > 0 ? leaf : mirrored(leaf), new Matrix4(), (at, facing) => doorPaint(side, at, facing, reach))),
  }));
}

/** Pink, its panels paler, brass knobs, and a mirror inside the door to her right. */
function doorPaint(side: -1 | 1, at: Vector3, facing: Vector3, reach: number): Paint {
  const thick = 0.16;
  if (at.z < -0.002 || at.z > thick + 0.002) return { colour: PALETTE.liftFrame };
  const across = Math.abs(at.x);
  const panel = across > DOOR_STILE - 0.01 && across < -reach - DOOR_STILE + 0.01 && at.z > 0.02 && at.z < thick - 0.02 && Math.abs(facing.z) > 0.9 && at.y > DOOR_FOOT;
  if (!panel) return { colour: PALETTE.markerPink };
  const upper = DOOR_MID + 0.09;
  if (side < 0 && at.z < thick / 2 && at.y > DOOR_MID) {
    return { colour: 0xffffff, at: ({ x, y }) => inCell(MIRROR, (Math.abs(x) - DOOR_STILE) / (-reach - 2 * DOOR_STILE), (y - upper) / (DOOR_HIGH - upper)) };
  }
  return { colour: PALETTE.blossomPink };
}

/** The same shape seen in a mirror across x: a left hand's from a right's. */
function mirrored(shape: BufferGeometry): BufferGeometry {
  const other = shape.clone().applyMatrix4(new Matrix4().makeScale(-1, 1, 1));
  const index = other.index;
  if (!index) throw new Error('wardrobe: a door with no index');
  for (let i = 0; i < index.count; i += 3) {
    const second = index.getX(i + 1);
    index.setX(i + 1, index.getX(i + 2));
    index.setX(i + 2, second);
  }
  return other;
}
