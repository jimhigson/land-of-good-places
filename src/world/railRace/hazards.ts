import { Rng } from '../../core/mathUtils';
import { LANE_COUNT } from './dimensions';

/**
 * **The two things you have to let go for.**
 *
 * The ride has exactly one control — hold to accelerate, release to coast — so
 * every hazard has to be answered with the same gesture, and the interest is
 * entirely in *when* and *for how long*:
 *
 * - A **duck bar** is a moment. Release as you reach it and you drop into the
 *   cart and go under clean, however fast you were going. The rule is the
 *   family's own, verbatim from the playtest that settled it: *"so long as not
 *   holding when passing under the barrier that should be enough to avoid it."*
 *   No speed threshold, no minimum coast beforehand, no grace period while you
 *   are underneath. The whole game is learning when to let go.
 * - A **spark zone** is a stretch. The rail goes black for twenty-odd metres and
 *   you have to be off the button for *all* of it; hold anywhere inside and the
 *   rail throws sparks and drags you down. Holding through one is never a crash
 *   — it is simply slower than coasting through it, which is the kindest way to
 *   teach a rule there is.
 *
 * Together they ask for two different shapes of the same skill: a flick of the
 * thumb, and the patience to keep it off.
 *
 * ## Three separately-chosen levels, not an escalation within one race (2 August 2026)
 *
 * Jim's brief for the tap-rate rework: three distinct levels, picked once
 * after boarding, before the countdown (see `RailRace.ts`'s `chooseLevel`).
 * Level 1 is hazard-free, level 2 adds the black spark stretches, level 3
 * adds the duck bars on top — a fixed composition for the *whole* race,
 * every lap identical, not something that changes lap to lap within one go.
 * (An earlier pass read this brief as "escalate by lap" instead — Jim
 * corrected that mid-build; see the git history on this file and on
 * `RailRace.ts`/`simulate.ts` if the shape of the old reading is useful.)
 *
 * `planHazards` still lays out exactly one physical set of bar and zone
 * positions around the ring, **independent of `level`** — the RNG that
 * decides where a bar or a black stretch actually sits never looks at
 * `level` at all; only whether the *schedule* built from those positions
 * (`barCrossings`/`sparkStretches`, the absolute travelled-distance lists
 * `stepRider` actually walks) includes them depends on
 * {@link ZONES_FROM_LEVEL} and {@link BARS_FROM_LEVEL}. This is what lets
 * `simulate.ts`'s `HAZARD_LAYOUT` (built once, for the ring's geometry) and a
 * freshly-chosen race's own schedule agree on where everything physically
 * is, whichever level she picked — `track.ts`'s `setHazardLevel` only
 * toggles which of that already-built geometry is visible.
 */

/**
 * How high above the rail head a duck bar hangs. Ducking gets you under it.
 *
 * Scaled by `RIDE_SCALE` like the rail gauge and the cart itself — this is a
 * purely visual clearance (bonking is decided by button state at the moment
 * of crossing, not an actual pose/collision test, see the header above).
 *
 * **2.82, and the two numbers before it were both measured wrong.**
 *
 * 1.5, then 2.1 (1 August 2026), both documented as "roughly halfway between
 * her ducking and standing head heights" and both derived from a live reading
 * of `hatAnchor`'s world position that recorded her crown at **4.70 m** over
 * the rail ducked and 5.95 m standing.
 *
 * Those figures are wrong by 1.40 m. Re-measured 5 August 2026 by composing the
 * real transform chain — a real `createKid` parented into a real cart group at
 * the ring's own scale, `updateMatrixWorld`, then read back — her crown is at
 * **6.10 m** ducked and **7.35 m** standing, and the top of her head, hair and
 * all, reaches **6.42 m** ducked and **7.67 m** standing. (Whatever the 1
 * August reading actually caught, it was not a rider on this ring at this
 * scale.) Against a bar hanging at 2.1 × 2.5 = 5.25 m, that means the bar sat
 * *inside her head in both states*: Jim, riding it, *"their head just passes
 * through the bonkers like a ghost which looks very bad"*.
 *
 * The rule is the one both earlier passes intended — halfway between the two
 * real states — finally applied to real numbers, and measured against her head
 * **top** rather than the bare crown, because hair is what a family sees pass
 * through a bar. Halfway between 6.42 and 7.67 is 7.04 m, which is
 * `2.82 × RIDE_SCALE`. A ducked rider now clears the bar's underside by about a
 * quarter of a metre and a standing one meets it across the top of her head,
 * which is what a duck bar is for.
 *
 * **This is no longer a comment anybody has to trust.**
 * `scripts/check-rail-race.mts` builds the real kid, poses her in both states
 * the way `RailRace.ts` does, and asserts the separation — so the next time
 * anything about her height, the seat, the ring's scale or this number moves,
 * the build says so instead of a family finding out on the ride.
 *
 * `track.ts` derives the duck bar posts' own length from this, so raising it
 * does not leave the bars floating above their supports — see `postStretch`.
 */
