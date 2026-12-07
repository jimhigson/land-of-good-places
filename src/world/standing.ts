import { Vector3 as Vector3Impl, type Vector3 } from 'three';
import { JUMP_CLEARANCE_GRACE, MAX_AUTO_HOP_HEIGHT, type CollisionWorld } from './Collision';
import { CLEAR_EPSILON, PATH_GRAZE } from './squeeze';
import type { GroundSampler } from '../entities/Player';
import { STEP_MARGIN, carryFrom, carryReference, riseBetween, stepCeilingAt } from './building/stepReach';
export { STEP_MARGIN } from './building/stepReach';
import { BUILDING_STEP_UP, PLAYER_MAX_SPEED, PLAYER_RADIUS } from '../core/constants';
import { KID_HEIGHT } from '../art/models/kidHeight';

/**
 * **Where her feet come to rest at `(x, z)`, reached from height `y`** — the
 * higher of the ground there (the terrain, a castle floor, a ramp, a bridge
 * deck: whatever the walk sampler says) and the top of the highest solid whose
 * footprint covers the point, within the same one-step reach.
 *
 * Jim, 17 Oct 2026: *"anything should be jumpable with no special 'floor'
 * being marked to make it so."* This is the whole of that, for the feet: a
 * solid's top is somewhere to land because the solid is solid. Nothing
 * registers a floor on top of a bench, a crate or a garden wall; the
 * `CollisionWorld` that stops her walking through one is asked where its top
 * is ({@link CollisionWorld.highestTopAt}) and that is the answer.
 *
 * The one owner of the rule, for everything that moves her: `Player`'s own
 * ground query, and `scripts/playerSim.mts`, the measuring rigs' copy of her
 * movement, which must land where she lands or measure a different girl.
 *
 * The reach is {@link stepCeilingAt}'s, the same one the walk sampler spends,
 * measured from the same reference — so a top is in reach exactly when a deck
 * at that height would be, and a jump that has carried her feet within a step
 * of a top, over it, puts her on it — and only where she fits under whatever
 * hangs over it ({@link solidStepCeiling}).
 *
 * Deliberately **not** what the route lattice, the crowd or the park generator
 * stand on. They ask the walk sampler alone (`WalkSurfaces.sample`), the
 * ground: nobody else in the park jumps, so a solid's top is somewhere only
 * she can be, and keeping it out of their world keeps every route, every
 * crowd walk and every generated park exactly what it was. See
 * HANDOFF-engine-solids.md, "who stands on what".
 */
export function standingHeight(ground: number, collision: CollisionWorld, x: number, z: number, y: number): number {
  if (!collision.anyTopToStandOn()) return ground;
  // The step's own reach first: headroom only ever lowers it, so where no top
  // stands over the ground within a step, none does within less, and the
  // underside over her (`ceilingAt`) need not be asked — most of the park,
  // most of the time.
  const step = stepCeilingAt(x, z, y);
  if (collision.highestTopAt(x, z, step) <= ground) return ground;
  const top = collision.highestTopAt(x, z, solidStepCeiling(collision, x, z, y, step));
  return top > ground ? top : ground;
}

/**
 * **Her feet's sampler** — `ground`'s surface, or the top of a solid within a
 * step, whichever is higher: {@link standingHeight} over a whole sampler. What
 * `Player` stands on (`groundAt`), what her lattice reads its levels from
 * (`NavGrid`'s `standsOnSolids`), and what a check that asks the put-down rule
 * "as `Player` asks it" must hand the rule.
 */
export function feetSampler(ground: GroundSampler, collision: CollisionWorld): GroundSampler {
  return (x, z, y) => standingHeight(ground(x, z, y), collision, x, z, y);
}

/**
 * **The highest solid top she can step or come down onto at `(x, z)`, from
 * `reference`** — one step's reach ({@link stepCeilingAt}, the walk sampler's
 * own), and no higher than leaves room for her whole body under whatever hangs
 * over the point (`CollisionWorld.ceilingAt`, the underside her rising head
 * stops at in {@link riseUnder}).
 *
 * **Headroom.** A bench under a bus shelter's canopy, a cart under its
 * parasol: a top she cannot stand on without her head inside the solid above
 * it is not somewhere to stand. Measured against the reach rather than after
 * it, so the lateral rule (`resolve`'s `'stepped'`), her feet
 * ({@link standingHeight}) and her lattice all refuse the same tops — such a
 * top is a side she bumps, not a step she takes and is then shoved off by the
 * thing over it. The one owner of the rule for everything that stands on
 * solids.
 */
export function solidStepCeiling(collision: CollisionWorld, x: number, z: number, reference: number, step = stepCeilingAt(x, z, reference)): number {
  return Math.min(step, collision.ceilingAt(x, z, reference) - KID_HEIGHT);
}

/**
 * **How deep inside something solid a body may stand and still be standing
 * there, metres** — deeper than this, held for `Player`'s wait, is a wedge.
 * `resolve` ends in exact contact, so ordinary contact is far below it.
 */
export const WEDGE_DEPTH = 0.05;

/**
 * **How deep inside something that holds her she stands at `position`, with
 * her feet on `feetY`** — the one owner of "is she wedged?", for `Player`'s
 * wedge rescue and for every check that asks whether a landing left her
 * stuck (`check:solids`' census counts any such landing a failure).
 *
 * Inside a body below its top and above its base, her whole height asked, as
 * `resolve` asks it. Not a top she stands on, and not anything within a step
 * of her feet, **however narrow its top**: a step she walks up onto or hops
 * clear of holds nobody. The library armchair's rolled arms stand 0.36 m over
 * its seat, too narrow a crown to stand on, and on the seat her body — 1.24 m
 * across, against a 0.86 m seat — reaches 0.19 m into each: counted as a
 * wedge, they popped her out of the chair half a second after she landed in
 * it (QA on PR #722, round two).
 */
export function wedgeDepth(collision: CollisionWorld, position: Vector3, feetY: number): number {
  return collision.deepestSolidOverlap(position, PLAYER_RADIUS, 0, (x, z) => solidStepCeiling(collision, x, z, feetY), KID_HEIGHT, position.y, true);
}

/**
 * **How deep she stands in any body she is not stood on top of, her feet on
 * `feetY`** — however low it is. The question {@link wedgeDepth} does not
 * ask: a step-high body she could stand on is one she is on or beside, never
 * half inside — standing 0.44 m inside seed 5's knee-high wall at ground level
 * read as no wedge at all, because its top was within a step (#843). What she
 * leans on rather than stands in is the one thing set aside: a crown within a
 * step and too narrow for her feet, a chair's rolled arm (`Collision.ts`'s
 * `leansOn`; the armchairs, QA on PR #722 round two).
 *
 * The measure of whether a squeeze has left her in something — the squeeze
 * invariant's and `check:solids`' — and the rule {@link fitsAt} judges by.
 */
export function bodyDepth(collision: CollisionWorld, position: Vector3, feetY: number): number {
  return collision.deepestSolidOverlap(position, PLAYER_RADIUS, 0, undefined, KID_HEIGHT, feetY, false, feetY, (x, z) => solidStepCeiling(collision, x, z, feetY));
}

/**
 * **How far the push that settles her may carry her, and the place still be
 * one she fits**, metres. Off a top's edge her body still reaches its full
 * radius into the body she has stepped off, and a garden wall's top is drawn
 * up to a third of a metre out from its footprint at the park's edge: a metre
 * holds both, and nothing a slot can offer.
 */
export const FIT_REACH = 1;

/** Where {@link fitsAt}, {@link standOn} and {@link nearestFit} found her room, reused call to call. */
const fitTarget = { x: 0, z: 0 };

