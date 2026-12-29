import { BufferGeometry, Color, Float32BufferAttribute, Group, Matrix4, Mesh, Object3D, Quaternion, SRGBColorSpace, Vector3, type CanvasTexture, type MeshToonMaterial, type Texture } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { simplifyWithin, triangleCount } from '../../core/instancedLod';
import { levelsOf } from '../../core/detail';
import { modelBytes } from '../../core/modelFile';
import { paintedTexture } from '../../core/paintedTexture';
import { PALETTE } from '../../core/palette';
import type { ShirtKind } from '../../state/types';
import wardrobeUrl from '../assets/wardrobe.glb?url';
import { ART } from '../style/artPalette';
import { readGlbParts } from '../style/glb';
import { isOutlineMesh, solid, toonMaterial } from '../style/materials';
import { buildBackpacks, type BackpackKind } from './backpacks';
import { createHat, hatDisplayScale, type HatKind } from './hats';
import { shirtFront } from './shirts';
import { createShoe, type ShoeKind } from './shoes';
import { skirtGeometry } from './skirt';
import {
  BAG_PEG_IN, BAG_PEG_Y, DOOR_FOOT, DOOR_HIGH, DOOR_MID, DOOR_STILE, HAT_SHELF_SIDE, HAT_SHELF_TOP, HOOK_UP, HUNG_SHIRT_WIDE,
  LOW_PEG_Y, PEG_OUT, PEG_XS, RAIL_IN, RAIL_Y, SHOE_SHELF_DEEP, SHOE_SHELF_TOP,
} from './wardrobePlan';

/**
 * **What is in her walk-in wardrobe** (`art/sculta/wardrobe.sculta`, `pnpm run
 * sculpt:wardrobe`): the case with its rails and shelves, two doors, and her
 * game's own clothes. Every hat is `createHat`'s, every shoe `createShoe`'s,
 * every bag `buildBackpacks`', the skirts `skirt.ts`'s and the shirts carry
 * `shirtFront`, the picture on their own buttons; each at its cheaper level,
 * as they are small on screen.
 *
 * **Three draws**: the case with everything in it is one mesh, and each door
 * another, in one paint: a colour at every corner times one small picture
 * sheet, whose white corner is what has no picture.
 *
 * Its frame is `wardrobePlan.ts`'s.
 */

/** The size it is built at: `layout.ts`'s `SUITE_WARDROBE`, from whoever stands it. */
export interface WardrobeSize {
  readonly width: number;
  readonly depth: number;
  readonly height: number;
  readonly panel: number;
}

export interface WardrobeModel {
  readonly root: Group;
  /** The case and all that is in it, one mesh. */
  readonly inside: Mesh;
  /** What it is solid as: the case as its own triangles, each thing in it a hull. In {@link inside}'s frame. */
  readonly pieces: readonly { readonly what: string; readonly geometry: BufferGeometry }[];
  /** The two leaves, the one to the west (her right as she faces out) first: each turns on its own hinge. */
  readonly doors: readonly [Mesh, Mesh];
}

// ------------------------------------------------------------ the picture sheet

const SHEET = 1024;
/** `shirtFront`'s own box, in its own pixels, and the room over it for the hanger. */
const FRONT = { wide: 344, high: 340, over: 92 } as const;
interface Cell {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}
const SHIRT_W = 256;
const SHIRT_H = Math.round((SHIRT_W * (FRONT.high + FRONT.over)) / FRONT.wide);
const shirtCell = (i: number): Cell => ({ x: (i % 4) * SHIRT_W, y: Math.floor(i / 4) * SHIRT_H, w: SHIRT_W, h: SHIRT_H });
const LOW = 2 * SHIRT_H;
const FACE = 208;
const faceCell = (i: number): Cell => ({ x: i * FACE, y: LOW, w: FACE, h: FACE });
const FACES = 3;
const LINING: Cell = { x: FACES * FACE, y: LOW, w: 128, h: 360 };
const MIRROR: Cell = { x: FACES * FACE + 128, y: LOW, w: 192, h: 360 };
const WHITE: Cell = { x: SHEET - 64, y: LOW, w: 64, h: 64 };

type Uv = readonly [number, number];
/** A place in a cell, `u` across and `v` up it, both 0 to 1, kept a hair inside. */
const inCell = (cell: Cell, u: number, v: number): Uv => {
  const keep = (t: number, size: number): number => Math.min(1 - 2 / size, Math.max(2 / size, t));
  return [(cell.x + keep(u, cell.w) * cell.w) / SHEET, 1 - (cell.y + (1 - keep(v, cell.h)) * cell.h) / SHEET];
};
const NOWHERE = inCell(WHITE, 0.5, 0.5);

