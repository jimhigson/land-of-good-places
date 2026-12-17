import { solidInFrame } from '../../world/terrain';
import {
  FERRIS_DECK_MOUTH_X,
  FERRIS_KIOSK_LOCAL_X,
  FERRIS_KIOSK_STAND,
  ferrisKioskSide,
  ferrisWheelYaw,
  wheelToWorld,
} from './wheelPlan';

/**
 * **The paving runs right up to the ride.** Jim, 17 Dec 2026: *"the path needs
 * to go right up to it, not stop a few meters before"*. The wheel's plot
 * doormat stands outside its 11 m footprint, eight metres short of the deck,
 * and every plot's spur stops there.
 *
 * So the wheel's paving carries on past the doormat to the line the deck's
 * mouth and the kiosk's ticket ledge share (`wheelPlan.ts`), in two parts:
 *
 * - **the approach** (`procgen/world/paths.ts`): a path-graph edge of its own,
 *   from the wheel's doormat to the kiosk's serving spot — the two nodes it
 *   joins, so it ends where a path may end (`noPathEndsNowhere`). It bends off
 *   the doormat to run {@link FERRIS_APPROACH_Z} towards the kiosk's side of
 *   the wheel's axis, then straight, and stops abreast of the serving spot.
 *   One ribbon at that offset covers the serving spot, the kiosk's window and
 *   the near half of the deck's mouth together, so the kiosk's own spur finds
 *   its counter already on the paving and lays nothing beside it;
 * - **the apron** (`world/pathGraph.ts`): the last stretch, drawn on straight
 *   to {@link FERRIS_APPROACH_END_GAP} short of the mouth, so the paving meets
 *   the deck and the ledge with no lawn between — the way a door's apron runs
 *   on to its door (`doorAprons`), and drawn the same way. It runs up to the
 *   kiosk, never under it.
 *
 * In world (x, z). The one owner of where the wheel's paving goes.
 */
export interface FerrisApproach {
  /** Past the doormat: where the bend ends, then the serving spot's abreast point where the edge stops. */
  readonly route: readonly (readonly [number, number])[];
  /** From where the edge stops on to the mouth. */
  readonly apron: readonly [readonly [number, number], readonly [number, number]];
}

/** The approach's width, as the wheel's own spur is laid. */
export const FERRIS_APPROACH_WIDTH = 2.6;
/**
 * How far towards the kiosk's side of the wheel's axis the approach runs. Set
 * by three things at once: the ribbon's far kerb has to reach past the
 * window (`FERRIS_KIOSK_LOCAL_Z` plus half the window), its near kerb most
 * of the way across the mouth, and its end has to stop within a child's
 * width of the serving spot, which is where a path to the kiosk may end —
 * 2.68 - 1.55 = 1.13 m, against `noPathEndsNowhere`'s 1.24.
 */
export const FERRIS_APPROACH_Z = 1.55;
/** The straight run up to the mouth, edge and apron together. */
export const FERRIS_APPROACH_STRAIGHT = 2.5;
/** How far short of the mouth the apron stops: the paving meets the deck and the ledge, and does not run under them. */
export const FERRIS_APPROACH_END_GAP = 0.03;
/**
 * Where the edge stops, wheel-local x: abreast of the kiosk's serving spot.
 * 0.98 m short of the ticket ledge, so its ribbon keeps far more than the
 * router's margin off the kiosk (`world/paths.ts`'s `distanceToBuiltSolids`).
 */
export const FERRIS_APPROACH_STOP_X = FERRIS_KIOSK_LOCAL_X - FERRIS_KIOSK_STAND;

/**
 * **Where a point on the wheel's own ground is drawn**, wheel-local `(x, z)` to
 * world. The wheel stands in its plot's frame, and that frame leans with the
 * sphere (`AnchorPlots`'s `standOnSphere`), so the deck's mouth is not at
 * {@link wheelToWorld}'s `centre + local` but a little nearer the plot centre
 * in plan — 0.12 m on seed 14, 53 m out — and paving laid to `centre + local`
 * stopped that much short of it. `solidInFrame` is the one owner of the lean;
 * this asks it at the frame's own ground.
 */
export function ferrisGroundPoint(
  centre: readonly [number, number],
  entrance: readonly [number, number],
  x: number,
  z: number,
): readonly [number, number] {
  const [flatX, flatZ] = wheelToWorld(centre, ferrisWheelYaw(centre, entrance), x, z);
  const drawn = solidInFrame(centre[0], centre[1], flatX, flatZ, 0, 0);
  return [drawn.x, drawn.z];
}

export function ferrisApproach(centre: readonly [number, number], entrance: readonly [number, number]): FerrisApproach {
  const z = ferrisKioskSide(centre, entrance) * FERRIS_APPROACH_Z;
  const at = (x: number): readonly [number, number] => ferrisGroundPoint(centre, entrance, x, z);
  const end = FERRIS_DECK_MOUTH_X - FERRIS_APPROACH_END_GAP;
  const stop = at(FERRIS_APPROACH_STOP_X);
  return { route: [at(end - FERRIS_APPROACH_STRAIGHT), stop], apron: [stop, at(end)] };
}
