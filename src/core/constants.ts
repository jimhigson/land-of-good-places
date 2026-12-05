/**
 * Central tuning values for Land of Good Places.
 *
 * Anything a designer (or a six-year-old play-tester) might want to nudge lives
 * here rather than being buried in a system. Keep this file free of imports so
 * every module can depend on it without creating cycles.
 */

// ------------------------------------------------------------------ world

/**
 * Where the ground stops.
 *
 * The park is a diorama on a hilltop: the terrain is a disc that ends a little
 * beyond the boundary wall, so that walking to the edge of the park reveals the
 * sky, the sunset and the distant hills. With an orthographic camera an endless
 * ground plane would fill the frame forever and the sky would never be seen.
 * The cut edge is hidden behind the treeline (see Scenery).
 */
export const TERRAIN_RADIUS = 83.5;

/**
 * How far the ground falls away across the hilltop crest, in metres.
 *
 * Steeper than the camera pitch, so the slope hides itself and the horizon
 * appears just past the crest. Where that fall happens is
 * {@link RIM_OUTSET_START} to {@link RIM_OUTSET_END}.
 *
 * **The crest moved out on 2 August 2026**, and the terrain disc with it (72 m
 * to 83.5 m). The Rail Race's two rings circle the park *outside* the boundary
 * masonry rather than flying over the crowded band inside it. The old crest
 * started 11 m inside the wider ring: its trestles would have had to stand on a
 * 60° hillside on legs half again as long as the ones they replace, and the
 * treeline (which used to run 63–70.5 m) would have grown straight through the
 * track. So the hilltop keeps an apron outside the wall wide enough to stand
 * the ride on, and the treeline (see {@link TREELINE_INNER_RADIUS}) moved out
 * past the rings to go on screening the cut edge. What changes on screen is
 * that the ground beyond the wall now runs on to a coaster instead of stopping
 * at a horizon a metre past the masonry.
 */
export const RIM_DROP = 17;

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
export const GROUND_SPHERE_RADIUS = 220;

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

/**
 * **How much the park grew to fit the Reptile House — the one owner of it.**
 * Jim, 3 Oct 2026: the Reptile House goes in the park, *"with the park
 * enlarged slightly to fit it"*, so the parks are no more crowded than before.
 *
 * A linear factor on the garden's half-size (and so the gate) and the play
 * radius (and so the outline's target area) — and on nothing else: the planet
 * keeps its radius, every building keeps its size, and the manifest's bands
 * stay where they were (`parkManifest.ts` says why: growing them halved the
 * acceptance rate). Measured, not
 * guessed: at 1 the manifest's bounding discs claimed 25.3% of the park; the
 * Reptile House's (radius 12, 452 m²) is 8.5% more claim, so the area grows
 * 8.5% and the radius √1.085 = 1.0416 — the claimed share stays 25.3%.
 *
 * Not the area multiplier: growing the area against a gate that stays put is
 * what `boundary.ts` warns swells the outline, and at 2.17 seed 5 restart 4
 * found no gentle outline at all (`solveBoundaryRadii` threw). Scaling the gate
 * with the park is what this constant does instead.
 */
export const PARK_GROWTH = 1.0416;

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

/**
 * The gradient the cat bus is comfortable on, as rise over run.
 *
 * **RETIRED as a constraint (Overseer's ruling, 14 September 2026). Nothing
 * asserts this any more, and that is deliberate.** It is kept because it is a
 * true fact about the bus, and because `terrain.ts` refers to it when talking
 * about the slope a rider feels — but it no longer sizes
 * {@link GROUND_SPHERE_RADIUS} and it no longer vetoes a park.
 *
 * Why: the ceiling existed to guarantee the bus could drive the whole 117 m of
 * its road. Jim has ruled that it need not — *"showing the bus coming in a
 * couple meters is fine and good, I don't mind that at all."* What honouring
 * 10% would cost in planet is not typed here: the invariant below computes it
 * from the kerb's measured reach and prints it on every run.
 *
 * **What replaced it is a report, not a veto.**
 * `theGroundIsTheSphereItClaimsToBe` still walks the park radially and the drawn
 * kerb a metre at a time, and prints the worst real gradient it finds on every
 * run — to `process.stderr`, so a passing run says it too. If a future change
 * wants a ceiling back, put it there with a measurement beside it; do not
 * restore a promise in this docblock, which is what the last one was.
 *
 * The number this is measured against also changed. The old clause computed
 * `d / R`, which is `sin θ`; a spherical cap's gradient is `tan θ`
 * ({@link gradientAtParkRadius}). `sin θ` under-reports everywhere and cannot
 * exceed 100%, so it reported a plausible-looking 111% for ground that had
 * curved past vertical and did not exist. A measure that cannot exceed 100% is
 * a measure that cannot report the thing it exists for.
 */
export const BUS_MAX_GRADE = 0.1;

/**
 * The hilltop crest, as a distance **outside the park's edge** rather than as a
 * radius from the origin.
 *
 * Once the boundary stopped being a circle (issue #115) a radius could no
 * longer say where the ground falls away: the edge is 58 m out on one bearing
 * and 110 m on another, so a single crest radius would cut through the park on
 * one side while leaving a plain outside it on the other.
 *
 * These are the crest's old radii (72 m and 82 m) re-measured from the masonry
 * at `GARDEN_HALF_SIZE - 2` (60 m): it began 12 m outside the wall and finished
 * 22 m outside it. The hill is unchanged; only what it is measured from moved.
 * The radius forms were deleted rather than kept — they had no consumers left,
 * and a constant kept "in case" is one a reader has to prove is dead before
 * touching anything near it. (The note that they survived for the castle
 * interior was simply wrong: the interior uses {@link INTERIOR_PLAY_RADIUS}.)
 */
export const RIM_OUTSET_START = 12;
export const RIM_OUTSET_END = 22;

/**
 * Where the woodland that hides the terrain's cut edge begins.
 *
 * Was `GARDEN_HALF_SIZE + 1` — one metre outside the park, which was the right
 * answer while there was nothing outside the park. There is now: both Rail Race
 * rings stand on the apron, the wider reaching 70.2 m. Trees are planted beyond
 * them instead of among them, close enough behind the ride to still read as the
 * edge of the world.
 */
export const TREELINE_INNER_RADIUS = 71.5;

/** Rings on the terrain disc. Higher = smoother hills. */
export const TERRAIN_SEGMENTS = 72;

/** Vertical scale of the gentle rolling hills. Deliberately small — "flat-ish". */
export const TERRAIN_HEIGHT_SCALE = 0.55;

// ----------------------------------------------------------------- player

export const PLAYER_DEFAULT_NAME = 'Eleri';

/** Top walking speed, metres/second. */
export const PLAYER_MAX_SPEED = 7.4;

/**
 * Extra speed multiplier while the sprint action is held.
 *
 * Out here beside the speed it multiplies rather than inside `Player`, because
 * "how far can she possibly move in one frame?" is a question the collision
 * world has to answer too — see {@link PLAYER_LONGEST_STEP}.
 */
export const PLAYER_SPRINT_MULTIPLIER = 1.5;

/** Acceleration towards the desired velocity, metres/second². */
export const PLAYER_ACCELERATION = 46;

/**
 * Her jump: the upward speed it gives her, metres/second, and the gravity
 * that brings her down, metres/second² — `Player`'s, and so every measure of
 * how high and how far she can jump (`playerSim`, `check:solids`). Out
 * here so nothing has to restate them (`playerSim` once did, beside a note
 * that `Player.ts` could not be imported).
 */
export const JUMP_SPEED = 6.6;
export const GRAVITY = 17;

/** Deceleration applied when there is no input, metres/second². */
export const PLAYER_DECELERATION = 34;

/** How fast the character swivels to face travel direction, radians/second. */
export const PLAYER_TURN_SPEED = 13;

/** Radius used for pushing the player out of scenery. */
export const PLAYER_RADIUS = 0.62;

/**
 * The narrowest gap a child can actually use: two player radii. `NavGrid`
 * fattens every collider by `PLAYER_RADIUS` before calling a cell walkable, so
 * anything narrower is a solid wall with a visible slot in it.
 */
export const WALKABLE_GAP = PLAYER_RADIUS * 2;

