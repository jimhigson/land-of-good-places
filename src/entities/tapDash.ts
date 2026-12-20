import { PLAYER_ACCELERATION, PLAYER_LONGEST_STEP, PLAYER_MAX_SPEED, PLAYER_SPRINT_MULTIPLIER } from '../core/constants';

/**
 * **Tap to go: a long journey fast-forwards time.** The one owner of how much
 * faster the world runs while she makes a tapped (or map-picked, or
 * chip-asked) journey, and of every number that decides it.
 *
 * Jim, 11 November 2026: *"if selecting a place on the map more than a short
 * distance away, the player should run there at super-speed (faster than when
 * holding shift) to get there quickly. The speed they run should be normal for
 * journeys of less than 1.5 seconds, and ramp up linearly to provide a max
 * travel time of about 4s."* And Jim, 19 December 2026, changing *how*:
 * *"instead of running super-fast, time should speed up when travelling a long
 * way."* And 20 December 2026, changing *how much*: *"let's increase the
 * walking budget before we speed time up. Up to 8s is ok for walking now."*
 *
 * So a journey she walks in 8 s or less is walked, in real time; a longer one
 * is fast-forwarded only as much as it takes to cruise in 8 s. What the
 * speed-up multiplies is no longer her speed. She walks (or, double-tapped, sprints) at her own pace, and
 * the **whole world** runs that many times faster around her — the clock, the
 * crowd, the pets, the rides — through one game-wide `frameContext.dt`
 * (`entities/timeWarp.ts`, which eases in and out of it). The names still say
 * "dash": `check:tap-dash` and its pins are keyed on them.
 *
 * ## The curve
 *
 * Let `v` be the walk ({@link PLAYER_MAX_SPEED}, 7.4 m/s) and `L` the length of
 * the route `NavGrid` planned, in metres. The journey is judged once, when it
 * is planned, on what it *would* take at a walk: `L / v`.
 *
 * ```
 *            ⎧ v                                   L ≤ v·T₀      (real time)
 * speed(L) = ⎨
 *            ⎩ v·(1 − T₀/T∞) + L/T∞               L > v·T₀      (fast-forwarded)
 *
 * T₀ = DASH_WALK_SECONDS = 8 s     T∞ = DASH_CRUISE_SECONDS = T₀
 * ```
 *
 * With T∞ = T₀ the second branch is just `L / T₀`: every fast-forwarded
 * journey cruises in exactly T₀, the longest walk there is. (The curve kept
 * its general form from the days of a 1.5 s walk ramping to a 3.2 s cruise,
 * when the two differed.)
 *
 * `speed(L)` is how fast she covers the ground *on the wall clock*; the time
 * scale is `speed(L) / v` ({@link dashBoost}), and in game time she is always
 * walking.
 *
 * - **Real time for anything up to 8 s.** Up to `v·T₀` = 59.2 m nothing
 *   changes: same speed, same clock, same easing into the marker.
 * - **Only as fast as it must be past it.** The wall-clock speed is a
 *   straight line in the journey's length, through the walk at the threshold:
 *   twice as far, twice as fast, the same 8 s.
 * - **Continuous at the threshold.** At `L = v·T₀` the second branch is
 *   `v − v·T₀/T∞ + v·T₀/T∞ = v` exactly, so there is no step between a journey
 *   just under the line and one just over it.
 * - **Travel time never goes down as the journey gets longer.**
 *   `t(L) = L / (a + L/T∞)` with `a = v·(1 − T₀/T∞) ≥ 0`, whose derivative
 *   `a / (a + L/T∞)²` is never negative — a further place is never reached
 *   sooner than a nearer one. (With `a = 0` it is flat: every fast-forwarded
 *   journey cruises in T₀.)
 * - **About 8 s at the most, door to door.** On top of the cruise every
 *   journey winds the world up (`timeWarp.ts`'s `WARP_RISE_PER_SECOND`, about
 *   a third of a second to the park's longest route's 5×) and winds it down
 *   into the marker ({@link DASH_BRAKE_SECONDS}, about 0.2 s more), so what
 *   the check asserts is the door-to-door time a child actually waits,
 *   measured on the park's longest real routes (240-290 m): see
 *   {@link DASH_MAX_SECONDS}.
 *
 * ## What it does not change
 *
 * Nothing about *where* she goes: the route is `NavGrid`'s, unchanged, and is
 * walked by the same seek at the same walk. A fast-forwarded frame is long, so
 * it is split into short strides ({@link dashSubsteps}) that every one goes
 * through the same `Player.update` — the same collision, ground sampling,
 * step-up rule and auto-hop — that a walk does, never longer than a sprint's
 * worst frame ({@link PLAYER_LONGEST_STEP}). See `Game.tick`.
 */

