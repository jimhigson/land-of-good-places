import { Group, Matrix4, Mesh } from 'three';
import { stallPaint, stallShape, type StallPiece } from '../../../art/models/mallStalls';
import { MALL_STALL_PAINT, type StallPaint } from '../../../art/models/mallStallStyles';
import { PALETTE } from '../../../core/palette';
import type { ShopUnitDefinition } from '../layout';
import { markSolid } from '../solidMarks';
import { onRail } from './shirtPlaces';
import type { ShopId } from './catalogue';
import { TAU } from '../../../core/mathUtils';
import { BACK_PANEL_FACE_Z, COUNTER_FRONT_Z, COUNTER_TOP, EASEL, GRASS, GRASS_AT, SIGN_Z, SIGN_FOOT, SHIRTS_ON_RAIL, WEIGHTS } from './stallSizes';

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
interface Plan {
  /** On the floor and on the counter: solid as drawn. */
  readonly standing: readonly StallPiece[];
  /** Over her head. */
  readonly roof: readonly StallPiece[];
}

const at = (x: number, y: number, z: number): Matrix4 => new Matrix4().makeTranslation(x, y, z);
/** Where what is on a counter's front goes on the boards behind the stall. */
const behind = new Matrix4().makeRotationY(Math.PI).setPosition(0, 0, BACK_PANEL_FACE_Z + COUNTER_FRONT_Z);

const FRAME = ['frame_carcass', 'frame_ends', 'frame_top', 'frame_back', 'frame_shelf', 'frame_upright'] as const;
/** The candy floss machine: between the shopkeeper and the candy floss, in front of neither. */
export const MACHINE = [0.5, COUNTER_TOP, 1.1] as const;

const POT = [1.02, COUNTER_TOP, 1.36] as const;

const SCOOPS = [PALETTE.markerPink, PALETTE.flowerYellow, PALETTE.markerMint, PALETTE.markerSky, PALETTE.markerLilac];
/** Along the counter: past the egg for sale, which is nearest the camera (`MallStall.ts`). */
const BASKET = [0.05, COUNTER_TOP, 0.98] as const;
const SHELLS = [PALETTE.stonePinkLight, PALETTE.markerLemon, PALETTE.markerMint, PALETTE.markerSky, PALETTE.markerLilac, PALETTE.blossomWhite];
/** An egg in the basket, the leaning ones leaning on their neighbours. */
function eggs(): StallPiece[] {
  return SHELLS.flatMap((colour, i): StallPiece[] => {
    const round = (i / SHELLS.length) * TAU;
    const out = i % 2 === 0 ? 0.3 : 0.16;
    const stood = new Matrix4().makeRotationZ((i % 3) * 0.16 - 0.16).setPosition(BASKET[0] + Math.cos(round) * out, BASKET[1] + 0.28, BASKET[2] + Math.sin(round) * out * 0.7);
    return [['egg_little', stood, colour], ['egg_spot', stood.clone().multiply(at(0.02, 0.05, 0.1))]];
  });
}

/** What the T-shirts on the rail are made of, left to right. */
const CLOTHS = [PALETTE.markerSky, PALETTE.flowerYellow, PALETTE.blossomWhite];
const PAINTS = [PALETTE.flowerRed, PALETTE.flowerYellow, PALETTE.leafMid, PALETTE.markerSky];
const PAINT_AT = PAINTS.map((_, i) => at(-0.02 + i * 0.24, COUNTER_TOP, i % 2 === 0 ? 1.34 : 1.18));
const JAR = at(-1.48, COUNTER_TOP, 1.2);