/**
 * Half-thickness of the collider under a **hoppable** wall — one entry per
 * wall the park registers with `autoHoppable: true`, and there are exactly
 * three of them.
 *
 * These live here, together, for the same reason `NPC_RADIUS` does: a leaf
 * module under Node's strip-only TypeScript can read them without dragging in
 * `Scenery.ts` or `Fountain.ts`. `scripts/measure-hop-clearance.mts` is the
 * caller that matters — it measures how tall a wall the jump actually carries
 * a child over, and `MAX_AUTO_HOP_HEIGHT` is set from the answer. That
 * measurement is only honest if it sweeps the thicknesses the park really
 * builds, so the sweep derives them from here rather than hard-coding a
 * `>= 0.2 && <= 0.4` window, which is what it did until #539 — a window that
 * silently never sampled the fountain rim at all, and that a widened garden
 * wall would have dropped out of with nothing going red.
 *
 * Deliberately *not* `WALL_HALF_WIDTH` in `Scenery.ts`: that is the visual
 * half-width (0.24 / 0.36), a couple of centimetres fatter than the collider
 * on purpose, and used for spacing rather than collision.
 */
export const WOOD_WALL_COLLIDER_HALF = 0.22;

/** Half-thickness of a stone garden wall's collider. See {@link WOOD_WALL_COLLIDER_HALF}. */
export const STONE_WALL_COLLIDER_HALF = 0.34;

/** Half-thickness of the fountain rim's collider. See {@link WOOD_WALL_COLLIDER_HALF}. */
export const FOUNTAIN_RIM_COLLIDER_HALF = 0.32;

/**
 * Every half-thickness the park gives an `autoHoppable` collider. The one
 * owner of "which walls must the jump clear?" — add a hoppable wall of a new
 * thickness and it belongs here, which is what puts it into the hop-clearance
 * sweep.
 */
export const HOPPABLE_WALL_HALF_THICKNESSES = [
  WOOD_WALL_COLLIDER_HALF,
  FOUNTAIN_RIM_COLLIDER_HALF,
  STONE_WALL_COLLIDER_HALF,
] as const;

/**
 * An NPC child's collision radius. Lives here rather than in
 * `entities/npc/NpcCharacter.ts` (which re-exports it) so that leaf modules
 * loaded under Node's strip-only TypeScript (`check:waypoints` and friends)
 * can read the number without dragging in a class full of parameter
 * properties the stripper cannot parse.
 */
export const NPC_RADIUS = 0.5;

/**
 * A parade follower's collision radius — a toy or a pet walking behind the
 * child. Small, because they are small.
 *
 * Here rather than in `entities/parade/Parade.ts` (which reads it) for the
 * same reason {@link NPC_RADIUS} is: `world/hotel/petBedFit.ts` needs it to
 * work out how much floor to leave between two pet beds — the strip a
 * companion has to walk down to reach its own — and it must be the *same*
 * number the parade shoves that companion about with, not a second copy of it.
 */
export const PARADE_MEMBER_RADIUS = 0.22;

// ------------------------------------------------------- the drawn footpath
//
// How the park's one path ribbon sits on whatever it is draped over. Owned by
// `world/pathGraph.ts`, which draws it — but declared here, in a leaf with no
// imports, because `world/train/bridges.ts` has to build its own road bed to
// fit under the same ribbon and cannot import `pathGraph.ts`: that module's
// evaluation *is* the walk-graph solve (see its header), so a bridge module
// asking it for a float would run the whole park's path solve to get one. Same
// reasoning as `train/trainDimensions.ts` and `train/clearance.ts`, and the
// same disease avoided: a hand-copied 0.055 in the bridge builder is exactly
// CLAUDE.md's "two definitions of one thing, kept in step by hand".

/** How far the sandy path surface is lifted above the ground it is draped on. */
export const PATH_SURFACE_LIFT = 0.055;

/** How far the cream kerb under it is lifted — deliberately less, so the
 * surface reads as sitting *on* the kerb rather than z-fighting it. */
export const PATH_KERB_LIFT = 0.03;

/** How far the kerb reaches out past the paved surface it borders, each
 * side. Anything that has to carry the path (a bridge deck) has to carry
 * this much more than the paving's own width, or the kerb tears off at the
 * edge of the thing carrying it. */
export const PATH_KERB_OVERHANG = 0.425;

/** The widest spur a destination is given (the castle's), metres. */
export const WIDEST_SPUR_WIDTH = 2.8;

/**
 * **How far a spur's drawn paving reaches from its centre line**: half the
 * widest spur plus its kerb. What a path's centre has to keep from a booth, a
 * building, a neighbour's plot or the boundary wall for its paving to stay
 * off them (`test/procgen`'s `noDrawnPavingUnderASolid`).
 */
export const SPUR_PAVED_REACH = WIDEST_SPUR_WIDTH / 2 + PATH_KERB_OVERHANG;

/**
 * **How far the paving runs on in under a building's door**, metres — past the
 * door's drawn front (the hotel's sliding doors, the foot of the castle's
 * steps), so the path and the door overlap and no lawn shows between them.
 * Jim, 3 Oct 2026: *"the path really should go a little under the
 * castle/hotel door (like 1 m under) so that there is overlap and zero gap."*
 * The one owner: the door aprons are drawn to it (`parkLayout.ts`'s
 * `doorApronOf`), `noDrawnPavingUnderASolid` allows exactly it, and
 * `drawnPavingReachesEveryDoor` asserts it.
 */
export const DOOR_PAVING_OVERLAP = 1.0;

/**
 * How far a drawn cross-section's sampled points must keep from a built solid:
 * a hand's breadth for what five points across a 0.8 m station cannot see —
 * the kerb's mitre at a corner and the ribbon between stations (seeds 4 and 6,
 * 2 Oct 2026: 0.16–0.20 m of kerb under a booth past a clean screen). The path
 * router screens every candidate with it (`paths.ts`), and a doormat placed
 * from a building's solids leaves it too, or every spur arriving at that
 * doormat at an angle is refused (#708: the Reptile House's own spur, 0.23 m
 * clear and refused).
 */
export const BUILT_SOLID_MARGIN = 0.25;

/**
 * **The main loop's drawn width — the one owner.**
 *
 * The promenade circling the fountain plaza is paved this wide, so its paving
 * reaches `MAIN_LOOP_WIDTH / 2` either side of `RING_RADIUS`.
 *
 * It lives here, in a leaf module, because **four** places need it and two of
 * them cannot import each other: `paths.ts` draws the ring and imports
 * `parkLayout.ts`, so `parkLayout.ts` cannot import back. It was previously
 * the literal `3.6` in the ring's own route, a restatement of `3.6 / 2` in
 * `paths.ts`'s `RIBBON_HALF_WIDTH_CEILING`, a third restatement inside
 * `parkLayout.ts`'s `RING_PLOT_CLEARANCE`, and — once the fairy ring had to
 * know where the loop's paving stopped — nearly a fourth. A comment promising
 * that several numbers agree is not a mechanism; this is.
 */
export const MAIN_LOOP_WIDTH = 3.6;

/**
 * Slack a carrier of the path adds on top of {@link PATH_KERB_OVERHANG}
 * before deciding a kerb vertex is its own to lift.
 *
 * The ribbon's edges are offset along the *drawn curve's* own perpendicular
 * while a bridge measures across along its resampled spine's, so on a curve
 * the two disagree by a few millimetres and the kerb's outer edge lands
 * exactly on the boundary — measured on the canonical seed's first build of
 * this, 85 of the kerb's 161 covered vertices made the cut and the other
 * half stayed on the terrain, tearing the kerb in half down the middle of
 * each bridge. A boundary two decisions land on from opposite sides is not
 * a boundary; this is the stride that stops it being one.
 */
export const PATH_CARRIER_SLACK = 0.25;

/** Full bob cycles per metre travelled — drives the walk animation phase. */
export const PLAYER_BOB_CYCLES_PER_METRE = 0.42;

/** Peak vertical bob height in metres. */
export const PLAYER_BOB_HEIGHT = 0.16;

// ------------------------------------------------------------- the building

/**
 * The big building.
 *
 * Its plot centre comes from `world/anchors.ts` ('building'), but the shell is
 * nudged towards the middle of the park so that every interior corner stays
 * inside GARDEN_PLAY_RADIUS — otherwise the soft park boundary would push the
 * player out of the far end of their own shopping centre.
 */
/**
 * DERIVED since Decision 5 — do not import these two from here.
 * `world/building/layout.ts` computes the real centre from the placed
 * 'building' anchor (nudged {@link BUILDING_CENTRE_NUDGE} towards the park
 * middle so every interior corner stays inside GARDEN_PLAY_RADIUS) and
 * re-exports under the same names. These remain only so the derivation has
 * the nudge magnitude the authored park used.
 */
export const BUILDING_CENTRE_NUDGE = 3.54;