/**
 * **How tall a rider on this ride is: the top of a SEATED head above the rail
 * head, at park scale.** Multiply by a ring's own `scale` for that ring.
 *
 * *Seated*, since 6 August 2026, because Jim asked the question nobody had:
 * *"why does the character stand up in the cart anyway? can't they sit down?"*
 * She stood in a race cart for months for no better reason than that
 * `setRidePose` only ever owned the root and no seated pose had ever been
 * written. Sitting her down took 0.71 m off this number at ride scale.
 *
 * The single owner of "how much room does a rider need", and the reason this
 * exists as a named constant at all: on 5 August 2026 the duck bars were found
 * hanging *inside* riders' heads in both states, because the figure they had
 * twice been set from — a live reading of 4.70 m ducked / 5.95 m standing — was
 * 1.40 m wrong. Re-measured by composing the real transform chain (a real
 * `createKid` parented into a real cart group at the ring's own scale,
 * `updateMatrixWorld`, then read back): the crown reaches 7.35 m over the rail
 * and the top of her head, hair and all, **7.67 m** — which at `RIDE_SCALE` is
 * the 3.068 below. Hair, not crown, because hair is what a family watches pass
 * through things.
 *
 * **This is the third time this number has moved in a day** — it was found
 * 1.40 m wrong, re-derived for the crouch, and re-derived again for the seat —
 * and each time everything downstream moved with it without being touched.
 * That is the whole value of the chain: the duck bars and the finish rainbow
 * are *consequences* of a rider's height, not opinions about it.
 *
 * Everything that has to clear a rider derives from this and nothing invents a
 * height of its own:
 *
 * - {@link DUCK_CLEARANCE_AT_PARK_SCALE} hangs a duck bar halfway between this
 *   and the same head once ducked (`RailRace.ts`'s `DUCK_DROP`, 0.5 at park
 *   scale), i.e. halfway between 3.068 and 2.568 — the 2.82 below.
 * - `track.ts`'s finish rainbow arcs clear *over* it. That one was the point of
 *   Jim's 6 August report: the old straight finish beam sat 2.2 m above the
 *   rail against this 3.068, so it passed through every rider on the ride, and
 *   a finish line you are hit by is not a finish line.
 *
 * `scripts/check-rail-race.mts` measures the real model against this rather
 * than trusting it, which is what stops it going 1.40 m stale a second time.
 */
export const RIDER_HEAD_TOP_AT_PARK_SCALE = 2.843;

/**
 * ...and the top of the same head once she has **folded** — see
 * `railRace/duckPose.ts`. Measured the same way, off the real posed model.
 *
 * Was a translation of the whole child (`DUCK_DROP`, 0.5), which Jim rejected
 * twice: *"that's not what ducking means."* The crouch that replaced it is
 * **deeper** than the translation it removed — **1.49 m** at ride scale against
 * 1.25 — because sinking the hips and folding the waist buys more than sliding
 * the whole child down ever did. So the bars did not *have* to be re-tuned to
 * keep working; they were re-derived anyway, because the number they derive
 * *from* moved, and a constant that survives by luck is exactly what this file
 * has already been burned by once.
 */
export const RIDER_DUCKED_HEAD_TOP_AT_PARK_SCALE = 2.263;

/**
 * Half the duck-bar asset's own depth, at park scale — `duckbar.blend` measures
 * 0.75 m tall about its centre, and a ring hangs it by that centre.
 */
const DUCK_BAR_HALF_DEPTH_AT_PARK_SCALE = 0.15;

/**
 * Where a duck bar's **underside** wants to be: halfway between a standing head
 * and a ducked one, so ducking clears it by as much as standing meets it.
 */
const DUCK_BAR_UNDERSIDE_AT_PARK_SCALE =
  (RIDER_HEAD_TOP_AT_PARK_SCALE + RIDER_DUCKED_HEAD_TOP_AT_PARK_SCALE) / 2;

