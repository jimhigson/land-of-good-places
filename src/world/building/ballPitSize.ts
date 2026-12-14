/**
 * **How big the ball pit is**, and nothing else: no position, no seed, and
 * nothing imported but the game's constants (a leaf themselves).
 * `building/layout.ts` re-exports all of it, the pit is drawn and made solid
 * from it (`BallPit.ts`), and the park's manifest sizes the pit's plot from it
 * (`parkManifest.ts`) — which is why it lives in a leaf of its own: the
 * manifest cannot import `layout.ts`, which resolves the park's placement out
 * of the manifest at module load.
 */
import { BUILDING_STEP_UP } from '../../core/constants';


/**
 * **The ball pit's radius, metres**: the bowl's wall stands `0.45` further
 * out (its outside's foot, where the lawn stops), and its sloping inside meets
 * the flat floor `0.4` inside this ({@link BALL_PIT_WALL_INNER_FOOT_RADIUS}).
 *
 * 8 since 13 December 2026, from 6. Jim, on the slide landing her outside it:
 * *"we need a bigger ball pit and the slide to land in it properly - the point
 * of the ball pit is to slow the rider down"* (#906). Measured riding the
 * giant slide down on all sixteen parks at 60 and 120 frames a second
 * (`scripts/physics/slide-ride.mts`): in the 6 m pit she got further out than
 * `BALL_PIT_RADIUS - PLAYER_RADIUS` on six rides of thirty-two, up to 6.4 m
 * from the middle. The pit grows away from the castle (the manifest's `near`
 * is measured to its reach), so the chute's mouth stands where it did and
 * there is 4 m more pit ahead of her; and the mouth stands far enough back for
 * the longest landing measured (`SLIDE_LANDING_RUN`).
 */
export const BALL_PIT_RADIUS = 8;
/**
 * How far the pit floor sits below the surrounding grass (the grass at the
 * pit's middle, along the pit's own up): 0.5 m until 11 Dec 2026, when the rim
 * came down to a kerb she steps over ({@link BALL_PIT_RIM_TOP}); 0.32 until 14
 * December, when the rim went up to 0.8 m over the floor.
 *
 * **No shallower, because she steps in over the rim from the lawn**, and
 * the lawn round the pit dips under the middle's level — 0.29 m on the worst
 * of the sixteen parks (park 2), which is as far as the manifest's `level`
 * lets it. The rim's top must stand no higher over the lowest of that lawn
 * than her step ({@link BALL_PIT_STEP_IN}); the deeper the floor, the more of
 * the rim's 0.8 m stands under the grass. And no shallower for the floor's own
 * sake,
 * because the pit stands square to the planet and the lawn round it does not:
 * the lawn at the wall's foot and over the floor's reach under it
 * ({@link BALL_PIT_FLOOR_UNDER_LAWN}) rises and falls against the middle's
 * level with the ground's waves and the planet's curve, and the floor must
 * stay under the lawn on every bearing (`scripts/physics/ball-pit.mts`,
 * section 1). A wider pit reaches further down the curve, so the park puts it
 * where the lawn is level enough (the manifest's `level`).
 */
export const BALL_PIT_DEPTH = 0.55;
/**
 * The bowl's wall, drawn as a polygon of this many sides. Its outside stands
 * upright at its foot's radius, which is also where the drawn grass stops
 * (`Garden.ts`, `cutRoundHole`, corner for corner), so the lawn meets it along
 * its edge. Its inside is a slope, from the floor at
 * {@link BALL_PIT_WALL_INNER_FOOT_RADIUS} up and out to its top at
 * `BALL_PIT_WALL_TOP_RADIUS`, under the rim.
 */
export const BALL_PIT_WALL_FOOT_RADIUS = BALL_PIT_RADIUS + 0.45;
export const BALL_PIT_WALL_TOP_RADIUS = BALL_PIT_RADIUS + 0.35;
export const BALL_PIT_WALL_SIDES = 40;
/**
 * **Where the bowl's sloping inside meets the floor**, metres from the middle:
 * the flat floor's edge, where the slope up to the rim starts.
 *
 * A slope, not a wall, because the rim now stands twice as high as she steps
 * ({@link BALL_PIT_RIM_TOP}): from the floor she walks up it, 41° against the
 * 50° she climbs (`CharacterBody`'s `maxClimbDeg`), and over the rim's tube,
 * which is well under her step. Her route map plans no hops (`Player.ts`'s
 * `JUMP_APEX_HEIGHT`), so an upright wall this high would have shut a child
 * who taps her way about inside the pit. A ball that rolls onto it rolls back
 * into the pit.
 */
export const BALL_PIT_WALL_INNER_FOOT_RADIUS = BALL_PIT_RADIUS - 0.4;
/**
 * How tall the bowl's wall is, from the floor to its top, metres; the rim sits
 * on its top. The rim's ring and tube are {@link BALL_PIT_RIM_RING} and
 * {@link BALL_PIT_RIM_TUBE}: one owner, because how far the rim reaches is also
 * how far paving keeps off the pit ({@link BALL_PIT_REACH}).
 */
export const BALL_PIT_WALL_HEIGHT = 0.65;
/**
 * The rim: a ring this far from the pit's middle, its tube this thick, on top
 * of the wall (`BallPit` draws it, and its bowl holds the balls inside it).
 * The tube was 0.3 until 11 Dec 2026, when the rim came down to a kerb she
 * steps over ({@link BALL_PIT_RIM_TOP}).
 */
