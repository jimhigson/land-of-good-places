import { BoxGeometry, BufferAttribute, BufferGeometry, Group, Matrix4, Mesh, Quaternion, Vector3, type MeshToonMaterial } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { modelBytes } from '../../core/modelFile';
import { provideChips, type Food, type Picks } from '../../entities/food';
import { CHIP_HEAP_TOP, CHIP_SIGN } from '../../world/chipStall/dimensions';
import chipStallUrl from '../assets/chipStall.glb?url';
import { PALETTE } from '../style/bridge';
import type { AssetHandle } from '../style/asset';
import { readGlbParts } from '../style/glb';
import { isShared, markShared, solid, toonMaterial } from '../style/materials';
import { joinedParts, type JoinedPiece } from '../style/joinedParts';
import { CHIP_STALL_COLOURS, LAMP, type ChipStallPart } from './chipStallStyles';
import { CARTON, CARTON_IN_HAND, CHIP, CHIP_HALF, CHIPS, type ChipPlace } from './chipsPlan';
import { TOPPINGS, type Squeezes, type Topping } from './saucePlan';
import { ON_THE_CARTON } from './saucePile';
import { SauceShape } from './sauceShape';
import { FACE_PROUD, nameBoardFace, nameBoardTexture } from './nameBoard';

/**
 * **The chips stall, which is a giant carton of chips, and the carton she is
 * given there** (Jim, 27 December 2026: *"a new stall for fries/chips"*).
 *
 * `art/sculta/chip_stall.sculta` owns the shapes, `chipStallStyles.ts` the
 * colours, `world/chipStall/dimensions.ts` and `chipsPlan.ts` the numbers.
 */

const parts = readGlbParts(modelBytes(chipStallUrl));
{
  const names = Object.keys(CHIP_STALL_COLOURS).sort().join();
  if ([...parts.keys()].sort().join() !== names) throw new Error('chipStall: chipStall.glb and CHIP_STALL_COLOURS name different parts: run pnpm run sculpt:chip-stall');
}

const paint = markShared(toonMaterial(0xffffff, { vertexColors: true }));

const joined = (pieces: readonly JoinedPiece<ChipStallPart>[], also: readonly BufferGeometry[] = []): BufferGeometry => joinedParts(parts, CHIP_STALL_COLOURS, pieces, also);

// ---------------------------------------------------------------- the stall

export interface ChipStallSolid {
  readonly mesh: Mesh;
  readonly shape: 'hull' | 'mesh';
  readonly what: string;
}
export interface ChipStallBuilding {
  readonly root: Group;
  readonly solids: readonly ChipStallSolid[];
  readonly height: number;
}

/** Origin on the ground at the middle of the box, its window to +Z. */
export function createChipStall(): ChipStallBuilding {
  const root = new Group();
  root.name = 'prop.chipStall';
  const piece = (what: string, shape: ChipStallSolid['shape'], names: readonly ChipStallPart[]): ChipStallSolid => {
    const mesh = solid(new Mesh(joined(names.map((name) => [name] as const)), paint));
    mesh.name = `chip-stall:${what}`;
    root.add(mesh);
    return { mesh, shape, what: `the chips stall's ${what}` };
  };
  const solids = [
    piece('box', 'mesh', ['box', 'inside', 'stripe_blue', 'stripe_white', 'counter']),
    piece('awning', 'hull', ['awning_red', 'awning_white', 'awning_blue']),
    piece('chips', 'mesh', ['chips_gold', 'chips_pale', 'chips_brown', 'chips_bed']),
    piece('table', 'mesh', ['table_top', 'table_post']),
    piece('parasol', 'hull', ['parasol_red', 'parasol_white']),
  ];

  const { width, height, thick, foot, z } = CHIP_SIGN;
  const board = solid(new Mesh(new BoxGeometry(width, height, thick), toonMaterial(PALETTE.flowerYellow)));
  board.name = 'chip-stall:sign';
  board.position.set(0, foot + height / 2, z);
  const face = nameBoardFace(nameBoardTexture({ name: 'Chips', colour: PALETTE.flowerYellow, width, height, pictureHigh: 0 }), width, height);
  face.position.copy(board.position);
  face.position.z += thick / 2 + FACE_PROUD;
  root.add(board, face);
  solids.push({ mesh: board, shape: 'hull', what: "the chips stall's sign" });
  return { root, solids, height: CHIP_HEAP_TOP };
}

// --------------------------------------------------------------- the carton

const UPWARD = new Vector3(0, 1, 0); // flat-ok: the carton's own frame
const stand = ({ at, to }: ChipPlace): Matrix4 => {
  const down = new Vector3(...to).sub(new Vector3(...at)).normalize();
  return new Matrix4().compose(new Vector3(...at), new Quaternion().setFromUnitVectors(UPWARD, down), new Vector3(1, 1, 1));
};

/** The carton, and its chips in the order she takes them: 12 triangles each. */
const boxOnly = joined([['carton_box'], ['carton_white']]);
const full = markShared(joined([['carton_box'], ['carton_white'], ...CHIPS.map((place) => ['chip', stand(place)] as const)]));
const trianglesOf = (shape: BufferGeometry): number => shape.getAttribute('position').count / 3;
const PER_CHIP = (trianglesOf(full) - trianglesOf(boxOnly)) / CHIPS.length;
const ownersOfFull = Uint8Array.from({ length: trianglesOf(full) }, (_, i) => (i < trianglesOf(boxOnly) ? ON_THE_CARTON : Math.floor((i - trianglesOf(boxOnly)) / PER_CHIP)));