/**
 * **The one owner of how much air a duck bar leaves under it**, expressed at
 * park scale. A ring multiplies it by its own {@link RailRaceRoute.scale}
 * (`track.ts`'s `duckClearance`) and nothing else does, so the walk-past ring's
 * bars are proportioned to the park-scale kids under them rather than hanging
 * at race height over half-size carts.
 *
 * There used to be a second export here, `DUCK_CLEARANCE`, holding this same
 * number already multiplied by `RIDE_SCALE` — the race ring's case, pre-baked.
 * Nothing read it: `track.ts` derives every ring's clearance from its own
 * scale, and says so ("there is no `RIDE_SCALE` below this line"). It was the
 * second definition of one thing, and it cost more than a stale comment could
 * have: computing it needed `RIDE_SCALE` **at module scope**, and this module
 * and `./route` are in the same import cycle (`hazards` → `route` →
 * `parkLayout` → … → `hazards`), so on the entry orders that reach `route`
 * first the read landed in `RIDE_SCALE`'s temporal dead zone and threw
 * `Cannot access 'RIDE_SCALE' before initialization` at import time. That took
 * `check:cart-shape` and `check:ground-claims` down before either could check
 * anything. `scripts/scan-cycle-tdz.mts` lists every initialiser still shaped
 * like that one.
 */
export const DUCK_CLEARANCE_AT_PARK_SCALE =
  DUCK_BAR_UNDERSIDE_AT_PARK_SCALE + DUCK_BAR_HALF_DEPTH_AT_PARK_SCALE;

/**
 * How far ahead a hazard starts warning, in metres.
 *
 * Further than the camera can comfortably see, so a hazard is already glowing as
 * it slides into frame and is never a surprise. About three seconds at racing
 * pace, against the second or so it takes to react — enough slack for a
 * six-year-old to notice, decide and act.
 */
export const ALERT_RANGE = 34;

/**
 * How many slot choices the bar placement search may try before it gives up
 * with a `DuckBarRefusal`. A greedy pass that succeeds tries one per bar (40);
 * this leaves room for deep backtracking while still bounding a hopeless lap.
 */
const BAR_SEARCH_BUDGET = 200_000;

/** A bar across a lane, at one arc distance. */
export interface DuckBar {
  /** Metres along the loop, measured from the start/finish arch. */
  readonly at: number;
  /**
   * **Which single lane this bar crosses.**
   *
   * A bar used to have no lane, because there was one bar object per position
   * and `track.ts` drew it four times, once over each lane. Jim, 7 August 2026:
   * "the head bonk bars all intersect each other". They did, and by 3.00 m: a
   * bar reaches {@link BAR_HALF_SPAN_AT_PARK_SCALE} (1.15 at park scale, 2.875 m
   * on the race ring) either side of its lane's centre, while the lanes are only
   * `LANE_SPACING_AT_PARK_SCALE * RIDE_SCALE` = 2.75 m apart. Four of them at one
   * arc distance therefore *had* to overlap — it was not a placement accident
   * but arithmetic, and no amount of nudging one position would have fixed it.
   *
   * So a bar now belongs to exactly one lane, and {@link planHazards} spreads a
   * lane's worth around the lap. Fairness is kept by **count**, not by position:
   * every lane gets one bar per bar event, so every racer meets the same number
   * of bars as every other racer *and* the same number as before this change.
   */
  readonly lane: number;
}

/** A blackened stretch of rail. */
export interface SparkZone {
  /** Metres along the loop from the arch, where the black rail begins. */
  readonly from: number;
  /** ...and where it ends. */
  readonly to: number;
}

export interface HazardLayout {
  readonly bars: readonly DuckBar[];
  readonly zones: readonly SparkZone[];
}

/**
 * The whole race's hazards, as absolute distances *travelled*.
 *
 * Laid out once around one lap and then repeated for each lap, which is worth
 * doing rather than clever wrap arithmetic at hit-test time: a rider's
 * `travelled` only ever increases, so a schedule in travelled-metres can be
 * walked with a single cursor per rider and there is no wrap, no guard band and
 * no "was that the same bar twice?" — the class of bug that made the old race's
 * barriers miss. See `RailRace.checkHazards`.
 */
export interface HazardSchedule {
  /** Where the hazards sit on one lap, for the geometry to be built from. */
  readonly lap: HazardLayout;
  /**
   * Every bar crossing of the whole race, in travelled metres, ascending —
   * **indexed by lane**, because since 7 August a bar crosses one lane, not all
   * four (see {@link DuckBar.lane}).
   *
   * A rider walks her own lane's list with her own cursor. Every lane's list is
   * the same *length*, which is what makes the race fair, and no two are the
   * same *list*, which is what Jim asked for.
   */
  readonly barCrossingsByLane: readonly (readonly number[])[];
  /** Every spark stretch of the whole race, in travelled metres, ascending. */
  readonly sparkStretches: readonly SparkZone[];
}

/**
 * Trestles this far apart around the ring.
 *
 * Lives here, not in `track.ts` (which builds the trestles themselves),
 * because `planHazards` needs it too — see {@link snapToTrestleGrid} — and
 * `track.ts` already imports from this file, so the constant living here
 * avoids a circular import rather than creating one.
 */
export const TRESTLE_SPACING = 12;

