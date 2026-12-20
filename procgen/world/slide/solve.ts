import { CORRIDOR_RADIUS, CRUISER_AIR, CRUISER_DRAWN_LINE, CRUISER_OVERLAP, insideCastle, insideCastleLocal, type PlannedSlide } from '../../../src/world/slide/planned';
import { Vector3 } from 'three';
import {
  BALL_PIT_RADIUS,
  BALL_PIT_REACH,
  BALL_PIT_X,
  BALL_PIT_Z,
  BUILDING_CENTRE_X,
  BUILDING_CENTRE_Z,
  CASTLE_MASONRY_TOP,
  CASTLE_TOWERS,
  castleTowerSolids,
  type TowerSolid,
  distanceOutsideTowerLocal,
  facadeX,
  facadeZ,
  castleToWorld,
  worldToCastle,
} from '../../../src/world/building/layout';
import { CASTLE_DOORMAT_LOCAL } from '../../../src/world/building/frontDoor';
import {
  BUILDING_HALF_X,
  BUILDING_HALF_Z,
  BUILT_SOLID_MARGIN,
  EXIT_SPUR_WIDTH,
  INTERIOR_HALF_Z,
  PATH_KERB_OVERHANG,
  PLAYER_RADIUS,
} from '../../../src/core/constants';
import { TAU } from '../../../src/core/mathUtils';
import { PARK_LAYOUT } from '../../../src/world/parkLayout';
import { registerPlanCache } from '../../../src/boot/planCaches';
import { PARK_SEED } from '../../../src/world/parkManifest';
import { COASTER_PLANS } from '../../../src/world/coaster/plan';
import { PARK_BOUNDARY } from '../../../src/world/boundary';
import { solverBoundary } from '../boundarySearch';
import { distanceToRailCorridor, RAIL_CORRIDOR_CLEARANCE } from '../../../src/world/train/plan';
import { type OpenRouteBrief, type SolvedRailRoute } from '../../../src/world/rail/generate';
import { RailRouteUnsolvable, railRouteSearch } from '../rail/generate';
import { type Pose2, type SegmentKind } from '../../../src/world/rail/segments';
import { turnVocabulary } from '../rail/segments';
import { Geo, worldYAtAltitude, worldYAtRadius } from '../../../src/world/geo';
import { altitudeAt, groundArc, terrainHeight, unplaceFromSphere } from '../../../src/world/terrain';
import { CHUTE_ENVELOPE, chuteCentreLine } from '../../../src/world/building/SlideRide';
import { distanceToLowChute, lowChuteSegments } from './lowChute';
import { slideCamerasComplaint } from './cameraJudge';
import { SLIDE_LANDING_RUN } from '../../../src/world/slide/landing';

/**
 * Gentlest turn the chute may make.
 *
 * This is a comfort limit rather than a structural one, and it is paired with
 * {@link GIANT_SLIDE_SPEED}: what a rider feels sideways is v²/r, so the two
 * numbers only mean anything together. At 8 m/s round an 11 m bend it is 0.59 g
 * — a swooping helter-skelter a child enjoys. The old 12 m/s would have made
 * the same bend 1.33 g, which is a fairground ride you endure, and this one is
 * now ridden **first person**, where that lands in the inner ear rather than
 * the stomach.
 *
 * It is also what makes the route solvable at all. Wrapping the castle's
 * south-east corner from the parapet door round to the ball pit is a 180° turn
 * that has about 12.8 m of lateral room, so a 20 m minimum radius — tried
 * first — cannot physically fit, whatever else is or is not in the way.
 */
const MIN_TURN_RADIUS = 5;

/**
 * How close the chute may come to an earlier part of itself, in plan view.
 *
 * Kept deliberately generous. A slide *descends monotonically*, so unlike a
 * coaster its two passes over the same spot are at known, ordered heights and
 * crossing itself would in principle be safe. It is forbidden anyway: the
 * chute is a solid trough with hand-rails, not a thin rail, and one passing a
 * few metres over another reads as a mess from the ground.
 */
const SELF_CLEARANCE = 6;

/**
 * Metres of chute wanted, and the hard ceiling on it.
 *
 * An open route overshoots `desiredLength` far more than a loop does, and for a
 * structural reason: a loop is *finished* by a biarc back to a start pose it has
 * been steering at for a third of its length, whereas an open route's finisher
 * only fires when a legal biarc to the pit happens to exist, and grows until it
 * does. Asked for 68 m it produced 140.
 *
 * That is not merely long, it is the wrong ride: the drop is fixed per seed
 * (11–17 m against the local up), so length *is* gradient. Over 140 m the
 * steepest part of the chute was 8°,
 * which is a lazy river with hand-rails. {@link MAX_RIDEABLE_LENGTH} is
 * therefore enforced as a rejection during the search — a piece that would take
 * the chute past it is simply not a legal piece, so the search backtracks
 * instead of wandering.
 *
 * **What survives is not "about 21° steepest"**, which this comment said for a
 * long time after it stopped being true. Measured against the local up — the
 * only frame a rider feels — over a 2 m window, once the profile was held
 * against the planet (#645, 16 September 2026): canonical 27.2°, seed 131
 * 27.7°, seed 24 23.3°, seeds 11 and 326 14–15°. Before that fix the same
 * measurement read 36.8° / 36.2° / 26.6° / 28.7° / 28.9°, while world `y`
 * understated the steepest. Whether those figures are right for a six-year-old
 * is a ride-feel judgement, and it is Jim's. `theGinormousSlideNeverClimbs`
 * prints the current figure for every seed it runs, so read it there rather
 * than trusting this comment.
 */
const DESIRED_LENGTH = 60;

/**
 * **The longest route that is still the ride we asked for, in metres — and the
 * only number that decides it.**
 *
 * There used to be two. `MAX_LENGTH = 92` was a per-sample hard stop inside
 * this ride's own `clear` predicate; this one, 75, was the verdict asked of a
 * finished route. **The search's hard stop therefore sat 17 m above the
 * standard that judged its answer**, so on a seed where the geometry was
 * awkward the search dutifully produced routes in the 75-92 m band and had
 * every one of them thrown away. Measured on seed 5: **123 complete routes
 * rejected, and no park at all** — while the shortest chute the seed's own door
 * and pit geometry admits is **30.4 m** (`npm run measure:slide-feasibility`).
 * Nothing was wrong with the layout, the ceiling or the search; the two numbers
 * simply disagreed, and nothing was checking that they agreed.
 *
 * So there is one number now, enforced in one place — `RouteBrief.maxLength`,
 * which rejects a piece that would cross it before it is ever sampled — and
 * asked again of the finished route by `unrideableComplaint`, the same one
 * owner as before. A route in the 75-92 m band is no longer *reachable*, so it
 * can no longer be built and discarded.
 *
 * Why 75 and not something nearer {@link DESIRED_LENGTH}: an open route
 * overshoots what it is asked for (see there), so a ceiling near 60 would
 * reject nearly everything and put the boot time straight back. The drop is
 * fixed per seed, so length is gradient — at 87 m the canonical seed's chute
 * ran too flat *and* too far to stand on legs, which is why one number cures
 * both complaints.
 */
const MAX_RIDEABLE_LENGTH = 75;

/**
 * How far behind the pit the search lines itself up, in metres.
 *
 * The generator's own default is 38 m, which is a reasonable fraction of the
 * Sky Cruiser's 216 m loop and most of this 60 m slide — aiming that far behind
 * the pit leaves the head steering at a point it has already gone past, and the
 * biarcs home then want radii tighter than the ride allows. Measured: it cost
 * 900,000 rejected pieces and never solved.
 */
const APPROACH_DISTANCE = 12;

/** Metres of unobstructed run-in a landing must have, right at the pit. */
const FINAL_RUN_IN = 9;

/**
 * The level lip: the fraction of the chute that runs flat out of the parapet
 * before the drop begins.
 *
 * A slide off a tower has a lip at the top — you sit on the level bit, shuffle
 * forward, and *then* the floor goes away. So this is the shape the thing wants
 * anyway, but it is here for a measured reason as well.
 *
 * The chute crosses the Sky Cruiser's loop shortly after leaving the door, and
 * has to be {@link CRUISER_AIR} above it when it does. Descending from the
 * first metre it arrived over the crossing with 5.6 m of air against 5.5 m
 * required — which solves, barely, and only for some lengths, so the search
 * thrashed against a constraint it kept only just failing. Holding roof height
 * over the crossing turns a coin-toss into headroom.
 *
 * Smoothstep has zero gradient at its own start, so the flat lip meets the drop
 * with no kink: the join is smooth by construction rather than by tuning.
 *
 * It makes the ride better, too. The same drop now happens over 82% of the
 * chute instead of all of it, so the steep part is steeper, and it is a plunge
 * rather than a ramp.
 */
const LIP_FRACTION = 0.18;

/**
 * How far the chute's centreline starts **above the facade's battlements**.
 *
 * The figure that used to fall out of `deckY(TOP_DECK)`: a five-storey interior
 * put the start at 14.40 m over the plinth and the stonework tops out at
 * 9.85 m, so the chute rode 4.55 m above it and its underside cleared by the
 * 3.44 m that `theGinormousSlideLeavesOverTheBattlements` holds open.
 *
 * It is written down now instead of emerging, because the deck index it used to
 * come from stopped meaning "as high as the castle" the moment the floors
 * became separate spaces (#377/#380) — `TOP_DECK` fell from 4 to 2 and the
 * chute dropped 7.2 m into solid stone on every seed. See
 * `layout.ts`'s `CASTLE_MASONRY_TOP`.
 */
const BATTLEMENT_AIR = 4.55;

/**
 * **The chute's level lip, as a distance from the planet's centre, over a
 * world column (x, z)**: {@link BATTLEMENT_AIR} over the battlements as the
 * castle is drawn — the castle-local point at that column, that far up the
 * castle's own frame, through `castleToWorld`, the one map the masonry itself
 * is drawn by. The warp holds castle-local heights radial, so this is the
 * battlements' own radius plus the air, wherever over the castle it is asked.
 *
 * It used to be a world `y` — `BUILDING_BASE_Y + CASTLE_MASONRY_TOP +
 * BATTLEMENT_AIR`, "still placed flat" — converted to a radius at the stub's
 * columns. The castle leans with the planet and a world `y` does not: a flat
 * height counts for its cosine along the up, and a column nearer the park's
 * middle than the castle's sinks by the lean's sine per metre. On the bigger
 * park (castles ~69 m out on a 198 m planet, 20 deg of lean) that took 4 m of
 * the 4.55 m: seed 2 restart 0's lip ran 0.57 m over the stone and its
 * underside 0.54 m inside the battlements, and seed 4 restart 3's 0.74 m.
 */
function lipRadiusOver(x: number, z: number): number {
  _lipLocal.set(x - BUILDING_CENTRE_X, CASTLE_MASONRY_TOP + BATTLEMENT_AIR, z - BUILDING_CENTRE_Z);
  castleToWorld(_lipLocal, _lipWorld);
  return Geo.fromWorld(_lipWorld.x, _lipWorld.y, _lipWorld.z).radius();
}
const _lipLocal = new Vector3();
const _lipWorld = new Vector3();

/** How far above the ground at the pit the chute's mouth sits, along the local up. */
const MOUTH_ALTITUDE = 0.9;

/** The mouth's height over the pit, as a world `y` — diagnostic, see {@link endRadius()}. */
/** Read live: the ball pit moves when the layout is re-decided. */
function endY(): number {
  return worldYAtAltitude(BALL_PIT_X, BALL_PIT_Z, MOUTH_ALTITUDE);
}

/**
 * The mouth's distance from the planet's centre: {@link MOUTH_ALTITUDE} above
 * the ground in the middle of the pit. The profile descends to this radius.
 */
function endRadius(): number {
  // **Memoised on the pit it is a function of.** {@link heightAt} asks this for
  // every sample of every candidate piece the chute search tries, and each ask
  // was a `worldYAtAltitude` solve — nine terrain evaluations — for a number
  // that only moves when the ball pit does. Measured on the canonical seed
  // (22 Sep 2026, `--cpu-prof` of `check:solve-cost`): **12.1 s of the slide's
  // 17.6 s of CPU** was this one constant, recomputed three million times.
  // Keyed on the pit's own coordinates (live bindings the driver rebinds), so a
  // re-decided layout can never be answered from the old pit; the terrain it
  // reads is a pure function of the seed. Same inputs, same arithmetic, same
  // bits — it changes no decision, only how often the question is asked.
  if (endRadiusPitX !== BALL_PIT_X || endRadiusPitZ !== BALL_PIT_Z) {
    endRadiusPitX = BALL_PIT_X;
    endRadiusPitZ = BALL_PIT_Z;
    endRadiusMemo = Geo.fromWorld(BALL_PIT_X, endY(), BALL_PIT_Z).radius();
  }
  return endRadiusMemo;
}
let endRadiusPitX = Number.NaN;
let endRadiusPitZ = Number.NaN;
let endRadiusMemo = Number.NaN;