/**
 * **Does she fit at `probe`, her feet on `feetY`?** — clear of every body
 * that holds her there by {@link bodyDepth}'s rule, or a way clear of them
 * within {@link FIT_REACH} that deepens nothing she is in and touches nothing
 * she is not (`CollisionWorld.nearestClear`: exact, where the pushes it
 * replaces were not). Between a wall's face and a bush's crown 0.2 m apart,
 * the pushes drifted her out along the face and said she fitted; there is no
 * way out of that slot short of 2.65 m along it, and this says so (#843).
 */
export function fitsAt(collision: CollisionWorld, probe: Vector3, feetY: number): boolean {
  if (bodyDepth(collision, probe, feetY) <= CLEAR_EPSILON) return true;
  const lean = (x: number, z: number): number => solidStepCeiling(collision, x, z, feetY);
  return Number.isFinite(collision.nearestClear(probe, PLAYER_RADIUS, FIT_REACH, fitTarget, 0, undefined, KID_HEIGHT, feetY, false, feetY, Number.NaN, undefined, lean));
}

/** Scratch bodies for {@link getsOut}. */
const outFrom = new Vector3Impl();
const outTo = new Vector3Impl();

/**
 * **Does going from `(fromX, fromZ)`, feet at `fromY`, to `(toX, toZ)`, feet
 * at `toY`, take her less deep into what holds her** ({@link bodyDepth})?
 * The holds' "any way out is hers": a hold that puts her back deeper into a
 * body than the move took her is no hold. Asked by the body, never by the
 * wedge's step-exempt measure — on seed 3 she stood 0.67 m inside a paddling
 * pool's rim, its top just within a step of her feet where she stood and
 * just past one a hand's breadth on, and the hold put her back on every frame
 * her way out took her the hand's breadth.
 */
export function getsOut(collision: CollisionWorld, fromX: number, fromY: number, fromZ: number, toX: number, toY: number, toZ: number): boolean {
  const before = bodyDepth(collision, outFrom.set(fromX, fromY, fromZ), fromY);
  if (before <= CLEAR_EPSILON) return false;
  return bodyDepth(collision, outTo.set(toX, toY, toZ), toY) < before - GETTING_OUT;
}

/** How much less deep a move must leave her to be a way out, metres: float noise. */
const GETTING_OUT = 1e-4;

/**
 * **Does a step up from `(fromX, fromZ)`, feet at `fromY`, onto `toY` at
 * `(toX, toZ)` take her deeper into something** ({@link bodyDepth}) than it
 * found her? A step is onto a top, not into what stands beside it: a sprint
 * along a garden wall stepped up onto a wall post's top, a step's height
 * over her feet, with a bush a hand from the post — on the post her body was
 * 0.26 m into the bush, and there she stayed (seed 2's census). `fitsAt` let
 * it, because a clear place lay within a metre; the pinch guard's rule, that
 * a step may not leave her deeper than it found her, does not.
 */
export function stepsUpInto(collision: CollisionWorld, fromX: number, fromY: number, fromZ: number, toX: number, toY: number, toZ: number): boolean {
  if (!(toY > fromY + STEP_DOWN_ASKED)) return false;
  const after = bodyDepth(collision, outTo.set(toX, toY, toZ), toY);
  if (after <= CLEAR_EPSILON) return false;
  return after > Math.max(bodyDepth(collision, outFrom.set(fromX, fromY, fromZ), fromY), 0) + GETTING_OUT;
}

/** Scratch body for {@link dropWedges}. */
const dropProbe = new Vector3Impl();

/**
 * **Is she clear here, or one push from clear?** — her body in nothing
 * ({@link bodyDepth}), or the nearest place she is clear no further than her
 * deepest overlap (and a graze): out of one body by the way straight out of
 * it, not round a second one beside it. Where the nearest clear place is
 * further than that, what holds her is two things at once — a squeeze.
 */
function pushesClear(collision: CollisionWorld, probe: Vector3, feetY: number): boolean {
  const depth = bodyDepth(collision, probe, feetY);
  if (depth <= CLEAR_EPSILON) return true;
  const lean = (x: number, z: number): number => solidStepCeiling(collision, x, z, feetY);
  return collision.nearestClear(probe, PLAYER_RADIUS, depth + PATH_GRAZE, fitTarget, 0, undefined, KID_HEIGHT, feetY, false, feetY, Number.NaN, undefined, lean) <= depth + PATH_GRAZE;
}

/**
 * **Would walking off here drop her somewhere she does not fit?** — her body
 * stood at `(x, z)` at each height on the way down to the ground below, and
 * at some height in two things at once ({@link pushesClear}).
 *
 * Walking off a top into a crack narrower than she is — off a low wall into
 * the slot before the bush behind it, off a bush between two more — is a
 * drop into a wedge, and held there by the stick, the rescue that lifts her
 * out puts her back where the same stick walks her in again: seed 5's wall
 * and bush at (−35.9, −9.2), five times in four seconds (QA on PR #722). A
 * body 1.24 m across does not fall into a 0.8 m slot: she stays on the top,
 * at its edge, as she would on a ledge over a gap too narrow to step into.
 *
 * The top she steps off is a wall to her below it, however low: stepped off
 * a knee-high wall into the 0.2 m before a bush, the wall she had just left
 * read as a step, and the slot as somewhere to stand (#843).
 *
 * Asked by one push, not by a way out within a metre ({@link fitsAt}): off a
 * plinth beside a stone wall's round end and a Sky Cruiser pylon, the landing
 * was 0.78 m into the wall with the way out 0.89 m round the pylon — "fits",
 * by a metre's reach — and the stick, held on into the corner, beat the escort
 * and drove her where there was no way out at all (seed 4).
 *
 * And where it ends, clear outright: a step down is never into a body. Off
 * the edge of an engine's boiler onto its cab front 0.12 m below, she came
 * down 0.53 m into the boiler — one push from clear, but that push was over
 * the slot beside the engine, so it never came, and she stood in the boiler
 * for good (the unit test's engine). A step down she was already in deeper
 * is the holds' `getsOut`, not this.
 *
 * Unless one push out of what she came down in puts her on a floor level
 * with it ({@link landsBeside}) — which needs her ground, `groundAt`, so a
 * hold that has it gives it. Stepped off a knee-high box, her middle a stride
 * past its edge, she comes down 0.53 m inside it: the box she has just left,
 * and a push from open ground beside it. Asked "clear outright", every edge
 * of every top a step or more high held her for good, and she could only
 * ever jump down (552 of 775 tops on seed 5 with no edge to walk off; main,
 * 33). The boiler's push was over the slot, which no floor is level with.
 */
export function dropWedges(
  collision: CollisionWorld,
  x: number,
  z: number,
  groundY: number,
  fromY = groundY,
  groundAt?: GroundSampler,
  /** How many further drops in a row a push off a ledge is followed down ({@link landsBeside}). */
  follows = LEDGE_FOLLOWS,
): boolean {
  // Down from just under where things begin to hold her to the ground, a
  // quarter-metre at a time: squeezed at any height on the way down is a
  // crack.
  const start = Math.max(groundY, fromY - JUMP_CLEARANCE_GRACE - 0.02);
  dropProbe.set(x, start, z);
  for (let y = start; ; y = Math.max(groundY, y - DROP_STAGE)) {
    dropProbe.y = y;
    if (y <= groundY) {
      const depth = bodyDepth(collision, dropProbe, y);
      return depth > CLEAR_EPSILON && !(groundAt && landsBeside(collision, dropProbe, y, depth, fromY, groundAt, follows));
    }
    if (!pushesClear(collision, dropProbe, y)) return true;
  }
}

/** Where {@link landsBeside}'s push ends. */
const besideTarget = { x: 0, z: 0 };