/** The three levels `RailRace.chooseLevel` offers. See this file's own header. */
export type RaceLevel = 1 | 2 | 3;

/**
 * First level the black stretches spark on. See this file's own header —
 * level 1 is deliberately hazard-free.
 */
export const ZONES_FROM_LEVEL: RaceLevel = 2;

/** First level the duck bars are live on. */
export const BARS_FROM_LEVEL: RaceLevel = 3;

/** The first hazard is this far past the arch, so the race opens with speed. Asked by the station's platform, which stands where no bar can. */
export const OPENING_RUN = 58;

/** ...and the last one ends this far before it, so the finish is a clear dash. */
export const CLOSING_RUN = 34;

/** Gap between the end of one hazard and the start of the next. */
const GAP_MIN = 27;
const GAP_MAX = 39;

/**
 * The most duck bars one lane has on a lap. The rhythm above asks for 13 on a
 * 751 m lap, but since the lanes change places (`laneSwaps.ts`) no bar hangs on
 * a bridge or its slopes, nor on her lane in a bridge's shade, and that leaves
 * her lane room for no more than this.
 */
const BARS_PER_LANE = 11;

/** How long a blackened stretch runs for. */
const ZONE_MIN = 15;
const ZONE_MAX = 23;

/**
 * Where each of a bar event's four lanes sits, in whole trestle spacings from
 * the event's own cursor position.
 *
 * Whole spacings so each lands on its own trestle rather than being snapped onto
 * a neighbour's. The spread is 48 m, comfortably more than the 5.75 m a bar is
 * wide, so two bars from the same event cannot touch even before
 * `usedTrestleIndices` guarantees they are on different slots entirely.
 *
 * Symmetric about the event, and wide: 48 m is more than the 24 m gap between
 * the closest pair of bar events, so consecutive events' bars interleave and the
 * ring ends up evenly scattered rather than carrying ten clumps of four.
 *
 * **Bars may sit over the black stretches.** Jim, 7 August 2026: "it is also ok
 * for them to be over the black tracks", and again, reversing an intermediate
 * decision to avoid them: "yes they can be over the black bits". Nothing here
 * tests against {@link SparkZone} — a bar goes wherever the grid puts it.
 */
const BAR_LANE_OFFSETS: readonly number[] = [-2, -1, 1, 2];

/**
 * The least a single lane's own consecutive bars may be apart, in trestle slots.
 *
 * Two slots is 24 m, which is exactly the tightest pair any rider met before the
 * bars were split per lane — chosen to preserve that measured property rather
 * than to hit a round number. See {@link snapToTrestleGrid}'s `laneUsed`.
 */
const MIN_LANE_GAP_SLOTS = 2;

/**
 * How many trestle grid slots fit round one lap — `track.ts`'s own
 * `Math.floor(route.length / TRESTLE_SPACING)`, duplicated as one line
 * rather than imported, because importing it would mean this file reaching
 * into `track.ts` while `track.ts` already reaches into this one (see
 * `TRESTLE_SPACING`'s own doc comment on why that direction was chosen).
 */
function trestleGridCount(loopLength: number): number {
  return Math.max(1, Math.floor(loopLength / TRESTLE_SPACING));
}

/**
 * Which trestle grid slot a given arch-relative `at` belongs to — the same
 * formula in both directions (`at -> index` here, `index -> at` in
 * `snapToTrestleGrid`), so `track.ts` can recover exactly the slot a bar was
 * snapped onto without either file re-deriving the other's arithmetic.
 */
export function trestleGridIndex(at: number, loopLength: number): number {
  const count = trestleGridCount(loopLength);
  const raw = Math.round((at / loopLength) * count);
  return ((raw % count) + count) % count;
}

/**
 * Snaps a raw cursor position onto `track.ts`'s own trestle grid: returns
 * every legal grid slot for the bar, nearest first, and does not take one —
 * `planHazards`'s search does that, and backtracks to the next entry when a
 * later bar has nowhere to go. A slot becomes exactly the `at` a trestle
 * candidate at that grid index would compute (`(index / count) * loopLength`)
 * — the same formula, not an approximation of it, so a bar and the support
 * meant to carry it agree on position to the metre before any
 * collision-driven search ever nudges the support a little.
 *
 * **Why a duck bar needs this at all.** Jim, 1 August 2026: the hazard
 * schedule and the trestle placement were "completely independent systems
 * with no relationship" — a bar could, and did, land anywhere a seeded RNG's
 * cursor happened to stop, with nothing structural underneath it. Snapping
 * the bar itself onto the same grid `trestleSpots` places supports on means
 * every bar's `at` *is* a trestle grid index — the shared source Jim's own
 * two suggested fixes both point at, rather than two positions that have to
 * be reconciled after the fact.
 *
 * `usedIndices` guards against two different bars landing on the same
 * support — vanishingly unlikely given `GAP_MIN` (27 m) is more than twice
 * `TRESTLE_SPACING` (12 m), but a schedule silently losing a bar to a
 * collision would be a worse bug than the few metres' nudge this costs when
 * it actually happens.
 */
