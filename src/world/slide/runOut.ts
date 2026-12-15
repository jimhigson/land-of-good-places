/**
 * **The chute's run-out: its last metres brought down onto the ball pit's
 * floor**, so a child in the pit walks straight onto the end of the slide and
 * up it, with no jump.
 *
 * Jim, 14 December 2026: *"the slide should end at ground level, equal to the
 * height of the ball pit floor, so walking up it doesn't need a jump onto it
 * first"*. Ground level and the pit's floor are not the same height — the
 * floor is `BALL_PIT_DEPTH` (0.55 m) under the grass at the pit's middle — and
 * the floor is what she stands on in the pit, so the floor wins. The solved
 * chute's mouth stood 0.71-0.76 m over the grass on the sixteen parks: its
 * floor 1.26-1.31 m over the pit's, twice her step (`BUILDING_STEP_UP`).
 *
 * ### Why a run-out over the solved chute, and not a different solve
 *
 * The parks are checked in, chute points and all (`parks/*.json`), and a
 * change to the solver's mouth height (`slide/solve.ts`'s `MOUTH_ALTITUDE`)
 * would change none of them until all sixteen were solved again. So the
 * solved chute is kept to the pit's rim, and from there this lays its last
 * metres on: one function of the solved points and the pit, read by everyone
 * through `SLIDE_PLAN` (`slide/plan.ts`), the castle that builds it and the
 * checks that measure it alike.
 *
 * ### Its shape
 *
 * The chute keeps its solved line — the very curve `SlideRide` sweeps through
 * the solved points, not the chords between them — to its old mouth and then
 * straight on the way it pointed; and its solved height until, somewhere
 * after the last solved point outside the rim (or a few points before it),
 * it starts down in one smooth curve (a cubic Hermite in the pit's own up),
 * leaving at the solved chute's height and slope there and arriving level,
 * its floor {@link RUN_OUT_LIP} over the pit's floor, for a lip
 * {@link RUN_OUT_LEVEL} long. Every vertex of the trough it draws must pass
 * {@link RIM_AIR} over the rim's top and the bowl's sloping inside, and
 * nowhere may it be steeper than {@link RUN_OUT_STEEPEST}, so she can walk up
 * it.
 *
 * **Searched, as procgen is**: which point it may leave the solved chute
 * after, how far on it runs — from as far as the landing allows (the mouth
 * must keep `SLIDE_LANDING_RUN` of pit ahead of it,
 * `theSlideMouthHasRoomToLand`) down to not at all — and where it starts down,
 * every {@link DOWN_STEP}. Of those that clear, the gentlest. If none does,
 * the solved chute is left exactly as it was, and
 * `theSlideRunsOutOnThePitFloor` in `test/procgen/invariants.ts` says so with
 * the numbers.
 *
 * She rides it down. At her speed there (7-9 m/s) the top of the curve is
 * sharper than the planet's pull can hold her to, so she lifts off the floor
 * over it (0.29 m at most on park 13) and comes down on the run-out again,
 * then goes off the lip into the balls at floor level: on all sixteen parks
 * at 60 and 120 fps she touches a ball within 0.13 s of the lip, is going
 * under 3 m/s a second later, and comes to rest 1.2-5.1 m from the pit's
 * middle (`scripts/physics/slide-ride.mts`, 14 December 2026).
 *
 * **This module deliberately reaches nothing seeded**, like `landing.ts`: the
 * pit comes in as an argument, so a test can import it before the seed is set.
 */
import { Vector3 } from 'three';
import { PROFILE, chuteCurve, troughFloorAt } from '../building/SlideRide';