/**
 * **Come down `depth` into something at `probe`, does one push out of it put
 * her on a floor level with where she came down?** — the push
 * {@link pushesClear} asks for, ending where a way out on her feet may end
 * ({@link squeezeEndsOn}): no more than a step up, and no further down than
 * the step-down hold lets her go clear all the way. A push over a slot ends on
 * the slot's floor, far below, and is no way down.
 *
 * **Or over a drop she takes** (#842's ledge, followed): where the push ends
 * over ground further down, that drop is hers too, and asked the same way
 * ({@link dropWedges}, `follows` deep). Seed 3's Bluebell Halt: off a
 * carriage's far side onto ballast 0.1 m wide, its floor in her by 0.59 m,
 * and beyond the ballast a drop into the gap before the line's fence — a gap
 * she does not fit, so the push is no way down. With room in that gap it is:
 * asked only as a floor level with the ballast, she could never walk off the
 * carriage there, only jump (`refusedDrop.test.ts`, the ledge's controls).
 *
 * **Never back up where she came down from** (`fromY`): a push that ends
 * there undoes the drop, and the drop was into somewhere she does not fit.
 * Down off a station's deck into the 0.2 m before a carriage, the push out of
 * the carriage is back onto the deck: the gap is refused, as it always was
 * (`refusedDrop.test.ts`), not taken and undone.
 */
function landsBeside(collision: CollisionWorld, probe: Vector3, feetY: number, depth: number, fromY: number, groundAt: GroundSampler, follows: number): boolean {
  const lean = (x: number, z: number): number => solidStepCeiling(collision, x, z, feetY);
  const away = collision.nearestClear(probe, PLAYER_RADIUS, depth + PATH_GRAZE, besideTarget, 0, undefined, KID_HEIGHT, feetY, false, feetY, Number.NaN, undefined, lean);
  if (!(away <= depth + PATH_GRAZE)) return false;
  const toX = besideTarget.x;
  const toZ = besideTarget.z;
  const there = groundAt(toX, toZ, feetY);
  if (fromY > feetY + STEP_DOWN_ASKED && !(riseBetween(probe.x, fromY, probe.z, toX, there, toZ) < -STEP_DOWN_ASKED)) return false;
  if (squeezeEndsOn(collision, toX, toZ, feetY, there)) return true;
  if (follows <= 0 || !Number.isFinite(there) || riseBetween(probe.x, feetY, probe.z, toX, there, toZ) >= -STEP_DOWN_ASKED) return false;
  return !dropWedges(collision, toX, toZ, there, carryReference(probe.x, probe.z, feetY, toX, toZ), groundAt, follows - 1);
}

/**
 * How many ledges in a row {@link landsBeside} follows a push off: a step down
 * a flight of stairs is pushed off each tread onto the next, and a few treads
 * on she is clear of the one she left.
 */
const LEDGE_FOLLOWS = 3;

/** Scratch body for {@link standOn}. */
const standProbe = new Vector3Impl();

/**
 * **How far she may be moved to stand on a top she has come down on**,
 * metres: the top was under her body's edge, so its rim is within her radius
 * of her centre; and a little, for the stand to be inside the rim.
 */
const STAND_REACH = PLAYER_RADIUS + 0.05;

/**
 * **A stand on a top at `top` that she has come down on** — the nearest
 * place her centre is over a top that high, clear there of everything that
 * holds her ({@link bodyDepth}'s rule), got to by a way that touches nothing
 * (`CollisionWorld.nearestClear`'s `onTop`). Moves `position` there and
 * returns the top's height *there* (a garden top follows the planet's curve,
 * so it is not quite `top`); leaves her be, and returns `null`, where there is
 * none within {@link STAND_REACH}.
 *
 * A perch held up by nothing but her body's edge is no stand: every step off
 * it is a drop into the crack beside it, which the step-down hold refuses, and
 * she stood frozen on the railway fence's top beside a stopped carriage, 8 of
 * 8 ways, with nothing to rescue her because nothing held her (#849).
 */
function standOn(collision: CollisionWorld, position: Vector3, top: number): number | null {
  standProbe.set(position.x, top, position.z);
  const lean = (x: number, z: number): number => solidStepCeiling(collision, x, z, top);
  const away = collision.nearestClear(standProbe, PLAYER_RADIUS, STAND_REACH, fitTarget, 0, undefined, KID_HEIGHT, top, false, top, top, undefined, lean);
  if (!Number.isFinite(away)) return null;
  position.x = fitTarget.x;
  position.z = fitTarget.z;
  return collision.standTop;
}

/**
 * **How far over her feet a top may be and the air still stand her on it**,
 * metres: float noise, and no more. {@link crackFloor} and
 * {@link liftOutOfSqueeze} put her middle on a top she comes down past
 * ({@link standOn}); `JUMP_CLEARANCE_GRACE` is how far below a top her feet
 * may be and her body still pass over it, and a stand allowed that far up
 * made every top 0.15 m over her apex a pad. The reptile house's foyer pot,
 * 2.4 m, is 1.36 m over the stall's counter, out of her 1.28 m jump; grazed
 * on the way down, she was stood on it, and from it on every bed and into
 * every enclosure (`check:solids`, seed 5: 281 tops where main reaches 4).
 */
const STOOD_ABOVE = 1e-6;

/** Scratch body for {@link liftOutOfSqueeze}. */
const liftProbe = new Vector3Impl();

/**
 * **Lifts her out of a squeeze in the air** — the backstop to
 * {@link crackFloor}, for a descent that pushes her into a crack the
 * prediction did not see (a run that keeps her moving as she falls). Where she
 * does not fit now ({@link fitsAt}), she is stood on the lowest top of what
 * squeezes her that has room for her ({@link standOn}); that height is
 * returned, for her to land at — never higher than `highest`, the highest her
 * feet have been this flight. `null` when she fits, or there is no stand over
 * it (the wedge rescue's).
 */
export function liftOutOfSqueeze(collision: CollisionWorld, position: Vector3, highest: number): number | null {
  liftProbe.copy(position);
  if (fitsAt(collision, liftProbe, position.y)) return null;
  for (const top of collision.topsReached(position.x, position.z, PLAYER_RADIUS, position.y)) {
    // Only what this flight came down past: never up onto a pylon she was
    // never over (seed 5: a ring of bushes round the Sky Cruiser's pylon).
    // Past it, not within the clearance grace of it: the grace lets her body
    // graze a top on the way by, and a stand on it here moves her middle onto
    // it — a top 0.15 m over her apex became a pad ({@link STOOD_ABOVE}).
    if (top > highest + STOOD_ABOVE) break;
    const stood = standOn(collision, position, top);
    if (stood === null) continue;
    position.y = stood;
    return stood;
  }
  return null;
}

/** How far {@link dropWedges} comes down between pushes, metres. */
const DROP_STAGE = 0.25;

/**
 * **How far the ground under her may drop in one frame and be the ground, not
 * an edge** — metres. A sprint down the park's steepest slope over a long
 * frame drops it less; a step off anything solid drops it more, and a step
 * down is asked {@link dropWedges} before she takes it.
 */
export const STEP_DOWN_ASKED = 0.1;

/** Scratch body for {@link crackFloor}. */
const crackProbe = new Vector3Impl();

/**
 * **Where a descent from `fromY` to `toY` at `position`, down to `groundY`,
 * stops, because below is a crack she does not fit** — a top of what her body
 * reaches into there, no higher than she was (and the clearance grace), the
 * highest with a stand on it for her ({@link standOn}, which moves her onto
 * it) — or `null`, where she fits on down or nothing stands to stop her.
 *
 * The hop's half of {@link dropWedges}: a hop over a low wall into the slot
 * before a bush, a jump into the crack between two bushes, came down a
 * body's width into whatever stood either side and waited there for the
 * wedge rescue (QA on PR #722: seed 5's wall and bush, and the census's own
 * landings once it stopped discarding them). She comes down on the bush, or
 * the wall, instead: on what is there, never in it — and on it, never on its
 * rim by her body's edge (#849).
 *
 * `groundAt`, the floor under any other column (`Player.groundAt`), is where
 * a slide off the crack ({@link slideOff}) is asked to come down clear;
 * `slideStep`, how far this frame's slide may carry her (`AIR_SLIDE_SPEED`
 * times the frame) — given, the slide looks further and drifts, frame by
 * frame, rather than leaping there in one; `from`, where this frame's move
 * began — over a crack from ground with room, she is kept to it (the mouth),
 * never carried on in.
 */