/**
 * **The distance from the planet's centre the chute's level lip is held at**,
 * for a start at (x, z) leaving along (headingX, headingZ): the higher of
 * {@link lipRadiusOver} at the stub's two ends — the start pose and the
 * farthest point carried back through the wall — so the whole level stub keeps
 * at least its air over the battlements.
 */
function startRadiusFor(x: number, z: number, headingX: number, headingZ: number): number {
  const back = doorStubLength(headingZ);
  return Math.max(lipRadiusOver(x, z), lipRadiusOver(x - headingX * back, z - headingZ * back));
}

/**
 * Distance the start pose stands off the facade's south wall.
 *
 * The generated route is required to stay out of the castle's footprint
 * entirely — that is the whole fix — so it cannot begin *on* the wall. It
 * begins just outside, and {@link DOOR_STUB} carries the chute back through the
 * hole so it does not appear to start in mid-air.
 */
const WALL_STANDOFF = CORRIDOR_RADIUS + 0.6;

/**
 * How far *past* the wall plane the chute's mouth is carried, in metres.
 *
 * A depth rather than a length, because the two are only the same when the
 * chute leaves square-on. A fixed 2.6 m stub measured **along the tangent**
 * covers 2.6·cos θ of southward progress, so once the exit angle passes about
 * 38° it no longer reaches the wall at all and the chute begins in mid-air
 * outside the castle — which is exactly what seed 5 started doing the moment
 * the towers pushed the search onto steeper exits.
 */
const DOOR_INSET = 0.55;

/**
 * Masonry left either side of the chute where it passes through the wall.
 *
 * The hole has to be wider than the thing going through it, or the trough
 * scrapes its own doorway. This is that margin, and it is the only authored
 * number in the door's width.
 */
const DOOR_SHOULDER = 0.65;

/**
 * Half the width of the hole the chute leaves the tower through.
 *
 * **Derived from what has to fit through it, never authored.** The chute
 * occupies {@link CORRIDOR_RADIUS} either side of its centre line, so the gap
 * is that plus a {@link DOOR_SHOULDER} of masonry. Before this the hole was two
 * hand-written coordinates in `building/layout.ts` that happened to agree with
 * the chute's width, and nothing anywhere checked that they still did — widen
 * the chute and the hole would simply have stayed where it was.
 */
export const SLIDE_DOOR_HALF_WIDTH = CORRIDOR_RADIUS + DOOR_SHOULDER;

/**
 * **Where along the facade's south wall the chute may leave, facade-local — a
 * decision the search backtracks over, best first.**
 *
 * This used to be one number, 9.5, and every candidate start pose was measured
 * from it. That made the door a datum standing in for a decision, and the
 * length ladder the only thing `planSlide` could vary. When the towers began to
 * be described honestly (the leaning `TowerSolid`, #624) seed 326 stopped
 * building: every rung failed **at the door stub**, which is fixed by the start
 * pose alone, so no length could ever have moved it. Measured on 326 at scale 1:
 * the stub stood 0.18 m *inside* `tower-roof-3`'s cone against 1.45 m owed —
 * and a door at 6, 3, 0, −4 or −9.5 instead solved at the first rungs.
 *
 * 9.5 stays first, so a seed that builds today builds the identical slide. The
 * rest walk away from that corner along the wall, then out to the far one.
 * There is no hole in the masonry to relocate any more — the chute crosses the
 * wall plane above the battlements (see {@link PlannedSlide.facadeDoorMinX}) —
 * so moving this moves where the ride leaves, not the stone.
 */
export const DOOR_OFFER_CENTRES: readonly number[] = [9.5, 6, 3, 0, -3, -6, -9.5];

/**
 * Where a child stands on the **interior** roof terrace to board, and how wide
 * the gap in the interior parapet beside them is.
 *
 * Interior-local, and deliberately a different frame from the facade's: the
 * interior is a far larger space than the castle you see from the garden
 * (`Shell.ts` calls them "disconnected worlds") and the chute itself is a
 * garden object hung off the facade, so there is no scale that maps one gap
 * onto the other. What *is* real is that the gap in the parapet is the one you
 * walk out through, so it is centred on the boarding pad rather than stated
 * separately — those were two numbers that had to be 20 at the same time, kept
 * in step by hand and by nothing else.
 */
const ROOF_ENTRY_X = 20;

/**
 * How far in from the roof's south edge you stand to board, in metres.
 *
 * Jim, 6 August 2026: *"the entrance to the slide needs to be closer to the
 * edge of the roof, like 1m from the edge of the roof, not coming several
 * meters into the roof"*. It was at `z = 13` against a terrace edge at 22 —
 * **9.2 m in**, so you crossed most of the roof to reach a marker, and the gap
 * in the parapet was an unexplained notch somewhere off in front of you.
 *
 * Written as an inset from the edge rather than as a coordinate, because "1 m
 * from the edge" is the thing Jim actually specified: if the interior is ever
 * resized, a hard `21` silently becomes several metres in again, whereas this
 * stays what he asked for. Taken as approximate — he said "like 1m", and the
 * point is that it reads as being *at* the edge.
 *
 * **This is interior-local and cannot move the garden chute.** The lip
 * ({@link lipRadiusOver}) is measured off the facade's own battlements and the
 * ride's start pose comes from the facade's south wall via `doorPoses()`;
 * neither reads this. That separation is what lets the
 * boarding point go to the edge without touching the 3.44 m of air over the
 * battlements that `theGinormousSlideLeavesOverTheBattlements` holds open.
 */
const ROOF_ENTRY_INSET = 1;
const ROOF_ENTRY_Z = INTERIOR_HALF_Z - ROOF_ENTRY_INSET;

/**
 * Half the gap in the interior roof parapet.
 *
 * Wide enough to walk out through without brushing the masonry: a child is
 * `PLAYER_RADIUS` at the waist, and this leaves better than three of her
 * side by side, which is what makes it read as a way out rather than a slot.
 */
const ROOF_DOOR_HALF_WIDTH = 2.5;

/**
 * Metres between the points handed to the chute's curve.
 *
 * 0.9 rather than 1.6 because the curve is a Catmull-Rom **through** these
 * points, and a smoothstep sampled too coarsely is not reproduced by one. At
 * 1.6 m the spline overshot the lip-to-drop junction by 2.5 mm *upwards* — a
 * slide that briefly goes uphill, which is the one thing {@link heightAt} is
 * written to make impossible. Sampling finely enough to represent the height
 * function is the fix; widening `SLIDE_MAY_RISE` to accept the overshoot would
 * have been changing the test to match the artefact.
 */
const POINT_SPACING = 0.9;

/**
 * The most the curve threaded through the chute's points may overshoot its
 * lip-to-drop knee upwards, metres: a quarter of the millimetre the built
 * chute is allowed to rise (`SLIDE_MAY_RISE`, `test/procgen/invariants.ts`).
 */
const KNEE_OVERSHOOT = 0.00025;

/**
 * **Metres between this chute's points**: {@link POINT_SPACING}, or finer where
 * its drop is big for its length — the one owner of the spacing, which the
 * stub ({@link stubPoints}) and the run ({@link chutePoints}) both take, since
 * a change of spacing at their join makes the curve sag across the lip.
 *
 * A Catmull-Rom through a level lip that turns into a smoothstep overshoots
 * the knee upwards: the last level point's tangent is set by the first point
 * down, so the span before it bulges by about 2/27 of that point's fall, and
 * the fall one spacing `h` into a smoothstep of drop `Δ` over a descent `L` is
 * about `3Δh²/L²` — an overshoot of `(2/9)Δh²/L²`. A fixed spacing therefore
 * holds only for the drops it was tuned on: 0.9 m held under the millimetre
 * while the lip sat a flat world height (#645); held at its true radius over
 * the battlements of the bigger park it is ~4 m higher, and seed 1 restart 0
 * rose 1.1 mm at the knee (drop 15.02 m over a 50.4 m descent; the bound says
 * 1.06). Solved for `h` against {@link KNEE_OVERSHOOT}, the spacing follows
 * the drop instead of being tuned to one.
 */
function pointSpacingFor(routeLength: number, drop: number): number {
  const descent = (1 - LIP_FRACTION) * routeLength;
  return Math.min(POINT_SPACING, descent * Math.sqrt((9 * KNEE_OVERSHOOT) / (2 * Math.max(drop, 1e-6))));
}

/** The castle's south wall, read live: the castle moves when the layout is re-decided. */
function southWallZ(): number {
  return BUILDING_CENTRE_Z + BUILDING_HALF_Z;
}

/**
 * The two plots this ride deliberately joins.
 *
 * `clearOfPlots` rejects every point on the line between the castle and the
 * ball pit, and every point on a ring around the pit. That is not a bug in it:
 * the castle's plot bounding radius is 19 m, the pit's is 9 m, and their
 * centres are only 23 m apart, so the two bounding circles overlap. A ride
 * whose entire purpose is to join those two plots can never satisfy the
 * standard predicate.
 *
 * So the slide exempts exactly the two plots it joins, and honours every other
 * one. The castle is then re-imposed far more precisely than a bounding circle
 * ever could, as its actual footprint rectangle — which is what keeps the chute
 * out of the tower instead of merely away from it.
 */
const JOINED_PLOTS: ReadonlySet<string> = new Set(['building', 'ballPit']);

/**
 * The plots the slide must steer around, as parallel `Float64Array`s built once.
 *
 * {@link chuteMayPass} asks "is this patch clear of every plot but the two I
 * join?" on **every sample of every candidate piece**, and the search draws
 * millions of them (canonical seed: 3.3M candidates, seed 5: 9M). Reading it off
 * `PARK_LAYOUT.entries` there allocated a `Map` iterator and destructured a
 * `[id, entry]` tuple per plot per sample, and paid a `JOINED_PLOTS.has(id)`
 * `Set` lookup whose answer is fixed at module load. Filtering to the avoided
 * plots once, into flat arrays, removes all three costs while keeping the
 * identical `Math.hypot(...) < boundingRadius + radius` test in the identical
 * order — so the first plot that blocks, and the boolean returned, are
 * unchanged (`Math.hypot` is kept precisely because squaring both sides can flip
 * a borderline point in the last bit). This is the structure-of-arrays cure
 * `parkLayout.ts`'s `clearOfFootprints` already applies for the Sky Cruiser; the
 * slide cannot reuse that one because it tests each plot's bounding *circle*, not
 * its footprint rectangle. Byte-identity is proved by `measure:slide-fingerprint`
 * on all five CI seeds.
 */
function avoidedplotsNow() {
  const xs: number[] = [];
  const zs: number[] = [];
  const rs: number[] = [];
  for (const [id, entry] of PARK_LAYOUT.entries) {
    if (JOINED_PLOTS.has(id)) continue;
    xs.push(entry.x);
    zs.push(entry.z);
    rs.push(entry.boundingRadius);
  }
  return {
    count: xs.length,
    x: Float64Array.from(xs),
    z: Float64Array.from(zs),
    boundingRadius: Float64Array.from(rs),
  };
}
let AVOIDED_PLOTS_MEMO: ReturnType<typeof avoidedplotsNow> | null = null;
/** Memoised, and forgotten when the park's driver re-decides what it derives from. */
function AVOIDED_PLOTS(): ReturnType<typeof avoidedplotsNow> {
  return (AVOIDED_PLOTS_MEMO ??= avoidedplotsNow());
}
registerPlanCache(() => {
  AVOIDED_PLOTS_MEMO = null;
});

/**
 * The half-extents of a box that contains every castle tower plus its widest
 * radius, measured from the building centre. Derived from {@link CASTLE_TOWERS}
 * itself so it cannot drift from the solids {@link clearsTowers} tests against.
 *
 * A point further than this (plus the query radius) from the centre on either
 * axis is beyond every tower's reach, so {@link clearsTowers} can return "clear"
 * without touching any tower. The gate only ever *skips work that would have
 * returned clear anyway* — a blocked point is always within the box — so it
 * changes no verdict, and it uses no `Math.hypot`, only two `abs`.
 */
/**
 * Read live: the towers stand where the layout the park's driver decided.
 *
 * **In the castle's own axes**, because that is where the solids are — see
 * `TowerSolid`. The gate below converts its query point the same way, so the
 * two are comparing like with like and the skip still only ever skips work that
 * would have returned clear.
 */
function towerBoundX(): number {
  return towerBounds().x;
}
/** Read live: the towers stand where the layout the park's driver decided. */
function towerBoundZ(): number {
  return towerBounds().z;
}
/**
 * Both bounds, **memoised on the identity of the solids they are derived from**.
 *
 * {@link clearsTowers} is on the chute search's hottest loop and asked for these
 * on every call, each time mapping all eight towers through the layout's lazy
 * view: 0.65 s of the slide's CPU on the canonical seed. `castleTowerSolids()`
 * hands back the layout's own memoised array, which is replaced — a new
 * identity — whenever the castle is re-placed, so a bound can never outlive the
 * towers it was taken from. Same towers, same arithmetic, same answer.
 */
