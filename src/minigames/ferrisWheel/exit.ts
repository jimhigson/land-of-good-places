import { ANCHORS_BY_ID } from '../../world/anchors';
import { lazyView } from '../../boot/lazyView';
import { registerPlanCache } from '../../boot/planCaches';
import { ferrisGroundPoint } from './approach';
import { ferrisExitSpot, ferrisGateFacing, ferrisKioskSide, ferrisTalkSpot, ferrisWayIn } from './wheelPlan';

/**
 * Where the Space Ferris Wheel sets a rider down, and the way she then faces:
 * in front of its gate, looking out along the path (`wheelPlan.ts`'s
 * `ferrisExitSpot` owns where). Computed from where the wheel stands, as its
 * booth is, so the two cannot drift apart.
 *
 * It was a spot searched for on open lawn, 15 m from the wheel, with a path
 * laid to it: a path that ended at nothing (Jim, 29 Dec 2026).
 */
export interface FerrisExit {
  readonly x: number;
  readonly z: number;
  readonly facing: number;
}

let ferrisExitMemo: FerrisExit | null = null;
function ferrisExit(): FerrisExit {
  const { position, entrance } = ANCHORS_BY_ID.ferrisWheel;
  const [x, z] = ferrisGroundPoint(position, entrance, ...ferrisExitSpot(ferrisKioskSide(position, entrance)));
  return { x, z, facing: ferrisGateFacing(position, entrance) };
}
export const FERRIS_WHEEL_EXIT: FerrisExit = lazyView(() => (ferrisExitMemo ??= ferrisExit()));

/** Where she stands to talk to its keeper, in the world ({@link ferrisTalkSpot}). */
export interface FerrisTalkSpot {
  readonly x: number;
  readonly z: number;
  /** From there to the target she gets in at ({@link ferrisWayIn}). */
  readonly wayIn: readonly { readonly x: number; readonly z: number }[];
}
let ferrisTalkMemo: FerrisTalkSpot | null = null;
function ferrisTalk(): FerrisTalkSpot {
  const { position, entrance } = ANCHORS_BY_ID.ferrisWheel;
  const side = ferrisKioskSide(position, entrance);
  const ground = (spot: readonly [number, number]): { x: number; z: number } => {
    const [x, z] = ferrisGroundPoint(position, entrance, ...spot);
    return { x, z };
  };
  return { ...ground(ferrisTalkSpot(side)), wayIn: ferrisWayIn(side).map(ground) };
}
export const FERRIS_TALK: FerrisTalkSpot = lazyView(() => (ferrisTalkMemo ??= ferrisTalk()));
registerPlanCache(() => {
  ferrisTalkMemo = null;
  ferrisExitMemo = null;
});