interface HungShirt {
  readonly kind: ShirtKind;
  readonly colour: number;
  readonly sleeves?: number;
}
/** Every shirt she can choose, in colours she can choose; the first three hang facing out at the back. */
const SHIRTS: readonly HungShirt[] = [
  { kind: 'keebKerb', colour: PALETTE.markerSky },
  { kind: 'ferris', colour: PALETTE.flowerViolet },
  { kind: 'ripika', colour: PALETTE.outfit },
  { kind: 'arsenal', colour: ART.arsenalRed },
  { kind: 'castle', colour: PALETTE.markerMint },
  { kind: 'plain', colour: ART.jumperRed, sleeves: ART.cream },
  { kind: 'lionesses', colour: ART.shirtWhite },
  { kind: 'plain', colour: PALETTE.markerLemon },
];

const css = (colour: number): string => `#${colour.toString(16).padStart(6, '0')}`;

function drawShirt(ctx: CanvasRenderingContext2D, cell: Cell, { kind, colour, sleeves }: HungShirt): void {
  const front = shirtFront(kind, colour, sleeves ?? colour, SHIRT_W);
  const top = (cell.w * FRONT.over) / FRONT.wide;
  ctx.save();
  ctx.beginPath();
  ctx.rect(cell.x, cell.y, cell.w, cell.h);
  ctx.clip();
  ctx.fillStyle = css(PALETTE.liftFrame);
  ctx.fillRect(cell.x, cell.y, cell.w, cell.h);
  // Spread past its own edge first, so the shirt's sides are its colour too.
  for (let i = 0; i < 12; i += 1) {
    const turn = (i / 12) * Math.PI * 2;
    ctx.drawImage(front, cell.x + Math.cos(turn) * 5, cell.y + top + Math.max(0, Math.sin(turn)) * 5);
  }
  ctx.drawImage(front, cell.x, cell.y + top);
  ctx.restore();
  front.width = front.height = 0;
}

let sheet: { readonly texture: CanvasTexture; readonly faces: Texture[] } | null = null;
function pictureSheet(): { readonly texture: CanvasTexture; readonly faces: Texture[] } {
  if (sheet) return sheet;
  const faces: Texture[] = [];
  const texture = paintedTexture(() => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = SHEET;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('wardrobe: no 2D canvas');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, SHEET, SHEET);
    SHIRTS.forEach((shirt, i) => drawShirt(ctx, shirtCell(i), shirt));
    faces.forEach((face, i) => {
      const cell = faceCell(i);
      ctx.drawImage(face.source.data as HTMLCanvasElement, cell.x, cell.y, cell.w, cell.h);
    });
    // The lining: lilac, a rainbow along the top of the walls.
    ctx.fillStyle = css(PALETTE.markerLilac);
    ctx.fillRect(LINING.x, LINING.y, LINING.w, LINING.h);
    ART.rainbow.forEach((colour, i) => {
      ctx.fillStyle = css(colour);
      ctx.fillRect(LINING.x, LINING.y + 4 + i * 7, LINING.w, 7);
    });
    // The mirror, with a gleam across it.
    ctx.fillStyle = '#dff3ff';
    ctx.fillRect(MIRROR.x, MIRROR.y, MIRROR.w, MIRROR.h);
    ctx.strokeStyle = '#ffffff';
    for (const [at, wide] of [[0.3, 26], [0.45, 10]] as const) {
      ctx.lineWidth = wide;
      ctx.beginPath();
      ctx.moveTo(MIRROR.x + MIRROR.w * 0.1, MIRROR.y + MIRROR.h * at);
      ctx.lineTo(MIRROR.x + MIRROR.w * 0.9, MIRROR.y + MIRROR.h * (at - 0.22));
      ctx.stroke();
    }
    return canvas;
  });
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 4;
  sheet = { texture, faces };
  return sheet;
}

// ------------------------------------------------------------ shapes in one paint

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
function cheapest(shape: BufferGeometry, scale: number): BufferGeometry {
  const levels = levelsOf(shape);
  let least = shape;
  if (levels) {
    let level = levels.count.length - 1;
    while (level > 0 && levels.count[level] === 0) level -= 1;
    least = shape.clone();
    least.userData = {};
    least.setIndex(Array.from(levels.index.array.slice(levels.start[level]!, levels.start[level]! + levels.count[level]!)));
  }
  return triangleCount(least) > PLENTY ? (simplifyWithin(least, CUT_WITHIN / scale) ?? least) : least;
}
/** More triangles than this in one part are cut, to within this many metres as it stands: two dots of a phone's picture of all of her. */
const PLENTY = 60;
const CUT_WITHIN = 0.005;