function snapToTrestleGrid(
  cursor: number,
  loopLength: number,
  usedIndices: Set<number>,
  /**
   * The slots a bar may actually use — everything between {@link OPENING_RUN}
   * and {@link CLOSING_RUN}.
   *
   * Needed since the lane spread below started asking for four slots per bar
   * event rather than one: with 40 bars a lap wanting distinct slots out of 50,
   * the outward search really does reach the ends of the lap, and a bar landing
   * in the opening run would quietly undo "the race opens with speed" — a tuned
   * property, not an incidental one.
   */
  window?: { readonly min: number; readonly max: number },
  /**
   * Slots already taken **by this bar's own lane**, which the result must keep
   * {@link MIN_LANE_GAP_SLOTS} clear of.
   *
   * Distinctness alone is not enough here. The outward search can hand one lane
   * two adjacent slots when a busy stretch pushes bars around, and measured
   * before this existed it did: lanes 0 and 2 each got a pair 12 m apart, where
   * every rider's tightest pair used to be 24 m. 12 m at racing speed is under a
   * second, and a rider who has just been bonked is doing 11.4 m/s — so this is
   * the difference between "duck through two" and an unrecoverable double hit,
   * which is exactly the tuned property this change was meant not to touch.
   */
  laneUsed?: Set<number>,
): number[] {
  const count = trestleGridCount(loopLength);
  const raw = trestleGridIndex(cursor, loopLength);
  /** Slots apart, the short way round the loop. */
  const apart = (a: number, b: number): number => {
    const d = Math.abs(a - b) % count;
    return Math.min(d, count - d);
  };
  const allowed = (index: number): boolean =>
    !usedIndices.has(index) &&
    (!window || (index >= window.min && index <= window.max)) &&
    (!laneUsed || [...laneUsed].every((used) => apart(index, used) >= MIN_LANE_GAP_SLOTS));
  const legal: number[] = [];
  for (let delta = 0; delta < count; delta += 1) {
    const candidates = delta === 0 ? [raw] : [raw - delta, raw + delta];
    for (const candidate of candidates) {
      const index = ((candidate % count) + count) % count;
      if (allowed(index) && !legal.includes(index)) legal.push(index);
    }
  }
  // Nearest first. The first entry is the slot this function always returned;
  // the rest are the next decisions `planHazards` backtracks to when a later
  // bar is left with nowhere to stand. An empty list is a refusal — there is
  // no longer a fallback to the raw index, which kept a bar on a slot some
  // rule had just refused, silently.
  return legal;
}

/**
 * **A duck bar that has nowhere legal to stand.** Thrown by the planner when
 * every trestle slot is refused for a bar — by use, the bar window, the lane
 * gap, or the physics (a slot where a flat-out rider who never ducks would
 * already be at the speed floor, so the bar could not slow her). Not a
 * `TrestleRefusal`: nothing movable is in the way, so there is no blocker to
 * ask aside, and the build fails for the root loop to start the park again.
 */
export class DuckBarRefusal extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'DuckBarRefusal';
  }
}

/**
 * Lays out one lap, then repeats it — the physical positions, always; whether
 * a given level's schedule actually includes them is decided afterwards, see
 * this file's own header.
 *
 * Seeded from a fixed constant rather than the park seed: this course is meant
 * to be *learnable*. A child who knows the sparky stretch before the ferris
 * wheel is a child who is enjoying the game, and re-rolling the layout every
 * park would throw that away for nothing. The seed, and everything about
 * *where* a bar or a zone sits, is deliberately the same whichever level is
 * chosen — level only ever adds or removes whole hazards, never moves one.
 */
/** Hands back the slots `search` finds, or the same ones saved with the park. */
export type SettledBars = (search: () => readonly number[]) => readonly number[];

/** The last question {@link nearestLegalLayoutOnce} was asked, word for word, and its answer. */
let lastLayout: { readonly asked: string; readonly slots: readonly number[] } | null = null;

/**
 * {@link nearestLegalLayout}, kept while the question is the same. A park asks
 * one question all its life — as it is built, and at every level chosen — and
 * the search takes 70 ms and 92 MB to answer it.
 */