function towerBounds(): { readonly x: number; readonly z: number } {
  const towers = castleTowerSolids();
  if (towerBoundsFor !== towers || !towerBoundsMemo) {
    towerBoundsFor = towers;
    towerBoundsMemo = {
      x: Math.max(
        ...towers.map((tower) => Math.abs(tower.localX) + Math.max(tower.radiusBottom, tower.radiusTop)),
      ),
      z: Math.max(
        ...towers.map((tower) => Math.abs(tower.localZ) + Math.max(tower.radiusBottom, tower.radiusTop)),
      ),
    };
  }
  return towerBoundsMemo;
}
let towerBoundsFor: readonly TowerSolid[] | null = null;
let towerBoundsMemo: { readonly x: number; readonly z: number } | null = null;


/**
 * Does a chute of `radius`, passing (x, z) at height `y`, clear every corner
 * tower?
 *
 * **The fix for the bug Jim found by riding it.** {@link insideCastle} keeps
 * the chute out of the facade's footprint *rectangle*, which is a far more
 * precise re-imposition than the bounding circle this ride has to exempt — and
 * it does not contain the towers. They stand at `(±outerX, ±outerZ)`, outside
 * that rectangle by half a wall, and bulge 2.05–2.45 m further out again, so
 * the one solid the chute passes closest to was the one nothing checked. The
 * exemption was never the bug; what stood in for the castle was.
 *
 * Height matters and is used: the roof cone tapers to nothing, so a chute
 * leaving the parapet at 14.84 m may pass far closer to a tower's tip than it
 * ever could to its body. Testing against the widest the tower ever gets would
 * forbid routes that are perfectly clear.
 */
function clearsTowers(x: number, z: number, y: number, radius: number): boolean {
  // Beyond the towers' bounding box (plus the query radius) on either axis,
  // every tower is provably further than `radius` away — so skip the loop. This
  // never changes the answer, only avoids eight `distanceOutsideTower` calls for
  // the many samples out over the ball pit and the park's edge. See
  // {@link towerBoundX()}.
  // **One conversion, not nine.** The transform depends on the point alone, so
  // the gate below and all eight solids share it; `distanceOutsideTower` would
  // redo it per tower, on the hottest loop in this search.
  return clearsTowersLocal(worldToCastle(towerGate.set(x, y, z), towerGate), radius);
}

/** {@link clearsTowers} of a point already in the castle's own axes. */
function clearsTowersLocal(local: Readonly<Vector3>, radius: number): boolean {
  if (
    Math.abs(local.x) > towerBoundX() + radius ||
    Math.abs(local.z) > towerBoundZ() + radius
  ) {
    return true;
  }
  // The array itself rather than the `CASTLE_TOWERS` view: the same eight
  // solids, without the view's forwarding on every read of this hot loop.
  for (const tower of castleTowerSolids()) {
    // The plinth rule — a tower standing on it reaches down to whatever ground
    // is under it — moved into `distanceOutsideTower` with `standsOnThePlinth`,
    // so it is stated once beside the solid it is about rather than copied into
    // each caller. Found by seed 131 running its last metres through the foot
    // of `tower-body-1`, 1.22 m inside the built masonry.
    if (distanceOutsideTowerLocal(tower, local) < radius) return false;
  }
  return true;
}

/** Scratch for {@link clearsTowers}' one world-to-castle conversion per call. */
const towerGate = new Vector3();
const _chuteAt = new Vector3();
const _chuteColumn = new Vector3();

/**
 * The same question at ground level, for the landing run-in and the exit.
 *
 * Those are chosen in plan view with no height to hand, and they sit on the
 * ground, where a tower is at its widest. Taking the widest radius of each
 * solid is therefore both correct and the conservative direction to err in.
 */
function clearsTowersOnTheGround(x: number, z: number, radius: number): boolean {
  // In the castle's own axes, of the ground in this column: the towers are
  // drawn bent onto the planet with the castle, so their feet are not at the
  // plan offset from its centre (0.8 m short across a castle 70 m out).
  const local = worldToCastle(towerGate.set(x, terrainHeight(x, z), z), towerGate);
  for (const tower of CASTLE_TOWERS) {
    const widest = Math.max(tower.radiusBottom, tower.radiusTop);
    if (Math.hypot(local.x - tower.localX, local.z - tower.localZ) < widest + radius) return false;
  }
  return true;
}

/**
 * Residual padding for the difference between the cruiser's spline and the
 * polyline {@link CRUISER_LINE} stands in for.
 *
 * The scan below measures distance to the **segments** between samples, not to
 * the samples themselves, so the only error left is the spline's sagitta across
 * one 1.5 m chord — `h²/8r`, which is 28 mm on a 10 m bend and smaller on
 * anything gentler. 50 mm covers it with room to spare.
 *
 * Measuring to points rather than segments is what caused the trouble here:
 * `assertClearsCruiser` uses the exact `nearestPoint`, so a scan that could be
 * up to half a spacing optimistic reported clear air where the boot assert
 * found a foul, and seed 5 stopped solving the moment the towers pushed its
 * route into that gap. The fix is to measure the right thing, not to pad the
 * wrong thing — an earlier attempt inflated the exclusion zone by half a
 * spacing instead, which made every seed's search 15 to 40 times slower and
 * still left seed 11 unsolvable.
 */
const CRUISER_SAGITTA = 0.05;

/**
 * A uniform grid over the cruiser's segments, so a clearance query looks at the
 * two or three that could possibly be near instead of all 144.
 *
 * The search asks about clearance for every sample of every candidate piece —
 * millions of times — and the scan is by far the most expensive thing it does:
 * measured, disabling it took a seed-5 solve from 53.8 s to 1.6 s. Adding the
 * towers as obstacles made the search work harder, which multiplied that cost
 * straight through into **game boot**, where `SLIDE_PLAN` solves at module load.
 * A 45-second freeze before a six-year-old can play is not a trade worth making
 * for correct geometry when both are available.
 *
 * Each segment is filed into every cell its bounding box touches **after being
 * grown by `reach`**, so any segment within `reach` of a query point is
 * guaranteed to be in that point's own cell. One lookup, no neighbour walk, and
 * no chance of missing a segment that a 3×3 scan of undersized cells would.
 */
const CRUISER_CELL = 4;

/**
 * The cruiser's segments filed into a **dense flat grid**, indexed by cell.
 *
 * This used to be a `Map<number, number[]>` keyed by a packed integer. The
 * lookup is the hottest thing `cruiserFoulsEveryHeight` does — one per sample of every
 * candidate piece, millions of times — and a `Map.get` hashes the key on every
 * one. A flat array indexed `(cx - minCx) * depth + (cz - minCz)` reads the same
 * bucket with an integer multiply-add and no hashing. Same segments, filed from
 * the same `i` in the same nesting order, so a cell's bucket holds the identical
 * indices in the identical order — the first segment that fouls, and the
 * boolean, are unchanged. Cells no segment touched are `undefined`, exactly as
 * the `Map` had no key for them.
 */
interface CruiserGrid {
  readonly minCx: number;
  readonly minCz: number;
  readonly depth: number;
  readonly buckets: readonly (readonly number[] | undefined)[];
}

function cruisergridNow(): CruiserGrid {
  const reach = CRUISER_OVERLAP + CRUISER_SAGITTA;
  const count = CRUISER_DRAWN_LINE().length;
  let minCx = Infinity;
  let maxCx = -Infinity;
  let minCz = Infinity;
  let maxCz = -Infinity;
  const cellRange = (i: number): [number, number, number, number] => {
    const a = CRUISER_DRAWN_LINE()[i]!;
    const b = CRUISER_DRAWN_LINE()[(i + 1) % count]!;
    return [
      Math.floor((Math.min(a.x, b.x) - reach) / CRUISER_CELL),
      Math.floor((Math.max(a.x, b.x) + reach) / CRUISER_CELL),
      Math.floor((Math.min(a.z, b.z) - reach) / CRUISER_CELL),
      Math.floor((Math.max(a.z, b.z) + reach) / CRUISER_CELL),
    ];
  };
  for (let i = 0; i < count; i += 1) {
    const [loCx, hiCx, loCz, hiCz] = cellRange(i);
    if (loCx < minCx) minCx = loCx;
    if (hiCx > maxCx) maxCx = hiCx;
    if (loCz < minCz) minCz = loCz;
    if (hiCz > maxCz) maxCz = hiCz;
  }
  const width = maxCx - minCx + 1;
  const depth = maxCz - minCz + 1;
  const buckets: (number[] | undefined)[] = new Array<number[] | undefined>(width * depth);
  for (let i = 0; i < count; i += 1) {
    const [loCx, hiCx, loCz, hiCz] = cellRange(i);
    for (let cx = loCx; cx <= hiCx; cx += 1) {
      for (let cz = loCz; cz <= hiCz; cz += 1) {
        const idx = (cx - minCx) * depth + (cz - minCz);
        const bucket = buckets[idx];
        if (bucket) bucket.push(i);
        else buckets[idx] = [i];
      }
    }
  }
  return { minCx, minCz, depth, buckets };
}
let CRUISER_GRID_MEMO: ReturnType<typeof cruisergridNow> | null = null;
/** Memoised, and forgotten when the park's driver re-decides what it derives from. */
function CRUISER_GRID(): ReturnType<typeof cruisergridNow> {
  return (CRUISER_GRID_MEMO ??= cruisergridNow());
}
registerPlanCache(() => {
  CRUISER_GRID_MEMO = null;
});

/**
 * Is a corridor of `radius` about (x, z), `distanceAlong` metres into the ride,
 * somewhere the chute may go?
 *
 * `nominalLength` is what the chute's total length is currently believed to be,
 * which is what turns `distanceAlong` into a height. See {@link planSlide} for
 * why that is a fixed point rather than a known number.
 */
function chuteMayPass(
  x: number,
  z: number,
  radius: number,
  distanceAlong: number,
  nominalLength: number,
  startRadius: number,
  toFinish: number,
  startRadiusRange: { readonly low: number; readonly high: number },
): boolean {
  // Length is gradient on a ride whose drop is fixed, so an over-long chute is
  // as wrong as one that goes through a wall — but that rule lives on the brief
  // now, as `maxLength: MAX_RIDEABLE_LENGTH`, which rejects an over-long piece
  // before it is sampled at all. It used to be a second, *laxer* copy here (92 m
  // against a 75 m verdict), which is what made seed 5 solve 123 routes it was
  // always going to throw away. See {@link MAX_RIDEABLE_LENGTH}.
  const height = heightAtArc(distanceAlong, nominalLength, x, z, startRadius);
  // The castle is a rectangle *plus* four towers. Neither alone is the castle.
  // Both asked of the chute where it is, in the castle's axes as drawn — one
  // conversion for the pair, on the hottest loop in this search.
  const local = worldToCastle(towerGate.set(x, height, z), towerGate);
  if (insideCastleLocal(local, radius)) return false;
  if (!clearsTowersLocal(local, radius)) return false;
  // Every plot but the two this ride joins, read off the flat arrays. Same test,
  // same order as the `PARK_LAYOUT.entries` walk this replaced — see
  // {@link AVOIDED_PLOTS} for why it is prebuilt.
  //
  // The axis pre-check is exact, not approximate: `Math.hypot(dx, dz)` is never
  // smaller than `|dx|` or `|dz|`, so a plot whose centre is more than `r` away
  // on either axis cannot possibly be within `r`, and skipping its `hypot` there
  // cannot skip a plot that would have blocked. The `hypot` verdict is reached
  // on exactly the plots that could block, unchanged — so the first blocker, and
  // the boolean, are identical.
  //
  // Asked of the ground column under the chute (the planet's radial through
  // it, `unplaceFromSphere`) and along the ground (`groundArc`): a plot is
  // bent onto the planet, so its parts stand on the local up over its own
  // metres, and a chute 14 m up stands 5 m out from its column on ground
  // leaning 21°. The plan prefilter keeps that much slack, so it stays exact.
  const slack = Math.max(0, height - terrainHeight(x, z)) * 0.7;
  let column: Vector3 | null = null;
  for (let i = 0; i < AVOIDED_PLOTS().count; i += 1) {
    const r = (AVOIDED_PLOTS().boundingRadius[i] as number) + radius;
    const reach = r + slack;
    const dx = x - (AVOIDED_PLOTS().x[i] as number);
    if (dx > reach || dx < -reach) continue;
    const dz = z - (AVOIDED_PLOTS().z[i] as number);
    if (dz > reach || dz < -reach) continue;
    column ??= unplaceFromSphere(_chuteAt.set(x, height, z), _chuteColumn);
    if (groundArc(column.x, column.z, AVOIDED_PLOTS().x[i] as number, AVOIDED_PLOTS().z[i] as number) < r) return false;
  }

  // Whatever the Sky Cruiser turns out to be, stay out of its air — but only
  // where the two are actually near each other in *three* dimensions. The slide
  // crosses the cruiser's loop while still up at roof height and passes over
  // the top of it; forbidding the crossing outright would leave about 2 m
  // between the castle's east wall and the cruiser to thread a 3.4 m chute
  // through, which is no route at all.
  // The Sky Cruiser's air, as an **interval** question (#650, seed 11). The
  // height here depends on the finished route's length, which is not known yet
  // — but it is bounded: at least `distanceAlong + toFinish` (the rest is never
  // shorter than the straight line home) and at most `MAX_RIDEABLE_LENGTH`.
  // The profile falls monotonically in `distanceAlong / length`, so the chute's
  // height at this sample lies between the two, widened by which of the door's
  // offers it started from. A piece is refused only if the cruiser fouls
  // *every* height in that band: nothing the search could go on to build from
  // here would clear it.
  //
  // The single guess this replaced — the height at `desiredLength` — was wrong
  // both ways: routes finish 10-15 m longer than they ask for, so it refused
  // crossings the finished chute clears and passed ones it fouls, which
  // `satisfies` then threw away whole. Measured on seed 11 once the profile was
  // held against the planet (#659): every one of 25 attempts ran all 1620
  // pairings, the few routes that finished fouled the cruiser ~22 m before the
  // pit, and the slide took 453 s to build.
  const lengthLow = Math.min(MAX_RIDEABLE_LENGTH, distanceAlong + toFinish);
  const highest = heightAtArc(distanceAlong, MAX_RIDEABLE_LENGTH, x, z, startRadiusRange.high);
  const lowest = heightAtArc(distanceAlong, lengthLow, x, z, startRadiusRange.low);
  return !cruiserFoulsEveryHeight(x, z, Math.min(lowest, height), Math.max(highest, height));
}

