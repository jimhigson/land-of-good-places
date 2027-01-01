import { FOG_FAR, FOG_NEAR } from '../core/constants';
import { OLD_MIST } from '../core/air';
import { groundInSightDistance, inSightDistance } from './farGround';
import { PLANET_RADIUS } from './geo';
import { GROUND_WAVE_MAX_DIP } from './terrain';
import { TREELINE_TREE_TOP } from './treeModel';

/**
 * **The haze follows the eye up.** How far the daytime fog must stand off for
 * a camera this far from the planet's centre, so that what it can see — the
 * park, and the countryside out to the horizon — stays clearly coloured and
 * the haze only softens the last stretch.
 *
 * The park's own fog (`FOG_NEAR`, `FOG_FAR`) is set for the follow camera,
 * and measured from it: it starts a little short of what that camera can see
 * and is thick by the treetops just over its horizon. A camera that climbs —
 * a `/view` high over the park, a ride's sweep — sees much further: from
 * 185 m up the horizon is 365 m away, and the fixed fog turns the whole park
 * to pale ghosts. So for such a camera both distances grow with its view:
 *
 * - the haze **begins** at {@link HAZE_BEGINS} of the way to the horizon, and
 * - is **full** at {@link HAZE_FULL} of the way to the furthest treetop that
 *   still shows over it,
 *
 * and never come nearer than the park's own. Below about 35 m — every ride
 * that keeps near the ground — that leaves the park's own fog exactly as it
 * was; above, the haze moves out with the view: the balloon's cruise
 * (`balloon/route.ts`'s `CRUISE_HEIGHT`) is just over that line.
 *
 * **The follow camera is not fitted** (`DayNight.fitFogTo`): it is the view
 * from the ground, and the park's own fog is set for it. It also stands
 * anywhere from 27 m to 88 m over the planet depending on where she is — it
 * is 90 m back from her at a fixed 38°, and at the park's edge that leans it
 * well off the planet's up — so its height would move the haze about under
 * her as she walked. Under her parachute it is, by her height (`game/render/viewNotes.ts`).
 *
 * Daytime only: night fog is close on purpose — the distance falls away into
 * the dark — and `DayNight` weights this by how much daylight there is.
 */
export const HAZE_BEGINS = OLD_MIST ? 0.85 : 0.25;
export const HAZE_FULL = OLD_MIST ? 1.25 : 1.1;
/** Nothing nearer than this has any haze on it, metres from a camera that is not the walk's. */
const CLEAR_TO = 40;

/** The tallest thing commonly standing over the horizon: a treeline tree on the highest grass. */
const TREETOP_RADIUS = PLANET_RADIUS + GROUND_WAVE_MAX_DIP + TREELINE_TREE_TOP;

export interface FogDistances {
  readonly near: number;
  readonly far: number;
}

/** The daytime fog for an eye `eyeRadius` from the planet's centre: never nearer than the park's own. */
export function hazeForEye(eyeRadius: number): FogDistances {
  return {
    near: Math.max(OLD_MIST ? FOG_NEAR : CLEAR_TO, HAZE_BEGINS * groundInSightDistance(eyeRadius)),
    far: Math.max(OLD_MIST ? FOG_FAR : 210, HAZE_FULL * inSightDistance(eyeRadius, TREETOP_RADIUS)),
  };
}
