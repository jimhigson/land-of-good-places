import { PATH_KERB_OVERHANG } from '../../core/constants';
import { solidInFrame } from '../../world/terrain';
import { ferrisPierOutline, FERRIS_KIOSK_PLINTH_PROUD, FERRIS_KIOSK_STAND, FERRIS_KIOSK_WIDTH, FERRIS_PIER_X, ferrisKioskSide, ferrisKioskSpot, ferrisWheelYaw, wheelToWorld, FERRIS_GATE_TURN } from './wheelPlan';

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
  readonly apron: readonly (readonly [number, number])[];
  /** Where the apron first meets what it goes in under. */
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
const UNDER_THE_PIER = 0.35;
/** Where the paving meets the pier, across it: to the side the booth is not. */
const PIER_Z = 0.8;
/** How far short of abreast of where she is served the approach stops: the apron paves the rest. */
const SHORT_OF = 0.3;
/** How far out from there the apron begins, laid over the end of the approach. */
const OUT_OF = 1.2;

export function ferrisApproach(centre: readonly [number, number], entrance: readonly [number, number]): FerrisApproach {
  const side = ferrisKioskSide(centre, entrance);
  const at = (x: number, z: number): readonly [number, number] => ferrisGroundPoint(centre, entrance, x, -side * z);
  // Abreast of where she is served.
  const stopX = ferrisKioskSpot(side)[0] - FERRIS_KIOSK_STAND * Math.cos(FERRIS_GATE_TURN);
  // **The plan refuses paving within `BUILT_SOLID_MARGIN` of a booth, its own path's too.** Stopped
  // abreast, this one's square end cleared its own booth by 0.30 m on the level, and by less the
  // further out the wheel stands, where the ground leans: refused in a quarter of the directions a
  // wheel 40 m out can face and four in ten at 60 m, each a park thrown away (29 Dec 2026).
  // `SHORT_OF` keeps it clear out past 80 m.
  const stop = at(stopX - SHORT_OF, 0);
  // The apron is laid over the last of the approach, from well before the booth, in one straight line to `PIER_Z`.
  const fromX = stopX - OUT_OF;
  const on = (x: number): readonly [number, number] => at(x, (PIER_Z * (x - fromX)) / (FERRIS_PIER_X - fromX));
  // Its near side meets the booth's plinth first: from abreast of that, it lies in under the two of them. It runs
  // aslant, so its near side is abreast a little after its middle is.
  const aslant = ((FERRIS_APPROACH_WIDTH / 2 + PATH_KERB_OVERHANG) * PIER_Z) / (FERRIS_PIER_X - fromX);
  const front = on(ferrisKioskSpot(side)[0] - FERRIS_KIOSK_WIDTH / 2 - FERRIS_KIOSK_PLINTH_PROUD - aslant);
  return { route: [stop], apron: [on(fromX), on(FERRIS_PIER_X + UNDER_THE_PIER)], front };
}

let pierOf = '';
let pier: readonly (readonly [number, number])[] = [];

/** How far `(x, z)` is from the pier the gate stands on, in plan; under it, less than nothing. For the paths, which keep off it. */
export function distanceToFerrisPier(centre: readonly [number, number], entrance: readonly [number, number], x: number, z: number): number {
  const wheel = `${centre},${entrance}`;
  if (wheel !== pierOf) {
    pierOf = wheel;
    pier = ferrisPierOutline(ferrisKioskSide(centre, entrance)).map(([px, pz]) => ferrisGroundPoint(centre, entrance, px, pz));
  }
  let off = Infinity;
  let inside = false;
  pier.forEach(([ax, az], i) => {
    const [bx, bz] = pier[(i + 1) % pier.length]!;
    const t = Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (z - az) * (bz - az)) / ((bx - ax) ** 2 + (bz - az) ** 2)));
    off = Math.min(off, Math.hypot(ax + (bx - ax) * t - x, az + (bz - az) * t - z));
    if (az > z !== bz > z && x < ((bx - ax) * (z - az)) / (bz - az) + ax) inside = !inside;
  });
  return inside ? -off : off;
}