function nearestLegalLayoutOnce(settled: SettledBars, ...question: Parameters<typeof nearestLegalLayout>): readonly number[] {
  const [lanes, tuned, window, refusedByLane] = question;
  const refused = [...refusedByLane].map(([lane, slots]) => [lane, ...[...slots].sort((a, b) => a - b)]).sort((a, b) => a[0]! - b[0]!);
  const asked = JSON.stringify([lanes, tuned, window.min, window.max, refused]);
  if (lastLayout?.asked !== asked) lastLayout = { asked, slots: settled(() => nearestLegalLayout(...question)) };
  return lastLayout.slots;
}

/**
 * **The legal bar layout nearest the tuned one**, found exactly.
 *
 * `lanes[k]` is bar `k`'s lane and `tuned[k]` the slot the unrefused layout
 * gave it. The answer gives every bar a slot inside `window`, no two bars one
 * slot, no two bars of one lane in neighbouring slots (the
 * {@link MIN_LANE_GAP_SLOTS} rule), and no bar a slot its lane has refused —
 * and among all such layouts, the one whose bars have moved least from where
 * they were tuned to stand (a lane's bars are interchangeable, so its i-th bar
 * along the lap is held to its i-th tuned slot). Ties go to the lower lane at
 * the earlier slot, so it is deterministic.
 *
 * A dynamic programme along the window's slots, whose state is the lane in
 * the previous slot and how many bars each lane has placed so far: exact, and
 * at 43 slots and ten bars a lane a few million cells. Throws
 * `DuckBarRefusal` only when no legal layout exists — a proof, not a budget
 * running out.
 */
function nearestLegalLayout(
  lanes: readonly number[],
  tuned: readonly number[],
  window: { readonly min: number; readonly max: number },
  refusedByLane: ReadonlyMap<number, ReadonlySet<number>>,
): number[] {
  if (MIN_LANE_GAP_SLOTS !== 2) {
    throw new Error('railRace/hazards.ts: nearestLegalLayout remembers one previous slot, so it needs MIN_LANE_GAP_SLOTS === 2');
  }
  // Each lane's tuned slots, in order along the lap, and which bar each is.
  const targets: number[][] = Array.from({ length: LANE_COUNT }, () => []);
  const barsOf: number[][] = Array.from({ length: LANE_COUNT }, () => []);
  lanes
    .map((lane, k) => ({ lane, k, slot: tuned[k]! }))
    .sort((a, b) => a.slot - b.slot)
    .forEach(({ lane, k, slot }) => {
      targets[lane]!.push(slot);
      barsOf[lane]!.push(k);
    });
  const need = targets.map((list) => list.length);
  const n = window.max - window.min + 1;
  const NONE = LANE_COUNT;
  // Counts packed mixed-radix, one digit per lane.
  const radix = need.map((c) => c + 1);
  const countStates = radix.reduce((a, r) => a * r, 1);
  const stride = (LANE_COUNT + 1) * countStates;
  const cost = new Float32Array((n + 1) * stride).fill(Infinity);
  const from = new Int32Array((n + 1) * stride).fill(-1);
  const pick = new Int8Array((n + 1) * stride).fill(-1);
  const places = radix.map((_r, lane) => radix.slice(0, lane).reduce((a, r) => a * r, 1));
  const place = (lane: number): number => places[lane]!;
  const digit = (code: number, lane: number): number => Math.floor(code / places[lane]!) % radix[lane]!;
  const cell = (i: number, last: number, code: number): number => i * stride + last * countStates + code;
  cost[cell(0, NONE, 0)] = 0;
  // How many bars each count state still has to place. One slot takes one bar,
  // so a state with more left than slots left can never finish, nor can any
  // that follows from it: passing over those leaves the answer as it was.
  const left = Array.from({ length: countStates }, (_unused, code) => need.reduce((sum, c, lane) => sum + c - digit(code, lane), 0));
  for (let i = 0; i < n; i += 1) {
    const slot = window.min + i;
    for (let last = 0; last <= NONE; last += 1) {
      for (let code = 0; code < countStates; code += 1) {
        if (left[code]! > n - i) continue;
        const here = cost[cell(i, last, code)]!;
        if (here === Infinity) continue;
        // Leave this slot empty.
        const skip = cell(i + 1, NONE, code);
        if (here < cost[skip]!) {
          cost[skip] = here;
          from[skip] = cell(i, last, code);
          pick[skip] = NONE;
        }
        for (let lane = 0; lane < LANE_COUNT; lane += 1) {
          if (lane === last) continue;
          const placed = digit(code, lane);
          if (placed >= need[lane]!) continue;
          if (refusedByLane.get(lane)?.has(slot)) continue;
          const next = cell(i + 1, lane, code + place(lane));
          const total = here + Math.abs(slot - targets[lane]![placed]!);
          if (total < cost[next]!) {
            cost[next] = total;
            from[next] = cell(i, last, code);
            pick[next] = lane;
          }
        }
      }
    }
  }
  const full = need.reduce((code, c, lane) => code + c * place(lane), 0);
  let best = -1;
  for (let last = 0; last <= NONE; last += 1) {
    const at = cell(n, last, full);
    if (cost[at]! !== Infinity && (best < 0 || cost[at]! < cost[best]!)) best = at;
  }
  if (best < 0) {
    throw new DuckBarRefusal(
      `railRace/hazards.ts: no layout gives all ${lanes.length} duck bars a legal trestle slot — ` +
        `one bar per slot, inside the bar window ${window.min}..${window.max}, never in the slot next to ` +
        `its own lane's last, and off every refused slot (` +
        `${[...refusedByLane].map(([lane, slots]) => `lane ${lane}: ${[...slots].sort((a, b) => a - b).join(',')}`).join('; ')})`,
    );
  }
  // Walk back, handing each lane's slots to its bars in order along the lap.
  const laneSlots: number[][] = Array.from({ length: LANE_COUNT }, () => []);
  for (let at = best, i = n; i > 0; i -= 1) {
    const lane = pick[at]!;
    if (lane !== NONE) laneSlots[lane]!.unshift(window.min + i - 1);
    at = from[at]!;
  }
  const slots: number[] = [];
  for (let lane = 0; lane < LANE_COUNT; lane += 1) {
    barsOf[lane]!.forEach((k, i) => {
      slots[k] = laneSlots[lane]![i]!;
    });
  }
  return slots;
}

