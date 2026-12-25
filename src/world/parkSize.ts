import { CLAIMED_GROUND } from './plotRadii';

/**
 * **How big the park is, and the planet under it.** Worked out from what has
 * to fit (`plotRadii.ts`): add an attraction there and the park grows to hold
 * it, as full as it was before. Nobody sets a size by hand.
 *
 * Jim, 25 Dec 2026: *"the park expanding to accommodate as we add new
 * features"*.
 */

/** The ground the attractions claimed in the park of 25 Dec 2026, m²: the fullness every later park keeps. */
const CLAIMED_AT_REFERENCE = 7263.929878928814;
/** That park's growth over the garden's first size (√1.085, to fit the Reptile House). */
export const GROWTH_AT_REFERENCE = 1.0416;

/**
 * **How much the park has grown** on its first size, as a length: the area
 * goes up in step with the ground claimed, so the claimed share stays put.
 *
 * It scales the garden's half-size (and so the gate) and the play radius (and
 * so the outline's area) together, never the area alone: growing the area
 * against a gate that stays put is what `boundary.ts` warns swells the
 * outline until no gentle one exists.
 */
export const PARK_GROWTH = GROWTH_AT_REFERENCE * Math.sqrt(CLAIMED_GROUND / CLAIMED_AT_REFERENCE);

/**
 * **The radius of the sphere the ground is a piece of, in metres (#511).**
 *
 * Jim, 4 September 2026: *"I think the answer there is to just not make the
 * park on a hill. Let the land spread out in all directions for a long way but
 * low poly"*, and then the shape: *"make the ground bend down like the surface
 * of a sphere but big enough that the bus is ok"*. And, ruling out the
 * alternative that was put to him: *"there should be no 'flat ground' it is a
 * sphere"*.
 *
 * So the ground is a spherical cap, tangent to horizontal at the park's centre,
 * and it curves away on every bearing. There is no rim, no crest and no flat
 * apron: the fall is the same gentle fall everywhere, which is what makes the
 * road-versus-ride contention outside the wall dissolve rather than have to be
 * fought (both of the constraints that boxed it were properties of the hill).
 *
 * **Where the number comes from: Jim's eye, and nothing else.** It was taken to
 * 400, then 300, then 220 by looking at the park on screen and deciding which
 * planet read best. **There is no derivation, and this docblock used to carry
 * one** — `the drawn road's reach 117.08 / a 10% gradient budget = 1171 m,
 * rounded up to:` followed by `220`. 1171 is not 220. That arithmetic described
 * the **1200 m** planet the park's extent was once calibrated against (see
 * `PARK_SURFACE_SCALE`), and it survived three changes of this number, quietly
 * explaining a value nobody had computed.
 *
 * It is deleted rather than corrected, because the constraint it encoded has
 * been **retired** (Overseer's ruling, 14 September 2026). That 10% ceiling
 * existed to guarantee the cat bus could drive the whole 117 m of its road; Jim
 * has since ruled that it need not — *"showing the bus coming in a couple
 * meters is fine and good, I don't mind that at all."* A budget derived from a
 * 117 m journey that no longer happens is not a budget, and sizing a planet
 * around it — `theGroundIsTheSphereItClaimsToBe` computes and prints how big,
 * from the kerb's measured reach, on every run —
 * would undo the toy world he picked by eye.
 *
 * So this number is a **look**, and it is allowed to be. What it must not do is
 * pretend to be a calculation. If it changes again, change it because the park
 * looks better, and expect `theGroundIsTheSphereItClaimsToBe` to print the new
 * gradients rather than to veto them.
 *
 * See {@link gradientAtParkRadius} for what the ground actually does at a given
 * reach — and note it is `tan θ`, not the `d / R` the old paragraph asserted.
 */
export const GROUND_SPHERE_RADIUS = 220 * (PARK_GROWTH / GROWTH_AT_REFERENCE);