/**
 * Does the Sky Cruiser foul a chute at (x, z) **whatever** its height in
 * [`low`, `high`]? The interval form of the point test the prefilter
 * used to make, over the same grid and segments: a segment fouls every height in the band when the
 * band sits wholly inside that segment's air.
 */
function cruiserFoulsEveryHeight(x: number, z: number, low: number, high: number): boolean {
  const reach = CRUISER_OVERLAP + CRUISER_SAGITTA;
  const reach2 = reach * reach;
  const air = CRUISER_AIR + CRUISER_SAGITTA;
  const cx = Math.floor(x / CRUISER_CELL) - CRUISER_GRID().minCx;
  const cz = Math.floor(z / CRUISER_CELL) - CRUISER_GRID().minCz;
  const depth = CRUISER_GRID().depth;
  if (cx < 0 || cz < 0 || cz >= depth || cx * depth + cz >= CRUISER_GRID().buckets.length) {
    return false;
  }
  const nearby = CRUISER_GRID().buckets[cx * depth + cz];
  if (!nearby) return false;
  const count = CRUISER_DRAWN_LINE().length;
  for (let n = 0; n < nearby.length; n += 1) {
    const i = nearby[n] as number;
    const a = CRUISER_DRAWN_LINE()[i]!;
    const b = CRUISER_DRAWN_LINE()[(i + 1) % count]!;
    const abx = b.x - a.x;
    const abz = b.z - a.z;
    const len2 = abx * abx + abz * abz;
    let t = len2 <= 1e-12 ? 0 : ((x - a.x) * abx + (z - a.z) * abz) / len2;
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    const dx = a.x + abx * t - x;
    const dz = a.z + abz * t - z;
    if (dx * dx + dz * dz > reach2) continue;
    const cy = a.y + (b.y - a.y) * t;
    if (cy - air < low && high < cy + air) return true;
  }
  return false;
}

/**
 * The chute's vocabulary: gentler and longer-limbed than the Sky Cruiser's.
 *
 * A slide wants long sweeping arcs, not the cruiser's tight direction changes —
 * you are lying in it looking straight ahead, and a sharp turn is a lurch
 * rather than a thrill.
 */
const SLIDE_VOCABULARY: readonly SegmentKind[] = turnVocabulary(
  [
    { name: 'wrap', minRadius: MIN_TURN_RADIUS, maxRadius: 12, minLength: 6, maxLength: 12 },
    { name: 'sweep', minRadius: 17, maxRadius: 30, minLength: 10, maxLength: 20 },
    { name: 'easy', minRadius: 30, maxRadius: 60, minLength: 12, maxLength: 24 },
  ],
  { minLength: 8, maxLength: 18 },
);

/**
 * Where the chute may leave the tower, best first.
 *
 * The gap in the parapet is no longer read from `building/layout.ts` — it is
 * the other way round now. These poses say where the chute may leave, the
 * search picks one, and the hole in the masonry is cut wherever that turned out
 * to be. A spread of headings is offered because the door constrains *where*
 * the slide starts, not which way it then sweeps, and the search needs
 * somewhere to go when the first choice dead-ends.
 */
function doorPoses(centreLocal: number): Pose2[] {
  const poses: Pose2[] = [];
  const halfGap = SLIDE_DOOR_HALF_WIDTH;
  // Straight out of the door first, then progressively more angled, alternating
  // sides so the *offers* are generated even-handedly.
  //
  // **What survives is not even-handed, and that is correct.** This comment used
  // to claim neither direction was systematically preferred, which
  // `doorFitsTheWall` made false: of the 45 offers that survive out of 85,
  // measured, **34 have positive yaw against 8 negative** (plus 3 straight), and
  // the widest surviving negative is −36° against +72° the other way. The filter
  // is right to do it — the first door offer (9.5) sits only 2.5 m from a wall
  // ending at 12, so turning that way runs the opening off the end of the face —
  // but the asymmetry is the filter's, not this loop's, and the search inherits
  // it. Worth knowing before reading anything into which way the chute sweeps.
  // Out to ±72°: the door fixes where the chute leaves the tower, not which way
  // it sweeps once it is out, and the wrap around the corner wants to start
  // turning almost immediately.
  const yaws: number[] = [0];
  for (let step = 1; step <= 8; step += 1) {
    yaws.push((step * TAU) / 40, (-step * TAU) / 40);
  }
  for (const acrossFraction of [0, -0.5, 0.5, -0.85, 0.85]) {
    const x = BUILDING_CENTRE_X + centreLocal + halfGap * acrossFraction;
    const z = southWallZ() + WALL_STANDOFF;
    for (const yaw of yaws) {
      // Heading is +Z (out of the south face), rotated by `yaw`.
      const pose: Pose2 = { x, z, hx: Math.sin(yaw), hz: Math.cos(yaw) };
      // An offer whose hole would run off the end of the wall is not an offer.
      // See {@link doorFitsTheWall}: how wide the opening has to be depends on
      // how angled the exit is, so this cannot be decided by spacing alone.
      //
      // And an offer whose stub runs through a tower or the Sky Cruiser's air
      // is not an offer either. The stub and the flat lip are fixed by the pose
      // alone — no route the search could then find moves them — so a pose that
      // fouls there would cost a whole search per length rung to learn what
      // this learns in a few samples. See {@link doorStubIsClear}.
      if (doorFitsTheWall(pose) && doorStubIsClear(pose)) poses.push(pose);
    }
  }
  return poses;
}

/**
 * **How far from the pit's middle the chute's mouth may stand**, furthest
 * first: a metre in from the floor's edge, then half a metre at a time further
 * in, so long as she has {@link SLIDE_LANDING_RUN} of pit ahead of her to stop
 * in (#906) — 7, 6.5 and 6 m in the 8 m pit. The 6 m pit offered 5, 3.5 and
 * 2, and the two parks whose mouth stood 2 m from the middle were two of the
 * five that carried her out over the far rim (`scripts/physics/slide-ride.mts`,
 * at 60 and 120 frames a second).
 */
const MOUTH_RADII: readonly number[] = [1, 1.5, 2]
  .map((back) => BALL_PIT_RADIUS - back)
  .filter((radius) => radius + BALL_PIT_RADIUS - PLAYER_RADIUS >= SLIDE_LANDING_RUN);

/**
 * Where the chute may finish, best first: on the rim of the ball pit, pointing
 * into it.
 *
 * The park has been asking for this since before the slide was built —
 * `anchors.ts` gives the pit the sign subtitle "the ginormous slide lands
 * here!" and the manifest keeps it within a slide's reach of the castle. The
 * old slide stopped 22 m short of it, inside the tower.
 *
 * Bearings are ordered by how well they agree with simply arriving from the
 * castle, so the search tries the natural landing first and works outward.
 */
function pitPoses(): Pose2[] {
  const fromCastle = Math.atan2(BALL_PIT_Z - BUILDING_CENTRE_Z, BALL_PIT_X - BUILDING_CENTRE_X);
  // The whole rim, ordered outward from the castle-facing side. Restricting it
  // to the near half looks obviously right and is not: which side the chute can
  // enter by is decided by where the route has got to after wrapping the tower,
  // and forbidding the far side simply removes the answers.
  const offsets: number[] = [0];
  for (let step = 1; step <= 8; step += 1) {
    offsets.push((step * TAU) / 16, (-step * TAU) / 16);
  }
  const poses: Pose2[] = [];
  const rejected: Pose2[] = [];
  for (const offset of offsets) {
    // The bearing from the pit's centre out to where the chute's mouth sits.
    const bearing = fromCastle + Math.PI + offset;
    // Both options overhang the balls. A mouth that stops short of the rim
    // leaves a child stepping down onto grass instead of dropping into the pit,
    // which is the whole reward for going down it.
    for (const radius of MOUTH_RADII) {
      const x = BALL_PIT_X + Math.cos(bearing) * radius;
      const z = BALL_PIT_Z + Math.sin(bearing) * radius;
      // Facing the middle of the pit, so a rider is delivered into the balls.
      const pose: Pose2 = { x, z, hx: -Math.cos(bearing), hz: -Math.sin(bearing) };
      if (approachIsClear(pose)) poses.push(pose);
      else rejected.push(pose);
    }
  }
  // Every bearing's run-in was blocked. Hand back the unfiltered list rather
  // than an empty one: the generator's own diagnostic on failure is far more
  // use than "no admissible end poses", and a pit that has genuinely been
  // walled in is something the procgen invariant should say out loud.
  return poses.length > 0 ? poses : rejected;
}

/**
 * Can the chute actually get to this mouth pose in a straight-ish line?
 *
 * The search does not steer at the mouth, it steers at a corridor
 * {@link APPROACH_DISTANCE} metres behind it, and then joins the two with a
 * biarc. So a mouth whose run-in is blocked is worse than useless: the search
 * spends its whole budget steering at a point it can never occupy, and every
 * biarc it then tries has to turn tighter than the ride allows.
 *
 * That is not hypothetical — it is what was happening. On the canonical seed
 * the run-in for most of the pit's rim lands *inside the castle*, and the rest
 * lands inside the Sky Cruiser's loop. Half a million biarcs were rejected for
 * curvature, from a search aiming at somewhere unreachable.
 *
 * The Sky Cruiser has the same idea in `stationPoses`: a start is only offered
 * if the ground through the station window is clear. This is that, at the other
 * end of an open route.
 */
function approachIsClear(mouth: Pose2): boolean {
  // The last few metres in, which the chute physically occupies...
  for (let back = 0; back <= FINAL_RUN_IN; back += 1.5) {
    if (!openGround(mouth.x - mouth.hx * back, mouth.z - mouth.hz * back)) return false;
  }
  // ...and the corridor point itself, which the search has to be able to reach.
  // Requiring the whole straight line between them to be clear as well is a
  // stricter test than the ride needs — the route arrives on a curve, not a
  // ruler — and it threw away workable landings on seeds where the coaster
  // happens to weave across the run-in.
  return openGround(
    mouth.x - mouth.hx * APPROACH_DISTANCE,
    mouth.z - mouth.hz * APPROACH_DISTANCE,
  );
}

/** Room left between the chute's side and a child standing on the ball pit's doormat ({@link pitDoorComplaint}). */
const DOOR_KEEP_OFF = 0.5;

/** Clear of the castle, of every plot but the two being joined, and in bounds. */
function openGround(x: number, z: number): boolean {
  if (insideCastle(x, z, CORRIDOR_RADIUS)) return false;
  if (!clearsTowersOnTheGround(x, z, CORRIDOR_RADIUS)) return false;
  // The park's real edge, per bearing — the 58 m circle this used to test
  // stopped meaning "in bounds" when the park became a spline (issue #241).
  if (PARK_BOUNDARY.distanceToEdge(x, z) < CORRIDOR_RADIUS) return false;
  for (const [id, entry] of PARK_LAYOUT.entries) {
    if (JOINED_PLOTS.has(id)) continue;
    if (groundArc(x, z, entry.x, entry.z) < entry.boundingRadius + CORRIDOR_RADIUS) {
      return false;
    }
  }
  return true;
}