/** Exterior half-extents in metres — a 24 x 18 m footprint. */
export const BUILDING_HALF_X = 12;
export const BUILDING_HALF_Z = 9;

/**
 * The building is bigger on the inside.
 *
 * Walking through the front door does not walk you into the shell above — it
 * transitions you into the building's *own space*, which lives at
 * (INTERIOR_ORIGIN_X, INTERIOR_ORIGIN_Z), six hundred metres from the park and
 * therefore utterly separate from it. Nothing about the two spaces is
 * continuous, which is the whole point: the interior floor plate is 42 x 31 m
 * inside a shell that is 24 x 18 m outside.
 *
 * Six hundred is chosen to be far past TERRAIN_RADIUS *and* past FOG_FAR, so
 * neither space can ever appear in a frame of the other, while staying small
 * enough that single-precision float positions are still exact to a millimetre.
 */
export const INTERIOR_ORIGIN_X = 600;
export const INTERIOR_ORIGIN_Z = 600;

/**
 * How much of the authored 60 x 44 m plate the castle actually uses (#403).
 *
 * **Half the floor *area*, which is `1/√2` off each side — not half the
 * width.** Jim was asked which he meant and answered directly: halving each
 * dimension quarters the area and he declined it. So 60 x 44 m becomes
 * 42.43 x 31.11 m, and the same furniture stands in half the floor.
 *
 * ## Why the room is being made smaller after being made bigger on purpose
 *
 * `world/building/dressing.ts` records the reasoning that produced the 60 m
 * plate, and it was right about the problem: the family asked for floors two
 * to three times wider *and* for a world that feels closer and fuller, and
 * *"sixty metres of one flat pink colour is not roominess, it is an empty car
 * park"*. That diagnosis stands. What is being revised is only the **remedy**.
 * Twice the answer has been to add decoration to the plate — the roundel and
 * its planters, then the great hall — and twice Jim has come back and said the
 * castle still feels sparse (issues #376, the roof-garden QA, and now #403).
 * Three complaints is enough evidence that decoration alone does not get
 * there, so this time the floor comes to the furniture instead.
 *
 * Nothing about the "bigger on the inside" trick changes: 42 m of interior
 * still lives inside a 24 m shell, which is still the joke. The room is
 * simply no longer *so* much bigger that its own contents get lost in it.
 *
 * ## What derives from this, and what has to be told
 *
 * The half-extents below, and — through {@link INTERIOR_HALF_X} and
 * {@link INTERIOR_HALF_Z} — every wall, the coursing, the wall-plate, the
 * lift shaft, the torch spread, the shop walls and the park map's drawing.
 * Anything **authored as an absolute interior-local coordinate** cannot
 * derive from it and is moved by `layout.ts`'s `onPlate()` instead; that
 * function's doc lists what had to be told rather than deriving.
 */
export const INTERIOR_PLATE_SHRINK = Math.SQRT1_2;

/** Interior half-extents in metres — a 42.43 x 31.11 m floor plate. */
export const INTERIOR_HALF_X = 30 * INTERIOR_PLATE_SHRINK;
export const INTERIOR_HALF_Z = 22 * INTERIOR_PLATE_SHRINK;

/** How far the interior's plaza floor sits below the ground-floor deck. */
export const INTERIOR_PLAZA_DROP = 1.2;

/**
 * Where the interior's ground stops.
 *
 * Same reasoning as TERRAIN_RADIUS out in the park: the camera is orthographic,
 * so an endless ground plane fills the frame forever and the sky is never seen.
 * The top floor here is the *roof* and it is meant to be outdoors, so the ground
 * has to end inside the view — and at this distance the fog has already faded
 * its rim into the horizon colour, so the cut never shows.
 */
export const INTERIOR_PLAZA_RADIUS = 52;

/**
 * The Land Hotel's own spaces (issue #236). One X for all of them, rooms
 * strung along +Z at 260 m spacing — far past every fog plane and far from
 * both the garden and the castle's interior, exactly the "bigger on the
 * inside" trick the castle proved. Each ROOM is its own disjoint space
 * (Jim's ruling): lobby, the floor-25 breakfast room, the floor-50 corridor
 * and the suite behind its "yours" door, joined only by the lift portal and
 * the doors themselves.
 */
export const HOTEL_ORIGIN_X = -600;
/**
 * Nudged +`LOBBY_FOYER_GROWTH` (17 August 2026 — the lobby's own foyer/hall
 * regrow): `LOBBY.halfZ` grew by the same amount so the entrance foyer could
 * hold two visible wall paintings again (issue #271's original fix had left
 * it with none). See {@link LOBBY_FOYER_GROWTH}'s own doc in `layout.ts` for
 * the arithmetic — moving the origin **and** growing the half-extent by the
 * same amount is what keeps the north wall, the mezzanine and everything
 * north of the foyer/hall partition at *exactly* the world position they
 * were already built and proven at (`check:nav-routes`), while a foyer
 * fixture's own *local* z shifts by that same amount again to end up twice
 * as far from the lift in world terms. 260 m of clearance to the next room
 * either side swallows a shift this size without comment.
 *
 * **The `+ 7` here must equal `LOBBY_FOYER_GROWTH` exactly.** It cannot be
 * written as `600 + LOBBY_FOYER_GROWTH` — `layout.ts` imports *from* this
 * file, so the reverse import would cycle — which makes this the one
 * legitimate case of CLAUDE.md's "two definitions" trap in this feature: a
 * mismatch is not silent, though. It moves the north wall (`check:nav-routes`
 * fails hard, not quietly, because that suite proves exact world positions
 * for the mezzanine's connectors) rather than degrading gracefully, so a
 * drift here is caught at the next build, not found by a child.
 *
 * **The trailing `+ 6` is the same trap a second time**, added 18 August
 * 2026 for issue #280's reception room: it must equal `RECEPTION_ORIGIN_SHIFT`
 * (`layout.ts`, `= RECEPTION_ROOM_DEPTH / 2`) exactly, for the same
 * unavoidable reason (the reverse import still cycles). Shifting the origin
 * without this term moved the room's own outer walls but left the mezzanine,
 * the stairs and every hand-placed hall fixture standing exactly where they
 * were — `check:hotel` caught it (a wall sconce hiding standable floor with
 * nothing fading it) before `check:nav-routes` had to.
 */
export const HOTEL_LOBBY_Z = 600 + 7 + 6;
export const HOTEL_BREAKFAST_Z = 860;
export const HOTEL_CORRIDOR_Z = 1120;
export const HOTEL_SUITE_Z = 1380;
/**
 * Two more floors a child can actually press a button for — Jim, 7 August
 * 2026: *"you should be able to go to certain other floors with their own
 * schemes."* Floor 12 is the garden floor and Floor 33 the ocean floor
 * (`world/hotel/layout.ts` owns what they look like).
 *
 * **Same 260 m step as every room above**, continuing the one axis: the
 * spacing is what keeps a room's warm fill (`hotel/lighting.ts`'s 34 m
 * `POOL_DISTANCE`) and its play boundary (`HOTEL_PLAY_RADIUS`, 24 m) from
 * ever reaching its neighbour, and `spaces.ts`'s 70 m room radius from ever
 * matching two rooms at once. A floor added at any other spacing would be a
 * floor that quietly lights the one next door.
 */
export const HOTEL_GARDEN_Z = 1640;
export const HOTEL_OCEAN_Z = 1900;
/** The rooms' shared floor level. Terrain out there is ~-16 m; a flat plate
 * at zero keeps every hotel Y a plain human number. */
export const HOTEL_FLOOR_Y = 0;
/**
 * Soft play boundary radius inside any hotel room.
 *
 * **24 → 30, 18 August 2026**, issue #280's reception room: `LOBBY`'s own
 * far corner (`±halfX, +halfZ` = `±13, 25.4`) is now `√(13² + 25.4²) ≈
 * 28.5 m` from the room's origin — past the old 24 m boundary entirely, so
 * the front door itself (dead centre of that far wall, 25.4 m out) sat
 * outside the circle `Hotel.boundTo` clamps her to. She could never reach
 * it: every one of `check:hotel`'s front-door portal walks failed, silently
 * clamped short of the doorway band on every phase and stride, until this
 * was raised to give the new, deeper `LOBBY` room-real headroom (30 m, ~1.5
 * m of margin outside the actual 28.5 m corner) rather than the bare
 * minimum. Every other hotel room's own far corner is well inside even the
 * old 24 m, so this only ever *widens* their boundary — still nowhere near
 * `spaces.ts`'s 70 m room-matching radius or the 260 m spacing between
 * rooms (`HOTEL_GARDEN_Z`'s own doc).
 */
