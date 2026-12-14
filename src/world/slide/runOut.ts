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
 * From the last point of the solved chute outside the rim's outer edge, the
 * chute follows its own plan line to its old mouth and then straight on the
 * way it pointed, and comes down as one smooth curve (a cubic Hermite in the
 * pit's own up): leaving the solved chute at its height and slope, and
 * arriving level with its floor {@link RUN_OUT_LIP} over the pit's floor, for
 * a lip {@link RUN_OUT_LEVEL} long. Over
 * the rim it must stay {@link RIM_AIR} clear of the rim's top, and nowhere may
 * it be steeper than {@link RUN_OUT_STEEPEST}, so she can walk up it.
 *
 * **How far on, decided and backtracked over**: as far as the landing allows
 * first — the mouth must keep `SLIDE_LANDING_RUN` of pit ahead of it
 * (`theSlideMouthHasRoomToLand`), and every metre it goes on makes the curve
 * gentler — then a quarter-metre less at a time, down to stopping where it
 * stopped. If no length clears the rim at a slope she can climb, the solved
 * chute is left exactly as it was, and `theSlideRunsOutOnThePitFloor` in
 * `test/procgen/invariants.ts` says so with the numbers.
 *
 * At her speed out of the chute (10 m/s or so) the curve's top is far sharper
 * than the planet's pull can hold her to, so she leaves the floor where it
 * tips down and flies over the run-out into the balls, as she flew out of the
 * old mouth; it is a ride's end to come down, and a slope to walk up.
 *
 * **This module deliberately reaches nothing seeded**, like `landing.ts`: the
 * pit comes in as an argument, so a test can import it before the seed is set.
 */
import { Vector3 } from 'three';
import { PROFILE, troughFloorAt } from '../building/SlideRide';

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
/** How far apart the run-out's points are laid, metres: the solved chute's are about 0.9. */
const LAID_EVERY = 0.3;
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

  // Each point as (along the pit's plane, height over the grass at the middle).
  const flat = solved.map((p) => {
    const d = p.clone().sub(middle);
    const h = d.dot(up);
    return { across: d.addScaledVector(up, -h), h };
  });
  const out = (i: number): number => flat[i]!.across.length();

  // The last solved point outside the rim's outer edge: the nearest the run-out may start.
  let nearest = n - 1;
  while (nearest > 0 && out(nearest) < pit.rimOuter) nearest -= 1;
  if (nearest === n - 1) return left(`the solved mouth stands ${out(n - 1).toFixed(2)} m from the pit's middle, outside its rim`);
  if (nearest === 0) return left('the whole chute is inside the rim');

  // The way the mouth points, in the pit's plane.
  const way = flat[n - 1]!.across.clone().sub(flat[n - 2]!.across);
  if (way.lengthSq() < 1e-12) return left('the mouth points straight down the pit');
  way.normalize();

  // The room ahead of the solved mouth, to where she is still in the balls.
  const mouth = flat[n - 1]!.across;
  const along = mouth.dot(way);
  const disc = along * along - (mouth.lengthSq() - pit.inTheBalls * pit.inTheBalls);
  const room = disc < 0 ? 0 : -along + Math.sqrt(disc);
  const longest = Math.max(0, room - pit.landingRun - ROOM_SPARE);
  // Arriving level, its floor at the lip over the pit's floor.
  const h1 = -pit.depth + RUN_OUT_LIP - troughFloorAt(0);
  const at = new Vector3();

  // Three decisions, searched: where it leaves the solved chute (the last
  // point outside the rim, or up to {@link EARLIER_STARTS} points before it),
  // how far on it runs (from as far as the landing allows down to not at
  // all), and where it starts down — straight on along the solved chute's own
  // slope from where it leaves it, then down in one smooth curve, so it can
  // stay up over the rim and come down inside it. Of those that clear the rim
  // and the bowl, the gentlest: she walks up it.
  let because = '';
  let best: RunOut | null = null;
  const tangent = new Vector3();
  const right = new Vector3();
  const frameUp = new Vector3();
  const vertex = new Vector3();
  const steepestGrade = Math.tan((RUN_OUT_STEEPEST * Math.PI) / 180);
  for (let from = nearest; from >= Math.max(1, nearest - EARLIER_STARTS); from -= 1) {
  // The plan line from there to the mouth, then on the way the mouth points.
  const plan: Vector3[] = [];
  const arc: number[] = [];
  for (let i = from; i < n; i += 1) {
    plan.push(flat[i]!.across);
    arc.push(i === from ? 0 : arc[arc.length - 1]! + flat[i]!.across.distanceTo(flat[i - 1]!.across));
  }
  const toMouth = arc[arc.length - 1]!;
  const spacing = toMouth / (n - 1 - from);
  const planAt = (s: number, target: Vector3): Vector3 => {
    if (s >= toMouth) return target.copy(mouth).addScaledVector(way, s - toMouth);
    let k = 1;
    while (k < arc.length - 1 && arc[k]! < s) k += 1;
    const t = (s - arc[k - 1]!) / Math.max(1e-9, arc[k]! - arc[k - 1]!);
    return target.copy(plan[k - 1]!).lerp(plan[k]!, t);
  };
  // Leaving the solved chute at its height and its slope there.
  const h0 = flat[from]!.h;
  const m0 = (flat[from]!.h - flat[from - 1]!.h) / Math.max(1e-6, flat[from]!.across.distanceTo(flat[from - 1]!.across));

  const runOns = [longest];
  for (let runOn = Math.floor(longest / RUN_ON_STEP) * RUN_ON_STEP; runOn >= -1e-9; runOn -= RUN_ON_STEP) if (runOn < longest - 1e-6) runOns.push(Math.max(0, runOn));
  for (const runOn of runOns) {
    const length = toMouth + runOn;
    const curve = length - RUN_OUT_LEVEL;
    for (let down = 0; down < curve - spacing; down += DOWN_STEP) {
      const tried = `running on ${runOn.toFixed(2)} m past the solved mouth, starting down ${down.toFixed(2)} m in`;
      const top = h0 + m0 * down;
      const span = curve - down;
      // A smooth curve's steepest is half as steep again as its average: not worth measuring past that.
      if ((1.5 * (top - h1)) / span > steepestGrade * 1.05) {
        because = `${tried}, it drops ${(top - h1).toFixed(2)} m in ${span.toFixed(2)} m, steeper than ${RUN_OUT_STEEPEST}°`;
        break;
      }
      // Nor past one no gentler than the gentlest that has cleared already.
      if (best && (Math.atan((1.5 * (top - h1)) / span) * 180) / Math.PI > best.steepest + 1) continue;
      const height = (s: number): number => {
        if (s >= curve) return h1;
        if (s <= down) return h0 + m0 * s;
        const u = (s - down) / span;
        const u2 = u * u;
        const u3 = u2 * u;
        return (2 * u3 - 3 * u2 + 1) * top + (u3 - 2 * u2 + u) * span * m0 + (-2 * u3 + 3 * u2) * h1;
      };
      // Every 5 cm: the drawn trough over the rim and the bowl's slope, and how steep.
      let steepest = 0;
      let fault = '';
      for (let s = 0; s <= length + 1e-9 && !fault; s += 0.05) {
        const a = Math.max(0, s - 0.05);
        const b = Math.min(length, s + 0.05);
        steepest = Math.max(steepest, (Math.atan(Math.abs(height(b) - height(a)) / (b - a)) * 180) / Math.PI);
        // The chute's frame there, as `SlideRide` sweeps it: right is level in the world.
        const p = middle.clone().add(planAt(s, at)).addScaledVector(up, height(s));
        const q = middle.clone().add(planAt(b, at)).addScaledVector(up, height(b));
        const p0 = middle.clone().add(planAt(a, at)).addScaledVector(up, height(a));
        tangent.copy(q).sub(p0).normalize();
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

      // Laid as points {@link LAID_EVERY} apart, close enough that the curve
      // through them is the one measured here, and one more at the end of the
      // level lip.
      const count = Math.max(2, Math.ceil(curve / LAID_EVERY));
      const points = solved.slice(0, from + 1).map((p) => p.clone());
      for (let k = 1; k <= count + 1; k += 1) {
        const s = k <= count ? (curve * k) / count : length;
        planAt(s, at);
        points.push(middle.clone().add(at).addScaledVector(up, height(s)));
      }
      best = { points, runOn, length, steepest, refused: null };
    }
  }
  }
  if (best) return best;
  return left(because || `no room to run on (${room.toFixed(2)} m of pit ahead of the mouth)`);
}