export function crackFloor(
  collision: CollisionWorld,
  position: Vector3,
  fromY: number,
  toY: number,
  groundY: number,
  groundAt?: GroundSampler,
  slideStep = Number.POSITIVE_INFINITY,
  from?: { readonly x: number; readonly z: number },
): number | null {
  // The tops she has just come down past — clear of her feet at the frame's
  // start (within the clearance grace), holding her now. As she passes one
  // there is a choice to make: stand on it, or come down past it.
  const ceiling = fromY + JUMP_CLEARANCE_GRACE;
  const highest = collision.highestTopReached(position.x, position.z, PLAYER_RADIUS, toY + JUMP_CLEARANCE_GRACE, ceiling);
  // …but only a top her feet were over is one she may be stood on
  // ({@link STOOD_ABOVE}); one she grazed within the grace, she slides off.
  const standCeiling = fromY + STOOD_ABOVE;
  if (Number.isFinite(highest) && highest > groundY) {
    // Would she fit where this fall ends? And if only by a push out of what
    // she came down past, how far is that push?
    crackProbe.set(position.x, toY, position.z);
    const fits = fitsAt(collision, crackProbe, toY) && !dropWedges(collision, position.x, position.z, groundY, toY);
    const pushOut = bodyDepth(collision, crackProbe, toY);
    if (fits && pushOut <= CLEAR_EPSILON) return null;
    const fromX = position.x;
    const fromZ = position.z;
    const tops = collision.topsReached(position.x, position.z, PLAYER_RADIUS, Math.max(toY + JUMP_CLEARANCE_GRACE, groundY));
    for (let i = tops.length - 1; i >= 0; i -= 1) {
      const top = tops[i] as number;
      if (top > standCeiling) continue;
      const stood = standOn(collision, position, top);
      if (stood === null) continue;
      // Where she fits on down, the nearer of the two: on the top, or pushed
      // out of it as she falls past. A sprint into the slot between a bush
      // and a stone wall hopped her up beside the crown, and she came down
      // past its top with her body 0.49 m into it and her middle 0.17 m off
      // it: falling on, she sank into the bush, and the push out of it, deep
      // and late, came after she had landed beside it (seed 1). Brushing a
      // crown on the way past, the push is the nearer and she falls on.
      if (!fits || Math.hypot(position.x - fromX, position.z - fromZ) <= pushOut) return stood;
      position.x = fromX;
      position.z = fromZ;
      return null;
    }
    if (fits) return null;
  } else {
    // Nothing she could stand on passed — a fence's narrow rail, a pool's rim
    // — and still a crack is a crack: clear where this frame began and over
    // one now, she slides off it below.
    if (toY <= groundY) return null;
    if (bodyDepth(collision, crackProbe.set(position.x, fromY, position.z), fromY) > CLEAR_EPSILON) return null;
    if (!dropWedges(collision, position.x, position.z, groundY, toY, groundAt)) return null;
    // Carried over the crack this frame from where she would have come down
    // clear: she stops at the mouth, as she does on her feet. A slide back
    // out at her run speed is no match for her sprinting on in, and the two
    // held her hovering over a parapet's slot until she landed in it (seed 10).
    // And held there all the way down: the frame her feet pass the ground at
    // the mouth, she lands on it. Let go of once she was below it, she was
    // carried into the crack and came down 0.09 m into the 0.74 m table she
    // had been held over (check:solids, the hotel lobby, seed 5).
    if (from && (from.x !== position.x || from.z !== position.z) && groundAt) {
      const fromGround = groundAt(from.x, from.z, fromY);
      if (fromY >= fromGround && !dropWedges(collision, from.x, from.z, fromGround, Math.max(toY, fromGround))) {
        position.x = from.x;
        position.z = from.z;
        return toY <= fromGround ? fromGround : null;
      }
    }
  }
  slideOff(collision, position, fromY, toY, groundY, groundAt, slideStep, from);
  return null;
}

/**
 * How far {@link slideOff} may carry her, metres: back over the fence she
 * hopped, if that is the nearest ground with room for her — a slot between a
 * railway fence and a bridge's arch is two metres long and nowhere in it wide
 * enough (seed 3).
 */
const SLIDE_REACH = FIT_REACH;

/**
 * How far a drifting slide ({@link slideOff} given a step) looks for ground
 * with room for her, metres. A hop over a knee-high railway fence carries her
 * a metre and a half into the pocket between it and a bridge's abutment, a
 * metre wide all the way along (seed 11): the mouth is further than
 * {@link SLIDE_REACH}, and only a slide that can reach it keeps her out.
 */
const AIR_SLIDE_REACH = 2.5;

/**
 * **How fast a slide off a crack carries her in the air, m/s** — her own top
 * running speed: off the pocket she was coming down into she is carried back
 * the way a run would take her, a drift over the frames of the fall, never a
 * leap (at {@link AIR_SLIDE_REACH} in one frame, it popped her 2.4 m beside
 * the engine). Multiply by the frame for `crackFloor`'s `slideStep`.
 */
export const AIR_SLIDE_SPEED = PLAYER_MAX_SPEED;

/** Scratch body for {@link slideOff}. */
const slideProbe = new Vector3Impl();

/** How far apart {@link pushesSettle} pushes on the way down, metres. */
const PUSH_STAGE = 0.05;

/**
 * **The longest fall {@link pushesSettle} asks about**, metres: a seat or a
 * crown she comes down on is within her own jump of where she is (1.23 m at
 * the apex, and a step). Over a bridge's valley the ground is metres down,
 * and pushing her the whole way in 5 cm stages, on every frame of the slide,
 * took one seed's census from 35 s to half an hour.
 */
const PUSH_FALL = 2;

/** Scratch body for {@link pushesSettle}. */
const pushProbe = new Vector3Impl();

/**
 * **Would the pushes alone bring her down clear onto something** from
 * `(x, z)` — `resolve` at every {@link PUSH_STAGE} of a fall from `toY`
 * straight down, with the clearance a hop has, ending within
 * {@link FIT_REACH} of there on a top over the ground under her, clear all
 * the way down to it from `toY`? Then what she is coming down over is no
 * crack, and {@link slideOff} leaves her to the pushes, as
 * `resolveMovement` asks them first. A hop at a story chair from the cushion
 * beside it flies over the seat and comes down against its back: the back's
 * push sits her on the seat, as it always has on main, where the slide took
 * the floor beside the chair (0.70 m off, the seat's front 0.78 m) and
 * carried her off the chair she had jumped onto (check:library).
 *
 * Only onto something: where the pushes would bring her to the ground, the
 * slide is the answer it always was, because it takes back what her run
 * carries her on in and the pushes do not — a sprint into the gap between a
 * wall post and two bushes, pushed clear from where she was, ran on in and
 * came to rest 0.13 m inside (seed 3). Nor does the slide itself prefer a
 * top: one that did stood her on a 0.21 m wall post, whose top the ground
 * under her keeps narrower than its collider, and one sprint step on she was
 * 0.65 m inside it (seed 11).
 */