/**
 * **The park grows as the world shrinks — SUPERSEDED, kept as the record of a
 * ruling that was later reversed.** The reference below is now held equal to
 * the planet, so the relationship this describes evaluates to 1 and the park
 * is its authored size; the figures in this block (316 m, 22 m, 41 m) describe
 * the relationship as proposed, not anything this code computes.
 *
 * Jim, 13 September 2026: *"since this makes the park smaller in terms of
 * surface area, as we decrease the radius, increase the size of the park in
 * other ways eg increase the target radius of the park on the surface of the
 * sphere."*
 *
 * A smaller ball does not make the park smaller in metres — nothing about the
 * park's own extent depends on the radius. What shrinks is the *world around
 * it*: the horizon comes closer and less ground is visible past the boundary,
 * so the park stops reading as a place in a landscape and starts reading as a
 * lid on a knoll. This is the compensation, and it is a relationship rather
 * than a second hand-set number so that the next radius change carries it along
 * instead of needing the conversation again.
 *
 * **Square root, not linear.** The park's extent and the sphere's are two
 * lengths. Holding their *ratio* fixed would shrink the park exactly as fast as
 * the world and compensate for nothing; inverting it outright grows the park
 * absurdly — 58 m becomes 316 m at a radius of 220. The geometric mean of the
 * two is the middle course.
 *
 * **What it costs, stated plainly, because it is the trade being made.** The
 * drop from the park's centre to its edge is about `a² / 2R`, so growing `a`
 * while shrinking `R` steepens the park's *own* dome on both counts. Across the
 * play radius that is 1.4 m at the reference, 22 m at 300, and 41 m at 220.
 * Past some point the boundary wall falls below the horizon seen from the
 * middle of the park — which is a thing to look at on screen, not to settle in
 * a comment.
 */
/**
 * The radius the park's authored extent is calibrated against.
 *
 * **Held equal to `GROUND_SPHERE_RADIUS`, so the scale is 1 and the park is
 * built at its authored size.**
 *
 * ## Two engineers changed this docblock in opposite directions. Read both.
 *
 * #619 found the paragraph claiming a scale of 1 while the constant was 1200,
 * and corrected **the paragraph** — keeping 2.335x and demolishing the stale
 * diagnosis that had been used to justify it. That demolition was right and is
 * kept in full below; its `paths.ts` fix is real, is untouched here, and took
 * the pool from 3 of 10 seeds building to 10 of 10.
 *
 * This branch corrected **the constant** instead, for a reason #619 did not
 * measure and could not have seen from the crossing planner: at 2.335x the park
 * does not fit on its own planet.
 *
 * Measured on the rebased tree, **with #619's fix in place**, seed 11:
 *
 *     the park reaches 247.0 m on a 220 m planet — 27.0 m PAST ITS OWN EQUATOR
 *     worst gradient INFINITE (tan theta) at 220.0 m
 *
 * Past the equator the cap has curved through vertical and `terrainHeight`'s
 * `Math.max(0, R² - d²)` guard clamps the ground to a flat plane at `y = -R`.
 * A tree out there stands on the clamp, not on the planet; on seed 326 one
 * stood at 216 m on a **1045%** slope, 179.6 m below the park's centre, and a
 * Rail Race duck bar at 246 m stood on no ground at all.
 *
 * **So "the park builds" and "the park is on the planet" are different
 * questions, and #619 answered the first.** `theGroundIsTheSphereItClaimsToBe`
 * now asserts the second, which is why 2.335x fails it on every seed.
 *
 * (Whole-suite counts, diffed by name, are in the PR and in
 * `NOTE-scale-1-fallout-and-the-rebase-collision.md` — not here, where they
 * went stale on the next commit.)
 *
 * ## Settled: scale 1 stands, and it is Jim's decision, not an engineer's
 *
 * Ruled 14 September 2026. It is **not** merely that scale 1 passes more tests
 * — it is what Jim said on seeing the grown park: *"the park now feels too
 * big/sparse - I don't think the area has been maintained from before, it has
 * gotten bigger."* A separate engineer then restored the authored area and tied
 * it to the radius **by a relationship precisely so it could not drift again**.
 * The expression below is that relationship; this constant being 1200 was the
 * drift it was built to prevent, quietly reintroduced.
 *
 * So the park's area is a **design decision already made**, and this is where it
 * is kept. Do not restore 2.335x to make a subsystem's tests pass. **If 2.335x
 * ever comes back, the planet grows with it** — the two numbers are one
 * decision, which is exactly why they are held in one expression rather than
 * two.
 *
 * It read: *"the paths router draws a leg across the railway at a radius where
 * no bridge site was ever proven, because the rail loop moved outward
 * underneath it... a real piece of work in `train/crossings.ts` and the bridge
 * planner"*. Measured, it was neither. **Every drawn leg crossed at a proven
 * site, on every seed, to within 0.4 m.** The seventh crossing was not drawn at
 * all: it was `crossings.ts`'s hand-sampled esplanade march, which walks in
 * from the arch until it finds paving underfoot — and it found none, because
 * `paths.ts` placed the authored gate corridor from a hard-coded `z = 54` that
 * was a copy of `ENTRANCE_GATE_Z - 6` taken while the arch stood at 60. At this
 * scale the arch stands at 142.8, so the corridor began 88.8 m inside the
 * doorway and the walk in from the gate was undrawn ground for its whole
 * length. One constant, in `paths.ts`, given its proper owner: 3 of 10 pool
 * seeds built before, **10 of 10 after**, every crossing on every seed bridged.
 *
 * So the crossing planner is no longer what blocks the radius moving. What
 * blocks it now is the equator, measured above. What it costs is still real and
 * still above: the park's own dome steepens as `a` grows and `R` shrinks, and
 * that is a thing to look at on screen.
 */
