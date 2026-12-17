import { BUILT_SOLID_MARGIN } from '../../core/constants';
import { FERRIS_KIOSK_BOOTH_BOX } from '../boothFootprint';
import { FERRIS_DECK_MOUTH_X, ferrisKioskSide, ferrisWheelYaw, wheelToWorld } from './wheelPlan';

/**
 * **The paving runs right up to the ride.** Jim, 17 Dec 2026: *"the path needs
 * to go right up to it, not stop a few meters before"*. The wheel's plot
 * doormat stands outside its 11 m footprint, eight metres short of the deck,
 * and every plot's spur stopped there.
 *
 * So the wheel's paving carries on past the doormat to the line the deck's
 * mouth and the kiosk's ticket ledge share (`wheelPlan.ts`), in two parts:
 *
 * - **the route's tail** (`procgen/world/paths.ts`'s spur to the wheel):
 *   bending off the doormat to run {@link FERRIS_APPROACH_Z} towards the
 *   kiosk's side of the wheel's axis, then straight along it, stopping where
 *   the router's own rule stops every route short of a booth — the kiosk's
 *   wall reach plus {@link BUILT_SOLID_MARGIN}. One ribbon (2.6 m, plus its
 *   kerbs) at that offset covers the kiosk's serving spot and the near half
 *   of the deck's mouth together, so the kiosk's own spur finds its counter
 *   already on the paving and lays nothing beside it;
 * - **the apron** (`world/pathGraph.ts`): the last stretch, drawn on straight
 *   to {@link FERRIS_APPROACH_END_GAP} short of the mouth, so the paving meets
 *   the deck and the ledge with no lawn between — the way a door's apron runs
 *   on to its door (`doorAprons`), and drawn the same way. It runs up to the
 *   kiosk, never under it.
 *
 * In world (x, z). The one owner of where the wheel's paving ends.
 */
export interface FerrisApproach {
  /** Past the doormat: where the bend ends, then where the route stops. */
  readonly route: readonly (readonly [number, number])[];
  /** From where the route stops on to the mouth. */
  readonly apron: readonly [readonly [number, number], readonly [number, number]];
}

/** How far towards the kiosk's side of the wheel's axis the approach runs. */
export const FERRIS_APPROACH_Z = 1.45;
/** The straight run up to the mouth, route and apron together. */
export const FERRIS_APPROACH_STRAIGHT = 2.5;
/** How far short of the mouth the apron stops: the paving meets the deck and the ledge, and does not run under them. */
export const FERRIS_APPROACH_END_GAP = 0.03;
/**
 * Where the route stops, short of the mouth: the kiosk's body is flush with
 * the mouth, and a route keeps a booth's wall reach plus the router's margin
 * off it (`world/paths.ts`'s `distanceToBuiltSolids`), with 10 cm to spare for
 * the stations the solver samples it at.
 */
export const FERRIS_APPROACH_ROUTE_STOP = FERRIS_KIOSK_BOOTH_BOX.wallHalfThickness + BUILT_SOLID_MARGIN + 0.1;

export function ferrisApproach(centre: readonly [number, number], entrance: readonly [number, number]): FerrisApproach {
  const yaw = ferrisWheelYaw(centre, entrance);
  const z = ferrisKioskSide(centre, entrance) * FERRIS_APPROACH_Z;
  const at = (x: number): readonly [number, number] => wheelToWorld(centre, yaw, x, z);
  const end = FERRIS_DECK_MOUTH_X - FERRIS_APPROACH_END_GAP;
  const stop = at(FERRIS_DECK_MOUTH_X - FERRIS_APPROACH_ROUTE_STOP);
  return { route: [at(end - FERRIS_APPROACH_STRAIGHT), stop], apron: [stop, at(end)] };
}