function pushesSettle(collision: CollisionWorld, x: number, z: number, toY: number, groundAt?: GroundSampler): boolean {
  if (!groundAt) return false;
  pushProbe.set(x, toY, z);
  let ground = groundAt(pushProbe.x, pushProbe.z, toY);
  if (!(ground >= toY - PUSH_FALL)) return false;
  for (let y = toY; y > ground; ) {
    y = Math.max(ground, y - PUSH_STAGE);
    pushProbe.y = y;
    collision.resolve(pushProbe, PLAYER_RADIUS, JUMP_CLEARANCE_GRACE, Number.POSITIVE_INFINITY, undefined, KID_HEIGHT, y, y);
    ground = groundAt(pushProbe.x, pushProbe.z, y);
  }
  if (Math.hypot(pushProbe.x - x, pushProbe.z - z) > FIT_REACH) return false;
  const onto = groundAt(pushProbe.x, pushProbe.z, toY);
  if (!(onto > groundAt(x, z, toY) + STEP_DOWN_ASKED)) return false;
  return clearAllTheWayDown(collision, pushProbe.x, pushProbe.z, toY, onto);
}

/**
 * **Off a crack she is coming down into, with no top to come down on**: the
 * nearest place at `toY` she is clear of everything all the way down to
 * `groundY`, got to by a way clear where she came from (`fromY`) — over what
 * holds her only below it, as a body coming down past a hedge's crown slides
 * off it. Moves `position` there and says so; leaves her be, and says not,
 * where there is none within {@link FIT_REACH}.
 *
 * Without it a hop over the railway fence came down into the slot between it
 * and a bridge's arch, the fence's rail too narrow to stand on and the arch
 * at her head, and stood there 0.38 m inside the fence (seed 5, and most
 * bridges on most seeds); and a jump past a lamp post came down into a ring
 * of bush, wall and post 3 mm too small for her.
 */
function slideOff(
  collision: CollisionWorld,
  position: Vector3,
  fromY: number,
  toY: number,
  groundY: number,
  groundAt?: (x: number, z: number, y: number) => number,
  step = Number.POSITIVE_INFINITY,
  from?: { readonly x: number; readonly z: number },
): boolean {
  if (pushesSettle(collision, position.x, position.z, toY, groundAt)) return false;
  slideProbe.set(position.x, toY, position.z);
  const drifting = Number.isFinite(step);
  // What she leans on is judged from the ground she is coming down on, as
  // `resolveMovement`'s `leanFloorY` judges it.
  const lean = (x: number, z: number): number => solidStepCeiling(collision, x, z, groundY);
  // Clear down to the ground under the place she slides to, not under the
  // place she left: off a railway fence the ground falls 0.08 m to the track,
  // and a fence top a step over the near ground, leant on all the way down to
  // it, was a wall over the far ground she landed on — 0.19 m inside it, a
  // stopped train at her other side (seed 15's census).
  const clearDown = (x: number, z: number): boolean => (groundAt ? clearAllTheWayDownTo(collision, x, z, toY, groundAt) : clearAllTheWayDown(collision, x, z, toY, groundY));
  const reach = drifting ? AIR_SLIDE_REACH : SLIDE_REACH;
  let away = collision.nearestClear(slideProbe, PLAYER_RADIUS, reach, fitTarget, 0, undefined, KID_HEIGHT, toY, false, toY, Number.NaN, clearDown, lean, fromY);
  if (!(away > 0 && Number.isFinite(away))) {
    // Clear where she is, over a pocket that holds her only below: the ways
    // out are round what holds her at the bottom of the fall. Over the fence
    // into the pocket by a bridge's abutment, nothing touched her body at her
    // height at all, so there was nowhere to look from (seed 11).
    slideProbe.y = groundY;
    away = collision.nearestClear(slideProbe, PLAYER_RADIUS, reach, fitTarget, 0, undefined, KID_HEIGHT, groundY, false, groundY, Number.NaN, clearDown, lean, fromY);
  }
  if (!Number.isFinite(away) || away <= 0) return false;
  // This frame's part of the way, from wherever of her frame's start and its
  // end is nearer: what the frame's run carried her further in, the slide
  // takes back first — or her sprinting on in outruns it, and the two held
  // her hovering over a parapet's slot until she landed in it (seed 10).
  if (drifting && from && Math.hypot(fitTarget.x - from.x, fitTarget.z - from.z) < away) {
    position.x = from.x;
    position.z = from.z;
  }
  const left = Math.hypot(fitTarget.x - position.x, fitTarget.z - position.z);
  const part = drifting && left > step ? step / left : 1;
  position.x += (fitTarget.x - position.x) * part;
  position.z += (fitTarget.z - position.z) * part;
  // Part of the way, the frame ends on it: a place she rests this frame, not
  // a way past. The way may brush a body ({@link PATH_GRAZE}), which only a
  // way does, so out of the brush she goes, round it frame by frame. Slid off
  // a carriage's rim in the air, the way's chord dipped 0.034 m into the
  // child riding in it, a frame end she then rested on (seed 1's riders).
  if (part < 1) {
    slideProbe.set(position.x, toY, position.z);
    const brushed = collision.nearestClear(slideProbe, PLAYER_RADIUS, PATH_GRAZE, slideRound, 0, undefined, KID_HEIGHT, toY, false, toY, Number.NaN, undefined, lean);
    if (brushed > 0 && Number.isFinite(brushed)) {
      position.x = slideRound.x;
      position.z = slideRound.z;
    }
  }
  return true;
}

/** Where {@link slideOff}'s frame ends, out of a body its way brushed. */
const slideRound = { x: 0, z: 0 };

/**
 * **Where a way out of a squeeze on her feet may end**: on a floor `there`
 * (reached from `groundY`) level with hers — no more than a step up, no more
 * than {@link STEP_DOWN_ASKED} down — or a step down onto ground she is clear
 * of all the way down to ({@link clearAllTheWayDown}), the drop the step-down
 * hold then lets her take. Stood on a bridge parapet's capsule at a joint,
 * 0.25 m into the next capsule up, the nearest place clear of it was on the
 * next capsule down, 0.21 m lower: asked only for level floors, the way out
 * went off the parapet altogether, over a drop the end-of-frame hold refused,
 * every frame (seed 1). Safe inside {@link CollisionWorld.nearestClear}'s
 * `standsAt`: it asks bodies, never the solver.
 */
export function squeezeEndsOn(collision: CollisionWorld, x: number, z: number, groundY: number, there: number): boolean {
  if (!(there <= groundY + BUILDING_STEP_UP)) return false;
  if (there >= groundY - STEP_DOWN_ASKED) return true;
  return there >= groundY - BUILDING_STEP_UP && clearAllTheWayDown(collision, x, z, groundY, there);
}

/** How far on along her way {@link crossesCrack} looks for ground across a crack, metres: her own width, every crack she spans. */
const CROSS_REACH = 2 * PLAYER_RADIUS;

/** The stride of that look, metres. */
const CROSS_STRIDE = 0.02;

/** Scratch body for {@link crossesCrack}. */
const crossProbe = new Vector3Impl();

/**
 * **Across a crack she spans, where does she step onto the ground beyond?**
 * Walking from `(fromX, fromZ)` to `(x, z)` on a floor at `feetY` (her feet
 * carried to `(x, z)`), with her middle now over a crack she does not fit
 * ({@link dropWedges}): on along her way, no further than her own width
 * ({@link CROSS_REACH}), the first place her middle is over ground she may
 * end on from that floor ({@link squeezeEndsOn}: level with it, or a step
 * down she is clear all the way down to) and clear there ({@link bodyDepth}).
 * Writes it to `out` and returns her feet there; `NaN` where there is none,
 * where the way to it at the floor's height goes through anything, where she
 * is in something already, or where the ground across rises — a higher top
 * across a crack is a step up, `walkingOntoStep`'s, which lifts her only once
 * her middle is over it.
 *
 * **Jim's ruling (#854): she walks straight across a thin gap.** Two benches
 * pushed together, a hotel partition beside a wardrobe 0.11 m away: held at
 * the crack's mouth (#843's rule for a slot too narrow for her), every such
 * crack was the end of her walk, pushing at the top beyond it.
 *
 * **And never rests over one**, which is why the crossing is a single move
 * and the callers end the frame's walk there. A crossing that walked her
 * over the crack at the floor's height, frame by frame, left her standing
 * over it whenever she stopped — held up by nothing but her body's edge, the
 * perch #849 forbids — and anything that put her back from her position
 * alone (a reload, a rescue, the census's walk-out) put her on the crack's
 * floor inside the slot: seed 15, a sprint along a wooden garden wall's top
 * at the gap before a bush, stood 0.47 m in the bush and the wall.
 */