const PARK_REFERENCE_SPHERE_RADIUS = GROUND_SPHERE_RADIUS;
export const PARK_SURFACE_SCALE = Math.sqrt(
  PARK_REFERENCE_SPHERE_RADIUS / GROUND_SPHERE_RADIUS,
);

/**
 * **The park may not reach past its own planet, and this is where that is
 * stated rather than discovered.**
 *
 * History, so the next reader knows why this exists: on `feat/sphere-combined`
 * before #620 the reference above was 1200 m against a radius of 220, a scale
 * of 2.3355, while its docblock claimed a scale of 1. `boundary.maxRadius`
 * reached **245.0 m on a 220 m planet** — 25 m past the equator, where
 * `terrainHeight`'s `Math.max(0, R² - d²)` guard clamps the ground to a flat
 * plane at `y = -R`. A tree stood at 216 m on a **1045%** slope 179.6 m below
 * the park's centre; a Rail Race duck bar stood at 246 m on no ground at all.
 * `scripts/park-past-the-horizon.mts` is the transcript of that park. The
 * reference is now the planet itself, so the paragraph above is true.
 *
 * So the domain states its own limit. A cap's gradient at horizontal distance
 * `d` is `tan θ = d / √(R² − d²)` — **not** `d / R`, which is `sin θ` and is
 * what the invariant had been measuring: it under-reports everywhere and
 * saturates at a friendly 100% exactly where the ground turns vertical.
 * Inverting the real gradient gives the radius a budget permits:
 *
 *     d = R·g / √(1 + g²)
 *
 * This is deliberately **not** wired into `GARDEN_PLAY_RADIUS` as a clamp. A
 * clamp would silently resize the park and hide the contradiction; the pair is
 * held to each other by an invariant instead, so that if the planet shrinks
 * again the park is re-proved rather than quietly trimmed.
 */
export const parkRadiusForGradient = (
  gradient: number,
  radius: number = GROUND_SPHERE_RADIUS,
): number => (radius * gradient) / Math.sqrt(1 + gradient * gradient);

/**
 * The steepest ground anywhere in the park, as a true gradient, at the extent
 * the park actually reaches. The inverse of {@link parkRadiusForGradient}, and
 * `Infinity` past the equator — because there is no ground there to have a
 * gradient.
 */
export const gradientAtParkRadius = (
  d: number,
  radius: number = GROUND_SPHERE_RADIUS,
): number => (d >= radius ? Infinity : d / Math.sqrt(radius * radius - d * d));


/** Everything in the park that spreads out with it: {@link PARK_SURFACE_SCALE} × {@link PARK_GROWTH}. */
export const PARK_EXTENT_SCALE = PARK_SURFACE_SCALE * PARK_GROWTH;

/** Half-width of the playable garden, in metres. The garden is square. */
export const GARDEN_HALF_SIZE = 62 * PARK_EXTENT_SCALE;

/**
 * Player is pushed back inside this radius from the centre (soft boundary).
 *
 * **The one owner of how big the park is.** `boundary.ts`'s
 * `CIRCULAR_PARK_AREA` is `pi * this²`, the generated outline's target area is
 * that times `PARK_AREA_MULTIPLIER`, and the masonry, the terrain disc, the
 * treeline band and every keep-out follow the outline. The gate follows too,
 * through `GARDEN_HALF_SIZE` above — which matters, because `boundary.ts` warns
 * that the gap between the outline's mean radius and a *pinned* gate is what
 * the shell has to swell to cover. Scaling both together keeps the gate on the
 * wall rather than stranding it inside a park that grew around it.
 */
export const GARDEN_PLAY_RADIUS = 58 * PARK_EXTENT_SCALE;
