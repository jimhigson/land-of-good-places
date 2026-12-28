import { Group, Matrix4, Mesh } from 'three';
import { stallPaint, stallShape } from '../../../art/models/mallStalls';
import { FACE_PROUD, nameBoardFace, nameBoardTexture } from '../../../art/models/nameBoard';
import type { MallStallPart } from '../../../art/models/mallStallStyles';
import { SHOP_SCALE, type ShopUnitDefinition } from '../layout';
import { markSolid } from '../solidMarks';
import type { ShopId } from './catalogue';
import { boardPicture, warmBoardPictures } from './boardPictures';
import { BACK_PANEL_FACE_Z, BOARD_HEIGHT, BOARD_THICK, BOARD_WIDTH, CANOPY_TOP, COUNTER_FRONT_Z, COUNTER_TOP, PARASOL, signFoot } from './stallSizes';

/**
 * # A stall as it is modelled
 *
 * Jim, 28 December 2026: *"it is ok for them to share a common frame/base but
 * the details on top of that should be custom per stall"*. So `frame_*` of
 * `mallStalls.glb` is the counter, the shelf, the boards behind it and what
 * holds the sign, the same for every stall; and all that is on it is modelled
 * for that stall alone.
 *
 * Five draws a stall: what stands on the floor, the roof, the sign, and the
 * two painted faces of the sign.
 */
type Piece = MallStallPart | readonly [MallStallPart, Matrix4];
interface Plan {
  /** On the floor and on the counter: solid as drawn. */
  readonly standing: readonly Piece[];
  /** Over her head. */
  readonly roof: readonly Piece[];
  /** What the sign stands over: how high its roof is, and how far forward. */
  readonly sign: { readonly top: number; readonly z: number };
}

const at = (x: number, y: number, z: number): Matrix4 => new Matrix4().makeTranslation(x, y, z);
/** A counter's front, worn on the boards behind the stall too: that is the side some are seen from. */
const behind = new Matrix4().makeRotationY(Math.PI).setPosition(0, 0, BACK_PANEL_FACE_Z + COUNTER_FRONT_Z);

const FRAME = ['frame_carcass', 'frame_ends', 'frame_top', 'frame_back', 'frame_shelf', 'frame_upright'] as const;
/** The candy floss machine: between the shopkeeper and the candy floss, in front of neither. */
export const MACHINE = [0.5, COUNTER_TOP, 1.1] as const;

const POT = [1.02, COUNTER_TOP, 1.36] as const;

const PLANS: Partial<Record<ShopId, Plan>> = {
  candyFloss: {
    standing: [
      'floss_pole',
      'floss_twist',
      'floss_skirt',
      'floss_skirt_hem',
      ['floss_skirt', behind],
      ['floss_skirt_hem', behind],
      ['floss_bowl', at(...MACHINE)],
      ['floss_rim', at(...MACHINE)],
      ['floss_pot', at(...POT)],
      ['floss_sticks', at(...POT)],
    ],
    roof: ['floss_cloth', 'floss_tape', 'floss_hem', 'floss_tips', 'floss_posts', 'floss_puff_pink', 'floss_puff_blue'],
    sign: { top: CANOPY_TOP, z: PARASOL.z },
  },
};

/** The stall's name and two of its things, painted: on the front of its sign, and the same behind. */
function signFaces(unit: ShopUnitDefinition): Mesh[] {
  const [left, right] = unit.pictures;
  const width = BOARD_WIDTH * SHOP_SCALE;
  const height = BOARD_HEIGHT * SHOP_SCALE;
  const texture = nameBoardTexture({
    name: unit.sells,
    colour: unit.accent,
    width,
    height,
    pictureHigh: 0.86,
    left: () => boardPicture(left),
    right: () => boardPicture(right),
  });
  warmBoardPictures([...new Set(unit.pictures)], texture);
  const front = nameBoardFace(texture, width, height);
  front.scale.setScalar(1 / SHOP_SCALE);
  front.position.set(0, BOARD_HEIGHT / 2, BOARD_THICK / 2 + FACE_PROUD / SHOP_SCALE);
  const back = front.clone();
  back.position.z *= -1;
  back.rotation.y = Math.PI;
  return [front, back];
}

export function buildModelledStall(unit: ShopUnitDefinition): Group | null {
  const plan = PLANS[unit.id as ShopId];
  if (!plan) return null;
  const group = new Group();
  group.name = `kiosk:${unit.id}`;
  const add = (what: string, pieces: readonly Piece[], into = group): Mesh => {
    const mesh = new Mesh(stallShape(unit.accent, pieces), stallPaint);
    mesh.name = `stall-${what}:${unit.id}`;
    into.add(mesh);
    return mesh;
  };
  markSolid(add('standing', [...FRAME, ...plan.standing]), 'mesh', 'shop counter');
  const dress = new Group();
  dress.name = `stall-dress:${unit.id}`;
  group.add(dress);
  add('roof', plan.roof, dress);
  const sign = new Group();
  sign.name = `stall-board:${unit.id}`;
  sign.position.set(0, signFoot(plan.sign.top), plan.sign.z);
  markSolid(add('sign', ['frame_sign_panel', 'frame_sign_rails', 'frame_sign_stiles'], sign), 'box', 'stall name board');
  sign.add(...signFaces(unit));
  dress.add(sign);
  return group;
}