/**
 * Height along the chute, as a world `y` at plan column (x, z): a single
 * smoothstep from the parapet to the pit — **in distance from the planet's
 * centre, not in world `y`.**
 *
 * `u` is the fraction of the way along. Smoothstep is monotone on [0, 1] and
 * flat at both ends, which gives exactly the three things a slide needs and a
 * straight ramp does not: it leaves the door level rather than over a cliff
 * edge, it is at its steepest in the middle where the drop is the fun, and it
 * flattens into a runout so a child is *delivered* into the ball pit rather
 * than fired into it.
 *
 * ### Why a radius (#645)
 *
 * It used to run from `startY()` to `endY()` in world `y`. On a planet that is
 * the wrong axis: "level" and "downhill" are measured along the local up, which
 * leans away from world `+Y` as the chute runs out from the park's centre. A
 * run-out that was flat in world `y` was *rising* against the local up, and
 * every seed climbed 0.8–3.2 m in all — the lip, and the last 5–8 m into the
 * pit, where a child going 3–13° uphill stops.
 *
 * Held as a radius, "never rises" is a property of the frame a rider is in:
 * a step whose endpoints are at non-increasing distance from the centre has
 * non-positive projection on the up at its midpoint. It is a radius and not an
 * altitude above the ground ({@link worldYAtAltitude}) deliberately — that
 * would copy every hummock of the terrain waves into the chute, and a chute
 * that follows the ground up a hummock climbs just the same.
 *
 * That it never rises is then a property of the function, not of the seed —
 * which is what `theGinormousSlideNeverClimbs` in `test/procgen/invariants.ts`
 * holds every seed to, against the local up of the built chute.
 */
function heightAt(u: number, x: number, z: number, startRadius: number): number {
  const clamped = u < 0 ? 0 : u > 1 ? 1 : u;
  if (clamped <= LIP_FRACTION) return worldYAtRadius(x, z, startRadius);
  const after = (clamped - LIP_FRACTION) / (1 - LIP_FRACTION);
  const eased = after * after * (3 - 2 * after);
  return worldYAtRadius(x, z, startRadius - (startRadius - endRadius()) * eased);
}

/** {@link heightAt}, addressed by metres travelled rather than by fraction. */
function heightAtArc(
  distanceAlong: number,
  totalLength: number,
  x: number,
  z: number,
  startRadius: number,
): number {
  return heightAt(distanceAlong / (totalLength || 1), x, z, startRadius);
}

/**
 * The shallowest southward heading a door is allowed to have.
 *
 * Below this the chute is running almost along the wall rather than out of it,
 * and both numbers derived from the crossing — how long the stub must be, and
 * how wide the hole has to be cut — go to infinity as the heading turns
 * parallel. Clamping keeps them finite; the pose itself is rejected elsewhere.
 */
const MIN_DOOR_HEADING_Z = 0.25;

/** How long a stub must be, along a tangent whose z-component is `headingZ`. */
function doorStubLength(headingZ: number): number {
  return (WALL_STANDOFF + DOOR_INSET) / Math.max(headingZ, MIN_DOOR_HEADING_Z);
}

/**
 * Where the chute's centre crosses the facade's south wall, and how wide the
 * hole there has to be — facade-local.
 *
 * **Not the route's start point.** That sits {@link WALL_STANDOFF} metres
 * *outside* the wall, so on any angled exit it is displaced sideways from where
 * the chute actually goes through, and a hole cut there leaves one edge of the
 * trough buried in masonry. Measured: on the canonical seed the two were 0.67 m
 * apart, enough to overhang the opening.
 *
 * The width follows from the same angle. A chute of half-width `w` crossing a
 * plane at θ off the normal needs `w / cos θ` of opening along the wall — the
 * hole is a slanted slice through it, not a square one.
 */
function doorCrossing(route: SolvedRailRoute): { localX: number; halfWidth: number } {
  const at = { x: 0, z: 0 };
  const tangent = { x: 0, z: 0 };
  route.pointAt(0, at);
  route.tangentAt(0, tangent);
  return crossingOf(at.x, tangent.x, tangent.z);
}

/**
 * {@link doorCrossing}, as arithmetic on a pose rather than on a solved route.
 *
 * Split out so the poses that are *offered* and the hole that is finally *cut*
 * cannot disagree. They did: `doorPoses` spaced its offers by
 * {@link SLIDE_DOOR_HALF_WIDTH}, the 2.10 m a square-on chute needs, while the
 * hole an angled exit actually gets is `CORRIDOR_RADIUS / headingZ +
 * DOOR_SHOULDER`, which grows without bound as the exit turns along the wall.
 * At 18° off the normal that is 2.18 m, and the outermost offer plus that ran
 * to facade-local 12.34 against a wall ending at 12.00 — a hole with its far
 * edge past the corner of the building, leaving a notch in the masonry. Seed 5
 * did exactly that.
 *
 * Two numbers describing one opening, kept in step by hand and by nothing else,
 * is the same shape of bug commit 1 removed from `layout.ts`. Now there is one
 * formula, and {@link doorFitsTheWall} asks it.
 */
function crossingOf(
  startX: number,
  tangentX: number,
  tangentZ: number,
): { localX: number; halfWidth: number } {
  const headingZ = Math.max(tangentZ, MIN_DOOR_HEADING_Z);
  const back = WALL_STANDOFF / headingZ;
  return {
    localX: startX - tangentX * back - BUILDING_CENTRE_X,
    halfWidth: CORRIDOR_RADIUS / headingZ + DOOR_SHOULDER,
  };
}

/**
 * Is the start of the chute this pose implies — its stub back through the wall,
 * and the pose itself — somewhere a finished chute would be allowed to be?
 *
 * **Not a second test: the same one, on the same points.** The points come from
 * {@link stubPoints}, which is also what {@link chutePoints} builds the finished
 * chute's stub from, plus the route's own first point (`heightAt(0)`, the
 * level lip's radius at the pose). The question is {@link chuteComplaint}, which is also what
 * {@link unrideableComplaint} asks of the finished chute. Those points are a
 * subset of every chute that could start from this pose, so a pose refused here
 * is one every route from it would have been refused for — the prune can only
 * save a search, never lose a slide.
 */
function doorStubIsClear(pose: Pose2): boolean {
  const points = stubPoints(pose.x, pose.z, pose.hx, pose.hz);
  const startRadius = startRadiusFor(pose.x, pose.z, pose.hx, pose.hz);
  points.push(new Vector3(pose.x, worldYAtRadius(pose.x, pose.z, startRadius), pose.z));
  return chuteComplaint(points) === null;
}

/**
 * Would the hole this pose implies fit inside the south wall?
 *
 * The wall runs facade-local ±{@link BUILDING_HALF_X}. A hole that runs past
 * either end is not a doorway, it is a missing corner — and it is cheaper to
 * decline the pose than to solve a whole route through it and throw that away.
 */
function doorFitsTheWall(pose: Pose2): boolean {
  const { localX, halfWidth } = crossingOf(pose.x, pose.hx, pose.hz);
  return localX - halfWidth >= -BUILDING_HALF_X && localX + halfWidth <= BUILDING_HALF_X;
}

/**
 * The chute's centre line in world space, from the parapet gap to the pit.
 *
 * The first point is carried back through the door along the start tangent so
 * the chute emerges from the hole in the wall rather than beginning in mid-air.
 * It is collinear with the route's own start heading, so it cannot kink and
 * there is no second formula tracking the wall's surface — extend the curve
 * backwards along itself and it stays correct however the door moves.
 */
function chutePoints(route: SolvedRailRoute): Vector3[] {
  const points: Vector3[] = [];
  const flat = { x: 0, z: 0 };

  route.pointAt(0, flat);
  const startX = flat.x;
  const startZ = flat.z;
  route.tangentAt(0, flat);
  const startRadius = startRadiusFor(startX, startZ, flat.x, flat.z);
  const spacing = pointSpacingFor(route.length, startRadius - endRadius());
  points.push(...stubPoints(startX, startZ, flat.x, flat.z, spacing));

  const steps = Math.max(8, Math.round(route.length / spacing));
  for (let i = 0; i <= steps; i += 1) {
    const u = i / steps;
    route.pointAt(u * route.length, flat);
    points.push(new Vector3(flat.x, heightAt(u, flat.x, flat.z, startRadius), flat.z));
  }
  return points;
}

/**
 * **The chute's stub, and the one owner of it**: the points carried back from a
 * start at (`startX`, `startZ`) along the start heading, through the wall, at
 * the start's own distance from the planet's centre — farthest back first, excluding the start itself.
 *
 * {@link chutePoints} builds the finished chute's stub from this and
 * {@link doorStubIsClear} prunes door offers with it, so the line that is judged
 * before search and the line that is built after it cannot differ.
 */
function stubPoints(
  startX: number,
  startZ: number,
  headingX: number,
  headingZ: number,
  spacing = POINT_SPACING,
): Vector3[] {
  const points: Vector3[] = [];
  // Extend backwards far enough along the route's own heading to land
  // DOOR_INSET past the wall, however steeply it leaves. Still collinear with
  // the start tangent, so the chute cannot kink at the join.
  const stub = doorStubLength(headingZ);
  // Subdivided at the same spacing as the rest of the chute ({@link
  // pointSpacingFor}), not emitted as one long jump back to the wall.
  //
  // The curve through these points is a Catmull-Rom, and its tangent at a point
  // is set by that point's neighbours. A single stub leaves the second point
  // with one neighbour 2.6 m behind and the next 1.6 m ahead, and the resulting
  // asymmetric tangent makes the curve sag and recover across the flat lip —
  // a rise of about a millimetre, on a stretch whose design height is a
  // constant. Uniform spacing removes the asymmetry, so the lip comes out as
  // flat as `heightAt` says it is instead of needing an allowance for not
  // being. Measured: it is what took seed 18 back under `SLIDE_MAY_RISE`.
  const stubSteps = Math.max(1, Math.round(stub / spacing));
  // Level in the rider's frame, like the lip it leads into: the start's own
  // distance from the planet's centre, not the start's world `y`.
  const startRadius = startRadiusFor(startX, startZ, headingX, headingZ);
  for (let i = stubSteps; i >= 1; i -= 1) {
    const back = (stub * i) / stubSteps;
    const x = startX - headingX * back;
    const z = startZ - headingZ * back;
    points.push(new Vector3(x, worldYAtRadius(x, z, startRadius), z));
  }

  return points;
}

/**
 * Where a rider is put down (GAME_DESIGN.md's EXIT rule).
 *
 * Beside the ball pit, on ground a child of `PLAYER_RADIUS` can actually stand
 * on — you climb out of the balls onto the grass. Searched outward from the
 * pit's own rim rather than stated, so it survives the pit moving.
 */
function planExit(points: readonly Vector3[]): { exitX: number; exitZ: number } {
  const fromCastle = Math.atan2(BALL_PIT_Z - BUILDING_CENTRE_Z, BALL_PIT_X - BUILDING_CENTRE_X);
  // Where the chute is too low to walk under (`lowChute.ts`). "The far side
  // from the castle keeps the exit off the chute" is only usually true — the
  // mouth can arrive from any bearing — and an exit under the run-in is one a
  // child is put down inside a solid trough at head height.
  const low = lowChuteSegments(points);
  const bearings: number[] = [0];
  for (let step = 1; step <= 12; step += 1) {
    bearings.push((step * TAU) / 24, (-step * TAU) / 24);
  }
  const clearance = PLAYER_RADIUS + 0.5;
  // **Out past where the exit's own spur could reach the pit**, arriving from
  // any side: the pit's drawn reach, the margin paving keeps off it
  // (`paths.ts`'s `distanceToBuiltSolids`) and the spur's half-width and kerb.
  // From `BALL_PIT_RADIUS + 1.2` until 12 Dec 2026, where a spur coming in
  // along the rim laid its kerb under the rim on all sixteen parks.
  const nearest = BALL_PIT_REACH + BUILT_SOLID_MARGIN + EXIT_SPUR_WIDTH / 2 + PATH_KERB_OVERHANG;
  for (let distance = nearest; distance <= BALL_PIT_RADIUS + 12; distance += 0.5) {
    for (const offset of bearings) {
      // Out from the pit on the far side from the castle first: that is where a
      // child is facing when they land, and it keeps the exit off the chute.
      const bearing = fromCastle + offset;
      const x = BALL_PIT_X + Math.cos(bearing) * distance;
      const z = BALL_PIT_Z + Math.sin(bearing) * distance;
      if (PARK_BOUNDARY.distanceToEdge(x, z) < 2) continue;
      // Off the railway and its fence — the slide solves after the train,
      // so unlike the cruiser's exit it can simply ask (seed 18 landed the
      // exit against the fence).
      if (distanceToRailCorridor(x, z) < RAIL_CORRIDOR_CLEARANCE) continue;
      if (insideCastle(x, z, clearance)) continue;
      if (distanceToLowChute(low, x, z) < clearance) continue;
      let blocked = false;
      for (const [id, entry] of PARK_LAYOUT.entries) {
        if (JOINED_PLOTS.has(id)) continue;
        if (groundArc(x, z, entry.x, entry.z) < entry.boundingRadius + clearance) {
          blocked = true;
          break;
        }
      }
      if (!blocked) return { exitX: x, exitZ: z };
    }
  }
  // Nothing clear anywhere around the pit. Hand back the nearest try rather
  // than nothing: `world/dismount.ts` is the runtime safety net for exactly
  // this, and the procgen invariant is the loud way to hear about it long
  // before a child does.
  return {
    exitX: BALL_PIT_X + Math.cos(fromCastle) * nearest,
    exitZ: BALL_PIT_Z + Math.sin(fromCastle) * nearest,
  };
}