export const HOTEL_PLAY_RADIUS = 30;

/** Radius of the interior's soft boundary, mirroring GARDEN_PLAY_RADIUS. */
export const INTERIOR_PLAY_RADIUS = 46;

/**
 * **The Library's reading room (#716) — its own disjoint space, at its own far
 * origin.** The same trick as the castle's floors and the hotel's rooms: the
 * door is a teleport, and the room is bigger on the inside (36 x 26 m behind
 * an 18 x 14 m facade).
 *
 * The one quadrant no other space uses. Measured against every origin that
 * exists, centre to centre: the garden (0, 0) 849 m, the Reptile House's hall
 * (600, -600) 1200 m and its forecourt (600, -900) 1237 m, the hotel lobby
 * (-600, 613) 1213 m, castle floor 0 (600, 600) 1697 m. Every one is far past
 * {@link FOG_FAR} (258 m) plus both spaces' own reach (the park's boundary is
 * ~120 m out; a space's `spaceAt` radius is 70 m), so nothing of one space is
 * ever drawn from another, and no light pool, play boundary or `spaceAt`
 * radius can reach a neighbour. Small enough that single-precision positions
 * stay exact to a millimetre, which is the same ceiling the castle's 600 was
 * chosen under.
 */
export const LIBRARY_ORIGIN_X = -600;
export const LIBRARY_ORIGIN_Z = -600;
/** The reading room's floor level: a flat plate at zero, like every room's. */
export const LIBRARY_FLOOR_Y = 0;

/**
 * Number of walkable castle floors: **three**, and they are not stacked.
 *
 * Jim, 29 August 2026: *"the castle also has too many floors and the floors
 * aren't distinct enough … Maybe just three — mall on the floor, something
 * else in the middle, and the roof."* So floor 0 is the mall, floor 1 the
 * great hall and floor 2 the roof garden, and each is **its own space at its
 * own origin** — `world/building/floors.ts` is the table, and the only reason
 * the count also lives here is that `core/constants.ts` may not import from
 * `world/`.
 *
 * There were five until 30 August. Two of the three the family lost were
 * mall-like floors of scattered shops; what they got back is three floors that
 * each mean something, which was the whole of #380's argument.
 */
export const BUILDING_FLOOR_COUNT = 3;

/**
 * Floor-to-floor rise in metres.
 *
 * Still meaningful after the split, but for a **smaller** reason than before:
 * the floors no longer stack, so nothing is at `k * BUILDING_FLOOR_HEIGHT` any
 * more. It survives as the storey height the walls, glass band and window rows
 * are built to, and as the rise the lift's indicator counts through.
 */
export const BUILDING_FLOOR_HEIGHT = 3.6;

/** How far the ground floor sits above the highest terrain under the footprint. */
export const BUILDING_PLINTH = 0.3;

/** Thickness of a deck slab, and of the perimeter wall. */
export const BUILDING_SLAB = 0.3;
export const BUILDING_WALL_THICKNESS = 0.45;

// ------------------------------------------- the castle's corner turrets
//
// These live here, beside `BUILDING_HALF_X/Z` and the wall thickness they are
// measured from, because **"how far does the castle reach?" must have exactly
// one answer** and three very different places need it: the drawn masonry, the
// collider that makes it solid, and the park layout that has to leave room for
// it. Issue #549 is what that costs when it does not — the turrets stand
// outside the 24 x 18 footprint rectangle, so the collision world did not know
// they existed (a child walked through them) *and* the layout solver did not
// either (on three of the sixteen pool seeds it put the castle's own doormat
// inside one).
//
// `core/constants.ts` imports nothing, which is the property that makes it the
// only possible home: `building/layout.ts` imports `parkLayout`, so neither
// `parkLayout` nor `parkManifest` can import it back without a cycle.

/** A turret shaft's radius at the top of its taper. */
export const TOWER_RADIUS = 2.05;
/** How much wider the shaft is at its foot than at its top. */
export const TOWER_BASE_FLARE = 1.08;
/** How far the conical roof oversails the shaft it sits on. */
export const TOWER_ROOF_OVERHANG = 0.4;

/**
 * **How wide a turret's shaft is at its foot** — the one owner of the number,
 * read by the drawn mesh, by `CASTLE_TOWERS` and by the collider.
 *
 * Writing #549's collider found this being computed in **three** separate
 * places, with the mesh not reading the solid at all. They agreed only because
 * three copies of one expression were typed identically, one edit away from a
 * re-flared turret moving the drawn stone while the collider stayed put.
 *
 * This is the first collider landing under `ART_DIRECTION.md` §7's Collider
 * row. The rule generalises: **the solid publishes its radius, and the geometry
 * and the collision both ask it.** And for a faceted solid of revolution the
 * collider takes the **circumradius** — the shaft is a 16-segment cylinder and
 * a 16-gon's flats sit at `cos(pi/16)` = 0.98079 of it — so a circular collider
 * is at most 43 mm proud of a flat face and never sits *inside* drawn stone.
 */
export const CASTLE_TURRET_BASE_RADIUS = TOWER_RADIUS * TOWER_BASE_FLARE;

/**
 * **Where the four turrets stand, relative to the castle's centre.**
 *
 * Half a wall thickness outside each corner of the footprint rectangle, which
 * is exactly why they escape it. Read by `CASTLE_TOWERS` (which adds the
 * building's world centre) and by the park manifest's own footprint, so the
 * layout solver knows the castle is not the rectangle it looks like.
 */
export const CASTLE_TURRET_CORNERS: readonly (readonly [number, number])[] = [
  [-(BUILDING_HALF_X + BUILDING_WALL_THICKNESS / 2), -(BUILDING_HALF_Z + BUILDING_WALL_THICKNESS / 2)],
  [BUILDING_HALF_X + BUILDING_WALL_THICKNESS / 2, -(BUILDING_HALF_Z + BUILDING_WALL_THICKNESS / 2)],
  [-(BUILDING_HALF_X + BUILDING_WALL_THICKNESS / 2), BUILDING_HALF_Z + BUILDING_WALL_THICKNESS / 2],
  [BUILDING_HALF_X + BUILDING_WALL_THICKNESS / 2, BUILDING_HALF_Z + BUILDING_WALL_THICKNESS / 2],
];

/**
 * **How wide a turret is**, for anything that has to keep out of one — a
 * collider, a keep-out disc, a bench scatter, the offset that pushes the roof
 * garden's turrets clear of its paving, and the castle's plot reach below.
 *
 * The cone oversails the shaft, and the cone is what a child's hat meets when
 * she walks up to a turret, so the wider of the two is the honest answer.
 * Derived rather than typed for the reason everything round here is: a turret
 * that grows must take its keep-out with it.
 */
export const CASTLE_TURRET_FOOTPRINT_RADIUS = Math.max(
  CASTLE_TURRET_BASE_RADIUS,
  TOWER_RADIUS + TOWER_ROOF_OVERHANG,
);

/**
 * **How far the castle reaches from its plot's centre, on any placement** —
 * the 'building' entry's `boundingRadius` in `world/parkManifest.ts`, which
 * every path, scatter and solver spacing plans around.
 *
 * It used to be typed there (19.3, "the castle's own masonry reaches 19.0
 * exactly"), a second definition of the castle's size kept in step by hand,
 * and it was wrong on every shipped seed: once `check:park`'s `anchor.reach`
 * measured vertices instead of mesh centres, the drawn turret shafts reached
 * 20.13–20.69 m across seeds 0..15 (25 Sep 2026). The number it missed is the nudge: the castle stands
 * {@link BUILDING_CENTRE_NUDGE} off its plot centre, towards the park middle,
 * on a bearing that depends on where the plot lands, while its axes never
 * turn (`CASTLE_FRAME` is built at bearing 0). So on some placement the nudge
 * points straight down a turret's diagonal, and the reach is the plain sum:
 * the nudge, the turret's centre from the castle's ({@link CASTLE_TURRET_CORNERS}),
 * and the turret's widest radius. 3.54 + 15.32 + 2.45 = 21.31 m.
 *
 * This is the bound in the plan frame the radius is read in (a drawn point
 * unleant onto its own foot — `unplaceFromSphere`): the castle stands plumb
 * on its own centre and everything above the ground only projects inwards
 * from there, so no drawn point's foot is further out than this. Measured
 * across the sixteen shipped seeds the furthest foot is the turret shaft's.
 */
export const CASTLE_PLOT_REACH =
  BUILDING_CENTRE_NUDGE +
  Math.max(...CASTLE_TURRET_CORNERS.map(([x, z]) => Math.hypot(x, z))) +
  CASTLE_TURRET_FOOTPRINT_RADIUS;