export const BALL_PIT_RIM_RING = BALL_PIT_RADIUS + 0.4;
export const BALL_PIT_RIM_TUBE = 0.15;
/**
 * **How high the rim's top stands over the floor**, metres: 0.8, and 0.25
 * over the grass at the pit's middle level. Jim, 14 December 2026, on #909's
 * preview: *"the ball pit also needs to be like 4 balls deep. Make the walls
 * twice as high"* — from 0.4 (0.08 over the grass), which he had asked for on
 * 11 December (*"the walls should also be lower so more balls leave the
 * pit"*; it was 1.4 over the floor then). His newer word stands.
 *
 * The wall and rim are solid to everyone. From the lawn she steps up onto the
 * rim ({@link BALL_PIT_STEP_IN}); from the floor it is higher than she steps,
 * so the bowl's inside is a slope she walks up
 * ({@link BALL_PIT_WALL_INNER_FOOT_RADIUS}). The heap is four balls deep in the
 * middle and lower round the edge (`BallPit`), so the rim holds what lies
 * against it and a ball thrown hard enough still goes over it.
 *
 * The floor sits {@link BALL_PIT_DEPTH} down to stay under the lawn round it
 * on every bearing (the lawn slopes against the pit's own plane; the
 * manifest's `level` keeps the pit where that holds), so the rim's height
 * over the grass is what is left of this.
 */
export const BALL_PIT_RIM_TOP = BALL_PIT_WALL_HEIGHT + BALL_PIT_RIM_TUBE;
/**
 * **The most the rim's top may stand over the lawn she steps in from**,
 * metres: her step (`BUILDING_STEP_UP`, 0.62) less 8 cm, for the lawn falling
 * away further still where she stands to step, a little way out from where
 * the manifest's `level` measures it. With the rim 0.25 m over the middle's level the lawn may
 * dip 0.29 m under it: what it was allowed when the floor was 0.32 m deep, so
 * every park solved then still holds (`scripts/physics/ball-pit.mts`,
 * section 3, walks in on every bearing).
 */
export const BALL_PIT_STEP_IN = BUILDING_STEP_UP - 0.08;
/**
 * **How far the pit reaches from its middle, as drawn**: the furthest of the
 * rim's outer edge and the wall's upright outer face (`BallPit`'s
 * `wallGeometry`, at the foot's radius) — today the rim, 8.55 m. Paving keeps
 * off it as it keeps off a booth (`paths.ts`'s `distanceToBuiltSolids`, by
 * `BUILT_SOLID_MARGIN`), the slide's exit stands far enough out that its spur
 * reaches it from any side without crossing it
 * (`procgen/world/slide/solve.ts`'s `planExit`), and the pit's plot is sized
 * round it (`parkManifest.ts`).
 */
export const BALL_PIT_REACH = Math.max(BALL_PIT_RIM_RING + BALL_PIT_RIM_TUBE, BALL_PIT_WALL_FOOT_RADIUS);
/**
 * **How far the floor reaches past the wall's foot, under the lawn**, so that
 * seen from straight above the floor meets the lawn on every bearing. The pit
 * stands tilted onto the planet, and its floor, `BALL_PIT_DEPTH` down its own
 * axis, sits off the lawn's hole by that depth × the tilt: 7 cm on park 0 when
 * the pit was half a metre deep, where a floor that stopped at the wall's foot
 * left a crescent up to 14 cm wide with no floor under it at all. A tap is
 * picked against floors seen from above (`pickWalkable`), and a steep tap into
 * the pit fell through that crack and walked her nowhere
 * (`check:tap-open-ground`, park 0). Hidden: the wall stands over it from
 * inside, the lawn from outside.
 */
export const BALL_PIT_FLOOR_UNDER_LAWN = 0.2;
/** The floor's radius at its top, where everyone stands. */
export const BALL_PIT_FLOOR_RADIUS = BALL_PIT_WALL_FOOT_RADIUS + BALL_PIT_FLOOR_UNDER_LAWN;

/**
 * **The bowl's inside, as a height over its floor**, at `r` metres from the
 * pit's middle: 0 on the flat floor (out to
 * {@link BALL_PIT_WALL_INNER_FOOT_RADIUS}), then the wall's inner face, which
 * rises straight to {@link BALL_PIT_WALL_HEIGHT} at
 * {@link BALL_PIT_WALL_TOP_RADIUS} (`BallPit`'s `wallGeometry`); `NaN` past
 * that, where the wall's top and the rim stand and then the lawn. Round the
 * circle the wall's {@link BALL_PIT_WALL_SIDES} sides stand on: a side's
 * middle is 0.3% nearer the middle than its corners.
 *
 * The ground under anything over the pit, for a measure that would otherwise
 * ask the grass: the giant slide runs out onto this floor
 * (`slide/runOut.ts`), 0.55 m under the lawn round it.
 */
export function ballPitInsideAt(r: number): number {
  if (r <= BALL_PIT_WALL_INNER_FOOT_RADIUS) return 0;
  if (r <= BALL_PIT_WALL_TOP_RADIUS) {
    return ((r - BALL_PIT_WALL_INNER_FOOT_RADIUS) / (BALL_PIT_WALL_TOP_RADIUS - BALL_PIT_WALL_INNER_FOOT_RADIUS)) * BALL_PIT_WALL_HEIGHT;
  }
  return Number.NaN;
}