/**
 * **The decisions the race's physics makes about where bars may go**, handed
 * to {@link planHazards} by `simulate.ts` (which owns the physics and cannot
 * be imported from here).
 */
export interface BarPlanDecision {
  /**
   * Trestle slots each lane's bars may not use, by lane: a flat-out rider who
   * never ducks would meet a bar there at the speed floor, so it could not
   * slow her. See `simulate.ts`'s `refusedBarSlots`.
   */
  readonly refusedByLane: ReadonlyMap<number, ReadonlySet<number>>;
  /**
   * Added to each event's lane rotation. 0 is the layout the ride was tuned
   * with; a non-zero shift is the next decision tried when refusals leave
   * some bar with no legal slot at all — the same slots, dealt to the lanes
   * in a different order, so a slot one lane cannot use can go to a lane that
   * reaches it at speed.
   */
  readonly laneShift: number;
}

const NO_BAR_DECISION: BarPlanDecision = { refusedByLane: new Map(), laneShift: 0 };

export function planHazards(
  loopLength: number,
  laps: number,
  level: RaceLevel,
  /**
   * The physics' say in where bars go — `simulate.ts`'s `barPlanDecision`.
   * The default moves nothing, and the layout is then the one this function
   * has always produced.
   */
  decision: BarPlanDecision = NO_BAR_DECISION,
  settled: SettledBars = (search) => search(),
): HazardSchedule {
  const { refusedByLane, laneShift } = decision;
  const rng = new Rng(0x9a11ce);
  const bars: DuckBar[] = [];
  const zones: SparkZone[] = [];

  let cursor = OPENING_RUN;
  const limit = loopLength - CLOSING_RUN;
  // Alternated rather than picked at random: two spark zones in a row is a long
  // time holding nothing, and five bars in a row never teaches the other rule.
  // Two bars to a zone keeps both fresh and lands about eight hazards a lap.
  let sinceZone = 0;
  const usedTrestleIndices = new Set<number>();
  const usedByLane = Array.from({ length: LANE_COUNT }, () => new Set<number>());
  // Which trestle slots a bar may use — the same opening and closing runs the
  // cursor walk itself respects, expressed on the grid so the outward search in
  // `snapToTrestleGrid` cannot spill past them.
  const gridCount = trestleGridCount(loopLength);
  const barWindow = {
    min: Math.ceil((OPENING_RUN / loopLength) * gridCount),
    max: Math.floor(((loopLength - CLOSING_RUN) / loopLength) * gridCount),
  };

  // **Pass one: the rhythm.** Unchanged from before the bars were split per
  // lane — the same alternation, the same RNG draws in the same order, so the
  // zones this produces are bit-identical to the ones the ride was tuned with.
  const everyEvent: number[] = [];
  while (cursor < limit) {
    if (sinceZone >= 2 && cursor + ZONE_MAX < limit) {
      const to = cursor + rng.range(ZONE_MIN, ZONE_MAX);
      zones.push({ from: cursor, to });
      cursor = to;
      sinceZone = 0;
    } else {
      everyEvent.push(cursor);
      sinceZone += 1;
    }
    cursor += rng.range(GAP_MIN, GAP_MAX);
  }

  // Thinned evenly to what the lap has room for ({@link BARS_PER_LANE}).
  const kept = Math.min(BARS_PER_LANE, everyEvent.length);
  const barEvents = Array.from({ length: kept }, (_unused, i) => everyEvent[Math.floor(((i + 0.5) * everyEvent.length) / kept)]!);

  // **Pass two: one bar per lane per event.**
  //
  // Two passes rather than one because a bar's slot now has to be checked
  // against the *whole* zone list, including zones the old single walk had not
  // laid down yet when it placed a bar. See {@link clearOfZones}.
  //
  // Every lane gets exactly one bar from every event, which is what keeps the
  // race fair: all four racers meet the same number of bars, and it is the same
  // number they met when one bar spanned all four lanes. Only *where* changed.
  //
  // The lane-to-offset mapping rotates with the event, so it is not lane 0
  // leading every single time — Jim's "not always at the same spots".
  //
  // **The layout the ride was tuned with, then the nearest legal one to it.**
  //
  // The tuned layout is the nearest-first walk it always was: each bar takes
  // the nearest legal slot to its event's cursor (backtracking if a bar is
  // left nowhere, which on an unrefused lap never happens). With nothing
  // refused, that is the layout, bit-identical to before.
  //
  // Refused slots — the physics' (`simulate.ts`'s `refusedBarSlots`) and the
  // track's (`reachRefusedSlots`: a bar that would hang in another lane's
  // track) — make it a much tighter problem: on seed 4 two lanes can use only
  // 17 and 21 of the 42 window slots. The nearest-first walk exhausted a
  // 200,000-choice budget on seeds 0, 1 and 2 without finding the layouts that
  // exist, so a refused lap is solved exactly instead, by
  // {@link nearestLegalLayout}: the legal layout closest to the tuned one, or
  // a `DuckBarRefusal` when none exists at all.
  const order = barEvents.flatMap((at, barEvent) =>
    BAR_LANE_OFFSETS.map((offset, slot) => ({
      cursor: at + offset * TRESTLE_SPACING,
      lane: (slot + barEvent + laneShift) % LANE_COUNT,
    })),
  );
  const chosen: number[] = [];
  let budget = BAR_SEARCH_BUDGET;
  const place = (k: number): boolean => {
    if (k === order.length) return true;
    const { cursor, lane } = order[k]!;
    const laneUsed = usedByLane[lane]!;
    const candidates = snapToTrestleGrid(cursor, loopLength, usedTrestleIndices, barWindow, laneUsed);
    for (const index of candidates) {
      if (budget-- <= 0) return false;
      usedTrestleIndices.add(index);
      laneUsed.add(index);
      chosen[k] = index;
      if (place(k + 1)) return true;
      usedTrestleIndices.delete(index);
      laneUsed.delete(index);
    }
    return false;
  };
  if (!place(0)) {
    throw new DuckBarRefusal(
      `railRace/hazards.ts: even with nothing refused, no layout gives all ${order.length} duck bars ` +
        `a trestle slot in the bar window ${barWindow.min}..${barWindow.max}`,
    );
  }
  const anyRefused = [...refusedByLane.values()].some((slots) => slots.size > 0);
  const slots = anyRefused
    ? nearestLegalLayoutOnce(settled, order.map(({ lane }) => lane), chosen, barWindow, refusedByLane)
    : chosen;
  order.forEach(({ lane }, k) => {
    bars.push({ at: (slots[k]! / gridCount) * loopLength, lane });
  });
  bars.sort((a, b) => a.at - b.at);

  // Which of the physical layout above actually makes it into this level's
  // schedule — uniformly across every lap (unlike the old lap-escalation
  // reading of the brief this replaced): a level is a fixed composition for
  // the whole race, not something that changes as the laps go by.
  const includeZones = level >= ZONES_FROM_LEVEL;
  const includeBars = level >= BARS_FROM_LEVEL;
  const barCrossingsByLane: number[][] = Array.from({ length: LANE_COUNT }, () => []);
  const sparkStretches: SparkZone[] = [];
  for (let lap = 0; lap < laps; lap += 1) {
    const base = lap * loopLength;
    if (includeZones) {
      for (const zone of zones) {
        sparkStretches.push({ from: base + zone.from, to: base + zone.to });
      }
    }
    if (includeBars) {
      // `bar.at` is also exactly where `track.ts` hangs the bar's geometry — see
      // that file's duck-bar loop. The two used to be allowed to differ by the
      // supporting trestle's arc nudge, which is how a rider came to fly through
      // a bar and lose her speed a cart's length later.
      for (const bar of bars) barCrossingsByLane[bar.lane]!.push(base + bar.at);
    }
  }
  for (const crossings of barCrossingsByLane) crossings.sort((a, b) => a - b);
  sparkStretches.sort((a, b) => a.from - b.from);

  return { lap: { bars, zones }, barCrossingsByLane, sparkStretches };
}