/**
 * Height of the solid painted wall; a band of glass fills the gap up to the
 * deck above.
 *
 * This number is the whole look of the building. Too low and the tower reads as
 * a grey glass office block; too high and the 38° camera cannot see over the
 * near wall into the floor you are standing on. Just over two metres loses about
 * 2.8 m of the eighteen-metre-deep floor plate, which is a fair trade.
 */
export const BUILDING_PARAPET = 2.15;

/** The biggest step the player can walk up without jumping. */
export const BUILDING_STEP_UP = 0.62;

/** Seconds for a floor to fade out / in when the cutaway view changes. */
export const BUILDING_FADE_SECONDS = 0.22;

/** Seconds the iris takes to close, and to open again, on a space change. */
export const IRIS_CLOSE_SECONDS = 0.28;
export const IRIS_OPEN_SECONDS = 0.42;

/**
 * How much faster the world runs while a stair ride is carrying you.
 *
 * Fast enough that four metres of switchback is over before a six-year-old
 * wonders what is happening, slow enough that the walk cycle still reads as
 * walking rather than as a glitch.
 */
export const STAIR_RIDE_TIME_SCALE = 3.5;

/** Seconds the fast-forward whoosh takes to fade in and out. */
export const STAIR_RIDE_FADE_SECONDS = 0.18;

/** Launch speed off the trampoline, first bounce and hardest bounce (m/s). */
export const TRAMPOLINE_MIN_LAUNCH = 9;
export const TRAMPOLINE_MAX_LAUNCH = 17;

/**
 * Glass lift: metres per second.
 *
 * Was 2.4 with a 3.2-second dwell at every floor, and the lift trundled up and
 * down on its own whether anybody wanted it or not — which is how a child at
 * the ground floor could end up waiting the best part of half a minute for a
 * car that was sitting on the roof. The family's ruling is "it comes quickly;
 * never make a child wait" (GAME_DESIGN.md, "Riding the lift"), so it now sits
 * still until it is called and then comes non-stop at this speed: the whole
 * four-storey height in about two seconds, which is quick enough not to be a
 * wait and slow enough that you can still watch the park slide past the glass.
 */
export const LIFT_SPEED = 7;

/** Seconds the character takes to step into the car, and to step back out. */
export const LIFT_BOARD_SECONDS = 0.5;

/** Escalator carry speed, metres per second along the ramp. */
export const ESCALATOR_SPEED = 1.1;

/** How fast you travel down a slide, in metres of spline per second. */
export const SLIDE_SPEED = 12;

/**
 * Number of squishy balls in the ball pit. Four-plus times the old
 * spring-based pit's count — comfortably inside the per-frame physics budget
 * on a desktop core with the AABB/MTV solver (see `BallPit.ts`).
 */
export const BALL_PIT_COUNT = 900;

// ----------------------------------------------------------------- camera

// `CAMERA_IS_ORTHOGRAPHIC = true` stood here until 11 September 2026, when Jim
// ruled *"ALL cameras EVERYWHERE perspective."* It is deleted rather than set
// to `false`, because **nothing in the game ever read it** — it was cited only
// in prose, which is the worst possible shape for a fact: a second definition
// of the projection that no code could contradict and no check could catch
// going stale. `IsoCamera` builds the rig and is the only owner of what it is.
// The pitch and the yaw below are unchanged; only the projection moved.

/** Downward pitch of the camera in degrees. Theme Park sat around 35–40°. */
export const CAMERA_PITCH_DEGREES = 38;

/**
 * The camera's one and only compass angle, in degrees (45° gives the classic
 * iso diamond). Fixed for the life of the app.
 *
 * This is also the yaw everything else in the park turns to face: the camera
 * looks back down this same diagonal, so a sign, a shop counter or a stall
 * awning authored at roughly this angle reads its painted face square-on
 * rather than edge-on. See ARCHITECTURE.md, "One camera angle, forever".
 */
export const CAMERA_YAW_DEGREES = 45;

/**
 * The exact yaw a camera-facing thing turns to — `CAMERA_YAW_DEGREES` in
 * radians, dead down the camera's own diagonal, and nothing else (issue
 * #269). Before this, a sign or a counter's yaw was drawn per plot from a
 * random range and then rescaled again for a booth's counter — two more
 * numbers that only ever *approximated* "faces the camera" instead of
 * stating it. One owner: `parkLayout.ts`'s solver gives every entry this
 * exact yaw, `stallPlacement.ts`'s face-paint stall and `ferrisKiosk` read
 * it the same way, and nothing else defines its own approximation.
 */
export const CAMERA_FACING_YAW = (CAMERA_YAW_DEGREES * Math.PI) / 180;

/**
 * Vertical world-units visible at default zoom (orthographic frustum height).
 *
 * Was 22, which put a 1.86 m character at 8% of the screen — the park read as a
 * plain with a speck in it, and the family said so. At 15 the (now 2.12 m) kid
 * fills about 14% of the height, the fountain and the nearest walls are properly
 * in shot, and you can see the paint on things. Anything below about 13 and the
 * building stops fitting on screen when you walk up to it.
 */
export const CAMERA_VIEW_HEIGHT = 15;

/**
 * The narrowest the view is ever allowed to get, in world metres across.
 *
 * The frustum is driven by its *height*, so on a portrait phone (aspect ≈ 0.46)
 * the width falls out at less than half of it — at CAMERA_VIEW_HEIGHT alone a
 * phone would see under 7 m of park and the player would be walking down a
 * letterbox. This is a floor, not a target: on any landscape screen the height
 * already wins and this number does nothing.
 */
export const CAMERA_MIN_VIEW_WIDTH = 11;

/**
 * **Half the view's height in world metres at zoom 1, for a given aspect — the
 * one owner of the framing formula.**
 *
 * Height-led framing with a minimum width: the height wins on any landscape
 * screen, and {@link CAMERA_MIN_VIEW_WIDTH}'s floor takes over on a portrait
 * phone, where it makes the view *taller* rather than stretching anything.
 * The half-height at an arbitrary zoom is this divided by that zoom.
 *
 * **Why it is a function here rather than a line inside `IsoCamera`.** It had
 * two definitions: `IsoCamera.frustumBase()` and a hand-copied `Math.max` in
 * `world/tapSpacing.ts`, whose comment promised the tap radius "follows
 * automatically" when the camera framing changes. It did not follow
 * automatically — it followed because two places happened to still agree, which
 * is the single most common bug in this repo (CLAUDE.md, "Two definitions of one
 * thing, kept in step by hand"). Whoever changes the framing now changes it
 * once.
 *
 * The cost of the drift, had it happened, was not cosmetic: `tapSpacing` sizes
 * the world-space radius by which a child's tap is allowed to miss what she
 * aimed at, so a stale copy would have quietly mis-sized every interact zone on
 * a phone while every check stayed green.
 */
export function cameraViewHalfHeight(aspect: number): number {
  return Math.max(CAMERA_VIEW_HEIGHT / 2, CAMERA_MIN_VIEW_WIDTH / 2 / aspect);
}

/**
 * Zoom bounds. Rebalanced around the closer default: the old 0.55 floor now
 * means "a bit further out", so it drops to 0.42 to keep a proper overview, and
 * the ceiling rises because a close-up of a character is worth having now that
 * there is something to look at up close.
 *
 * Raised again, 2.4 → 4.6, for `world/KeychainShop.ts`'s locked view: Jim's
 * "character and stall both fit with only a small gap" framing for that shot
 * needs a closer view than a person standing in the open park was ever framed
 * at, and that view drives the camera through this same clamped
 * `setZoomTarget`, not a bypass of it — so the general ceiling had to rise to
 * let it through rather than silently capping the shot short. The side effect —
 * a player can now pinch/scroll a little closer everywhere, not only in this
 * one view — is the same trade the previous rise already made, in the same
 * direction.
 *
 * **And again, 4.6 → 5.5 (#418), for the same reason as last time.** That
 * keyring view no longer holds a constant: `KeychainShop.viewZoom` derives its
 * zoom from what has to be in shot and from how far apart the keyrings must
 * stay for a fingertip, per viewport. On a **landscape phone** — 844 × 390, so
 * only 390 pixels of height to spread the rack across — that came out at
 * **5.192**, and 4.6 was silently capping it: the shot still rendered, and the
 * two closest keyrings cleared a fingertip by 0.006 m, which is not clearance,
 * it is a coincidence. `check:keyring-view` measures that margin on every
 * viewport, so this ceiling is now load-bearing in a way it can be *seen* to
 * be — raise the demand past this and the check says so instead of the shot
 * quietly getting worse.
 *
 * Note the shape of the argument, because it is the general one: a derived
 * framing cannot be allowed to run into a hand-set clamp without something
 * noticing. Either the clamp rises or the check goes red; what must not happen
 * is the third thing, where the clamp wins and nobody hears about it.
 */
