import { Vector3 as Vector3Impl, type Vector3 } from 'three';
import { JUMP_CLEARANCE_GRACE, MAX_AUTO_HOP_HEIGHT, type CollisionWorld } from './Collision';
import type { GroundSampler } from '../entities/Player';
import { STEP_MARGIN, carryFrom, carryReference, riseBetween, stepCeilingAt } from './building/stepReach';
export { STEP_MARGIN } from './building/stepReach';
import { BUILDING_STEP_UP, PLAYER_RADIUS } from '../core/constants';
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

/** Frames of pushes {@link settlesWedged} asks for: half a second at 60 fps. */
const SETTLE_FRAMES = 30;

/**
 * **Still wedged once the pushes of the frames to come have had their way?**
 * — `resolve` at an everyday frame clock, frame after frame, as she would be
 * pushed standing there, until she is clear or half a second has passed;
 * `probe` is left where the pushes leave her. Not one push with a whole
 * second's escort: between bodies closer than she is wide, each push of a
 * frame undoes the last and she does not move at all — seed 8's three bushes
 * held her 0.66 m deep through sixty frames, where one second-long push put
 * her 0.74 m out — so a squeeze judged by that push was no squeeze, and
 * nothing got her out of it.
 *
 * **Her height goes where the pushes put her** (#842): her feet, and the
 * probe's own `y`, stay at the distance from the planet's centre they were
 * asked at (`carryReference`), as every outdoor top does. Kept as the `y`
 * asked where she began, a push of `s` towards the rim left her feet
 * `s · tan θ` over the ground she was pushed onto, and every top round her
 * that much lower over them. Seed 2's Bluebell Halt: off a carriage's far
 * side and pushed 0.58 m out by its floor, 68 m out, the line's fence read
 * 0.56 m over feet that were 0.15 m above the ground there — a step, so the
 * slot was let her, and she stood in it wedged 0.26 m into a fence 0.70 m
 * over her real feet until the wedge rescue moved her.
 */
function settlesWedged(collision: CollisionWorld, probe: Vector3, feetY: number): boolean {
  let feet = feetY;
  for (let k = 0; k < SETTLE_FRAMES; k += 1) {
    if (wedgeDepth(collision, probe, feet) <= WEDGE_DEPTH) return false;
    const fromX = probe.x;
    const fromZ = probe.z;
    collision.resolve(probe, PLAYER_RADIUS, 0, 1 / 60, undefined, KID_HEIGHT, feet);
    if (probe.x === fromX && probe.z === fromZ) continue;
    probe.y = carryReference(fromX, fromZ, probe.y, probe.x, probe.z);
    feet = carryReference(fromX, fromZ, feet, probe.x, probe.z);
  }
  return wedgeDepth(collision, probe, feet) > WEDGE_DEPTH;
}

/** Scratch body for {@link dropWedges}. */
const dropProbe = new Vector3Impl();

/**
 * **Would walking off here drop her somewhere she does not fit?** — her body
 * stood on the ground below at `(x, z)`, pushed out of whatever it is in as
 * `resolve` would push it, and still {@link wedgeDepth} deep in something.
 *
 * Walking off a top into a crack narrower than she is — off a low wall into
 * the slot before the bush behind it, off a bush between two more — is a
 * drop into a wedge, and held there by the stick, the rescue that lifts her
 * out puts her back where the same stick walks her in again: seed 5's wall
 * and bush at (−35.9, −9.2), five times in four seconds (QA on PR #722). A
 * body 1.24 m across does not fall into a 0.8 m slot: she stays on the top,
 * at its edge, as she would on a ledge over a gap too narrow to step into.
 */