/** Out of the carton's frame into that of a chip she holds: its lower end the origin, the end that stood out up +Y. */
const inHand = CHIPS.map(({ at, to }) => new Matrix4().compose(new Vector3(...to), new Quaternion().setFromUnitVectors(UPWARD, new Vector3(...at).sub(new Vector3(...to)).normalize()), new Vector3(1, 1, 1)).invert());
const FLIPPED = new Matrix4().makeRotationX(Math.PI).setPosition(0, CHIP.long, 0);
/** What a bite leaves of each, plain. */
const halves = CHIPS.map((place, i) => joined([['chip_half', stand(place).multiply(FLIPPED).premultiply(inHand[i]!)]]));

/** Those of its triangles that `keep` says, and nothing else about it changed. */
function only(shape: BufferGeometry, keep: (triangle: number) => boolean): BufferGeometry {
  const kept = Array.from({ length: trianglesOf(shape) }, (_, i) => i).filter(keep);
  const part = new BufferGeometry();
  for (const [name, { array }] of Object.entries(shape.attributes)) {
    const to = new Float32Array(kept.length * 9);
    kept.forEach((triangle, i) => to.set((array as Float32Array).subarray(triangle * 9, triangle * 9 + 9), i * 9));
    part.setAttribute(name, new BufferAttribute(to, 3));
  }
  part.computeBoundingSphere();
  return part;
}

/**
 * **The carton she made, taken to pieces** (Jim, 28 December 2026: *"why is the
 * model of chips with sauce on them that she eats not the same one as was on
 * the counter?"*). It is that one: the chips and `sauceShape.ts`'s sauce as
 * they lie there, and each chip goes with what landed on it.
 */
function takenApart(squeezes: Squeezes): Pick<Food, 'stages'> & Pick<Picks, 'whole' | 'bitten'> {
  const sauce = new SauceShape();
  sauce.lay(squeezes);
  const all = squeezes.length === 0 ? full : mergeGeometries([full, sauce.loose()])!;
  const whose = [...ownersOfFull, ...sauce.owners()];
  const taken = CHIPS.map((_, chip) => only(all, (i) => whose[i] === chip).applyMatrix4(inHand[chip]!));
  return {
    stages: [all, ...CHIPS.map((_, chip) => only(all, (i) => whose[i]! > chip))],
    whole: taken,
    bitten: taken.map((one, chip) => {
      // Its first 12 are the chip.
      const y = one.getAttribute('position');
      const left = only(one, (i) => i >= PER_CHIP && y.getY(i * 3) + y.getY(i * 3 + 1) + y.getY(i * 3 + 2) < CHIP_HALF * 3);
      return trianglesOf(left) === 0 ? halves[chip]!.clone() : mergeGeometries([halves[chip]!, left])!;
    }),
  };
}

const shapesOf = ({ stages, whole, bitten }: ReturnType<typeof takenApart>): BufferGeometry[] => [...stages, ...whole, ...bitten].filter((shape) => shape !== null);
const plain = takenApart([]);
shapesOf(plain).forEach(markShared);

/** The one she eats: made once, as she is given it. */
let made: { readonly key: string; readonly food: Food } | null = null;
function chips(squeezes: Squeezes): Food {
  const key = squeezes.join();
  if (made?.key === key) return made.food;
  // A plain one's shapes are everybody's.
  if (made) for (const shape of shapesOf({ stages: made.food.stages, ...made.food.picks! })) if (!isShared(shape)) shape.dispose();
  const { stages, whole, bitten } = squeezes.length === 0 ? plain : takenApart(squeezes);
  const food: Food = {
    stages,
    bites: CHIPS.flatMap(() => [CHIP.long, CHIP_HALF].map((long) => ({ at: [0, long, 0], from: [0, 0, 1] }) as const)),
    size: CARTON_IN_HAND,
    lift: 0,
    left: true,
    picks: { whole, bitten, places: CHIPS, hot: squeezes.includes('spicy') },
  };
  made = { key, food };
  return food;
}

provideChips({ food: (_, squeezes) => chips(squeezes ?? []), paint: paint as MeshToonMaterial });

/** As it is sold: a full one. Origin at its foot. */
export function createChips(): AssetHandle {
  const root = new Group();
  root.name = 'chips.plain';
  root.add(solid(new Mesh(full, paint)));
  return { root, height: Math.max(...CHIPS.map(({ at }) => at[1])) + CARTON.high * 0.02 };
}

/** A bottle as it is seen from the path: its shape and its colours, and no label. */
const simple = Object.fromEntries(TOPPINGS.map((which) => [which, markShared(joined([[`far_${which}`], [`far_${which}_cap`]]))])) as Readonly<Record<Topping, BufferGeometry>>;
export const simpleBottle = (which: Topping): BufferGeometry => simple[which];

/** A full carton and the bottles by it, each where it stands, as one shape. */
export function counterSet(carton: Matrix4, bottles: readonly (readonly [BufferGeometry, Matrix4])[]): BufferGeometry {
  const set = mergeGeometries([full.clone().applyMatrix4(carton), ...bottles.map(([shape, at]) => shape.clone().applyMatrix4(at))]);
  if (!set) throw new Error('chipStall: what stands on the counter would not join');
  set.computeBoundingSphere();
  return set;
}

/** On the counter, in the stall's own shade: by the light of the lamp in it. */
export const COUNTER_PAINT = markShared(toonMaterial(0xffffff, { vertexColors: true, glow: LAMP }));