export const CAMERA_ZOOM_MIN = 0.42;
export const CAMERA_ZOOM_MAX = 5.5;
/**
 * **How tight a composed shot may frame** — above {@link CAMERA_ZOOM_MAX},
 * which stays the pinch's and the wheel's: a close-up chosen for her is not a
 * zoom she can reach for everywhere. Only a shot that asks to fill its frame
 * (`ShotRules.fill`) goes past the pinch's ceiling; every other shot is still
 * held to it by its own solver. The claw machine's case asks 8.0–9.3 on a
 * 1280×800 screen (#825, measured), and an eye that would need more than this
 * is turned down, never clamped short.
 */
export const CAMERA_SHOT_ZOOM_MAX = 10;
export const CAMERA_ZOOM_STEP = 0.16;

/** Distance the camera sits back from its target (affects clipping only). */
export const CAMERA_DISTANCE = 90;

/** Smoothing half-life in seconds for the camera following the player. */
export const CAMERA_FOLLOW_HALF_LIFE = 0.16;

/** Camera looks slightly ahead of the player, in metres per unit of speed. */
export const CAMERA_LOOK_AHEAD = 0.16;

/**
 * **Where the follow camera keeps her on screen, whatever happens** (#790) —
 * fractions of the frame from its top-left: her feet never lower than `feet`
 * of the way down, her head never higher than `head`, and neither further from
 * the middle than `side` of the half-width.
 *
 * Jim, 2 December 2026: *"it is much to easy while walking around for the
 * player to end up on the bottom edge of the screen."* The follow itself keeps
 * her within a few percent of the middle at zoom 1 — measured in every
 * direction, by key and by tap, on a desktop and an iPhone — so this is not the
 * framing, it is the **floor under it**: `IsoCamera` measures her feet and head
 * against the live frame every frame and moves the camera with her the moment
 * either would cross. It only ever bites on what the follow cannot see coming:
 * a fall, a steep ramp, the closest zoom.
 *
 * The numbers, and why:
 * - **feet 0.80** — the bottom fifth of a phone is not park you can see her in.
 *   On a 390x844 iPhone the hop button stands 0.875rem + the home-indicator
 *   inset (34 px) off the bottom and is about 4rem tall, which with the 20 px
 *   root is the bottom 15%; Safari's own toolbar sits over the same strip. And
 *   walking towards the camera is walking *down* the screen, so whatever she
 *   is about to walk into is below her feet.
 * - **head 0.12** — the HUD's top row of pills, 0.75rem + the top inset.
 * - **side 0.80** — a tenth of the screen clear either side, the same idea
 *   across: she is never pressed against an edge.
 *
 * At the closest zoom on a wide screen she is 61% of the frame tall, so these
 * still leave her room: the band is 68% tall.
 */
export const CAMERA_FOLLOW_BAND = { feet: 0.8, head: 0.12, side: 0.8 } as const;

/**
 * **How far "drag to look around" (#419) may move her on screen** — the same
 * shape as {@link CAMERA_FOLLOW_BAND}, looser, because looking around *means*
 * moving the view off her. What it may never do is lose her: the leash used to
 * be {@link CAMERA_LOOK_MAX_DISTANCE} metres alone, and a half-screen drag down
 * a portrait phone put her feet at 1.17 of the screen's height — off the bottom
 * — for the three seconds before the view comes back, walking or not (#790).
 * Bounded by this as well, she stays in shot, all of her, every time.
 */
export const CAMERA_LOOK_BAND = { feet: 0.9, head: 0.06, side: 0.9 } as const;

// ------------------------------------------------- drag to look around (#419)

/**
 * How long after the last drag before the camera comes back to her, in seconds.
 *
 * **Jim's number**, 31 August 2026: *"after about 3s of not swiping/dragging it
 * should return to your character"*. Counted in frame `dt` inside
 * `IsoCamera.update`, deliberately — not off `performance.now()` and not off an
 * event clock either. There is no gesture being *measured* here (that is
 * `tapGesture.ts`'s job, on `event.timeStamp`); this is "how much game has gone
 * past", and the frame loop is the only honest source for that. It also means
 * the delay cannot be skewed by a busy frame the way a wall-clock reading of a
 * late-delivered event can.
 */
export const CAMERA_LOOK_RETURN_DELAY = 3;

/**
 * Smoothing half-life, in seconds, for the return journey.
 *
 * The same `damp()` the follow-cam itself uses, just far lazier than
 * {@link CAMERA_FOLLOW_HALF_LIFE}'s 0.16 s — the follow is chasing a child who
 * is *walking*, and has to keep up; this is a view drifting home with nothing
 * to catch. At 0.45 s the offset is half gone in half a second and visually
 * settled in about two, which reads as the park easing back rather than
 * snapping. Exponential rather than a spring on purpose: a spring overshoots,
 * and a camera that sails past her and rocks back is exactly the "snapped"
 * feeling this is meant to avoid.
 */
export const CAMERA_LOOK_RETURN_HALF_LIFE = 0.45;

/**
 * The furthest the view may be dragged from her, in metres.
 *
 * The default framing is {@link CAMERA_VIEW_HEIGHT} = 15 m tall on a wide
 * screen and ~24 m on a 390 x 844 portrait phone (where
 * {@link CAMERA_MIN_VIEW_WIDTH}'s floor bites and grows the view instead). 18 m
 * therefore buys about one whole screen of park in any direction — enough to
 * genuinely look around the corner, and little enough that she is never so far
 * from her own character that the return feels like a journey. It is a leash,
 * not the only one: the panned focus is *also* clamped inside the play bounds
 * of the space she is in, which is what stops the castle's floors showing each
 * other's void (see `IsoCamera.setLookBounds`).
 */
export const CAMERA_LOOK_MAX_DISTANCE = 18;

// -------------------------------------------------------------- day/night

/**
 * Real-time seconds for one complete in-game day. Kept short so testers see a
 * sunset without waiting around. Bump this up for "real" play.
 */
export const DAY_LENGTH_SECONDS = 150;

/** Normalised time of day the game starts at (0 = midnight, 0.5 = noon). */
export const DAY_START_TIME = 0.34;

/** Normalised time when fairy lights switch on / off (dusk, dawn). */
export const FAIRY_LIGHT_ON = 0.735;
export const FAIRY_LIGHT_OFF = 0.245;

/**
 * **The park's real lights are switched on above this much glow** (0–1, the
 * `nightFactor` `World` hands the lamps and the fairy lights) — and only by
 * it: every one of them is visible exactly when the glow is above this, and
 * dimmed, never hidden, for any other reason.
 *
 * That is what makes the park's lighting **two states and no more** — its
 * real lights all off, or all on — and the number of lights is part of every
 * shader program's key, for every material. The lamp pool used to hide a light
 * as it was handed from one lamp to the next, so the count wandered between
 * nine and ten point lights all night as she walked, and each count it reached
 * linked a fresh program for everything in sight (`boot/shaderWarmup.ts`).
 * `World.parkLightings` is the warm-up's copy of these two states — asked of
 * the lights themselves, not kept beside them.
 */
export const PARK_LIGHTS_ON_ABOVE = 0.02;

// ---------------------------------------------------------------- renderer

/** Device pixel ratio is clamped to this to keep 60fps on laptops. */
export const MAX_PIXEL_RATIO = 2;

export const SHADOW_MAP_SIZE = 2048;

/**
 * Half-extent of the sun's shadow frustum; it follows the player.
 *
 * Tightened from 34 alongside the closer camera. The same 2048² map now covers
 * 52 m instead of 68, so every shadow edge in shot got about 30% crisper for
 * free — which matters more now that you can see individual toys.
 */
export const SHADOW_AREA = 26;

/**
 * The render layer for things drawn **on top of the finished frame**.
 *
 * One customer so far: the ferris wheel's gondola, which the camera sits
 * inside, and which a twelve-metre cloud puff would otherwise be drawn in front
 * of while the ride flies through it (`world/ferrisWheel/FerrisWheelRide.ts`'s
 * `drawsCarInFront`). `Game.render` draws the world, clears the depth buffer,
 * and draws this layer again over the top.
 *
 * **Anything that lights such an object has to be on this layer too.** three.js
 * skips every object the camera's layers exclude, and a light is an object — so
 * a second pass on a layer with no lights on it renders pure black, which is
 * exactly what the first attempt did. `DayNight` enables it on all four of its
 * lights for that reason; a light that ever needs to reach a viewmodel must do
 * the same.
 *
 * Because the lights are on both layers, a viewmodel object moves **onto** this
 * layer rather than adding it: left on layer 0 as well it is drawn twice a
 * frame, once in the world pass and again over the top of itself.
 */
