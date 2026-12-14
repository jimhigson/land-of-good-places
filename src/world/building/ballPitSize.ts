/**
 * **How big the ball pit is**, and nothing else: no position, no seed, no
 * imports. `building/layout.ts` re-exports all of it, the pit is drawn and
 * made solid from it (`BallPit.ts`), and the park's manifest sizes the pit's
 * plot from it (`parkManifest.ts`) — which is why it lives in a leaf of its
 * own: the manifest cannot import `layout.ts`, which resolves the park's
 * placement out of the manifest at module load.
 */

/**
 * **The ball pit's radius, metres**: the floor the balls lie on, out to the
 * foot of the bowl's wall less `0.45`.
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
 * came down to a kerb she steps over ({@link BALL_PIT_RIM_TOP}). No shallower,
 * because the pit stands square to the planet and the lawn round it does not:
 * the lawn at the wall's foot and over the floor's reach under it
 * ({@link BALL_PIT_FLOOR_UNDER_LAWN}) rises and falls against the middle's
 * level with the ground's waves and the planet's curve, and the floor must
 * stay under the lawn on every bearing (`scripts/physics/ball-pit.mts`,
 * section 1). A wider pit reaches further down the curve, so the park puts it
 * where the lawn is level enough (the manifest's `level`).
 */
export const BALL_PIT_DEPTH = 0.32;
/**
 * The bowl's wall: a cone round the pit, from its foot on the floor to its
 * top over the grass, drawn as a polygon of this many sides. It widens to its
 * foot, which is also the floor's edge and where the drawn grass stops
 * (`Garden.ts`, `cutRoundHole`, corner for corner): the grass's edge is
 * outside the wall wherever the ground stands over the floor, so from inside
 * the bowl it is behind the wall, and from above the wall's own sloping face
 * fills the sliver between them.
 */
export const BALL_PIT_WALL_FOOT_RADIUS = BALL_PIT_RADIUS + 0.45;
export const BALL_PIT_WALL_TOP_RADIUS = BALL_PIT_RADIUS + 0.35;
export const BALL_PIT_WALL_SIDES = 40;
/**
 * How tall the bowl's wall is, from the floor to its top, metres; the rim sits
 * on its top. The rim's ring and tube are {@link BALL_PIT_RIM_RING} and
 * {@link BALL_PIT_RIM_TUBE}: one owner, because how far the rim reaches is also
 * how far paving keeps off the pit ({@link BALL_PIT_REACH}).
 */
export const BALL_PIT_WALL_HEIGHT = 0.25;
/**
 * The rim: a ring this far from the pit's middle, its tube this thick, on top
 * of the wall (`BallPit` draws it, and its bowl holds the balls inside it).
 * The tube was 0.3 until 11 Dec 2026, when the rim came down to a kerb she
 * steps over ({@link BALL_PIT_RIM_TOP}).
 */
export const BALL_PIT_RIM_RING = BALL_PIT_RADIUS + 0.4;
export const BALL_PIT_RIM_TUBE = 0.15;
/**
 * **How high the rim's top stands over the floor**, metres: 0.4, and 0.08
 * over the grass at the pit's middle level (Jim, 11 December 2026: *"the
 * walls should also be lower so more balls leave the pit"*; it was 1.4 over
 * the floor and 0.9 over the grass). The wall and rim are solid to everyone,
 * so this is what she steps over, in and out: well under her step
 * (`BUILDING_STEP_UP`, 0.62), so a route and a tap walk her over it. The pile
 * is one layer, 0.56 tall, brimming over it: a ball lying on the level floor
 * stays, and a knocked one has only the rim's 0.4 to climb.
 *
 * Why not lower: the lawn round the pit slopes against the pit's own plane,
 * so the floor must sit {@link BALL_PIT_DEPTH} down to stay under the lawn and
 * the rim's top 0.08 up to stay over it, on every bearing of every park (the
 * manifest's `level` keeps the pit where that holds). Measured landing off the
 * giant slide on the sixteen parks (`scripts/physics/slide-ride.mts`) in the
 * 6 m pit, 47 balls left the pit in all (0-12 a park), where the metre-deep
 * heap behind the old rim lost 16 (0-9). Seed 4, landed at 60, 90, 120, 144
 * and 240 frames a second: 19, 14, 12, 19, 17 (the old pit 11, 8, 10, 4, 11).
 * The count falls off steeply with the rim: 0.35 over the floor lost 81, 0.45
 * lost 16, 0.58 lost 21.
 */
export const BALL_PIT_RIM_TOP = BALL_PIT_WALL_HEIGHT + BALL_PIT_RIM_TUBE;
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