export function crossesCrack(
  collision: CollisionWorld,
  fromX: number,
  fromZ: number,
  x: number,
  z: number,
  feetY: number,
  groundAt: GroundSampler,
  out: { x: number; z: number },
): number {
  const dx = x - fromX;
  const dz = z - fromZ;
  const length = Math.hypot(dx, dz);
  if (!(length > 1e-9)) return Number.NaN;
  if (bodyDepth(collision, crossProbe.set(x, feetY, z), feetY) > CLEAR_EPSILON) return Number.NaN;
  const ux = dx / length;
  const uz = dz / length;
  const floorAt = carryFrom(x, z, feetY);
  for (let along = CROSS_STRIDE; along <= CROSS_REACH + 1e-9; along += CROSS_STRIDE) {
    const px = x + ux * along;
    const pz = z + uz * along;
    const floor = floorAt(px, pz);
    // On her way over, at the floor she is leaving, she goes through nothing.
    if (bodyDepth(collision, crossProbe.set(px, floor, pz), floor) > CLEAR_EPSILON) return Number.NaN;
    const there = groundAt(px, pz, floor);
    if (!Number.isFinite(there) || there > floor + STEP_DOWN_ASKED) return Number.NaN;
    if (!squeezeEndsOn(collision, px, pz, floor, there)) continue;
    if (bodyDepth(collision, crossProbe.set(px, there, pz), there) > CLEAR_EPSILON) continue;
    out.x = px;
    out.z = pz;
    return there;
  }
  return Number.NaN;
}

/** Scratch body for {@link clearAllTheWayDown}. */
const downProbe = new Vector3Impl();

/** The heights {@link clearAllTheWayDown} asks at, reused call to call. */
const downHeights: number[] = [];

/** Is a body at `(x, z)` clear of everything ({@link bodyDepth}) with its feet at `y`? */
function clearAt(collision: CollisionWorld, x: number, z: number, y: number): boolean {
  return !(bodyDepth(collision, downProbe.set(x, y, z), y) > CLEAR_EPSILON);
}

/**
 * {@link clearAllTheWayDown}'s heights below `fromY`, from the bottom up: the
 * same heights, made by the same subtraction from `fromY`, every time.
 */
function clearBelowTop(collision: CollisionWorld, x: number, z: number, fromY: number, groundY: number): boolean {
  downHeights.length = 0;
  for (let y = fromY; ; y = Math.max(groundY, y - DROP_STAGE)) {
    downHeights.push(y);
    if (y <= groundY) break;
  }
  for (let i = downHeights.length - 1; i >= 1; i -= 1) {
    if (!clearAt(collision, x, z, downHeights[i] as number)) return false;
  }
  return true;
}

/**
 * Is a body at `(x, z)` clear of everything ({@link bodyDepth}) at every
 * height from `fromY` down to `groundY`, a {@link DROP_STAGE} at a time? Where
 * a way out in the air may end (`Player`'s `standsAt` for `resolveMovement`):
 * a top curves away with the planet, so a bush she is over at one point is
 * under her feet a metre on, and a way out asked only at her height walked her
 * over a second bush's crown to fall into it (the unit test's garden site).
 *
 * **Asked from the bottom up.** Every height must be clear, so the order
 * cannot change the answer — the heights are the same ones, made by the same
 * subtraction from `fromY` — only how soon a column that is not clear says
 * so. The way out asks this of every candidate nearer than the one it takes,
 * and the ones it turns down are mostly held low: the worst census frame
 * (seed 7, in the air by a bridge with the train stopped beside it, 400
 * candidates turned down) found all but two blocked in the bottom three of
 * six heights.
 */
export function clearAllTheWayDown(collision: CollisionWorld, x: number, z: number, fromY: number, groundY: number): boolean {
  return clearBelowTop(collision, x, z, fromY, groundY) && clearAt(collision, x, z, fromY);
}

/**
 * {@link clearAllTheWayDown} down to the ground `groundAt` finds under
 * `(x, z)` from `fromY` — asked only once her own height there is clear.
 * That height is in every column, so asking it first changes no answer; it
 * saves the ground's sample where it is not, which is most of the cost when a
 * way out onto a top above her feet is turned down: seed 10's costliest
 * census frame, in the air under a bridge's deck, turned down about 1,700
 * such candidates, each a ground sample and one height.
 */
export function clearAllTheWayDownTo(
  collision: CollisionWorld,
  x: number,
  z: number,
  fromY: number,
  groundAt: (x: number, z: number, y: number) => number,
): boolean {
  return clearAt(collision, x, z, fromY) && clearBelowTop(collision, x, z, fromY, groundAt(x, z, fromY));
}

/**
 * **The nearest place, at her height and within a metre, where she is not
 * wedged** — the last word on a squeeze that nothing before it settled: two
 * lamp posts and a wall's end on seed 5, between which a hop off a bush came
 * straight down. Exact (`CollisionWorld.nearestClear`, by {@link wedgeDepth}'s
 * rule, the rescue's), and got to by a way that touches nothing. Moves
 * `position` there and says so; leaves her be, and says not, where she fits
 * already, fits nowhere near (the wedge rescue's), or one push out of what
 * holds her deepest clears her — that is `resolve`'s, next frame, the way it
 * always was: a wall she hops comes down solid round her, and is left to push
 * her off itself. `fits`, if given, says whether a spot is somewhere she may
 * be put — on her own floor, not over a drop.
 */
export function nearestFit(
  collision: CollisionWorld,
  position: Vector3,
  feetY: number,
  fits?: (x: number, z: number) => boolean,
): boolean {
  const deepest = wedgeDepth(collision, position, feetY);
  if (deepest <= WEDGE_DEPTH) return false;
  // Out to where she is in nothing at all ({@link bodyDepth}'s rule): a
  // step-high body is a step only for a middle over its top. Asked by the
  // wedge rule's step exemption, the way off a railway fence she hopped short
  // put her 0.19 m inside a knee-high train beside it, a step to that rule
  // and a wall to her (seed 15's census).
  const lean = (x: number, z: number): number => solidStepCeiling(collision, x, z, feetY);
  const away = collision.nearestClear(position, PLAYER_RADIUS, FIT_REACH, fitTarget, 0, undefined, KID_HEIGHT, feetY, false, feetY, Number.NaN, fits, lean);
  if (!Number.isFinite(away) || away <= deepest + 1e-6) return false;
  position.x = fitTarget.x;
  position.z = fitTarget.z;
  return true;
}

/**
 * How far ahead of her centre, along the way she is walking, a step up is
 * looked for: just past her front edge (`PLAYER_RADIUS` and a hand's breadth).
 */
export const STEP_LOOKAHEAD = PLAYER_RADIUS + 0.1;

/** How many points along her front half {@link walkingOntoStep} asks, from her middle to {@link STEP_LOOKAHEAD}. */
export const STEP_SAMPLES = 8;

/**
 * How finely {@link stepBeyondRefusedDrop} walks the ground from her middle to
 * a step, metres: finer than the narrowest gap measured between a station's
 * deck and a carriage standing at it (0.07 m among the ones that held her).
 */
const CRACK_SCAN = 0.02;

/** Scratch body for {@link refusesStepDown}. */
const refuseProbe = new Vector3Impl();