/**
 * A journey this long or shorter, at a walk, is walked in real time. Jim's
 * number: 1.5 s from 11 November, 8 s from 20 December 2026 (*"Up to 8s is ok
 * for walking now"*).
 */
export const DASH_WALK_SECONDS = 8;

/**
 * The cruise time of a fast-forwarded journey, the curve's asymptote: the walk
 * budget itself, so a journey too long to walk in {@link DASH_WALK_SECONDS} is
 * sped up only enough to take that long (Jim, 20 Dec 2026). Not a number of
 * its own: were it longer, a journey just past the budget would take longer
 * than the budget; shorter, the curve would jump at the threshold.
 */
export const DASH_CRUISE_SECONDS = DASH_WALK_SECONDS;

/**
 * "About 8 s", door to door: what `check:tap-dash` holds every real journey on
 * the park to — the cruise, and the half second or so the world takes to wind
 * up to it and back down into the marker. Not an input to the curve —
 * {@link DASH_CRUISE_SECONDS} is. It is how late a journey judged a walk may
 * run before the world is sped up to catch it up (`TapNavigator`'s
 * `journeyBudget`): an estimate a few tenths over is not worth a speed-up.
 */
export const DASH_MAX_SECONDS = 8.5;

/**
 * How far out the speed-up starts easing off, in seconds of walking — so the
 * last {@link DASH_BRAKE_SECONDS} × walk speed (2.2 m) of every journey is
 * walked in real time into the marker, and every metre further the time scale
 * may be at most `remaining / (v · this)`. An exponential brake on the wall
 * clock: from `B`× real time it takes `this · ln(B)` seconds, about
 * `this · (ln B − 1)` more than not braking at all — 0.45 s from the fastest
 * journey in the park. This is the speed-up's ease-out.
 *
 * 2.2 m is deliberately `TapNavigator`'s own slow radius, so the world is back
 * to real time exactly where the walk's own easing starts and arrival is the
 * arrival it always was: the same speed past the same stand points, doormats
 * and trigger bands, at the same clock.
 */
export const DASH_BRAKE_SECONDS = 0.3;

/**
 * The longest single stride of a fast-forwarded frame, in metres.
 *
 * A fast-forwarded frame is split into strides no longer than this
 * ({@link dashSubsteps}), and each stride is one ordinary `Player.update`. Half
 * a metre because it is shorter than `TapNavigator`'s arrive and corner radii
 * (0.55 m, 0.7 m): a stride can never carry her past a waypoint without the
 * navigator seeing her inside it, so she turns every corner the route has
 * rather than overshooting one and doubling back. It is also well under
 * {@link PLAYER_LONGEST_STEP} (0.925 m), the step every collision rule in the
 * game is already sized for.
 */
export const DASH_STRIDE = 0.5;

/**
 * The longest single stride of a fast-forwarded frame, in game seconds: no
 * stride is a coarser step than a 30 fps frame, the slowest the game targets.
 * Distance alone ({@link DASH_STRIDE}) let a fast-forwarded walk take 0.068 s
 * strides — a 15 fps walk — and a start off her map that a walk hops out of
 * at 30 fps and up stayed stuck at that (check:tap-dash's seed 0 pin).
 */