export const VIEWMODEL_LAYER = 1;

/**
 * Strength of the cool fill light, as a fraction of the key.
 *
 * The third light in the rig the art was authored and approved under
 * (ART_DIRECTION.md §6): hemisphere key, warm directional sun, cool opposite
 * fill. Under toon shading the ramp handles *shape* and the fill handles
 * *colour temperature on the shadow side* — without it the shadow band falls
 * back on the hemisphere's green ground bounce alone and skin goes grey-green.
 * 0.24 matches the gallery's 0.55-against-2.35. It casts no shadow, so it is
 * one extra light and no extra draw calls.
 */
export const FILL_LIGHT_RATIO = 0.24;

/**
 * Fog distances.
 *
 * Careful: fog is measured from the *camera*, and an orthographic rig parks its
 * camera CAMERA_DISTANCE away from the action. So these are offsets from that,
 * not from the player — otherwise the entire park sits inside the fog and the
 * whole game turns milky.
 */
export const FOG_NEAR = CAMERA_DISTANCE + 42;
export const FOG_FAR = CAMERA_DISTANCE + 168;

/**
 * Fog distances at midnight, interpolated towards by `nightFactor`.
 *
 * The family asked for "a dark fog so distant items are less visible while the
 * foreground is well lit by street lamps" — the point is the *contrast*, near
 * ground bright under the lamps and distance falling away into darkness.
 *
 * Expressed as offsets from CAMERA_DISTANCE for the same reason the daytime
 * pair are, and read the same way: by day the park fades between 42 m and
 * 168 m from the action, at night between 8 m and 50 m. Night fog used to be
 * the daytime distances scaled by 0.7 and 0.72, which put full fog 96 m out —
 * further than the far side of the park, so it never actually did anything.
 *
 * Both numbers were settled on screen at midnight rather than reasoned out,
 * after trying four pairs:
 *
 * - **`near` is exactly `CAMERA_DISTANCE`**, which is to say the fog starts at
 *   the player and everything nearer the camera than she is stays perfectly
 *   clear. Pulling `near` closer than this (86, and 78) put the child herself
 *   inside the haze, which looks like a mistake rather than like weather.
 * - **`far` is +32**, not the +50 first tried. The camera looks down at 38°,
 *   so a screenful of ground spans about 46 m of camera depth at the furthest
 *   zoom-out and only about 19 m at the default zoom. +50 put full fog beyond
 *   anything ever on screen and the distance barely darkened at all; +16 (the
 *   78/106 pair) swallowed the fountain plaza and the stalls whole. +32 lands
 *   the far plane just past the top of the frame: the treeline and the far
 *   side of the park go to darkness, the plaza is still legible as a place,
 *   and the ground the player is standing on is untouched.
 */
export const NIGHT_FOG_NEAR = CAMERA_DISTANCE;
export const NIGHT_FOG_FAR = CAMERA_DISTANCE + 32;

// ------------------------------------------------------------------ input

/** Radial dead-zone applied to gamepad sticks. */
export const GAMEPAD_DEADZONE = 0.22;

/** Threshold above which a trigger/analogue button counts as pressed. */
export const GAMEPAD_BUTTON_THRESHOLD = 0.5;

// ------------------------------------------------------------------- loop

/** Frame delta is clamped to this many seconds to survive tab-switching. */
export const MAX_FRAME_DELTA = 1 / 12;

/**
 * The furthest the player can move in a single integration step, in metres: a
 * flat-out sprint through the longest frame the loop will ever hand out.
 *
 * 0.93 m — **wider than any garden wall's whole footprint**, which is why
 * `CollisionWorld.resolveMovement` exists and why `Player` moves in sub-steps
 * rather than one leap. `CollisionWorld.checkSubstepBudget` is handed this
 * number at boot and complains if the park has grown something too thin for
 * it to be walked into safely.
 */
export const PLAYER_LONGEST_STEP = PLAYER_MAX_SPEED * PLAYER_SPRINT_MULTIPLIER * MAX_FRAME_DELTA;

/**
 * Half-life, in seconds, of the exponential damp `Player.update` runs the
 * character's height through so walking the gentle hills is not jittery.
 *
 * **It used to decide how steep a slope the game could have. Since #358 it does
 * not, and that is the point of the fix.** `Player.update` handed
 * `this.position.y` — the *damped, lagging* height — to the ground sampler, and
 * `WalkSurfaces.sample` will not return a surface more than
 * {@link BUILDING_STEP_UP} above what it is asked from. Climbing steadily the
 * damp never catches up: it keeps `2^(-dt / this)` of the gap each frame, so at
 * a clamped {@link MAX_FRAME_DELTA} the lag settled at 0.309x the per-frame
 * climb, and a sprinting child had to clear her own climb *plus* that lag — a
 * third of her step-up allowance spent on a smoothing filter.
 *
 * `Player` now keeps `groundHeight`, the surface she is actually standing on,
 * and asks the sampler from **that**. This half-life is once again only what it
 * says it is: how smoothly she is *drawn*, and it is no longer read by anything
 * that decides what the park may build — {@link SPRINT_PEAK_GRADE_BUDGET} was
 * a `Math.pow` away from this number until #358 and is now a frozen literal,
 * precisely so that changing this cannot re-plan a bridge behind your back.
 *
 * **It is still a feel change on a physics value, so measure it.** A longer
 * half-life makes her height lag further behind the ground, which is visible on
 * the steep bits and shows up in `npm run check:deck-fallthrough` as a changed
 * `true-surface reference only` row — that row is the one that still depends on
 * this. The ceiling of the shipping configuration does not.
 */
export const PLAYER_HEIGHT_DAMP_HALF_LIFE = 0.04;

/**
 * Drop further than this below the surface under your feet and you start
 * falling.
 *
 * One owner: `Player` and `NpcCharacter` each used to declare their own
 * identical copy, and `test/procgen/invariants.ts` needs the same number to
 * decide whether losing a bridge deck actually drops a child or merely sets
 * her down on the ground that was already under it.
 */
export const FALL_THRESHOLD = 0.5;

