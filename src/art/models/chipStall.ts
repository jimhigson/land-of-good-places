import { BoxGeometry, Group, Matrix4, Mesh, Quaternion, Vector3, type BufferGeometry, type MeshToonMaterial } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { modelBytes } from '../../core/modelFile';
import { provideChips, type Food } from '../../entities/food';
import { CHIP_HEAP_TOP, CHIP_SIGN } from '../../world/chipStall/dimensions';
import chipStallUrl from '../assets/chipStall.glb?url';
import { PALETTE } from '../style/bridge';
import type { AssetHandle } from '../style/asset';
import { readGlbParts } from '../style/glb';
import { isShared, markShared, solid, toonMaterial } from '../style/materials';
import { joinedParts, type JoinedPiece } from '../style/joinedParts';
import { CHIP_STALL_COLOURS, LAMP, SAUCE_COLOURS, type ChipStallPart } from './chipStallStyles';
import { CARTON, CHIP, CHIP_HALF, CHIP_SAUCE, CHIPS, type ChipPlace } from './chipsPlan';
import type { Sauce, Squeezes } from './saucePlan';
import { saltedChip, SauceShape } from './sauceShape';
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

/** A carton after so many have been taken out of it. */
const cartons = CHIPS.concat(CHIPS[0]!).map((_, taken) => joined([['carton_box'], ['carton_white'], ...CHIPS.slice(taken).map((place) => ['chip', stand(place)] as const)]));
cartons.forEach(markShared);
const whole = markShared(joined([['chip']]));
const bitten = markShared(joined([['chip_half']]));

/** Sauce on the end of a chip: a band for each she put on, the last outermost. `at`: where that chip is. */
function dipped(on: readonly Sauce[], at?: Matrix4): JoinedPiece<ChipStallPart>[] {
  const { high, from } = CHIP_SAUCE;
  const share = 1 / on.length;
  return on.map((sauce, i) => {
    const band = new Matrix4().makeScale(1, share, 1).setPosition(0, from + high * share * i - from * share, 0);
    return ['chip_sauce', at ? band.premultiply(at) : band, SAUCE_COLOURS[sauce]];
  });
}
/** The one at her mouth. */
function picked(on: readonly Sauce[], shakes: number): BufferGeometry {
  if (on.length === 0 && shakes === 0) return whole;
  const chip = joined([['chip'], ...dipped(on)]);
  return shakes > 0 ? mergeGeometries([chip, saltedChip(shakes)])! : chip;
}
/** A chip lies in the carton the other way up from how she holds it: she bites the end that stands out. */
const ENDS = new Matrix4().makeRotationX(Math.PI).setPosition(0, CHIP.long, 0);

/** Each sauce once, the last she put on last. */
const saucesOn = (squeezes: Squeezes): Sauce[] => [...new Set([...squeezes].reverse())].reverse().filter((one): one is Sauce => one !== 'salt');

const shakesIn = (squeezes: Squeezes): number => squeezes.filter((one) => one === 'salt').length;

/** The one she eats: made once, as she is given it. */
let made: { readonly key: string; readonly food: Food } | null = null;
function chips(squeezes: Squeezes): Food {
  const key = squeezes.join();
  if (made?.key === key) return made.food;
  // A plain one's shapes are everybody's.
  if (made) for (const shape of [...made.food.stages, made.food.picks!.whole]) if (shape && !isShared(shape)) shape.dispose();
  const on = saucesOn(squeezes);
  const food: Food = {
    stages: squeezes.length === 0 ? cartons : cartons.map((carton, taken) => withSauce(carton, squeezes, taken)),
    bites: CHIPS.flatMap(() => [CHIP.long, CHIP_HALF].map((long) => ({ at: [0, long, 0], from: [0, 0, 1] }) as const)),
    size: 1,
    lift: 0,
    left: true,
    picks: { whole: picked(on, shakesIn(squeezes)), bitten, places: CHIPS, hot: on.includes('spicy') },
  };
  made = { key, food };
  return food;
}
function withSauce(carton: BufferGeometry, squeezes: Squeezes, taken: number): BufferGeometry {
  const sauce = new SauceShape();
  sauce.lay(squeezes, { taken, inHand: true });
  const on = saucesOn(squeezes);
  // From the front she shows the chips' ends, not the heap on top.
  const ends = on.length === 0 ? [] : CHIPS.slice(taken).flatMap((place) => dipped(on, stand(place).multiply(ENDS)));
  const shakes = shakesIn(squeezes);
  const salt = shakes === 0 ? [] : CHIPS.slice(taken).map((place) => saltedChip(shakes).applyMatrix4(stand(place).multiply(ENDS)));
  const shape = mergeGeometries([carton, sauce.loose(), ...(ends.length > 0 ? [joined(ends)] : []), ...salt]);
  if (!shape) throw new Error('chipStall: the sauce would not join its carton');
  shape.computeBoundingSphere();
  return shape;
}

provideChips({ food: (_, squeezes) => chips(squeezes ?? []), paint: paint as MeshToonMaterial });

/** As it is sold: a full one. Origin at its foot. */
export function createChips(): AssetHandle {
  const root = new Group();
  root.name = 'chips.plain';
  root.add(solid(new Mesh(cartons[0]!, paint)));
  return { root, height: Math.max(...CHIPS.map(({ at }) => at[1])) + CARTON.high * 0.02 };
}

/** On the counter, in the stall's own shade: by the light of the lamp in it. */
export const COUNTER_PAINT = markShared(toonMaterial(0xffffff, { vertexColors: true, glow: LAMP }));
