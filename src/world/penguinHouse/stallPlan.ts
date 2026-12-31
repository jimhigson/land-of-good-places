import { CAMERA_FACING_YAW } from '../../core/constants';
import { STALL, toRoom, type PenguinSpot, type Spot } from './layout';

/** What stands where at the stall (`art/sculta/penguin_stall.sculta`), in its own frame: +X along it to her right, +Z out over the counter, its middle on the origin. */
export const COUNTER_TOP = 0.98;
export const SUIT_STAND = { x: 1.02, z: 0.2, top: 0.18 } as const;
export const SHOW_HEAD = { x: -0.12, z: 0.5, radius: 0.27 } as const;
export const PAINT_POTS: readonly Spot[] = [{ x: -1.42, z: 0.66 }, { x: -1.2, z: 0.72 }, { x: -1.32, z: 0.45 }];
export const STALL_KEEPER = { x: -0.78, z: -0.22 } as const;
/** How far she stands before what she is choosing. */
const BEFORE = 1.75;

/** From the stall's frame to the picture's. */
export const stallToPicture = ({ x, z }: Spot): Spot => {
  const [c, s] = [Math.cos(STALL.turn), Math.sin(STALL.turn)];
  return { x: STALL.x + x * c + z * s, z: STALL.z - x * s + z * c };
};
/** Before the counter, `x` along it, looking at it. */
const before = (what: string, x: number): PenguinSpot => {
  const at = stallToPicture({ x, z: BEFORE });
  return { what, ...toRoom(at.x, at.z), facing: ((STALL.turn + CAMERA_FACING_YAW + Math.PI) * 180) / Math.PI };
};
export const PAINT_SPOT = before('the paints at the stall', -0.6);
export const SUIT_SPOT = before('the penguin suit at the stall', SUIT_STAND.x);
/** Between the two, for the link. */
export const STALL_SPOT = before('the stall', 0.3);