/** The pit the chute runs out into, in the world. */
export interface RunOutPit {
  /** The pit's middle, on the grass. */
  readonly middle: { readonly x: number; readonly y: number; readonly z: number };
  /** The pit's own up there (unit): it stands square to the planet. */
  readonly up: { readonly x: number; readonly y: number; readonly z: number };
  /** How far under {@link middle} its floor is, along {@link up}. */
  readonly depth: number;
  /** How far from the middle the rim's tube reaches in and out, and how high its top stands over the grass. */
  readonly rimInner: number;
  readonly rimOuter: number;
  readonly rimTop: number;
  /** Where the bowl's sloping inside meets the floor, from the middle. */
  readonly innerFoot: number;
  /** How far from the middle she is still in the balls (`BALL_PIT_RADIUS - PLAYER_RADIUS`). */
  readonly inTheBalls: number;
  /** How much pit the mouth must keep ahead of it (`SLIDE_LANDING_RUN`). */
  readonly landingRun: number;
}

/** How high the run-out's floor ends over the pit's floor, metres: on it, but not in its plane (`check:coplanar`). */
export const RUN_OUT_LIP = 0.02;
/**
 * How far over the rim's top, and over the bowl's sloping inside, every point
 * of the drawn trough must pass, metres. Measured off the trough's own
 * cross-section ({@link PROFILE}) as the chute sweeps it, level across in the
 * world and so leaning against the pit, which stands square to the planet.
 */
const RIM_AIR = 0.05;
/** The steepest the run-out may be, degrees: under her climb (`CharacterBody`'s 50°), with room. */
export const RUN_OUT_STEEPEST = 40;
/** Pit left ahead of the mouth over the landing's run, metres: so the invariant is not passed by a hair. */
const ROOM_SPARE = 0.1;
/** How much shorter each try runs on, metres. */
const RUN_ON_STEP = 0.25;
/** How finely where it starts down is tried, metres. */
const DOWN_STEP = 0.1;
/** How many points of the solved chute further back than the rim it may leave it from. */
const EARLIER_STARTS = 3;
/**
 * **How many points the run-out lays: one for every this many metres of it.**
 * The solved chute's are about 0.9 apart.
 *
 * The count is kept, not just the spacing, because a uniform Catmull-Rom
 * (`chuteCurve`) gives every segment the same share of its parameter: a point
 * more or less at the end re-spaces the parameter all the way up the chute, and
 * with it where three.js's arc-length table (200 samples) puts her on it. Her
 * ride is a ragdoll's and turns on millimetres: laid three points short, on
 * park 13 at 60 fps she lifted 0.58 m off the trough half way down, turned
 * round and rode the last 40% of it head first (4.32 s). With the count kept
 * she rode it feet first (64° at worst).
 */
const LAID_EVERY = 0.3;
/**
 * **And how fast their spacing may change**: each gap at least this fraction
 * of its neighbour, from the solved chute's own where the run-out leaves it to
 * the level lip's {@link RUN_OUT_LEVEL} at its end.
 *
 * A uniform Catmull-Rom turns each control point's neighbours into its tangent
 * without asking how far away they are. A 0.9 m gap straight into a 0.3 m one
 * put a hook in the chute at the join, on every park: on the default park it
 * turned 1.3 rad/m there against 0.19 either side, 4.4 m short of the mouth,
 * and the arc-length table ran 0.72-1.40 times true over the same metre. She
 * was jolted over it, and the chase lens, riding on to the landing, jumped
 * 34.5 mm/frame² (`check:pet-slide` allows 10).
 */
const LAID_GRADE = 0.8;
/** How finely the solved chute's own curve is read, metres. */
const READ_EVERY = 0.05;
/**
 * The level lip at its end, metres: the step she takes onto the slide. Without
 * it the chute's curve ends along its last chord, 17° down on park 2.
 */
export const RUN_OUT_LEVEL = 0.5;

export interface RunOut {
  /** The chute's points, run out (or the solved ones, untouched, if no run-out would do). */
  readonly points: Vector3[];
  /** How far past the solved mouth the chute now runs, metres; NaN if it was left as solved. */
  readonly runOn: number;
  /** The run-out's horizontal length, from where it leaves the solved chute, metres. */
  readonly length: number;
  /** Its steepest, degrees. */
  readonly steepest: number;
  /** Why it was left as solved, if it was. */
  readonly refused: string | null;
}

const WORLD_UP = new Vector3(0, 1, 0); // flat-ok: `SlideRide`'s sweep keeps the trough level across in world y, so its cross-section is laid by world up