const PLANS: Readonly<Record<ShopId | 'shirt', Plan>> = {
  toy: {
    standing: ['toy_post', 'toy_brick_white', 'toy_brick_pink', 'toy_mark_pink', 'toy_mark_white', 'toy_plinth', 'toy_chest', 'toy_lid', 'toy_strap'],
    roof: ['toy_shingles', 'toy_trim', 'toy_sign_post'],
  },
  balloon: {
    standing: [
      'balloon_pole',
      'balloon_ribbon',
      'balloon_bow',
      'balloon_swag',
      'balloon_rosette',
      'balloon_button',
      'balloon_foot',
      ...WEIGHTS.map(({ x, top, z }) => ['balloon_weight', at(x, top, z)] as const),
    ],
    roof: [],
  },
  candyFloss: {
    standing: ['floss_pole', 'floss_twist', 'floss_skirt', 'floss_skirt_hem', ['floss_bowl', at(...MACHINE)], ['floss_rim', at(...MACHINE)], ['floss_pot', at(...POT)], ['floss_sticks', at(...POT)]],
    roof: ['floss_cloth', 'floss_tape', 'floss_hem', 'floss_tips', 'floss_posts', 'floss_caps'],
  },
  iceCream: {
    standing: ['ice_post', 'ice_wafer', 'ice_box', 'ice_lid', 'ice_tray', ...SCOOPS.map((colour, i) => ['ice_scoop', at(0.58 - i * 0.5, COUNTER_TOP + 0.13, 1.04), colour] as const)],
    roof: ['ice_cloth_mint', 'ice_cloth_white', 'ice_icing', 'ice_hoop', 'ice_sign_post'],
  },
  hat: {
    standing: ['hat_post', 'hat_panel', 'hat_band', 'hat_buckle', 'hat_dresser'],
    roof: ['hat_planks', 'hat_pelmet', 'hat_fret', 'hat_sign_post'],
  },
  stickerPet: {
    standing: ['pet_post', 'pet_picket', 'pet_crate', 'pet_batten', 'pet_paw', 'pet_foot', ...GRASS_AT.map(({ z, top }) => ['pet_grass', at(GRASS.x, top, z)] as const)],
    roof: ['pet_rope', 'pet_flag_lemon', 'pet_flag_sky'],
  },
  surpriseEgg: {
    standing: ['egg_post', 'egg_shell', ['egg_basket', at(...BASKET)], ['egg_weave', at(...BASKET)], ...eggs()],
    roof: ['egg_cloth', 'egg_beam', 'egg_pennants', 'egg_sign_post'],
  },
  shirt: {
    standing: [
      'shirt_pencil_post',
      'shirt_ferrule',
      'shirt_rubber',
      'shirt_run_pink',
      'shirt_run_lemon',
      'shirt_run_sky',
      ['shirt_easel', at(EASEL.x, COUNTER_TOP, EASEL.z)],
      ['shirt_jar', JAR],
      ['shirt_brush', JAR],
      ['shirt_bristle', JAR],
      ...PAINT_AT.flatMap((stood, i): StallPiece[] => [['shirt_pot', stood], ['shirt_paint', stood, PAINTS[i]!]]),
    ],
    roof: ['shirt_rail', ...SHIRTS_ON_RAIL.xs.flatMap((_, i): StallPiece[] => [['shirt_flat', onRail(i), CLOTHS[i]!], ['shirt_peg', onRail(i)]])],
  },
};

/** What is on a counter's front, on the front and behind. */
const bothSides = (pieces: readonly StallPiece[]): StallPiece[] =>
  pieces.flatMap((piece) => (typeof piece === 'string' && (MALL_STALL_PAINT[piece] as StallPaint).front ? [piece, [piece, behind] as const] : [piece]));

/** What of a stall stands under its goods by their own sizes: the hats' stands. */
export const buildUnder = (unit: ShopUnitDefinition, pieces: readonly StallPiece[]): Mesh => new Mesh(stallShape(unit.accent, pieces), stallPaint);

/** One stall, all but its shopkeeper and what it sells, with `faces` on its sign (`signFaces.ts`). */
export function buildKiosk(unit: ShopUnitDefinition, faces: readonly Mesh[]): Group {
  const id = unit.id as ShopId | 'shirt';
  const plan = PLANS[id];
  const group = new Group();
  group.name = `kiosk:${unit.id}`;
  const add = (what: string, pieces: readonly StallPiece[], into = group): Mesh => {
    const mesh = new Mesh(stallShape(unit.accent, pieces), stallPaint);
    mesh.name = `stall-${what}:${unit.id}`;
    into.add(mesh);
    return mesh;
  };
  markSolid(add('standing', [...FRAME, ...bothSides(plan.standing)]), 'mesh', 'shop counter');
  const dress = new Group();
  dress.name = `stall-dress:${unit.id}`;
  group.add(dress);
  if (plan.roof.length > 0) add('roof', plan.roof, dress);
  const sign = new Group();
  sign.name = `stall-board:${unit.id}`;
  sign.position.set(0, SIGN_FOOT, SIGN_Z[id]);
  markSolid(add('sign', ['frame_sign_panel', 'frame_sign_rails', 'frame_sign_stiles'], sign), 'box', 'stall name board');
  sign.add(...faces);
  dress.add(sign);
  return group;
}
