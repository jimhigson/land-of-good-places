import { solidInFrame } from '../../world/terrain';
import { FERRIS_KIOSK_STAND, FERRIS_PIER_X, ferrisKioskSide, ferrisKioskSpot, ferrisWheelYaw, wheelToWorld, FERRIS_GATE_TURN } from './wheelPlan';

/**
 * **The paving runs right up to the ride.** Jim, 17 Dec 2026: *"the path needs
 * to go right up to it, not stop a few meters before"*. The wheel's plot
 * doormat stands outside its 11 m footprint, and every plot's spur stops there.
 *
 * So the wheel's paving carries on past the doormat to the pier the gate
 * stands on (`wheelPlan.ts`), in two parts:
 *
 * - **the approach** (`procgen/world/paths.ts`): a path-graph edge of its own,
 *   from the wheel's doormat to abreast of the booth's serving spot — the two
 *   nodes it joins, so it ends where a path may end (`noPathEndsNowhere`). She
 *   buys her ticket and gets off (`exit.ts`) on this one ribbon;
 * - **the apron** (`world/pathGraph.ts`): the last stretch, drawn on straight
 *   to the pier and in under its foot, the way a door's apron runs in under its
 *   door (`doorAprons`), and no lawn shows between.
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

/** How far in under the pier's end the paving runs, so that no lawn shows between. */
const UNDER_THE_PIER = 0.5;
/** Where the paving meets the pier, across it: clear of the booth's plinth, by its kerb and all. */
const PIER_Z = 0.75;

export function ferrisApproach(centre: readonly [number, number], entrance: readonly [number, number]): FerrisApproach {
  const side = ferrisKioskSide(centre, entrance);
  const at = (x: number, z: number): readonly [number, number] => ferrisGroundPoint(centre, entrance, x, -side * z);
  // Abreast of where she is served.
  const stopX = ferrisKioskSpot(side)[0] - FERRIS_KIOSK_STAND * Math.cos(FERRIS_GATE_TURN);
  const stop = at(stopX, 0);
  // On from there, at the slant that meets the pier at `PIER_Z`.
  const slant = PIER_Z / (FERRIS_PIER_X - stopX);
  const end = FERRIS_PIER_X + UNDER_THE_PIER;
  return { route: [stop], apron: [stop, at(end, (end - stopX) * slant)], front: at(FERRIS_PIER_X - UNDER_THE_PIER, PIER_Z - UNDER_THE_PIER * slant) };
}