/**
 * **How many times the refused-drop rule has turned a step into a side** —
 * {@link walkingOntoStep} found a top within a step and {@link stepBeyondRefusedDrop}
 * found a gap on the way to it. Counted, not acted on: `check:solids`' walk-in
 * reads it to say whether its walks ever met such a gap, because on a park
 * where none does a green walk-in says nothing about the rule (#840's review:
 * CI builds seed 5, which has no such gap). Its guard there is
 * `test/collision/refusedDrop.test.ts`.
 */
export const refusedDropTally = { refused: 0 };

/**
 * **Would she refuse to walk her middle into column `(x, z)`**, the ground
 * there `groundY` and her feet on `fromY`? — the refusals `Player`'s walk-off
 * hold makes of a walk, asked of a column before she is in it, and asked the
 * way it asks them: down more than {@link STEP_DOWN_ASKED}, the drop's
 * question alone ({@link dropWedges}: into a crack she does not fit); any
 * other walk, whether she would then stand wedged in what is beside her
 * ({@link wedgeDepth}, `walksIntoWedge`). Asked as a wedge with her feet at
 * the bottom of a drop, the top she is leaving is a wall round her (the
 * walk-off hold's own lesson, seed 5's 1.9 m wooden garden wall).
 */
export function refusesStepDown(collision: CollisionWorld, x: number, z: number, groundY: number, fromY: number, groundAt?: GroundSampler): boolean {
  if (groundY < fromY - STEP_DOWN_ASKED) return dropWedges(collision, x, z, groundY, fromY, groundAt);
  refuseProbe.set(x, groundY, z);
  return wedgeDepth(collision, refuseProbe, groundY) > WEDGE_DEPTH;
}

/**
 * **Is the step `along` metres ahead of her on the far side of a drop?** —
 * the ground walked from her middle towards it, {@link CRACK_SCAN} at a time,
 * until it rises to the step (`'clear'`): a sudden drop on the way first is a
 * gap between her and it. One that {@link refusesStepDown} refuses
 * (`'refused'`) she does not cross, so the step beyond it is out of her reach.
 *
 * And one she would take (`'drop'`) puts her middle down in it before it gets
 * to the step, so from where she stands the step is no step either: from down
 * there the top is that much higher, a side or a step of its own, asked again
 * once she is down. Seed 5's Bluebell Halt on #842: called a step from the
 * platform, `resolve` let her body into a carriage across a gap she then
 * stepped down into, and the frame her middle went over the platform's edge
 * she was 0.046 m into a floor 0.60 m over her (check:solids clause 13, on the
 * seed CI builds). Which of the two a gap is can turn on a centimetre of her
 * path; neither lets her into what is beyond it.
 *
 * A station's deck and a carriage standing at it (#805): the carriage's rim
 * within a step of the deck, and between them a gap of 0.07–0.48 m down to the
 * ballast. Called a step, `resolve` let her body into the carriage; the gap
 * stopped her middle at the deck's edge (stood in it she is wedged against
 * the carriage's side); so she was neither up on it nor bumped off it — held
 * at the edge 0.1–0.5 m inside the carriage, for as long as she walked.
 */
function stepBeyondRefusedDrop(
  collision: CollisionWorld,
  x: number,
  z: number,
  dirX: number,
  dirZ: number,
  along: number,
  reference: number,
  feetAt: (x: number, z: number) => number,
): 'clear' | 'refused' | 'drop' {
  refuseProbe.set(x, reference, z);
  // Wedged where she stands already: any way out is hers (`walksIntoWedge`).
  if (wedgeDepth(collision, refuseProbe, reference) > WEDGE_DEPTH) return 'clear';
  let lastX = x;
  let lastZ = z;
  let last = reference;
  for (let gone = CRACK_SCAN; gone < along + 1e-9; gone += CRACK_SCAN) {
    const cx = x + dirX * gone;
    const cz = z + dirZ * gone;
    const feet = feetAt(cx, cz);
    if (!Number.isFinite(feet)) return 'clear';
    const rise = riseBetween(lastX, last, lastZ, cx, feet, cz);
    // Up to the step: nothing on the way held her.
    if (rise > STEP_DOWN_ASKED) return 'clear';
    // Her feet's sampler for where a push off what she comes down in ends
    // (`dropWedges`' `groundAt`): without it, a step down that is anywhere
    // into a body is refused, and a gap she would step down into, the
    // carriage a hand inside her reach, was counted as one she will not.
    if (rise < -STEP_DOWN_ASKED) return refusesStepDown(collision, cx, cz, feet, last, feetAt) ? 'refused' : 'drop';
    lastX = cx;
    lastZ = cz;
    last = feet;
  }
  return 'clear';
}

/**
 * **How far ahead a stride of `stride` metres looks for a step up**:
 * {@link STEP_LOOKAHEAD}, or her front edge plus the stride itself, whichever
 * is further. The verdict is asked once a stride, before the stride is taken,
 * so it has to see as far as the stride will carry her.
 *
 * A hand's breadth is more than a walk covers in a frame (0.12 m at 60 fps),
 * and that is all the old lookahead was sized for. A dash stride is up to
 * `DASH_STRIDE` (0.5 m). One that starts 0.81 m from a kerb's face did not
 * see the kerb at 0.72 m and walked her body into it: `Player.blocked`, a
 * walk for `DASH_RECOVER_SECONDS`, and a dash 0.29 s late (`check:tap-dash`,
 * seed 0, the kerb at (25.5, -38.35), 4.37 s door to door). Asked from her
 * front edge plus the stride, the same stride climbs the kerb as a walk does.
 */
export function stepLookahead(stride: number): number {
  return Math.max(STEP_LOOKAHEAD, PLAYER_RADIUS + stride);
}

/**
 * **Is she walking straight into a solid she can step up onto?** — a top
 * within one step of the surface she stands on, under any point of the
 * stretch from her middle to just past her front edge in the direction she is
 * walking (`dirX`/`dirZ`, a unit vector).
 *
 * A step up onto a 0.44 m bench is the step up onto a 0.44 m deck: one step,
 * `BUILDING_STEP_UP`, the same reach the walk sampler has always spent on the
 * castle's porch and the hotel's stairs. Floors are not a special kind of
 * thing any more, so neither is stepping onto one.
 *
 * Asked along the way she is walking, never beside her, for the one reason
 * that makes it look right: walking *into* a bench she climbs it, and walking
 * *past* one she brushes along its side — a bench beside her is a side to
 * slide along, never something her body sinks into; once her middle is over
 * the top, the sampler stands her on it.
 *
 * **The whole stretch, not its far end** (PR #722's QA). A top narrower than
 * that stretch — the reptile house's foyer log, standable ±0.2 m either side
 * of its line — is under the point past her front edge only for the first
 * part of the way in: asked there alone, she was let in while that point was
 * over the log, shoved back out the moment it had passed beyond it, and let
 * in again, eight times a second, never climbing. Under any point of her
 * front half, it is a step for the whole of the way in, and she stands on it.
 *
 * **And only a step she can finish** ({@link toppedAhead}): the body is what
 * she meets, but the top is what she stands on, and a body with no top ahead
 * of her on the way she walks is a side, not a step.
 */
