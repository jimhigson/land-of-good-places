import { solidInFrame } from '../../world/terrain';
import { FERRIS_KIOSK_STAND, FERRIS_GATE_X, ferrisKioskSide, ferrisKioskSpot, ferrisWheelYaw, wheelToWorld, FERRIS_GATE_TURN } from './wheelPlan';

/**
 * **The paving runs right up to the ride.** Jim, 17 Dec 2026: *"the path needs
 * to go right up to it, not stop a few meters before"*. The wheel's plot
 * doormat stands outside its 11 m footprint, and every plot's spur stops there.
 *
 * So the wheel's paving carries on past the doormat, straight along its axis to
 * the gate (`wheelPlan.ts`), in two parts:
 *
 * - **the approach** (`procgen/world/paths.ts`): a path-graph edge of its own,
 *   from the wheel's doormat to abreast of the booth's serving spot — the two
 *   nodes it joins, so it ends where a path may end (`noPathEndsNowhere`). She
 *   buys her ticket and gets off (`exit.ts`) on this one ribbon;
 * - **the apron** (`world/pathGraph.ts`): the last stretch, drawn on straight
 *   to the pier and in under its foot, the way a door's apron runs in under its
 *   door (`doorAprons`): the pier's end is cut on the slant and the ribbon's is
 *   square, and there is no lawn between.
 *
 * In world (x, z). The one owner of where the wheel's paving goes.
 */
export interface FerrisApproach {
  /** Past the doormat: where the edge stops. */
  readonly route: readonly (readonly [number, number])[];
  /** From where the edge stops on to under the pier. */
  readonly apron: readonly [readonly [number, number], readonly [number, number]];
  /** Where the apron first meets the pier. */
  readonly front: readonly [number, number];
}

/** The approach's width: as the wheel's own spur is laid, so the two are one ribbon. */
export const FERRIS_APPROACH_WIDTH = 2.6;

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
  const at = (x: number): readonly [number, number] => ferrisGroundPoint(centre, entrance, x, 0);
  // Abreast of where she is served.
  const stop = at(ferrisKioskSpot(ferrisKioskSide(centre, entrance))[0] - FERRIS_KIOSK_STAND * Math.cos(FERRIS_GATE_TURN));
  // The slant of the pier's end takes the ribbon's nearer corner this much further in than its middle.
  const slant = (FERRIS_APPROACH_WIDTH / 2) * Math.tan(FERRIS_GATE_TURN);
  return { route: [stop], apron: [stop, at(FERRIS_GATE_X + slant)], front: at(FERRIS_GATE_X - slant - 0.5) };
}