/**
 * What the bowl stands up to `r` from the pit's middle, over the grass there,
 * that the trough must pass over: its sloping inside and the rim. Not its
 * floor, which the lip is laid on: level across in the world, the trough
 * leans against the pit's floor, one edge of its lip into it and one clear.
 */
function bowlAt(pit: RunOutPit, r: number): number {
  if (r <= pit.innerFoot) return -Infinity;
  if (r < pit.rimInner) return -pit.depth + ((r - pit.innerFoot) / (pit.rimInner - pit.innerFoot)) * (pit.rimTop + pit.depth);
  if (r <= pit.rimOuter) return pit.rimTop;
  return -Infinity;
}

/** The chute's points with its last metres run out onto the pit's floor. See the module's doc. */
export function runOutOntoPitFloor(solved: readonly Vector3[], pit: RunOutPit): RunOut {
  const up = new Vector3(pit.up.x, pit.up.y, pit.up.z).normalize();
  const middle = new Vector3(pit.middle.x, pit.middle.y, pit.middle.z);
  const n = solved.length;
  const left = (why: string): RunOut => ({ points: solved.map((p) => p.clone()), runOn: Number.NaN, length: 0, steepest: 0, refused: why });
  if (n < 3) return left(`the chute has ${n} points`);

  /** A point as (along the pit's plane from its middle, height over the grass at the middle). */
  const flatten = (p: Vector3): { across: Vector3; h: number } => {
    const d = p.clone().sub(middle);
    const h = d.dot(up);
    return { across: d.addScaledVector(up, -h), h };
  };

  // The last solved point outside the rim's outer edge: the nearest the run-out may leave it after.
  let nearest = n - 1;
  while (nearest > 0 && flatten(solved[nearest]!).across.length() < pit.rimOuter) nearest -= 1;
  if (nearest === n - 1) return left(`the solved mouth stands ${flatten(solved[n - 1]!).across.length().toFixed(2)} m from the pit's middle, outside its rim`);
  if (nearest === 0) return left('the whole chute is inside the rim');
  const earliest = Math.max(1, nearest - EARLIER_STARTS);

  // The solved chute's own curve, read every few centimetres from the earliest
  // point it may be left at: where it runs, and how high.
  const curve3 = chuteCurve(solved);
  const total = curve3.getLength();
  const lengths = curve3.getLengths(Math.max(n * 8, Math.ceil(total / READ_EVERY)));
  const fractionOf = (p: Vector3): number => {
    // The knot's own arc fraction: the curve passes through it.
    let best = 0;
    let bestD = Infinity;
    for (let k = 0; k <= lengths.length - 1; k += 1) {
      const d = curve3.getPoint(k / (lengths.length - 1)).distanceToSquared(p);
      if (d < bestD) {
        bestD = d;
        best = k / (lengths.length - 1);
      }
    }
    return best;
  };
  const startU = fractionOf(solved[earliest]!);
  const samples = Math.max(2, Math.ceil(((1 - startU) * total) / READ_EVERY));
  const read: { across: Vector3; h: number; s: number }[] = [];
  for (let k = 0; k <= samples; k += 1) {
    const f = flatten(curve3.getPoint(startU + ((1 - startU) * k) / samples));
    const s = k === 0 ? 0 : read[k - 1]!.s + f.across.distanceTo(read[k - 1]!.across);
    read.push({ ...f, s });
  }
  const readEnd = read[read.length - 1]!;
  const way = readEnd.across.clone().sub(read[read.length - 2]!.across);
  if (way.lengthSq() < 1e-12) return left('the mouth points straight down the pit');
  way.normalize();
  const endSlope = (readEnd.h - read[read.length - 2]!.h) / Math.max(1e-6, readEnd.s - read[read.length - 2]!.s);
  /** Where the solved chute runs at `s` metres along (in the pit's plane, from the earliest leave point), and straight on past its mouth. */
  const readAt = (s: number, target: Vector3): number => {
    if (s >= readEnd.s) {
      target.copy(readEnd.across).addScaledVector(way, s - readEnd.s);
      return readEnd.h + endSlope * (s - readEnd.s);
    }
    let lo = 0;
    let hi = read.length - 1;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (read[mid]!.s <= s) lo = mid;
      else hi = mid;
    }
    const a = read[lo]!;
    const b = read[hi]!;
    const t = (s - a.s) / Math.max(1e-9, b.s - a.s);
    target.copy(a.across).lerp(b.across, t);
    return a.h + (b.h - a.h) * t;
  };
  const sOf = (i: number): number => {
    const f = flatten(solved[i]!);
    let best = 0;
    let bestD = Infinity;
    for (const r of read) {
      const d = r.across.distanceToSquared(f.across);
      if (d < bestD) {
        bestD = d;
        best = r.s;
      }
    }
    return best;
  };

  // The room ahead of the solved mouth, to where she is still in the balls.
  const mouth = readEnd.across;
  const along = mouth.dot(way);
  const disc = along * along - (mouth.lengthSq() - pit.inTheBalls * pit.inTheBalls);
  const room = disc < 0 ? 0 : -along + Math.sqrt(disc);
  const longest = Math.max(0, room - pit.landingRun - ROOM_SPARE);
  // Arriving level, its floor at the lip over the pit's floor.
  const h1 = -pit.depth + RUN_OUT_LIP - troughFloorAt(0);
  const at = new Vector3();
  const tangent = new Vector3();
  const right = new Vector3();
  const frameUp = new Vector3();
  const vertex = new Vector3();
  const steepestGrade = Math.tan((RUN_OUT_STEEPEST * Math.PI) / 180);
  const runOns = [longest];
  for (let runOn = Math.floor(longest / RUN_ON_STEP) * RUN_ON_STEP; runOn >= -1e-9; runOn -= RUN_ON_STEP) if (runOn < longest - 1e-6) runOns.push(Math.max(0, runOn));

  let because = '';
  let best: RunOut | null = null;
  for (let from = nearest; from >= earliest; from -= 1) {
    const s0 = sOf(from);
    for (const runOn of runOns) {
      const end = readEnd.s + runOn;
      const curve = end - RUN_OUT_LEVEL;
      for (let down = s0; down < curve - LAID_EVERY; down += DOWN_STEP) {
        const tried = `left after the solved point ${(readEnd.s - s0).toFixed(2)} m before its mouth, running on ${runOn.toFixed(2)} m, starting down ${(down - s0).toFixed(2)} m after it`;
        const top = readAt(down, at);
        const m0 = (readAt(down + 0.01, at) - top) / 0.01;
        const span = curve - down;
        // A smooth curve's steepest is half as steep again as its average: not worth measuring past that.
        const roughly = (1.5 * (top - h1)) / span;
        if (roughly > steepestGrade * 1.05) {
          because = `${tried}, it drops ${(top - h1).toFixed(2)} m in ${span.toFixed(2)} m, steeper than ${RUN_OUT_STEEPEST}°`;
          break;
        }
        // Nor past one no gentler than the gentlest that has cleared already.
        if (best && (Math.atan(roughly) * 180) / Math.PI > best.steepest + 1) continue;
        const height = (s: number): number => {
          if (s >= curve) return h1;
          if (s <= down) return readAt(s, at);
          const u = (s - down) / span;
          const u2 = u * u;
          const u3 = u2 * u;
          return (2 * u3 - 3 * u2 + 1) * top + (u3 - 2 * u2 + u) * span * m0 + (-2 * u3 + 3 * u2) * h1;
        };
        const place = (s: number, target: Vector3): Vector3 => {
          const h = height(s);
          readAt(s, target);
          return target.add(middle).addScaledVector(up, h);
        };
        // Every 5 cm from where it leaves the solved points: the drawn trough over the rim and the bowl's slope, and how steep.
        let steepest = 0;
        let fault = '';
        const p = new Vector3();
        const q = new Vector3();
        const p0 = new Vector3();
        for (let s = s0; s <= end + 1e-9 && !fault; s += 0.05) {
          const a = Math.max(s0, s - 0.05);
          const b = Math.min(end, s + 0.05);
          steepest = Math.max(steepest, (Math.atan(Math.abs(height(b) - height(a)) / (b - a)) * 180) / Math.PI);
          // The chute's frame there, as `SlideRide` sweeps it: right is level in the world.
          place(s, p);
          tangent.copy(place(b, q)).sub(place(a, p0)).normalize();
          right.crossVectors(tangent, WORLD_UP).normalize();
          frameUp.crossVectors(right, tangent).normalize();
          for (const [across, upward] of PROFILE) {
            vertex.copy(p).addScaledVector(right, across).addScaledVector(frameUp, upward).sub(middle);
            const over = vertex.dot(up);
            const r = vertex.addScaledVector(up, -over).length();
            const bowl = bowlAt(pit, r);
            if (over < bowl + RIM_AIR) {
              fault = `its trough passes ${(over - bowl).toFixed(2)} m over the ${r > pit.rimInner ? "rim's top" : "bowl's slope"} ${r.toFixed(2)} m out (${RIM_AIR} owed)`;
              break;
            }
          }
        }
        if (!fault && steepest > RUN_OUT_STEEPEST) fault = `it is ${steepest.toFixed(1)}° at its steepest (${RUN_OUT_STEEPEST}° at most)`;
        if (fault) {
          because = `${tried}, ${fault}`;
          continue;
        }
        if (best && best.steepest <= steepest) continue;

        // Laid as points along the solved curve and on, one for every
        // {@link LAID_EVERY} of it, their spacing closing from the solved
        // chute's own ({@link LAID_GRADE}); close enough that the curve through
        // them is the one measured here. And one more at the end of the level lip.
        const count = Math.max(2, Math.ceil((curve - s0) / LAID_EVERY));
        const points = solved.slice(0, from + 1).map((v) => v.clone());
        let laidTo = s0;
        for (const gap of layingGaps(solved[from - 1]!.distanceTo(solved[from]!), curve - s0, count)) {
          laidTo += gap;
          points.push(place(laidTo, new Vector3()));
        }
        points.push(place(end, new Vector3()));
        best = { points, runOn, length: end - s0, steepest, refused: null };
      }
    }
  }
  if (best) return best;
  return left(because || `no room to run on (${room.toFixed(2)} m of pit ahead of the mouth)`);
}