export function dropWedges(
  collision: CollisionWorld,
  x: number,
  z: number,
  groundY: number,
  fromY = groundY,
  /**
   * Her feet's sampler ({@link feetSampler}, `Player.groundAt`): given, a
   * ledge she lands on but is pushed off is followed down to where the push
   * puts her (see below). Without it only the column she lands in is asked.
   */
  feet?: GroundSampler,
  follows = LEDGE_FOLLOWS,
): boolean {
  // Down from just under where things begin to hold her to the ground, a
  // quarter-metre at a time, pushed at each height by what holds her there —
  // as the drop itself pushes her: a bush she comes down beside shoves her
  // clear of itself, into whatever is next to it. Squeezed at any height on
  // the way down is a crack: where the pushes end, frame after frame
  // (`settlesWedged`).
  // Each stage's height is asked in her column and carried to wherever the
  // pushes of the stages above have put her (as `settlesWedged` carries it).
  const start = Math.max(groundY, fromY - JUMP_CLEARANCE_GRACE - 0.02);
  dropProbe.set(x, start, z);
  for (let y = start; ; y = Math.max(groundY, y - DROP_STAGE)) {
    const here = carryReference(x, z, y, dropProbe.x, dropProbe.z);
    dropProbe.y = here;
    if (settlesWedged(collision, dropProbe, here)) return true;
    if (y <= groundY) break;
  }
  if (!feet || follows <= 0) return false;
  // **A ledge she is pushed off is not somewhere she fits.** Down there her
  // body can still be in what she stepped off: a carriage's floor at her
  // knee, the seat of a bench. A top within a step holds nobody, so none of
  // that is a wedge — she could step back up onto it — but walking on, away
  // from it, she is not climbing it, and `resolve` pushes her out of it. Where
  // that push puts her is where she is, and if the ground there is a drop
  // further down, that drop is hers too. Seed 3's Bluebell Halt (#842): across
  // a carriage and off its far side, 0.40 m down onto ballast 0.1 m wide, the
  // carriage's floor 0.35 m over her feet and in her by 0.59 m; beyond, a
  // drop into the gap before the line's fence that she does not fit. The
  // ballast was let her and the drop refused, so each frame the push put her
  // over the drop and the refusal put her back, 0.56 m inside the carriage,
  // for as long as she walked. Followed, the ballast is no ledge: she stays
  // up on the carriage, at its edge.
  // Her height carried into each column she is pushed to, and the ground there.
  const carried = carryFrom(x, z, groundY);
  ledgeProbe.copy(dropProbe);
  for (let k = 0; k < SETTLE_FRAMES; k += 1) {
    const beforeX = ledgeProbe.x;
    const beforeZ = ledgeProbe.z;
    collision.resolve(ledgeProbe, PLAYER_RADIUS, 0, 1 / 60, undefined, KID_HEIGHT, carried(beforeX, beforeZ));
    if (Math.hypot(ledgeProbe.x - beforeX, ledgeProbe.z - beforeZ) < 1e-4) break;
  }
  const pushedX = ledgeProbe.x;
  const pushedZ = ledgeProbe.z;
  const height = carried(pushedX, pushedZ);
  const there = feet(pushedX, pushedZ, height);
  if (!Number.isFinite(there) || riseBetween(x, groundY, z, pushedX, there, pushedZ) >= -STEP_DOWN_ASKED) return false;
  return dropWedges(collision, pushedX, pushedZ, there, height, feet, follows - 1);
}

/** Scratch body for {@link dropWedges}'s push off a ledge. */
const ledgeProbe = new Vector3Impl();

/**
 * How many ledges in a row {@link dropWedges} follows a push off: a step down
 * a flight of stairs is pushed off each tread onto the next, and a few treads
 * on she is clear of the one she left.
 */
const LEDGE_FOLLOWS = 3;

/** Scratch body for {@link liftOutOfSqueeze}. */
const liftProbe = new Vector3Impl();