export const DASH_STRIDE_SECONDS = 1 / 30;

/**
 * Strides in one frame, at most. A hitch is not fast-forwarded
 * (`timeWarp.ts`), so the longest frame the fastest journey in the park (about
 * 12× at 30 fps) ever hands her is the clamp plus eleven 1/24 s — about half a
 * second, 5.7 m at a sprint: twelve strides. Past twenty-four the stride grows
 * rather than the work, and the check asserts it never grows past
 * {@link PLAYER_LONGEST_STEP} on any route the park has.
 */
export const DASH_MAX_STRIDES = 24;

/**
 * The fastest the legs ever cycle **on the wall clock**, as a ground speed in
 * m/s: 1.35 × a sprint, about 6.3 strides a real second. A walk fast-forwarded
 * eleven times would cycle at 34 Hz — a strobe at 60 fps rather than a walk —
 * so past it each stride covers more ground instead (`Player`, which divides
 * this by the frame's `timeScale`).
 */
export const DASH_CADENCE_SPEED = PLAYER_MAX_SPEED * PLAYER_SPRINT_MULTIPLIER * 1.35;

/** Distance at which a journey starts being fast-forwarded, in metres: 59.2 m. */
export const DASH_THRESHOLD_METRES = PLAYER_MAX_SPEED * DASH_WALK_SECONDS;

/**
 * **Her walk, estimated**: what one hop of her route adds to walking it, in
 * seconds. She presses jump just short of the take-off and flies on at her
 * walk, so a hop costs only what the flight and the landing lose against
 * walking the same ground. Coordinator, 20 Dec 2026: *"Estimate her real
 * walking time, hops and corners included."* Measured: see `check:tap-dash`'s
 * table, whose `est s` column is this estimate beside the walk it guesses.
 */
export const DASH_HOP_SECONDS = 0.4;

/**
 * What a corner of her route costs, in seconds per unit of `sin(θ/2)` for a
 * turn of θ: her top speed over her acceleration, the time it takes to swing
 * her velocity round a right angle's worth and a half — about half of which is
 * ground not covered. 0.16 s for a U-turn, 0.11 s for a right angle.
 */
export const DASH_TURN_SECONDS = PLAYER_MAX_SPEED / PLAYER_ACCELERATION;

/** Setting off and easing into the marker, together, against walking the whole way at full speed. */
export const DASH_ENDS_SECONDS = 0.1;

/**
 * **The most the world is ever sped up.** A journey that has fallen behind its
 * {@link DASH_WALK_SECONDS} (held up, a hop tried twice) catches up, but no
 * faster than this: a kilometre in 8 s is 16.9x, so no straight journey the
 * curve plans meets it.
 */
export const DASH_MAX_BOOST = 20;

/**
 * The least wall time a catch-up divides by, in seconds: a journey at or past
 * the end of its budget is not asked for an infinite speed-up, only
 * {@link DASH_MAX_BOOST} at most. Well under the brake's own
 * {@link DASH_BRAKE_SECONDS}, so a journey on time never meets it: at a
 * 1 s floor the last second of every journey decayed towards real time instead
 * of cruising into the brake, and the longest routes ran 9.45 s.
 */
export const DASH_LAST_SECONDS = 0.05;

/**
 * Seconds of walking `metres` of route with `hops` hops in it and `turning`
 * the sum of `sin(θ/2)` over its corners: what a journey would take her in
 * real time. Whether that is more than {@link DASH_WALK_SECONDS} is what
 * decides whether the world is sped up at all.
 */
export function walkSecondsEstimate(metres: number, hops: number, turning: number): number {
  return metres / PLAYER_MAX_SPEED + hops * DASH_HOP_SECONDS + turning * DASH_TURN_SECONDS + DASH_ENDS_SECONDS;
}