/**
 * **The `count` gaps between the run-out's points**, `span` metres of them in
 * all, before the level lip's {@link RUN_OUT_LEVEL}: the first {@link LAID_GRADE}
 * of `solvedGap` and the last {@link LAID_GRADE} of the lip, each closing by
 * {@link LAID_GRADE} a gap towards the middle, down to the even spacing that
 * makes them add up to `span` (found by halving). Where even that is too long
 * — more points than the grade has room for — all of them are shortened alike,
 * which keeps every neighbour's ratio.
 */
function layingGaps(solvedGap: number, span: number, count: number): number[] {
  const first = solvedGap * LAID_GRADE;
  const last = RUN_OUT_LEVEL * LAID_GRADE;
  // Closing from each end by repeated multiplication, which is exact on every
  // machine (`**` is not: `check:pow-operator`).
  const fromFirst: number[] = [];
  const fromLast: number[] = [];
  for (let k = 0, a = first, b = last; k < count; k += 1, a *= LAID_GRADE, b *= LAID_GRADE) {
    fromFirst.push(a);
    fromLast.push(b);
  }
  const gapsDownTo = (floor: number): number[] =>
    fromFirst.map((gap, k) => Math.max(floor, gap, fromLast[count - 1 - k]!));
  const total = (gaps: readonly number[]): number => gaps.reduce((sum, gap) => sum + gap, 0);
  // The higher the floor, the longer they run: at `span / count` they run at least `span`.
  let low = 0;
  let high = span / count;
  for (let halving = 0; halving < 50; halving += 1) {
    const middle = (low + high) / 2;
    if (total(gapsDownTo(middle)) < span) low = middle;
    else high = middle;
  }
  const gaps = gapsDownTo(high);
  const scale = span / total(gaps);
  return gaps.map((gap) => gap * scale);
}