/**
 * Solves the chute, and lets the search itself throw out any route whose
 * **built** height is unsafe.
 *
 * ### The circularity, and why it is no longer paid for with whole solves
 *
 * How high the chute is at a point depends on how far along it that point is
 * *as a fraction of the whole*, and the whole is not known until the route is
 * solved — yet the height is needed **during** the solve, to know whether the
 * chute clears the Sky Cruiser and the castle's towers. So the per-piece test
 * necessarily runs on an assumed length, and the answer may disagree with the
 * assumption.
 *
 * This used to be chased with an outer loop: solve, compare, feed the solved
 * length back in as the next assumption, repeat. **That loop could not
 * converge, because the length map is not a contraction.** It has no attractive
 * fixed point: measured on seed 11 it wandered the full 50–92 m range for 28
 * passes, and on seed 5 it settled into a clean two-cycle, alternating 92 m and
 * 59 m forever with both ends fouling the coaster. Every lap was a complete
 * search thrown away, which is what made game boot a multiple of one solve
 * rather than one solve.
 *
 * It was wrong in the other direction too, and that is the one that shipped a
 * bug. The loop fell out of its pass limit and handed back whatever the last
 * pass produced, whose clearance had been checked against a *different*
 * length's height profile. On seed 11 the search verified an 86 m ride and
 * built a 64.4 m one, putting the chute 1.15 m inside the Sky Cruiser's air at
 * a spot the search had checked and passed — at a height the chute never
 * reached. Nothing was wrong with the search; it was answering a question about
 * a different ride.
 *
 * ### What replaces it
 *
 * `satisfies` — #213's machinery, which exists for exactly this shape of
 * question. It is asked about a **finished route**, so it knows that route's own
 * length and can build the real chute and measure it in three dimensions. There
 * is no assumption left to be wrong about.
 *
 * A route that fails it is set aside and the search moves to its next attempt,
 * the same as a dead end. So the backtracking happens **inside one search**,
 * over the candidates it was already going to generate, instead of by running
 * the whole search again from the top on a different guess. The assumed length
 * handed to `chuteMayPass` is now only a cheap prefilter, and it is allowed to
 * be approximate precisely because it is no longer the thing being trusted.
 *
 * A slide that flies through a roller coaster is not something to ship anyway,
 * so unlike the Sky Cruiser this ride does not accept the unsatisfied fallback:
 * if every attempt was unsafe, this throws and says what was wrong with the one
 * it got. `the ginormous slide keeps its air from the Sky Cruiser` in
 * `test/procgen/invariants.ts` asks the same question of every seed, so a
 * regression shows up as a red test rather than as a park that will not boot.
 *
 * ### Why the brief is its own function
 *
 * It used to be a local inside `planSlide`. It is exported now so that
 * something which is **not** the module owning `SLIDE_PLAN` can build it and
 * solve it a slice at a time — importing that module is precisely what runs the
 * three-and-a-half-second solve, so the loading screen could not otherwise get
 * at the brief without paying for the thing it is trying to spread out. See
 * `slide/plan.ts` for why the ownership splits this way round.
 *
 * It is **pure and safe to call twice**: there is no randomness anywhere in
 * this file outside the search itself, so every pose, filter and constant here
 * is a deterministic function of the layout and the seed. That is what makes
 * "solve it both ways in one process and compare the hashes" a legitimate proof
 * rather than a coincidence, and `check:park-boot` is built on it.
 */
export function slideRouteBriefAt(attempt: SlideAttempt, seedSalt = 0): OpenRouteBrief {
  const { desiredLength, doorCentre } = attempt;
  // The slide's territory is the park itself. `generate.ts` rejects any piece
  // whose corridor comes within `corridorRadius` of this boundary's edge, so
  // handing over the real spline keeps the chute inside the park with the
  // same clearance the old circle pretended to give (issue #241).
  const boundary = solverBoundary(PARK_BOUNDARY);
  // The prefilter does not know which of the door's offers a piece descends
  // from, so it reads the height profile from the square-on offer's start. The
  // offers sit within 1.8 m of it along the wall, so this is as approximate as
  // the assumed length beside it — and, like that, it is only a prefilter:
  // `satisfies` measures the finished chute from its real start.
  const nominalStartRadius = startRadiusFor(
    BUILDING_CENTRE_X + doorCentre,
    southWallZ() + WALL_STANDOFF,
    0,
    1,
  );
  const startPoses = doorPoses(doorCentre);
  const startRadii = startPoses.map((pose) => startRadiusFor(pose.x, pose.z, pose.hx, pose.hz));
  const startRadiusRange = {
    low: Math.min(nominalStartRadius, ...startRadii),
    high: Math.max(nominalStartRadius, ...startRadii),
  };
  return {
    // A stream of its own, so the slide's shape cannot shift because some
    // other ride changed how many random draws it takes.
    // `seedSalt` is the park driver's retry: 0 is the search the park always made.
    seed: (PARK_SEED ^ 0x511de ^ seedSalt) >>> 0,
    vocabulary: SLIDE_VOCABULARY,
    desiredLength,
    // The ceiling, as a wall the search cannot cross rather than a verdict
    // passed on what it brings back. This is the SAME number
    // `unrideableComplaint` judges the finished route by — see
    // {@link MAX_RIDEABLE_LENGTH} for the 92-versus-75 disagreement this
    // replaced, and what it cost seed 5.
    maxLength: MAX_RIDEABLE_LENGTH,
    closed: false,
    startPoses,
    endPoses: pitPoses(),
    // The cheap per-piece prefilter, on the length the ride asks for. Exact
    // enough to keep the search away from the castle and out of the coaster's
    // general area; `satisfies` below is what actually decides.
    clear: (x, z, radius, distanceAlong, toFinish) =>
      chuteMayPass(
        x,
        z,
        radius,
        distanceAlong,
        desiredLength,
        nominalStartRadius,
        toFinish,
        startRadiusRange,
      ),
    satisfies: (candidate) => unrideableComplaint(candidate) === null,
    boundary,
    corridorRadius: CORRIDOR_RADIUS,
    selfClearance: SELF_CLEARANCE,
    minRadius: MIN_TURN_RADIUS,
    // The default 38 m is most of this ride. See `RouteBrief.approachDistance`.
    approachDistance: APPROACH_DISTANCE,
    // 2400, from 700 (issue #241): the pit, the booth and the cruiser all
    // crowd the castle by design, and on a seed where the cruiser's loop
    // wraps low over the run-in the slide needs far more attempts to thread
    // a chute that keeps its air. Decision 6: budgets generous — a park that
    // will not start is worse than one that takes another second to solve.
    budgets: { perJoint: 16, restarts: 2400 },
  };
}

/**
 * The targets tried, in order, until one produces a rideable chute.
 *
 * **Why a ladder and not a number.** Every threshold the search steers by is a
 * *fraction of the target*: `generate.ts` wanders on pure jitter until
 * `BIAS_FROM` (0.45) of it, only attempts to finish from `CLOSE_AFTER` (0.68)
 * of it, and refuses anything but closure past `CLOSE_ONLY_AFTER` (1.45). So
 * the target is not a wish — it is the whole shape of the search, expressed in
 * one number. A fixed 60 quietly asserts that every seed's door-to-pit journey
 * is about the same length, and they are nothing like: measured with
 * `npm run measure:slide-feasibility`, the shortest possible chute is **8.7 m
 * on the canonical seed and 30.4 m on seed 5**.
 *
 * On seed 5 that mis-fit was fatal. Asked for 60 the search wandered its first
 * 27 m without steering at all, and every route it then closed came back over
 * the ceiling: **123 solved, 123 thrown away, and no park**. The seed is not
 * hard — it is solvable at **62 m (69.7 m of chute) and at 65 m (74.1 m)** —
 * it simply was never asked at a target that suited it.
 *
 * Achieved length is *not* monotonic in the target (measured on seed 5: 42, 45,
 * 48, 50, 52, 55, 58 all fail, 62 and 65 solve, 68 fails again), because the
 * target moves the steering thresholds rather than scaling the answer. That is
 * exactly why this is a ladder to walk and not a formula to evaluate.
 *
 * 60 stays first, so **every seed that solves today solves identically today**:
 * the later rungs cost nothing on a park that already works, and the whole cost
 * lands on one that does not. That is the Sky Cruiser's castle-weight retry
 * (Decision 7) applied to the other knob, and Decision 6's rule that a park
 * which will not start is far worse than a park that took another second.
 *
 * **Exported for the loading screen**, which walks the same ladder a rung at a
 * time with the sliced search — one list, both cadences, nothing to drift.
 */
export const DESIRED_LENGTH_LADDER: readonly number[] = [DESIRED_LENGTH, 65, 62, 55, 68, 50];

/** One decision the slide's search is run on: where it leaves, and how long it aims to be. */
export interface SlideAttempt {
  /** Facade-local x along the south wall; one of {@link DOOR_OFFER_CENTRES}. */
  readonly doorCentre: number;
  /** One rung of {@link DESIRED_LENGTH_LADDER}. */
  readonly desiredLength: number;
}

/**
 * **Every decision the slide backtracks over, in the order it tries them.**
 *
 * Door first, then length within each door: the whole length ladder at the
 * original door before anything moves, so a seed that solves today solves the
 * identical slide — the added decisions cost nothing on a park that works.
 *
 * A door whose every offer is refused before search ({@link doorStubIsClear},
 * {@link doorFitsTheWall}) is skipped outright rather than run once per rung:
 * that is what keeps a seed like 326 from paying six whole failed searches to
 * learn something the door's own stub already said.
 *
 * **One list, both cadences.** `planSlide` and the loading screen's sliced
 * search (`boot/parkGeneration.ts`) both walk exactly this, so they cannot build
 * two different slides — `check:park-boot` hashes the two against each other.
 */
function slideAttemptsNow(): readonly SlideAttempt[] {
  return DOOR_OFFER_CENTRES.filter((doorCentre) => doorPoses(doorCentre).length > 0).flatMap((doorCentre) =>
    DESIRED_LENGTH_LADDER.map((desiredLength) => ({ doorCentre, desiredLength })),
  );
}
let slideAttemptsMemo: readonly SlideAttempt[] | null = null;
/** The decisions on offer — door × target length. Memoised per decided castle/cruiser; forgotten on unwind. */
export function slideAttempts(): readonly SlideAttempt[] {
  return (slideAttemptsMemo ??= slideAttemptsNow());
}
/**
 * The same offers, one door per piece: each door's stubs are judged against
 * the towers and the Sky Cruiser (hundreds of short chutes), and all seven
 * doors in one step was the boot's worst single step (58.8 ms).
 */
export function* slideAttemptsSearch(): Generator<number, readonly SlideAttempt[], void> {
  if (slideAttemptsMemo) return slideAttemptsMemo;
  const found: SlideAttempt[] = [];
  let door = 0;
  for (const doorCentre of DOOR_OFFER_CENTRES) {
    door += 1;
    yield door;
    if (doorPoses(doorCentre).length === 0) continue;
    for (const desiredLength of DESIRED_LENGTH_LADDER) found.push({ doorCentre, desiredLength });
  }
  slideAttemptsMemo = found;
  return found;
}
registerPlanCache(() => {
  slideAttemptsMemo = null;
});

/** The blocker when every door was refused before search — one string, both cadences. */
export const NO_CLEAR_DOOR =
  'had no door on the south wall whose stub clears the towers and the Sky Cruiser';

/** How an attempt is named in a complaint, so a refusal says which decision failed. */
export function describeSlideAttempt(attempt: SlideAttempt): string {
  return `at a ${attempt.desiredLength} m target from the door at ${attempt.doorCentre} m along the wall`;
}