/**
 * **The time scale that walks what is left in the time that is left.** 1 —
 * real time — whenever `walkLeft` seconds of her walk fit in the `wallLeft`
 * seconds of the journey's {@link DASH_WALK_SECONDS} still to run; otherwise
 * exactly as much faster as fits it, never more than {@link DASH_MAX_BOOST}.
 * Asked every frame by `TapNavigator`, so a journey held up on the way is
 * caught up rather than late, and one that goes better than estimated eases
 * back.
 */
export function dashBoostToFit(walkLeft: number, wallLeft: number): number {
  if (!(walkLeft > wallLeft)) return 1;
  // The brake into the marker (`dashBoostNow`) costs `DASH_BRAKE_SECONDS ·
  // ln B` more wall time than cruising its ground at B would, so B is what
  // walks `walkLeft` in `wallLeft` less that: `B = walkLeft / (wallLeft −
  // c·ln B)`, found by steps from the brake-less answer: each leaves about
  // c / wallLeft (a few percent) of the last one's error, so eight leave none
  // a check can see. At B = 1 the brake costs nothing, so a journey just past
  // the budget is sped up just past 1.
  let boost = Math.min(DASH_MAX_BOOST, walkLeft / Math.max(wallLeft, DASH_LAST_SECONDS));
  for (let step = 0; step < 8; step += 1) {
    boost = Math.min(DASH_MAX_BOOST, walkLeft / Math.max(wallLeft - DASH_BRAKE_SECONDS * Math.log(boost), DASH_LAST_SECONDS));
  }
  return boost;
}

/** {@link dashCruiseSpeed} as a multiple of the walk: the time scale a straight journey of `routeLength` metres cruises at. */
export function dashBoost(routeLength: number): number {
  return dashBoostToFit(routeLength / PLAYER_MAX_SPEED, DASH_CRUISE_SECONDS);
}

/** How fast a straight journey of `routeLength` metres covers ground on the wall clock, cruising. See the curve above. */
export function dashCruiseSpeed(routeLength: number): number {
  return PLAYER_MAX_SPEED * dashBoost(routeLength);
}

/** The cruise time of a journey: `L / speed(L)`. Door to door adds the run-in. */
export function dashSeconds(routeLength: number): number {
  return routeLength / dashCruiseSpeed(routeLength);
}

/**
 * **What the budget holds a straight journey to**: its cruise and the extra
 * wall time of the brake into the marker ({@link DASH_BRAKE_SECONDS} · ln of
 * the boost) — `L / v` for a walk, exactly {@link DASH_WALK_SECONDS} for any
 * journey sped up. Door to door adds only the world winding up at the start,
 * which a journey judged every frame catches up.
 */
export function dashJourneySeconds(routeLength: number): number {
  return dashSeconds(routeLength) + DASH_BRAKE_SECONDS * Math.log(dashBoost(routeLength));
}

/**
 * The time scale to run at right now, with `remaining` metres of route still to
 * go: the journey's cruise, eased down to real time over the last stretch. See
 * {@link DASH_BRAKE_SECONDS}.
 */
export function dashBoostNow(cruiseBoost: number, remaining: number): number {
  const brake = remaining / (PLAYER_MAX_SPEED * DASH_BRAKE_SECONDS);
  return Math.max(1, Math.min(cruiseBoost, brake));
}

/**
 * How many strides a frame of `dt` seconds at `speed` m/s is split into. One —
 * the frame exactly as it has always been run — for anything that fits a
 * single {@link DASH_STRIDE} and {@link DASH_STRIDE_SECONDS}. `Game.tick` only asks while a journey is being
 * fast-forwarded; a real-time walk or sprint is never split, whatever the
 * frame rate.
 */
export function dashSubsteps(speed: number, dt: number): number {
  const travel = speed * dt;
  if (!(travel > DASH_STRIDE) && !(dt > DASH_STRIDE_SECONDS)) return 1;
  return Math.min(DASH_MAX_STRIDES, Math.max(Math.ceil(travel / DASH_STRIDE), Math.ceil(dt / DASH_STRIDE_SECONDS - 1e-9)));
}