/**
 * **The steepest slope a sprinting child can climb without losing the surface
 * under her** — the ceiling every walkable ramp in the park is built to.
 *
 * ### What this number was, and why it is no longer the truth (#358)
 *
 * It used to be **0.512**, and that figure was the shape of a bug rather than a
 * fact about ramps. `Player` sampled the walking surface once per frame, at the
 * end of the whole frame's movement, asked from her *damped* height: so the
 * whole of one clamped frame's climb ({@link PLAYER_LONGEST_STEP}) had to fit
 * inside {@link BUILDING_STEP_UP} **plus** the damp's 0.309x lag, giving
 * `0.62 / 1.309 / 0.925` = 0.512. Past it a sprinting child fell through the
 * deck she was running across, and real browser QA watched it happen.
 *
 * That is fixed. The ground sample now rides the same sub-steps
 * `CollisionWorld.resolveMovement` already cut lateral movement into, and is
 * asked from the surface she is standing on rather than the damped height she
 * is drawn at. **Measured** by `scripts/measure-deck-fallthrough.mts` — real
 * `WalkSurfaces.sample`, 27 gradients x 5 frame rates x 64 start phases x
 * walk/sprint x up/down, against a control that reproduces the old behaviour:
 *
 * ```
 *   neither (as shipped before #358)   0.512
 *   sub-stepping only                  0.512
 *   true-surface reference only        0.670
 *   both (what ships now)              1.670
 * ```
 *
 * **Sub-stepping alone buys nothing**, and that is worth knowing before anyone
 * reverts the half that looks redundant: asked from the damped height, every
 * sub-step asks from the *same frozen number*, so the last one lands where the
 * single end-of-frame sample landed and answers identically. The two fixes are
 * interdependent, not additive.
 *
 * 1.670 matches the derived prediction of 1.676 — `BUILDING_STEP_UP` over the
 * worst sub-step (0.370 m, at 15 fps, against the park's thinnest 0.18 m
 * collider). The **park-independent floor**, if the park ever contained nothing
 * thin enough to force a sub-step at all, is `BUILDING_STEP_UP /
 * PLAYER_LONGEST_STEP` = **0.670** — still above the old ceiling, because the
 * damp lag no longer eats a third of the allowance.
 *
 * ### Why the value is still 0.512
 *
 * Because {@link MAX_RAMP_GRADIENT} is derived from it, and raising it re-plans
 * **every bridge on every seed** — more crossing sites prove out, `paths.ts`
 * reroutes, and the whole park's layout moves (measured on #349: crossing
 * counts changed on four of five seeds). That is a deliberate, separately
 * measured piece of work with real gameplay consequences, not a side effect of
 * a physics fix, so #358 deliberately leaves the number alone and only removes
 * the reason it had to be this low.
 *
 * **Whoever raises it**: the headroom is real and measured — anything up to
 * 0.670 is safe on any park whatever, and up to ~1.67 on this one — but re-run
 * `npm run check:deck-fallthrough` and the procgen invariants against the
 * geometry you actually end up with, because the safe ceiling is a function of
 * the park's thinnest collider and would fall if that ever got fatter.
 *
 * ### Why it is a frozen literal and not the arithmetic that produced it
 *
 * It used to be computed live:
 *
 * ```ts
 * const retention = Math.pow(2, -MAX_FRAME_DELTA / PLAYER_HEIGHT_DAMP_HALF_LIFE);
 * const lag = retention / (1 - retention);
 * return BUILDING_STEP_UP / (1 + lag) / PLAYER_LONGEST_STEP;
 * ```
 *
 * That arithmetic is **obsolete** — it models one ground sample per frame taken
 * from the damped height, and #358 made both halves of that untrue. Left live,
 * it was worse than merely wrong: it meant {@link PLAYER_HEIGHT_DAMP_HALF_LIFE},
 * a number whose entire remaining job is how smoothly the character is *drawn*,
 * still silently sized every ramp in the park. Nudging it from 0.04 to 0.06 for
 * feel would have moved this budget to 0.414 and `MAX_RAMP_GRADIENT` to 0.311,
 * re-planning every bridge on every seed as a side effect of an animation
 * tweak. Freezing it cuts that wire.
 *
 * The literal is the exact double the old expression produced, **not** a tidy
 * 0.512, and deliberately so: `MAX_RAMP_GRADIENT` feeds `SITE_RAMP_FLOOR`,
 * which is a *threshold* deciding whether a crossing site proves at all, so
 * even a 1e-4 rounding could flip a marginal site and silently re-plan a seed.
 * Frozen bit-identically, #358 provably changes no geometry anywhere.
 *
 * Change this number when you mean to change the park, and measure the bridges
 * when you do — that is issue #382's job, not something to arrive at by
 * arithmetic drift.
 *
 * ### This is a planner target, not a check's ceiling (#636)
 *
 * The note above used to warn that "this is the second place the old model is
 * written down" — `test/procgen/invariants.ts` recomputed the obsolete damp
 * arithmetic for itself and refused any ramp above 0.512. It no longer does:
 * that ceiling is now {@link SPRINT_LOCAL_GRADE_CEILING}, derived from what the
 * post-#358 sampler actually permits, and it lives beside this one so the two
 * can be read together. **The check being looser than the planner is correct**
 * — the park is *built* to 0.512 and *refused* above 0.670, and the gap is the
 * margin a generator is allowed to be conservative in.
 */
export const SPRINT_PEAK_GRADE_BUDGET = 0.5121075476046892;

/**
 * **The steepest slope a check may let stand** — the ceiling
 * `test/procgen/invariants.ts` refuses a built ramp above, as opposed to
 * {@link SPRINT_PEAK_GRADE_BUDGET}, which is the *target the planner aims at*.
 *
 * Two different jobs, and conflating them is what made this constant necessary
 * (#636). A planner target may be as conservative as you like — building
 * gentler than you have to costs nothing. A *check* may not: one that refuses
 * geometry the game in fact walks perfectly well is a check that will eventually
 * be argued down rather than believed, and one that recites an obsolete model in
 * its failure message teaches the next reader something untrue.
 *
 * ### The derivation, from the game and nothing else
 *
 * One clamped frame ({@link MAX_FRAME_DELTA}, 1/12 s — the ceiling the engine
 * itself clamps to, i.e. a slow phone) carries a sprinting child
 * {@link PLAYER_LONGEST_STEP} = 0.925 m of travel. Since #358 `Player` samples
 * the walking surface once per **collision sub-step**, asked from the surface
 * she is standing on — not once per frame from her damped, lagging draw height
 * — and `WalkSurfaces.sample` will not return a surface more than
 * {@link BUILDING_STEP_UP} above what it is asked from.
 *
 * So the climb one frame may make and still be sampled is `BUILDING_STEP_UP`,
 * over a horizontal run of at most `PLAYER_LONGEST_STEP`:
 *
 * ```
 * BUILDING_STEP_UP / PLAYER_LONGEST_STEP = 0.62 / 0.925 = 0.670
 * ```
 *
 * **That is not only derived, it is measured.** `measure-deck-fallthrough.mts`
 * (`pnpm run check:deck-fallthrough`) drives the real `WalkSurfaces.sample`
 * through 27 gradients x 5 frame rates x 64 start phases x walk/sprint x
 * up/down, and its `true-surface reference only` row — the configuration with
 * no sub-stepping help at all — reads **0.670**. The shipping configuration
 * reads 1.670, but that figure is a function of the park's thinnest collider
 * forcing a short sub-step, so it would fall if that collider ever got fatter.
 * **An invariant must lean on the park-independent floor, not on the park.**
 *
 * ### The old arithmetic this replaces, and why it had to go
 *
 * The invariant used to compute its own ceiling as
 * `BUILDING_STEP_UP / (1 + dampLag) / PLAYER_LONGEST_STEP` = 0.512 — the exact
 * expression {@link SPRINT_PEAK_GRADE_BUDGET}'s own note calls **obsolete**,
 * because #358 made both halves of its model untrue. It was the second place
 * that model was written down, and that note already asked for both to move
 * together. This is that move, for the check half only: nothing plans geometry
 * from this constant, so raising it re-plans **no** bridge on **any** seed.
 *
 * It is live arithmetic rather than a frozen literal for exactly that reason —
 * the freeze on `SPRINT_PEAK_GRADE_BUDGET` exists to stop a feel tweak silently
 * re-planning a park, and there is no park downstream of this one to re-plan.
 * If `BUILDING_STEP_UP` or the sprint speed ever changes, what a child can run
 * up changes with it and this should follow.
 *
 * ### It is a grade **in her own frame**, and that word is load-bearing
 *
 * The world is a sphere ({@link GROUND_SPHERE_RADIUS}), so a world-`y` rise
 * over a plan-distance run is *the grade plus the planet*: flat grass at r = 140
 * reads 1.140 that way, and the dome alone crosses 0.512 at about r = 100. A
 * grade compared against this number must therefore be measured as the rise
 * along the **local up at her foot** over the part of the step lying in that
 * point's own horizontal plane. `invariants.ts` carries controls that fail the
 * run if its measure ever stops doing that.
 *
 * **The sampler measures in the same frame (#643).** `WalkSurfaces.sample`'s
 * reach used to be literally world-`y` (`y + BUILDING_STEP_UP`), so the physics
 * that decides a fall-through spent the planet's own fall over each sub-step as
 * well as the ramp's rise, and this local-frame ceiling guarded a frame the
 * sampler did not use. The reach is now radial (`stepCeilingAt` in
 * `world/building/surfaces.ts`) and `Player` carries its sub-step reference at
 * her own distance from the planet's centre, so `BUILDING_STEP_UP` is spent on
 * local rise and nothing else. Measured by `scripts/measure-walk-reach.mts`,
 * and the two halves earn different things. **The carry** is what lifts the
 * steepest local grade a sprinting child keeps her footing on at r = 140 m
 * from 0.40 to 0.67 — a world-`y` reach with the carry reads 0.670 there too,
 * because along a ramp the carried reference is within centimetres of the
 * deck. **The radial reach** is what fixes the knee-high edges, where the
 * foot's lean multiplies the whole riser: on the canonical park 584 honest
 * step-ups refused and 55 over-tall ones admitted went to 0 and 0 — and it is
 * what `NavGrid` now agrees with pair for pair (`withinStep`).
 *
 * What still bends the figure far out is locomotion, not the reach: she moves
 * in plan, and climbing towards the park a plan metre is `1 / (cos θ − g sin θ)`
 * metres of ground. That is the walk metric's work (#621).
 */
export const SPRINT_LOCAL_GRADE_CEILING = BUILDING_STEP_UP / PLAYER_LONGEST_STEP;