/**
 * The seed cannot carry a ginormous slide: every decision in
 * {@link slideAttempts()} was tried and none gave a chute a child could ride.
 * `blocker` is the last thing that stood in the way, in words.
 */
export interface SlideRefusal {
  readonly refused: true;
  readonly attemptsTried: number;
  readonly blocker: string;
  /** True when the refusal is {@link SLIDE_PIECE_BUDGET} running out, not every decision tried. */
  readonly budgetSpent?: true;
}

/**
 * **The most search pieces one slide search may spend before it refuses** —
 * work, not time, so the same seed refuses at the same piece on any machine.
 *
 * A piece is one yield of the chute's route search: one joint of one pairing
 * of a door offer with a pit mouth. Without a ceiling the search's cost is the
 * whole door x length ladder ({@link slideAttempts}: up to 42 decisions), each
 * walking every pairing to its step limit when no route keeps its air from the
 * Sky Cruiser. Measured on seed 11 restart 4 (fix/sb-slidecost), its fourth
 * layout draw: 27 decisions each refused on the cruiser's air after all of
 * their 860-3440 pairings (84% of them ending at the step limit, 2% solving and
 * then failing the 3D check by 0.2-2 m), before the 28th placed — 350 M pieces
 * and 651 s of the plan's 815 s, on a layout the paths then refused anyway.
 *
 * Every other slide search in that solve, and in the restart-0 solves of all
 * sixteen supported seeds, placed within 7.7 M pieces (seed 10, its sixth
 * layout draw); the next largest were 4.5 M and 4.1 M, and most under 0.6 M.
 * The ceiling stood at twice the largest of those, 16 M.
 *
 * **8 M since 10 Dec 2026, because each refusal is paid again.** A search that
 * runs out unwinds to the cruiser, and the next search stands on the same
 * layout and door ladder, so it often runs out too: seed 4 restart 0 spent
 * 16 M refusing, re-drew the cruiser, and was 15 M into the next search when
 * the solve's 40 M ran out — 31 M of 40 M on one layout's slide. Measured over
 * 188 slide searches (seed 4 restarts 0-7 and fifteen accepted parks' shipped
 * restarts, `LGP_TRACE_LIVE`'s per-turn spend): 185 placed, 173 of them under
 * 1.1 M, 4 above 4 M (5.0, 5.7, 9.1 and 15.0 M) — the last two on seed 4
 * restarts that gave up anyway — and the 3 that refused each spent the whole
 * 16 M. Per decision, no placing decision of 129 cost more than 3.9 M. So 8 M
 * is above every placing search but those two, and halves what a layout whose
 * slide will not come pays per refusal.
 *
 * Running out is a refusal like any other — the search could not find a chute
 * within what it is given — and names the same decisions a full refusal does
 * (the cruiser and the layout, in `parkPlan.ts`), so the driver answers it the
 * same way: its next rung.
 */
export const SLIDE_PIECE_BUDGET = 8_000_000;

/**
 * `LGP_TRACE_LIVE=1`: what each decision of a slide search cost and how it
 * ended, on stderr — the same switch the park driver's live trace reads, and
 * like it never part of anything a park stores.
 */
const LIVE_DECISIONS = ((): { write: (s: string) => unknown } | null => {
  const nodeProcess = (globalThis as { process?: { env?: Record<string, string | undefined>; stderr?: { write: (s: string) => unknown } } }).process;
  return nodeProcess?.env?.['LGP_TRACE_LIVE'] === '1' && nodeProcess.stderr ? nodeProcess.stderr : null;
})();

/** The message a refusal is thrown as, by the callers that cannot yet live without a slide. */
export function slideRefusalMessage(refusal: SlideRefusal): string {
  return (
    `the ginormous slide never solved to a chute a child could ride: after ` +
    `${refusal.attemptsTried} decisions (doors at ${DOOR_OFFER_CENTRES.join(', ')} m ` +
    `along the south wall, ${DOOR_OFFER_CENTRES.length - new Set(slideAttempts().map((a) => a.doorCentre)).size} ` +
    `refused before search; target lengths ${DESIRED_LENGTH_LADDER.join(', ')} m), ` +
    `the best on offer ${refusal.blocker}.`
  );
}

/** One attempt at a chute. Null if that attempt admits no route at all. */
function* solveChuteAt(
  attempt: SlideAttempt,
  seedSalt: number,
): Generator<number, { route: SolvedRailRoute; complaint: string | null } | null, void> {
  let route: SolvedRailRoute;
  try {
    // The same solver the train yields through, a few pieces at a time —
    // synchronously it was the boot's one 2.9 s lump.
    route = yield* railRouteSearch(slideRouteBriefAt(attempt, seedSalt));
  } catch (error) {
    // A target that admits no route at all is a rung that did not work, not a
    // park that cannot be built — the next rung gets its turn.
    if (error instanceof RailRouteUnsolvable) return null;
    throw error;
  }
  return { route, complaint: yield* unrideableComplaintSearch(route) };
}

/**
 * **Solves the ginormous slide, start to finish, right now.**
 *
 * The straight-through cadence: `slide/plan.ts` calls this when nothing has
 * pre-warmed a plan, which is every context except the game's own boot — the
 * park harness, `check:park`, `test:procgen`, the fingerprint scripts. It is
 * still one synchronous call that returns a finished plan, so none of them
 * changed.
 *
 * The loading screen's cadence walks the SAME {@link DESIRED_LENGTH_LADDER},
 * building each rung's brief with {@link slideRouteBriefAt}, advancing
 * {@link railRouteSearch} a few milliseconds at a time, judging the rung with
 * {@link unrideableComplaint} and finishing with {@link finishSlidePlan} —
 * the same steps in the same order over the same briefs, which is why the two
 * cadences cannot produce two different slides. `check:park-boot` proves it
 * by running both in one process and comparing a hash of the finished chute.
 */
export function planSlide(): PlannedSlide {
  const outcome = solveSlide();
  if ('refused' in outcome) throw new Error(slideRefusalMessage(outcome));
  return outcome;
}

/**
 * {@link planSlide}, total: a finished plan, or a {@link SlideRefusal} naming
 * what blocked it — never a throw for a seed that cannot carry the ride.
 *
 * **Nothing consumes the refusal yet.** `SLIDE_PLAN` is built by
 * {@link planSlide}, which throws it, and so does the loading screen — because
 * 27 modules read the slide unconditionally and a park without one is a visible
 * design change that is Jim's call, not this solver's. So today every path still
 * throws on a seed that cannot carry the ride; this is the total function those
 * paths can move onto once the readers can live without a slide.
 */
export function solveSlide(seedSalt = 0): PlannedSlide | SlideRefusal {
  const steps = slideSearch(seedSalt);
  for (;;) {
    const step = steps.next();
    if (step.done) return step.value;
  }
}

/**
 * The same search, offered up one attempt at a time so the park's driver can
 * stop between frames: `check:park-boot` measured the whole slide solve as one
 * 2.9 s lump (0 pieces) when it ran synchronously inside a boot slice.
 */
export function* slideSearch(seedSalt = 0): Generator<number, PlannedSlide | SlideRefusal, void> {
  const found = yield* slideRouteSearch(seedSalt);
  if ('refused' in found) return found;
  return yield* finishSlideSearch(found.route);
}

/**
 * **The search half of {@link slideSearch}: the chute's route, or a refusal —
 * never the finished plan.**
 *
 * Split out because the two halves read different decisions. The search reads
 * the layout (the castle, the pit, the plots), the Sky Cruiser and the seed —
 * nothing else; the finish reads the railway too ({@link planExit} keeps the
 * exit off the rail corridor). So a railway re-draw leaves this half's answer
 * unchanged, byte for byte, and the park's slide builder keeps it rather than
 * searching again (see `parkPlan.ts`).
 */
export function* slideRouteSearch(
  seedSalt = 0,
): Generator<number, { readonly route: SolvedRailRoute } | SlideRefusal, void> {
  // `satisfies` cannot fail a park on its own — the generator hands back the
  // first route that solved if none satisfied. For a coaster that is the right
  // trade; for a slide through a roller coaster it is not, so what the search
  // was asked is asked again here, of the route it actually handed back.
  //
  // **The same function, deliberately.** This guard used to re-check only the
  // height half of a two-clause `satisfies`, so a fallback route could come
  // back over-length and be accepted: measured at **90.28 m against a 75 m
  // cap** with `satisfied: false`. That is the identical shape of bug this
  // whole rewrite exists to kill — a check reporting success about something
  // it is not describing — and it arrived the identical way, by a second copy
  // of a condition drifting from the first. There is now one owner and nothing
  // to keep in step.
  const attempts = yield* slideAttemptsSearch();
  let lastComplaint = attempts.length === 0 ? NO_CLEAR_DOOR : 'never solved a route at all';
  let tried = 0;
  let spent = 0;
  for (const decision of attempts) {
    tried += 1;
    yield tried;
    const chute = solveChuteAt(decision, seedSalt);
    const spentBefore = spent;
    const decided = (how: string): void => {
      LIVE_DECISIONS?.write(`slide-decision~ ${tried}/${attempts.length} pieces=${spent - spentBefore} ${how}\n`);
    };
    let step = chute.next();
    while (!step.done) {
      spent += 1;
      if (spent > SLIDE_PIECE_BUDGET) {
        decided('budget');
        return {
          refused: true,
          attemptsTried: tried,
          budgetSpent: true,
          blocker:
            `spent its ${SLIDE_PIECE_BUDGET} search pieces ${describeSlideAttempt(decision)}, ` +
            `${tried - 1} of ${attempts.length} decisions refused before it (the last: ${lastComplaint})`,
        };
      }
      yield step.value;
      step = chute.next();
    }
    const attempt = step.value;
    if (!attempt) {
      decided('no-route');
      lastComplaint = `admitted no route ${describeSlideAttempt(decision)}`;
      continue;
    }
    if (attempt.complaint !== null) {
      decided('complaint');
      lastComplaint = `${attempt.complaint} (${describeSlideAttempt(decision)})`;
      continue;
    }
    // **Then whether its own cameras can film it** — asked last because it is
    // the dear one (about a second: the trackside eyes are searched and stood
    // against the built chute), and asked here rather than left to the park's
    // trackside clause, which could only refuse the whole park after a build.
    // A chute that fails it is a collision like any other: the next decision.
    // See `cameraJudge.ts`.
    yield tried;
    const unfilmed = slideCamerasComplaint(chutePoints(attempt.route));
    decided(unfilmed === null ? 'placed' : 'unfilmed');
    if (unfilmed === null) return { route: attempt.route };
    lastComplaint = `${unfilmed} (${describeSlideAttempt(decision)})`;
  }
  return { refused: true, attemptsTried: tried, blocker: lastComplaint };
}

/**
 * Everything after the search: the chute, the guard, the doorway and the exit.
 *
 * Takes the solved route rather than solving one, so the route can have come
 * from either cadence — {@link planSlide}'s straight-through ladder or the
 * loading screen's sliced one — and be finished by **this** code either way.
 * The order of the calls below is the order `planSlide` has always made them in
 * and is deliberately preserved; nothing here draws randomness, but keeping one
 * sequence means there is no second one to drift.
 */
export function finishSlidePlan(route: SolvedRailRoute): PlannedSlide {
  const steps = finishSlideSearch(route);
  for (;;) {
    const step = steps.next();
    if (step.done) return step.value;
  }
}

/**
 * The finish in pieces: the chute's points, the rideability judge (which
 * walks every point against the cruiser), the exit and the door, each its own
 * piece — `check:park-boot` measured the finish as one 80 ms slice.
 */
export function* finishSlideSearch(route: SolvedRailRoute): Generator<number, PlannedSlide, void> {
  const points = chutePoints(route);
  yield 0;
  // `satisfies` cannot fail a park on its own — the generator hands back the
  // first route that solved if none satisfied. For a coaster that is the right
  // trade; for a slide through a roller coaster it is not, so what the search
  // was asked is asked again here, of the route it actually handed back.
  //
  // **The same function, deliberately.** This guard used to re-check only the
  // height half of a two-clause `satisfies`, so a fallback route could come
  // back over-length and be accepted: measured at **90.28 m against a 75 m
  // cap** with `satisfied: false`. That is the identical shape of bug this
  // whole rewrite exists to kill — a check reporting success about something
  // it is not describing — and it arrived the identical way, by a second copy
  // of a condition drifting from the first. There is now one owner and nothing
  // to keep in step.
  const complaint = yield* unrideableComplaintSearch(route, points);
  yield 0;
  if (complaint) {
    throw new Error(
      `the ginormous slide never solved to a chute a child could ride: ` +
        `after ${route.report.satisfyRejects} rejected routes across ` +
        `${route.report.startPoseCount} attempts, the best on offer ${complaint}.`,
    );
  }

  const { exitX, exitZ } = planExit(points);
  yield 0;

  // Where the chute actually goes through the wall, read back off the solved
  // route. Asking the route rather than re-deriving the pose is the whole
  // point: there is then one answer to "where is the door", and the masonry and
  // the ride are both reading it rather than each holding their own copy.
  const crossing = doorCrossing(route);

  return {
    name: 'ginormousSlide',
    route,
    points,
    exitX,
    exitZ,
    startY: points[0]!.y,
    endY: endY(),
    facadeDoorMinX: crossing.localX - crossing.halfWidth,
    facadeDoorMaxX: crossing.localX + crossing.halfWidth,
    roofDoorMinX: ROOF_ENTRY_X - ROOF_DOOR_HALF_WIDTH,
    roofDoorMaxX: ROOF_ENTRY_X + ROOF_DOOR_HALF_WIDTH,
    entryX: ROOF_ENTRY_X,
    entryZ: ROOF_ENTRY_Z,
  };
}