export function walkingOntoStep(
  collision: CollisionWorld,
  x: number,
  z: number,
  dirX: number,
  dirZ: number,
  reference: number,
  samples = STEP_SAMPLES,
  /**
   * What she steps onto at a point within a ceiling — the body she walks
   * into (`stepTopAt`). Only `check:solids`' `drawn-step` proof asks where a
   * top is drawn instead, as this did before seed 5's knee-high wall.
   * Asked with her feet there, where a solid that leans is met.
   */
  stepTop: (x: number, z: number, ceiling: number, feetY: number) => number = (px, pz, ceiling, feetY) => collision.stepTopAt(px, pz, ceiling, feetY),
  /**
   * Her feet at a plan point, reached on foot from where she stands — given,
   * a face is judged from where her body meets it head on, the point the
   * auto-hop judges it from (`CollisionWorld.faceMeetAhead`), not from
   * wherever she is when it is asked: down a slope into a wall a step high her
   * feet fall as the step carries her in, and asked from them she gave up half
   * way (QA on PR #722, round three).
   */
  feetAt?: (x: number, z: number) => number,
  /** How far ahead of her middle to look: {@link stepLookahead} of the stride she is about to take. */
  lookahead = STEP_LOOKAHEAD,
): boolean {
  if (!collision.anyTopToStandOn()) return false;
  let carry = carryFrom(x, z, reference);
  if (feetAt && collision.faceMeetAhead(x, z, dirX, dirZ, lookahead, PLAYER_RADIUS, reference, STEP_ABOVE, MAX_AUTO_HOP_HEIGHT, meetScratch)) {
    const there = feetAt(meetScratch.x, meetScratch.z);
    if (Number.isFinite(there) && Math.abs(riseBetween(x, reference, z, meetScratch.x, there, meetScratch.z)) <= BUILDING_STEP_UP) carry = carryFrom(meetScratch.x, meetScratch.z, there);
  }
  // About as closely spaced over a longer stretch as over the old one, so a
  // narrow top (the foyer log, ±0.2 m) is never stepped between; and a single
  // sample (`check:solids`' `single-step` proof, the far end alone) stays one.
  const count = Math.max(samples, Math.round((samples * lookahead) / STEP_LOOKAHEAD));
  for (let i = 1; i <= count; i += 1) {
    const along = (lookahead * i) / count;
    const aheadX = x + dirX * along;
    const aheadZ = z + dirZ * along;
    const from = carry(aheadX, aheadZ);
    // A top over the surface she stands on: a step *up*. The top she is
    // already on — her own wall's, met by the near half of the stretch — is
    // not one, or walking along a wall she would sink into a bench beside it.
    // Asked within the step's reach first, as `standingHeight` does: headroom
    // only lowers it, so where nothing stands over her floor within a step the
    // underside over the point need not be asked.
    //
    // Asked of the body she is walking into (`stepTopAt`), not of where its
    // top is drawn: a garden wall's top drawn out along the planet's lean
    // starts beyond its face, and pressed against that face she was never
    // over it (QA on PR #722, seed 5's stone wall at (−49.6, 61.6)).
    //
    // And a hair under the step's own reach (`STEP_MARGIN`): the step she
    // starts here is finished by `resolve`, asked at her own column, and by
    // her feet, asked from where she stands once over the top — a top at the
    // very limit was a step here and a wall there, and she stood at its face
    // with neither (seed 2's stone wall at (19.4, 18.6), 0.620 m: QA on PR
    // #722, round two). Over the margin it is the auto-hop's (`hopsOver`).
    const step = stepCeilingAt(aheadX, aheadZ, from) - STEP_MARGIN;
    if (stepTop(aheadX, aheadZ, step, from) <= from + STEP_ABOVE) continue;
    if (stepTop(aheadX, aheadZ, solidStepCeiling(collision, aheadX, aheadZ, from, step + STEP_MARGIN) - STEP_MARGIN, from) > from + STEP_ABOVE) {
      // **Not across a gap** (#805, #842): a step she cannot get her middle
      // to is a side she bumps, and over a gap she would step down into her
      // middle goes down first. Asked where her feet can be asked (`feetAt`);
      // the `feet-judged` proof's girl, judged from where she stands, asks
      // nothing of the ground between.
      const between = feetAt ? stepBeyondRefusedDrop(collision, x, z, dirX, dirZ, along, reference, feetAt) : 'clear';
      if (between === 'refused') refusedDropTally.refused += 1;
      if (between !== 'clear') return false;
      return toppedAhead(collision, x, z, dirX, dirZ, carry);
    }
  }
  return false;
}

/** How far apart {@link toppedAhead} asks along her way, metres. */
const TOPPED_AHEAD_STRIDE = 0.05;

/**
 * **Does the way she walks take her middle under a drawn top within a step**,
 * before she has gone {@link STEP_LOOKAHEAD} past her front edge? A body she
 * steps into is met before its top is (`stepTopAt`), and she sinks into it
 * until her middle is over the top and the sampler stands her there — which
 * only ever happens if the top is ahead of her. Past a garden wall's square
 * coping its capsule's round end goes on 0.34 m with nothing drawn over it:
 * sliding round that end she was stepping into it the whole way, never
 * reached the coping, and stood 0.61 m inside the stone (seed 3, wedged there
 * against two bushes). Walked into end on, the coping is ahead; slid past, it
 * is not, and the end is a side she slides round.
 */
function toppedAhead(collision: CollisionWorld, x: number, z: number, dirX: number, dirZ: number, carry: (x: number, z: number) => number): boolean {
  const furthest = STEP_LOOKAHEAD + PLAYER_RADIUS;
  for (let along = 0; along <= furthest + 1e-9; along += TOPPED_AHEAD_STRIDE) {
    const aheadX = x + dirX * along;
    const aheadZ = z + dirZ * along;
    const from = carry(aheadX, aheadZ);
    if (collision.highestTopAt(aheadX, aheadZ, solidStepCeiling(collision, aheadX, aheadZ, from) - STEP_MARGIN) > from + STEP_ABOVE) return true;
  }
  return false;
}

/**
 * **Where a teleport that gives no height stands her** (`Player.teleport`, a
 * `/spawn?pos=x,z` link): on the walk surface at `(x, z)` — the highest floor
 * there — or a top she could step onto from it. Never a roof: asked from the
 * floor, a canopy over it is out of a step's reach (QA on PR #722 — asked from
 * `Infinity`, the station-bench link stood her on the station's awning and
 * another on the reptile house's roof).
 */
export function teleportHeight(ground: GroundSampler, collision: CollisionWorld, x: number, z: number): number {
  const floor = ground(x, z, Infinity);
  return standingHeight(ground(x, z, floor), collision, x, z, floor);
}

/** How far over the surface she stands on a top must be to be a step up rather than where she is: float noise and the clearance grace's flat edge. */
const STEP_ABOVE = 0.02;

/** Scratch for {@link walkingOntoStep}'s meet point. */
const meetScratch = { x: 0, z: 0 };



/**
 * **One frame of vertical motion in the air, and a head that stops at an
 * underside** — moves `position.y` by `rise` and returns the vertical
 * velocity she keeps.
 *
 * `rise` is the frame's change of `y`, not `velocity·dt`: out in the park a
 * hop runs along the planet's up, and the `y` that carries her that far from
 * the centre in her own column is the mover's own question
 * (`entities/movement/gravity.ts`'s `riseInColumn`). Indoors the two are the
 * same number.
 *
 * A solid that begins above the ground (a canopy, a deck's rail) is a ceiling
 * to a body moving up into it: rising, the top of her head (`bodyHeight` above
 * her feet) may not pass the lowest underside over her
 * (`CollisionWorld.ceilingAt`), and meeting one takes her upward speed away,
 * so she drops back rather than standing with her head through a roof. The
 * sides of such a solid are the lateral rule's (`resolve`, given her height);
 * this is the one direction that rule cannot see. `Player` and
 * `scripts/playerSim.mts` both rise through here.
 */
export function riseUnder(collision: CollisionWorld, position: Vector3, velocity: number, rise: number, bodyHeight: number): number {
  const feet = position.y;
  const head = feet + bodyHeight;
  position.y += rise;
  if (velocity <= 0) return velocity;
  // Asked from her feet's section too: an underside that leans meets her where
  // her drawn head goes. The section is read at the feet she rose *from*: the
  // rise is along her column and its sideways half has not been carried yet,
  // and for a solid leaning with the planet the section at the old height in
  // the old column is exactly where she is on the radial line (#832).
  const ceiling = collision.ceilingAt(position.x, position.z, head - 1e-6, feet);
  if (position.y + bodyHeight <= ceiling) return velocity;
  position.y = ceiling - bodyHeight;
  return 0;
}