/** A model from one of the game's own builders, all its parts as one shape in its own paint; `scale` is about how big it will stand. */
function modelShape(model: Object3D, scale: number): BufferGeometry {
  model.updateMatrixWorld(true);
  const { faces } = pictureSheet();
  const parts: BufferGeometry[] = [];
  model.traverse((part) => {
    if (!(part instanceof Mesh) || !part.visible || isOutlineMesh(part)) return;
    const paint = part.material as MeshToonMaterial;
    const shape = cheapest(part.geometry as BufferGeometry, scale);
    const { map } = paint;
    if (!map || !shape.getAttribute('uv')) {
      parts.push(painted(shape, part.matrixWorld, () => ({ colour: paint.color })));
      return;
    }
    let cell = faces.indexOf(map);
    if (cell < 0) cell = faces.push(map) - 1;
    if (cell >= FACES) throw new Error('wardrobe: more faces on hats than the picture sheet has room for');
    const uv = (shape.index ? shape.toNonIndexed() : shape).getAttribute('uv');
    parts.push(painted(shape, part.matrixWorld, () => ({ colour: paint.color, at: (_corner, i) => inCell(faceCell(cell), uv.getX(i), uv.getY(i)) })));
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

const stand = (x: number, y: number, z: number, turn = 0, scale = 1): Matrix4 =>
  new Matrix4().compose(new Vector3(x, y, z), new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), turn), new Vector3(scale, scale, scale));

// ------------------------------------------------------------ what stands where

/** A hat, how far along its shelf. The back shelf's from her right to her left as she faces out, then each side's from the back. */
const BACK_HATS: readonly HatKind[] = ['snake', 'ripikaHat', 'crown', 'puff', 'party'];
const RIGHT_HATS: readonly HatKind[] = ['santa', 'flower', 'cap'];
const LEFT_HATS: readonly HatKind[] = ['bobble', 'sun'];
const HAT_STEP = 0.76;
/** The widest and tallest a hat may be on its shelf. */
const HAT_ROOM = { wide: 0.68, high: 0.58 } as const;

const SHOES: readonly (readonly [ShoeKind, number])[] = [
  ['sparkle', PALETTE.markerPink],
  ['ripika', PALETTE.markerLemon],
  ['sandal', PALETTE.flowerViolet],
  ['plain', PALETTE.shoe],
];
const SHOE_SCALE = 0.62;
const SKIRTS = [PALETTE.markerLemon, PALETTE.markerPink, PALETTE.markerMint, PALETTE.markerSky] as const;
const BAGS: readonly (readonly [BackpackKind, number])[] = [['heart', PALETTE.markerPink], ['satchel', PALETTE.backpack]];

export function createWardrobe(size: WardrobeSize): WardrobeModel {
  const parts = readGlbParts(modelBytes(wardrobeUrl));
  const named = (name: string): BufferGeometry => {
    const part = parts.get(name);
    if (!part) throw new Error(`wardrobe.glb has no '${name}': run pnpm run sculpt:wardrobe`);
    return part.geometry.clone().applyMatrix4(new Matrix4().compose(part.position, part.quaternion, part.scale));
  };
  const inX = size.width / 2 - size.panel;
  const backZ = -(size.depth - size.panel);
  const pieces: { what: string; geometry: BufferGeometry }[] = [];
  const put = (what: string, geometry: BufferGeometry): void => {
    geometry.computeBoundingBox();
    pieces.push({ what, geometry });
  };

  // The case: cream, lilac inside with a rainbow along the top, its rails and pegs brass.
  const EDGE = 0.004;
  put('case', painted(named('case'), new Matrix4(), (at, facing) => {
    const lining = (Math.abs(Math.abs(at.x) - inX) < EDGE && at.x * facing.x < 0) || (Math.abs(at.z - backZ) < EDGE && facing.z > 0.5);
    if (lining) return { colour: 0xffffff, at: (corner) => inCell(LINING, 0.5, corner.y / size.height) };
    const within = Math.abs(at.x) < inX - EDGE && at.z > backZ + EDGE;
    const railX = Math.abs(Math.abs(at.x) - (inX - RAIL_IN)) < 0.05 && at.y > RAIL_Y - 0.05 && at.y < HAT_SHELF_TOP - 0.05 - EDGE;
    const peg = at.z > backZ + 0.045 && (Math.abs(at.y - RAIL_Y) < 0.045 || Math.abs(at.y - LOW_PEG_Y) < 0.045) && Math.abs(at.x) < inX - RAIL_IN;
    const bagPeg = Math.abs(at.y - BAG_PEG_Y) < 0.045 && at.x > inX - 0.25;
    return { colour: within && (railX || peg || bagPeg) ? PALETTE.liftFrame : PALETTE.blossomWhite };
  }));

  // The shirts, each printed from its own button's picture.
  const shirt = named('shirt');
  const scale = HUNG_SHIRT_WIDE / FRONT.wide;
  const hang = (i: number, x: number, z: number, turn: number): void => {
    const cell = shirtCell(i);
    put(`shirt ${SHIRTS[i]!.kind}`, painted(shirt, stand(x, RAIL_Y, z, turn), () => ({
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
  const clips = named('skirt_hanger');
  const skirt = skirtGeometry();
  PEG_XS.forEach((x, i) => {
    const z = backZ + PEG_OUT * 0.72;
    put('skirt', joined([
      painted(clips, stand(x, LOW_PEG_Y, z), () => ({ colour: PALETTE.liftFrame })),
      painted(skirt, new Matrix4().makeTranslation(x, LOW_PEG_Y - 0.225, z).scale(new Vector3(0.68, 1.05, 0.24)), () => ({ colour: SKIRTS[i]! })),
    ]));
  });

  // The hats.
  const hat = (kind: HatKind, x: number, z: number, turn: number): void => {
    const shape = modelShape(createHat(kind).root, hatDisplayScale(kind));
    const box = shape.boundingBox!;
    const wide = Math.max(box.max.x - box.min.x, box.max.z - box.min.z);
    const k = Math.min(hatDisplayScale(kind), HAT_ROOM.wide / wide, HAT_ROOM.high / (box.max.y - box.min.y));
    put(`hat ${kind}`, shape.applyMatrix4(stand(x, HAT_SHELF_TOP - box.min.y * k, z, turn, k)));
  };
  BACK_HATS.forEach((kind, i) => hat(kind, (i - 2) * HAT_STEP, backZ + 0.36, (2 - i) * 0.1));
  const sideX = inX - HAT_SHELF_SIDE / 2 - 0.04;
  RIGHT_HATS.forEach((kind, i) => hat(kind, -sideX, backZ + 1.12 + i * HAT_STEP, 0.6));
  LEFT_HATS.forEach((kind, i) => hat(kind, sideX, backZ + 1.12 + i * HAT_STEP, -0.6));

  // The shoes, in pairs along the low shelf.
  SHOES.forEach(([kind, colour], i) => {
    const shoe = modelShape(createShoe(kind, colour).root, SHOE_SCALE);
    const x = (i - (SHOES.length - 1) / 2) * 0.6;
    for (const side of [-1, 1]) put(`shoe ${kind}`, shoe.clone().applyMatrix4(stand(x + side * 0.125, SHOE_SHELF_TOP, backZ + SHOE_SHELF_DEEP / 2 + 0.02, side * 0.1, SHOE_SCALE)));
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
    const at = stand(inX - 0.012 - box.max.z * k, BAG_PEG_Y + 0.03 - box.max.y * k, -BAG_PEG_IN[i]!, Math.PI / 2, k);
    put(`bag ${kind}`, shape.applyMatrix4(at));
  });

  const root = new Group();
  root.name = 'hotel.wardrobe';
  const paint = toonMaterial(0xffffff, { vertexColors: true, map: pictureSheet().texture });
  const inside = solid(new Mesh(joined(pieces.map(({ geometry }) => geometry)), paint));
  inside.name = 'hotel.wardrobe.inside';
  root.add(inside);

  const leaf = named('door');
  const box = leaf.boundingBox ?? (leaf.computeBoundingBox(), leaf.boundingBox!);
  const hung = (side: -1 | 1): Mesh => {
    const shape = side > 0 ? leaf.clone() : mirrored(leaf);
    const door = solid(new Mesh(painted(shape, new Matrix4(), (at, facing) => doorPaint(side, at, facing, box.min.x)), paint));
    door.name = `hotel.wardrobe.door-${side > 0 ? 'left' : 'right'}`;
    // On its hinge, a hair in front of the case it shuts against.
    door.position.set(side * inX, 0, HINGE_OUT);
    root.add(door);
    return door;
  };
  return { root, inside, pieces, doors: [hung(-1), hung(1)] };
}

/** How far in front of the case a shut door stands: over `check:coplanar`'s centimetre. */
const HINGE_OUT = 0.012;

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