/**
 * **Is this a slide worth building?** The single owner of that question.
 *
 * Returns a description of the first thing wrong, or null if the route is good.
 * Both the search's {@link RouteBrief.satisfies} and `planSlide`'s post-solve
 * guard ask *this function* — which is the whole point of it existing. They used
 * to hold two different copies of the condition: `satisfies` tested length **and**
 * height, the guard re-tested height alone. So when the generator's unsatisfied
 * fallback fired, an over-length route walked straight past the guard —
 * reproduced at **90.28 m against a 75 m cap**, `satisfied: false`, no throw.
 *
 * A second copy of a rule is a second place for it to rot. One function, asked
 * twice, cannot disagree with itself.
 *
 * ### Why these three, and no others
 *
 * **Length** is not height-sensitive, but it is the other half of what makes a
 * ride rideable rather than a lazy river, and it is checked here so that the
 * answer has one home. See {@link MAX_RIDEABLE_LENGTH}.
 *
 * **Cruiser air** and **tower clearance** qualify because both `cruiserFoulsEveryHeight`
 * and `clearsTowers` take the height as an argument, so during the search both
 * were answered against an *estimated* length. Everything else the search checks
 * — the castle rectangle, the park's other plots, the boundary, the chute
 * against itself — is decided in plan view and cannot have been changed by the
 * length coming out somewhere else.
 *
 * Measured in 3D off the finished curves, so it cannot be fooled by the estimate
 * the search ran on. The Sky Cruiser check uses the exact `nearestPoint` rather
 * than the sampled polyline the search uses for speed.
 */
export function unrideableComplaint(route: SolvedRailRoute): string | null {
  const steps = unrideableComplaintSearch(route);
  for (;;) {
    const step = steps.next();
    if (step.done) return step.value;
  }
}

/** The same judge, yielding every {@link JUDGE_PIECE} chute points. `points` may be handed in when the caller already has them. */
export function* unrideableComplaintSearch(
  route: SolvedRailRoute,
  points?: readonly Vector3[],
): Generator<number, string | null, void> {
  if (route.length > MAX_RIDEABLE_LENGTH) {
    const start = { x: 0, z: 0 };
    route.pointAt(0, start);
    const heading = { x: 0, z: 0 };
    route.tangentAt(0, heading);
    const drop = startRadiusFor(start.x, start.z, heading.x, heading.z) - endRadius();
    return (
      `is ${route.length.toFixed(2)} m long against a ${MAX_RIDEABLE_LENGTH} m ` +
      `ceiling — at that length the drop of ${drop.toFixed(2)} m is ` +
      'spread so thin the ride is a lazy river a child stops halfway down'
    );
  }

  const chute = points ?? chutePoints(route);
  yield 0;
  const complaint = yield* chuteComplaintSearch(chute);
  if (complaint) return complaint;
  yield 0;
  const low = lowChuteSegments(chute);
  return pitDoorComplaint(low) ?? castleDoorComplaint(low);
}

/**
 * **Does the chute leave the ball pit's own door standable?** The pit is one of
 * the two plots this ride joins, so nothing else keeps the chute off it — and
 * its last ~12 m are a solid trough at head height (`lowChute.ts`). Seed 2
 * restart 3 came down along the pit's west side and in past its door, the
 * trough's edge 0.30 m from the doormat at 1.0-1.3 m over the ground: the door
 * could not be reached, and the pit's paving could not join the gate's
 * (`drawnPavingReachesEveryDoor`). Asked of the curve that is built, because
 * the chute arrives on a biarc: a straight run-in back from the mouth's pose
 * missed this one by heading away from where the chute really came from.
 */
function pitDoorComplaint(low: Float64Array): string | null {
  const pit = PARK_LAYOUT.entries.get('ballPit');
  if (!pit) return null;
  const clear = distanceToLowChute(low, pit.entranceX, pit.entranceZ);
  const needed = PLAYER_RADIUS + DOOR_KEEP_OFF;
  if (clear >= needed) return null;
  return (
    `comes down past the ball pit's own door with its side ${clear.toFixed(2)} m from the doormat at ` +
    `head height (a child standing there needs ${needed.toFixed(2)} m) — the pit could not be walked into`
  );
}

/** Plan spacing of the samples {@link castleDoorComplaint} takes along the door's line, metres: it can misread the chute's distance by half of this. */
const DOOR_LINE_STEP = 0.1;

/**
 * **Does the chute leave the castle's own front door walkable, straight in from
 * the castle's own ground?** The same question as {@link pitDoorComplaint}, of
 * the castle's door: the low end of the chute is a solid trough at head height,
 * and nothing else kept it off the line a child walks in along.
 *
 * Seed 2 restart 5 brought the chute down across that line from 8.2 m out from
 * the door's stand spot to past the castle's bounding circle, at 1.2 m: the
 * acceptance walk (`check:castle-towers`, "the castle's front door is not
 * reachable") stopped on it and refused the whole park, 322 s in. Asked here,
 * where a different chute is one more rung of the slide's own search.
 *
 * The line is the one that acceptance walk takes: the door's centre line
 * (`CASTLE_DOORMAT_LOCAL`, which the `frontDoor` zone stands on too), straight
 * out along +Z — the way the door faces on every bearing — from the facade to
 * where the building anchor's `boundingRadius` crosses it. The room is the
 * pit door's: a child's radius and {@link DOOR_KEEP_OFF}.
 */
export function castleDoorComplaint(low: Float64Array): string | null {
  const building = PARK_LAYOUT.entries.get('building');
  if (!building) return null;
  const x = facadeX(CASTLE_DOORMAT_LOCAL[0]);
  const fromZ = facadeZ(BUILDING_HALF_Z);
  const across = x - building.x;
  const toZ = building.z + Math.sqrt(Math.max(0, building.boundingRadius ** 2 - across * across));
  const needed = PLAYER_RADIUS + DOOR_KEEP_OFF;
  for (let z = fromZ; z <= toZ; z += DOOR_LINE_STEP) {
    const clear = distanceToLowChute(low, x, z);
    if (clear >= needed) continue;
    return (
      `comes down across the castle's front door ${(z - fromZ).toFixed(2)} m out from the facade, its side ` +
      `${clear.toFixed(2)} m from the door's line at head height (a child walking in needs ${needed.toFixed(2)} m) ` +
      `— the castle could not be walked into from its own ground`
    );
  }
  return null;
}

/**
 * The height-sensitive half of {@link unrideableComplaint}: does any of these
 * chute points foul the Sky Cruiser's air or a castle tower? Split out so
 * {@link doorStubIsClear} asks exactly this, of exactly the stub's points,
 * rather than a copy of it.
 */
function chuteComplaint(points: readonly Vector3[]): string | null {
  // Synchronous on purpose: `doorStubIsClear` compares this with `null`, and a
  // generator object never is — for an hour every door on every seed was
  // refused that way, invisibly to tsc and visibly only in the live trace.
  const steps = chuteComplaintSearch(points);
  for (;;) {
    const step = steps.next();
    if (step.done) return step.value;
  }
}
/**
 * Chute points judged per piece of the rideability walk.
 *
 * **8, down from 32.** The number was chosen when this judged the ~90 control
 * points; it now judges the ~189 samples of the swept curve, and each one costs
 * a `cruiser.nearestPoint` that walks the Sky Cruiser's whole loop. Measured by
 * `check:park-boot` at 32: one slice doing **3 work units in 30.1 ms** of
 * attested busy time against a 20.2 ms allowance — about 10 ms per piece, which
 * is a frame and a quarter for one of them. At 8 a piece is a quarter of that
 * and the boot stops hitching.
 *
 * It changes no verdict: the generator yields more often and judges exactly the
 * same points in exactly the same order.
 */
const JUDGE_PIECE = 8;
function* chuteComplaintSearch(
  controls: readonly Vector3[],
): Generator<number, string | null, void> {
  // **Judge the line that gets built, not the controls it is threaded through.**
  // `SlideRide` sweeps a Catmull-Rom through these points and that curve sags
  // between them: on seed 11 the built chute came within 5.47 m of the Sky
  // Cruiser where the control polygon kept 5.50 m, so this passed a ride the
  // park then drew too close. `chuteCentreLine` is the same curve `SlideRide`
  // builds, at the same 0.4 m `parkFacts.ts` measures it at.
  const points = chuteCentreLine(controls);
  // **Building that curve is itself a unit of work.** `chuteCentreLine` threads
  // a fresh Catmull-Rom through ~90 controls and measures its arc length, which
  // is a couple of hundred curve evaluations before a single point has been
  // judged. Left unyielded it landed in whichever slice the caller was in the
  // middle of, and `check:park-boot` caught the result: one slice, **one work
  // unit, 27.5 ms** of attested busy time against a 23.0 ms allowance, "during
  // shaping the ginormous slide". Yield first so the frame that pays for the
  // curve pays for nothing else.
  yield 0;
  let judged = 0;
  const cruiser = COASTER_PLANS.cruiser.route;
  let worst = Infinity;
  let worstAt: Vector3 | null = null;
  for (const point of points) {
    judged += 1;
    if (judged % JUDGE_PIECE === 0) yield judged;
    // The cruiser as drawn, in the chute's own world frame (`nearestDrawnPoint`).
    const near = cruiser.nearestDrawnPoint(point.x, point.z);
    const horizontal = Math.hypot(near.x - point.x, near.z - point.z);
    const vertical = Math.abs(near.y - point.y);
    // Only a point that is close horizontally is a candidate for fouling at
    // all; where it is, the vertical gap is what has to be big enough.
    if (horizontal > CRUISER_OVERLAP) continue;
    if (vertical < worst) {
      worst = vertical;
      worstAt = point;
    }
  }
  if (worstAt && worst < CRUISER_AIR) {
    return (
      `fouls the Sky Cruiser, only ${worst.toFixed(2)} m of air ` +
      `at (${worstAt.x.toFixed(1)}, ${worstAt.y.toFixed(1)}, ${worstAt.z.toFixed(1)}) ` +
      `against ${CRUISER_AIR} m required`
    );
  }

  // The trough's underside stays out of the ground. Nothing asked this before,
  // and the chute's heights are a smoothstep in world `y` chosen without
  // looking at the ground under the route, so a route that ran out over
  // rising ground simply went into it: measured on this branch, seed 326's
  // chute reached 0.48 m *below* the grass 8 m before the pit. A faster search
  // (it stopped exploring routes that could never finish under the length
  // ceiling) then found routes on seeds 11 and 24 that did the same, by up to
  // 1.47 m — so it is asked here, where the search can backtrack over it.
  // These last two walks used to run to completion without yielding once, so
  // the whole ground pass and the whole tower pass fell inside whatever slice
  // the cruiser walk happened to end in — three passes' work, one frame's
  // budget. They are sliced on the same `JUDGE_PIECE` as the first.
  for (const point of points) {
    judged += 1;
    if (judged % JUDGE_PIECE === 0) yield judged;
    const underside = altitudeAt(point.x, point.y, point.z) - CHUTE_ENVELOPE.below;
    if (underside >= 0) continue;
    return (
      `runs into the ground at (${point.x.toFixed(1)}, ${point.y.toFixed(1)}, ` +
      `${point.z.toFixed(1)}), its underside ${(-underside).toFixed(2)} m below the grass`
    );
  }

  for (const point of points) {
    judged += 1;
    if (judged % JUDGE_PIECE === 0) yield judged;
    if (clearsTowers(point.x, point.z, point.y, CORRIDOR_RADIUS)) continue;
    return (
      `runs into a castle tower at (${point.x.toFixed(1)}, ${point.y.toFixed(1)}, ` +
      `${point.z.toFixed(1)}), which needs ${CORRIDOR_RADIUS} m of clearance`
    );
  }

  return null;
}

/**
 * The chute is built in **world space**, at park level, so there is no origin
 * to offset it by. `SLIDE_GROUP_ORIGIN` used to live here and is gone with the
 * reparent — it described a frame the slide no longer hangs in, and a constant
 * describing the wrong frame is worse than none.
 */

