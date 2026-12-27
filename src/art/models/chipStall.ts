import { BoxGeometry, BufferAttribute, Color, Group, Matrix4, Mesh, Quaternion, Vector3, type BufferGeometry, type MeshToonMaterial } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { modelBytes } from '../../core/modelFile';
import { provideChips, type Food, type FoodId } from '../../entities/food';
import { CHIP_HEAP_TOP, CHIP_SIGN } from '../../world/chipStall/dimensions';
import chipStallUrl from '../assets/chipStall.glb?url';
import { PALETTE } from '../style/bridge';
import type { AssetHandle } from '../style/asset';
import { readGlbParts } from '../style/glb';
import { markShared, solid, toonMaterial } from '../style/materials';
import { CHIP_STALL_COLOURS, type ChipStallPart } from './chipStallStyles';
import { CARTON, CHIP, CHIP_HALF, CHIPS, POT, type ChipPlace } from './chipsPlan';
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

/** Parts, each in its own colour and stood by its own matrix, as one shape. */
function joined(pieces: readonly (readonly [ChipStallPart, Matrix4?])[]): BufferGeometry {
  const all = pieces.map(([name, stood]) => {
    const part = parts.get(name)!;
    const shape = (part.geometry.index ? part.geometry.toNonIndexed() : part.geometry.clone()).applyMatrix4(new Matrix4().compose(part.position, part.quaternion, part.scale));
    for (const key of Object.keys(shape.attributes)) if (key !== 'position' && key !== 'normal') shape.deleteAttribute(key);
    if (stood) shape.applyMatrix4(stood);
    const colour = new Color(CHIP_STALL_COLOURS[name]);
    const colours = new Float32Array(shape.getAttribute('position').count * 3);
    for (let i = 0; i < colours.length; i += 3) colour.toArray(colours, i);
    return shape.setAttribute('color', new BufferAttribute(colours, 3));
  });
  const whole = mergeGeometries(all);
  if (!whole) throw new Error(`chipStall: ${pieces.map(([name]) => name).join(', ')} would not join`);
  whole.computeBoundingSphere();
  return whole;
}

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
    piece('chips', 'mesh', ['chips_gold', 'chips_pale', 'chips_brown', 'chips_bed', 'heap_ketchup']),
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
function carton(ketchup: boolean, taken: number): BufferGeometry {
  const pot = new Matrix4().makeTranslation(...POT.at);
  return markShared(
    joined([
      ['carton_box'],
      ['carton_white'],
      ...CHIPS.slice(taken).map((place) => ['chip', stand(place)] as const),
      ...(ketchup ? ([['pot', pot], ['pot_sauce', pot]] as const) : []),
    ]),
  );
}

const made = new Map<string, Food>();
function chips(ketchup: boolean): Food {
  const id = String(ketchup);
  let food = made.get(id);
  if (!food) {
    food = {
      stages: Array.from({ length: CHIPS.length + 1 }, (_, taken) => carton(ketchup, taken)),
      bites: CHIPS.flatMap(() => [CHIP.long, CHIP_HALF].map((long) => ({ at: [0, long, 0], from: [0, 0, 1] }) as const)),
      size: 1,
      lift: 0,
      left: true,
      picks: {
        whole: markShared(joined([['chip']])),
        bitten: markShared(joined([['chip_half']])),
        dipped: markShared(joined([['chip'], ['chip_sauce']])),
        places: CHIPS,
        pot: ketchup ? [POT.at[0], POT.at[1] + POT.high, POT.at[2]] : null,
      },
    };
    made.set(id, food);
  }
  return food;
}

provideChips({ food: (id: FoodId) => chips(id === 'chips.ketchup'), paint: paint as MeshToonMaterial });

/** As it is sold: a full one. Origin at its foot. */
export function createChips(ketchup: boolean): AssetHandle {
  const root = new Group();
  root.name = ketchup ? 'chips.ketchup' : 'chips.plain';
  root.add(solid(new Mesh(chips(ketchup).stages[0]!, paint)));
  return { root, height: Math.max(...CHIPS.map(({ at }) => at[1])) + CARTON.high * 0.02 };
}