/**
 * **Lifts her out of a squeeze in the air** — the backstop to
 * {@link crackFloor}, for a descent that pushes her into a crack the
 * prediction did not see (a run that keeps her moving as she falls). Squeezed
 * where she is now — pushed as `resolve` pushes her and still wedged — she is
 * put on the lowest top of what squeezes her at which she fits, where the
 * push there leaves her; that height is returned, for her to land at — never
 * higher than `highest`, the highest her feet have been this flight. `null`
 * when she is not squeezed, or fits nowhere over it (the wedge rescue's).
 */
export function liftOutOfSqueeze(collision: CollisionWorld, position: Vector3, highest: number): number | null {
  if (wedgeDepth(collision, position, position.y) <= WEDGE_DEPTH) return null;
  liftProbe.copy(position);
  if (!settlesWedged(collision, liftProbe, liftProbe.y)) return null;
  for (const top of collision.topsReached(position.x, position.z, PLAYER_RADIUS, position.y)) {
    // Only what this flight came down past: never up onto a pylon she was
    // never over (seed 5: a ring of bushes round the Sky Cruiser's pylon).
    if (top > highest + JUMP_CLEARANCE_GRACE) break;
    liftProbe.set(position.x, top, position.z);
    if (settlesWedged(collision, liftProbe, top)) continue;
    // The top as it stands where the push leaves her (`settlesWedged` carries it).
    position.copy(liftProbe);
    return liftProbe.y;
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
 * **Where a descent from `fromY` to `toY` at `(x, z)`, down to `groundY`,
 * stops, because below is a crack she does not fit** — the highest top of
 * what her body reaches into there, no higher than she was (and the clearance
 * grace) — or `null`, where she fits on down or nothing stands to stop her.
 *
 * The hop's half of {@link dropWedges}: a hop over a low wall into the slot
 * before a bush, a jump into the crack between two bushes, came down a
 * body's width into whatever stood either side and waited there for the
 * wedge rescue (QA on PR #722: seed 5's wall and bush, and the census's own
 * landings once it stopped discarding them). She comes down on the bush, or
 * the wall, instead: on what is there, never in it.
 */
export function crackFloor(collision: CollisionWorld, x: number, z: number, fromY: number, toY: number, groundY: number): number | null {
  // The tops she has just come down past — clear of her feet at the frame's
  // start (within the clearance grace), holding her now. Only as she passes
  // one is there a choice to make: once she is below, it is the drop's.
  const top = collision.highestTopReached(x, z, PLAYER_RADIUS, toY + JUMP_CLEARANCE_GRACE, fromY + JUMP_CLEARANCE_GRACE);
  if (!Number.isFinite(top) || top <= groundY) return null;
  crackProbe.set(x, toY, z);
  if (wedgeDepth(collision, crackProbe, toY) <= WEDGE_DEPTH) return null;
  // Would she fit where this fall ends, pushed as the fall would push her?
  return dropWedges(collision, x, z, groundY, toY) ? top : null;
}

/** Scratch body for {@link nearestFit}. */
const fitProbe = new Vector3Impl();
/** The rings {@link nearestFit} searches, metres out from where she is. */
const FIT_RINGS = [0.05, 0.1, 0.2, 0.3, 0.45, 0.6, 0.8, 1] as const;
const FIT_BEARINGS = 16;

/**
 * **The nearest place, at her height and within a metre, where she is not
 * wedged** — the last word on a squeeze that nothing before it settled: two
 * lamp posts and a wall's end on seed 5, between which a hop off a bush came
 * straight down. `resolve` pushes her out of one body at a time, and between
 * two closer than she is wide each push is undone by the other; this asks for
 * where she fits, all of them at once. Moves `position` there and says so;
 * leaves her be, and says not, where she fits already or fits nowhere near
 * (the wedge rescue's). `fits`, if given, says whether a spot is somewhere
 * she may be put — on her own floor, not over a drop.
 */
export function nearestFit(
  collision: CollisionWorld,
  position: Vector3,
  feetY: number,
  fits: (x: number, z: number) => boolean = () => true,
): boolean {
  if (wedgeDepth(collision, position, feetY) <= WEDGE_DEPTH) return false;
  // Only a squeeze: overlap one push gets her out of is `resolve`'s, next
  // frame, the way it always was — a wall she hops comes down solid round
  // her, and is left to push her off itself as it always has.
  fitProbe.copy(position);
  if (!settlesWedged(collision, fitProbe, feetY)) return false;
  // Each spot asked at her height carried there (#842): a metre towards the
  // rim is `tan θ` of a metre lower on the planet, and a top that holds her
  // where she stands holds her there too.
  const bodyAt = carryFrom(position.x, position.z, position.y);
  const feetAt = carryFrom(position.x, position.z, feetY);
  for (const ring of FIT_RINGS) {
    for (let b = 0; b < FIT_BEARINGS; b += 1) {
      const a = (b / FIT_BEARINGS) * Math.PI * 2;
      const fx = position.x + Math.cos(a) * ring;
      const fz = position.z + Math.sin(a) * ring;
      fitProbe.set(fx, bodyAt(fx, fz), fz);
      if (wedgeDepth(collision, fitProbe, feetAt(fx, fz)) > WEDGE_DEPTH) continue;
      if (!fits(fx, fz)) continue;
      position.copy(fitProbe);
      return true;
    }
  }
  return false;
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
 * there `groundY` and her feet on `fromY`? — down more than
 * {@link STEP_DOWN_ASKED} into a crack she does not fit ({@link dropWedges}),
 * or anywhere she would then stand wedged in what is beside her
 * ({@link wedgeDepth}): the two refusals `Player` makes of a walk (its edge
 * rule, and `walksIntoWedge`), asked of a column before she is in it.
 */
export function refusesStepDown(collision: CollisionWorld, x: number, z: number, groundY: number, fromY: number): boolean {
  refuseProbe.set(x, groundY, z);
  if (wedgeDepth(collision, refuseProbe, groundY) > WEDGE_DEPTH) return true;
  return groundY < fromY - STEP_DOWN_ASKED && dropWedges(collision, x, z, groundY, fromY);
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
    if (rise < -STEP_DOWN_ASKED) return refusesStepDown(collision, cx, cz, feet, last) ? 'refused' : 'drop';
    lastX = cx;
    lastZ = cz;
    last = feet;
  }
  return 'clear';
}

/** Scratch bodies for {@link roomOnStep}: her body on its walk, and a stride ahead of it. */
const roomProbe = new Vector3Impl();
const clearProbe = new Vector3Impl();
/**
 * How far into something a body a stride ahead may reach and still be clear
 * of it, metres ({@link roomOnStep}): rounding on a contact, far under the
 * stride itself, which is how deep the next stride goes into a face she was
 * pushed back to.
 */
const CLEAR_TOUCH = 0.01;
/**
 * {@link roomOnStep}'s walk along her line: how many strides, and each
 * stride's length in metres. 1.5 m in all, at a gentle walk's 3 m/s against
 * pushes at 60 fps: room a post's width along is found, and a child dead
 * ahead never lets her on.
 */
const ROOM_STRIDES = 30;
const ROOM_STRIDE = 0.05;

/**
 * **How many times a step up has been a side because there was no room for
 * her on it** — {@link walkingOntoStep} found a top within a step and
 * {@link roomOnStep} found her no room on it where she would get up. Counted,
 * not acted on, for `check:solids`' walk-in to say whether its walks ever met
 * one, as {@link refusedDropTally} is; its guard is
 * `test/collision/refusedDrop.test.ts`.
 */
export const crowdedStepTally = { refused: 0 };

/**
 * **Is there room for her stood on the top she steps up onto at `(x, z)`, her
 * feet on `top`?** — her body there not {@link WEDGE_DEPTH} deep in anything
 * that rises more than a step over that top ({@link wedgeDepth}), or, pushed
 * out of it as `resolve` would push her ({@link settlesWedged}), still over
 * the same top: asked of a step up as {@link walkingOntoStep} asks it along
 * her line (`stepUpAt`).
 *
 * The lateral twin of the headroom rule ({@link solidStepCeiling}): a top
 * with no room over it for her head is a side she bumps, and so is a top with
 * no room on it for her body. Seed 11's Bluebell Halt (#867): a carriage's rim
 * a step over the platform, and a child riding just inside it. Called a step,
 * `resolve` let her body into the rim; the child held her middle 0.16 m short
 * of it, so she was never stood on it and never bumped off it — 0.46 m inside
 * the carriage's side, for as long as she walked.
 *
 * **Walked on, not only measured**, so a top that has room a little way
 * along is a step still. Pushed out of what she is in ({@link settlesWedged}),
 * she walks on along her line in {@link ROOM_STRIDES} strides of
 * {@link ROOM_STRIDE}, pushed after each as `resolve` would push her. If at
 * any stride she is in nothing and her middle is over a top she steps up onto,
 * there is room. Any such top, not only one level with the edge: a garden
 * wall's top follows the ground, and on seed 0 (74.7, 0.1) it stands 0.24 m
 * lower where she gets up beside the post than at the post. On seed 4
 * (63.9, -11.0) it climbs 0.18 m instead, so the walk's pushes let her up
 * onto anything within a step of her feet ({@link solidStepCeiling}, as
 * {@link wedgeDepth} asks). Otherwise the climbing top was a side to the
 * walk, which pushed her 0.45 m back off it.
 * - A child sat beside where she gets up, rather than ahead of it, pushes her
 *   along the rim, not off it.
 * - A post on a garden wall's top, a hand's breadth off her line, first pushes
 *   her back off the wall. Walking on, it pushes her along its face, and she
 *   gets up beside it (seed 10's wall at (-62.5, -45.7), seed 11's at
 *   (-40.5, 29.2)).
 * Asked with the push alone, that wall was a side wherever a post stood near
 * her line. `check:solids` clause 9 then held her at it, and her frame's
 * overshoot into the wall's face met the post first, which kicked her 2 cm
 * along the face. On some frame clocks she slid to room and climbed: "every
 * face got one answer on every frame clock", red on 15 of 16 seeds.
 *
 * A child dead ahead pushes her straight back at every stride, and she never
 * gets on.
 *
 * **Or walked clear of it**: if at any stride, a stride further along her
 * line, nothing over where she steps from so much as touches her body, the
 * step itself included, there is room too. She has gone round it or past it,
 * and nothing is left ahead of her to let her body into. Asked where she
 * stands rather than a stride on, this let in seed 3's carriage ends at
 * Bluebell Halt. The end's body pushed her straight back to touching the
 * shelf in front of it, in nothing, and that counted as clear. She ended her
 * walk 0.17-0.22 m inside the carriage, not up on it
 * (`everyStationWalkInEndsOutsideTheTrain`).
 * Seed 5's bridge parapet at (22.5, -44.2): its top falls away along its
 * face, and the push at the edge took her along it to where its top is below
 * her feet, so no step up. Walking on, she went round its low end. Asked only
 * for a top she steps up onto, that was no room. She was held at the face
 * while she drifted along it, and then found room at a kerb 0.2 m lower. On
 * the next frames the refused-drop rule turned the step back into a side,
 * and she was thrown up to 0.3 m in and out of the parapet's face, 8 swings
 * in 0.75 s (`check:solids` clause 11, on CI's own seed). Walking clear of it
 * now counts as room. She steps and slides round its end, exactly as on
 * main.
 *
 * **Sides are what the step up meets**: anything more than a step over where
 * she steps from (`from`, as {@link walkingOntoStep} carries it), not over
 * the top she is getting onto. At Bluebell Halt's carriage ends on seeds 3, 4,
 * 5 and 10, a shelf a step up stands too shallow for her in front of the
 * carriage's end, 0.8 m over the deck. From the shelf's top the end is only
 * a second step, so measured from there it was no side, and the rule found
 * room. Stepping up from the deck it is a side: her middle never got over
 * the shelf, and she ended the walk up to 0.36 m inside the carriage, not up
 * on it (`test/procgen`'s `everyStationWalkInEndsOutsideTheTrain`).
 *
 * **Carried with her**: `from` is a sampler, and her reference and her feet
 * are carried to each column the walk takes her to (`carryFrom`), as `Player`
 * carries hers between sub-steps. The garden leans: 77 m out its level
 * surface rises 0.37 m for every metre towards the middle. Seed 8's wooden
 * wall at (48.8, -59.9) has a post 0.23 m off her line, and it pushed her
 * 0.64 m back and 0.4 m along, 0.6 m towards the middle. With one height
 * asked in every column, the wall's top there was more than a step over where
 * she stood, and the walk held her off it at every stride. Of the 12 walks
 * at that wall over six frame clocks, 10 got her up and 2 never did
 * (check:solids clause 9, red on seed 8 only). Walking clear of the wall
 * (above) finds that room too, at the wall's face, so no test now tells the
 * carry from the one height; it stays because it is how `Player` measures.
 */
function roomOnStep(
  collision: CollisionWorld,
  x: number,
  z: number,
  dirX: number,
  dirZ: number,
  top: number,
  from: (x: number, z: number) => number,
  stepUpAt: (x: number, z: number) => number,
): boolean {
  // Sides as the step up meets them: anything more than a step over where she
  // steps from, not over the top she is getting onto. Her reference and her
  // feet carried with her as she is pushed and walks, as `Player` carries
  // them between sub-steps (`carryReference`).
  const ceiling = (px: number, pz: number): number => solidStepCeiling(collision, px, pz, from(px, pz));
  const feet = carryFrom(x, z, top);
  const inSide = (): number => collision.deepestSolidOverlap(roomProbe, PLAYER_RADIUS, 0, ceiling, KID_HEIGHT, roomProbe.y, true);
  const push = (): void => {
    collision.resolve(roomProbe, PLAYER_RADIUS, 0, 1 / 60, ceiling, KID_HEIGHT, roomProbe.y);
    roomProbe.y = feet(roomProbe.x, roomProbe.z);
  };
  // Clear of the step altogether: a stride further along her line, nothing
  // over where she steps from, the step itself included, so much as touches
  // her body. Nothing is left ahead of her to be let into. Pushed straight
  // back to touching the step's face is not clear: the next stride is into it.
  const clear = (): boolean => {
    clearProbe.set(roomProbe.x + dirX * ROOM_STRIDE, 0, roomProbe.z + dirZ * ROOM_STRIDE);
    return collision.deepestSolidOverlap(clearProbe, PLAYER_RADIUS, 0, undefined, KID_HEIGHT, from(clearProbe.x, clearProbe.z), true) <= CLEAR_TOUCH;
  };
  roomProbe.set(x, top, z);
  if (inSide() <= WEDGE_DEPTH) return true;
  // Pushed out as `resolve` pushes her, a frame at a time ({@link settlesWedged}).
  for (let k = 0; k < SETTLE_FRAMES && inSide() > WEDGE_DEPTH; k += 1) push();
  if (inSide() > WEDGE_DEPTH) return false;
  for (let k = 0; k < ROOM_STRIDES; k += 1) {
    if (inSide() <= WEDGE_DEPTH && (stepUpAt(roomProbe.x, roomProbe.z) !== -Infinity || clear())) return true;
    roomProbe.x += dirX * ROOM_STRIDE;
    roomProbe.z += dirZ * ROOM_STRIDE;
    roomProbe.y = feet(roomProbe.x, roomProbe.z);
    push();
  }
  return false;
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
  // A top over the surface she stands on: a step *up*. The top she is already
  // on — her own wall's, met by the near half of the stretch — is not one, or
  // walking along a wall she would sink into a bench beside it. Asked within
  // the step's reach first, as `standingHeight` does: headroom only lowers it,
  // so where nothing stands over her floor within a step the underside over
  // the point need not be asked.
  //
  // Asked of the body she is walking into (`stepTopAt`), not of where its top
  // is drawn: a garden wall's top drawn out along the planet's lean starts
  // beyond its face, and pressed against that face she was never over it (QA
  // on PR #722, seed 5's stone wall at (−49.6, 61.6)).
  //
  // And a hair under the step's own reach (`STEP_MARGIN`): the step she starts
  // here is finished by `resolve`, asked at her own column, and by her feet,
  // asked from where she stands once over the top — a top at the very limit
  // was a step here and a wall there, and she stood at its face with neither
  // (seed 2's stone wall at (19.4, 18.6), 0.620 m: QA on PR #722, round two).
  // Over the margin it is the auto-hop's (`hopsOver`).
  //
  // `-Infinity` where no top at `(px, pz)` is a step up.
  const stepUpAt = (px: number, pz: number): number => {
    const from = carry(px, pz);
    const step = stepCeilingAt(px, pz, from) - STEP_MARGIN;
    if (stepTop(px, pz, step, from) <= from + STEP_ABOVE) return -Infinity;
    const top = stepTop(px, pz, solidStepCeiling(collision, px, pz, from, step + STEP_MARGIN) - STEP_MARGIN, from);
    return top > from + STEP_ABOVE ? top : -Infinity;
  };
  let short = 0;
  for (let i = 1; i <= count; i += 1) {
    const along = (lookahead * i) / count;
    if (stepUpAt(x + dirX * along, z + dirZ * along) === -Infinity) {
      short = along;
      continue;
    }
    // **Not across a gap** (#805, #842): a step she cannot get her middle to
    // is a side she bumps, and over a gap she would step down into her middle
    // goes down first. Asked where her feet can be asked (`feetAt`); the
    // `feet-judged` proof's girl, judged from where she stands, asks nothing
    // of the ground between.
    const between = feetAt ? stepBeyondRefusedDrop(collision, x, z, dirX, dirZ, along, reference, feetAt) : 'clear';
    if (between !== 'clear') {
      if (between === 'refused') refusedDropTally.refused += 1;
      return false;
    }
    // **Nor onto a top with no room for her where she gets up** (#867): a
    // child sat in a carriage just inside its rim. Asked a hair inside the
    // top's edge on her line, found to the millimetre between the last point
    // short of it and the first over it — the same place on every frame of
    // her walk in, so the answer is too. Asked at whichever sample first fell
    // over the top, 0–9 cm in by where her frame happened to end, a bush just
    // behind a garden wall left her no room on some frames and room on
    // others, and each frame let in nudged her along the wall (check:solids
    // clause 9, seed 11's wooden walls).
    let over = along;
    for (let k = 0; k < EDGE_BISECTIONS; k += 1) {
      const mid = (short + over) / 2;
      if (stepUpAt(x + dirX * mid, z + dirZ * mid) === -Infinity) short = mid;
      else over = mid;
    }
    const edgeX = x + dirX * (over + EDGE_IN);
    const edgeZ = z + dirZ * (over + EDGE_IN);
    const edgeTop = stepUpAt(edgeX, edgeZ);
    if (edgeTop !== -Infinity && !roomOnStep(collision, edgeX, edgeZ, dirX, dirZ, edgeTop, carry, stepUpAt)) {
      crowdedStepTally.refused += 1;
      return false;
    }
    return true;
  }
  return false;
}

/** How many halvings find a top's edge between two of {@link walkingOntoStep}'s samples: 9 cm to under 2 mm. */
const EDGE_BISECTIONS = 6;
/** How far inside a top's edge {@link roomOnStep} is asked, metres: a hair over it, where her middle first stands on it. */
const EDGE_IN = 0.02;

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
