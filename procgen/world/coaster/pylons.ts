import { PLAYER_RADIUS } from '../../../src/core/constants';
import { type RailSampler } from '../../../src/world/rail/sweptRail';
import { Vector3 } from 'three';
import { distanceOutside } from '../../../src/boot/groundClaims';
import { PARK_LAYOUT } from '../../../src/world/parkLayout';
import { groundRoundTheBooths } from '../stallBuilder';
import { terrainHeight } from '../../../src/world/terrain';
import { distanceToPath } from '../../../src/world/pathGraph';
import { POST_FOOT_RADIUS } from '../../../src/world/railRace/trestleGeometry';
import { CRUISER_MAX_UNSUPPORTED_SPAN, PATH_CLEARANCE, type CruiserPylon } from '../../../src/world/coaster/pylons';
/**
 * **Where the Sky Cruiser's pylons stand** — a slot pass and a gap-filling pass
 * along the loop. Moved verbatim from `src/world/coaster/pylons.ts`; the game
 * reads the chosen pylons from the park file. Build-time only.
 */

/**
 * Debug only: narrate why each slot that ends up without a pylon was refused.
 * `LGP_DEBUG_PYLONS=1`. Same shape as `paths.ts`'s `LGP_DEBUG_STREETS` — a gap
 * in the supports is otherwise indistinguishable from a slot that never had a
 * candidate, and the difference is the whole diagnosis.
 */
const DEBUG_PYLONS = ((): boolean => {
  try {
    const nodeProcess = (globalThis as { process?: { env?: Record<string, string> } }).process;
    return (nodeProcess?.env?.['LGP_DEBUG_PYLONS'] ?? null) !== null;
  } catch {
    return false;
  }
})();


/**
 * **Where the Sky Cruiser's supports stand.**
 *
 * Split out of `Coaster.buildTrack` as a pure function, the way
 * `slide/supports.ts` splits `planSlideLegs` out of building the meshes, so
 * `test/procgen/invariants.ts` can measure the choice — and so the collision
 * registration happens once, at a point the caller controls.
 *
 * ## Why this exists: four pylons on 217 m of track
 *
 * Jim, 5 August 2026: "the skyride also needs supports". It already had them.
 * Measured on the canonical seed, it had **four**, spread over a 217 m loop, so
 * the ride read as floating — which is exactly what he was looking at.
 *
 * The cause was a keep-out test that had quietly become a keep-out of the whole
 * park. `Coaster.buildTrack` rejected any candidate within
 * `entry.boundingRadius + 2.4` of a `PARK_LAYOUT` entry, with a comment
 * explaining it was there to stop a post pinching shut "the 5 m gap between two
 * plots". But `boundingRadius` is 19 m for the castle, 15 m for the dodgems and
 * the water fight, 10.5 m for the fountain — and the Sky Cruiser is a ride whose
 * whole point is flying **over** those things, including straight through the
 * castle (#213). The rule therefore banned nearly every metre of its own route.
 * Of 38 candidates: 28 rejected by that test alone, against 11 for the paved
 * network and 9 for genuine obstruction. Blame, by plot: dodgems 8, castle 7,
 * water fight 6, ball pit 4, fountain 4.
 *
 * **The slide hit this exact bug and fixed it two days earlier** —
 * `slide/supports.ts`'s `JOINED_PLOTS`, whose note reads "37 otherwise-perfect
 * spots rejected, 0 legs built, a 95 m chute left floating and nothing said so".
 * Same disease, second organ. This file takes that fix and removes its one weak
 * point: {@link plotsThisRideSpans} works out which plots the ride flies over by
 * **asking the route**, rather than naming them in a hand-maintained set that
 * nothing checks and that goes stale the day the park is re-laid.
 *
 * ## The second organ: a tree is not a wall (issue #301)
 *
 * Fixing the plot keep-out did not fix the whole ride. Jim, playing, spotted a
 * long stretch with no supports at all running straight through a dense tree
 * and bush cluster — his own diagnosis, correct: `isClear` below asks the
 * general collision world, which cannot tell a tree from a wall, so a
 * candidate standing in even one tree's trunk collider was refused exactly as
 * hard as one standing in the castle's wall. His ruling was that a park would
 * simply clear the ground it needs: *"it is very reasonable to assume that the
 * park would cut down trees that would stop them supporting their rides"*.
 * `clearTreesNear` below is that clearing, and it is deliberately narrow — it
 * only ever removes a tree, real ones felled by `Scenery.clearTreesNear`, so a
 * spot that is blocked by a wall, a booth or the paved network is refused
 * exactly as before.
 *
 * What is *not* relaxed: a pylon still has to stand on ground that is clear, off
 * the paved network, out of a stall's approach, and clear of its neighbours.
 * Those are measurements of the built world. The plot circle was a proxy, and it
 * was measuring the wrong thing.
 */

/** How often a pylon is *attempted*, in metres of track. */
const PYLON_SPACING = 12;


/**
 * How far along the route a pylon may slide to find clear ground, in metres.
 *
 * Escalating, the pattern `railRace/track.ts`'s trestle search and
 * `slide/supports.ts` both use — the former found a naive placement losing 52 of
 * 67 candidates to `isClearCircle` alone. A pylon has no reason to be at an
 * exact multiple of anything, so letting it slide costs nothing.
 */
const NUDGES: readonly number[] = [0, 1.5, -1.5, 3, -3, 4.5, -4.5, 6, -6];


/**
 * How many times the gap-filling pass below may go round.
 *
 * Each pass inserts at most one pylon and then re-measures from scratch, so a
 * gap wide enough to need two supports is closed over two passes. Bounded
 * rather than `while (true)` because every generator here has to terminate on
 * a park nobody has built yet: the crowding rule already stops a gap being
 * packed, and this is the belt to its braces.
 */
const GAP_FILL_PASSES = 32;


/**
 * How finely the gap-filling pass walks a gap looking for ground, in metres.
 * The same step as {@link NUDGES}.
 */
const GAP_FILL_STEP = 1.5;


/**
 * How far below the rail a pylon's column is asked to be clear, in metres:
 * the rail itself, and whatever the ride hangs off it, are the pylon's own.
 */
const COLUMN_TOP_ALLOWANCE = 0.5;


/** How much wider than the post itself its column is asked to be clear. */
const COLUMN_MARGIN = 0.1;


/** Float slack when comparing a measured gap against the even slot spacing. */
const GAP_EPSILON = 1e-6;


/**
 * Shortest pylon worth building. Below this the track is close enough to the
 * ground that a post is clutter — and it is exactly where the track is low
 * (the station dip) that a child is most likely to be walking beside it.
 *
 * The number `Coaster.buildTrack` already used, kept.
 */
const MIN_PYLON_HEIGHT = 1.4;


/** How far a post keeps off the ground she walks round a booth, metres: that is as wide as she is, and she leans with it. */
const WALK_MARGIN = 0.1;
/** Clear ground a pylon needs around it before it may stand there. */
const GROUND_CLEARANCE = 1;


/**
 * Room a stall's own approach keeps, on top of its `boundingRadius`.
 *
 * Only ever applied to plots this ride does **not** fly over — see this file's
 * header.
 */
const PLOT_SKIRT = 2.4;


/**
 * The narrowest gap a child can walk through, and so the least room two pylons
 * may leave between them.
 *
 * `NavGrid` fattens every collider by `PLAYER_RADIUS` before deciding a cell is
 * walkable, so anything tighter than twice that is not a gap at all. Taken from
 * the player rather than from a spacing this planner aims for — the difference
 * between proving a child fits and proving the planner did its arithmetic.
 */
const WALKABLE_GAP = 2 * PLAYER_RADIUS;


/**
 * Which plots this route actually flies over, and so cannot treat as keep-outs.
 *
 * Asked of the route rather than written down: a hand-kept list is a second
 * definition of "which plots does this ride span", and the park is re-laid on
 * every seed.
 */
function plotsThisRideSpans(route: RailSampler): ReadonlySet<string> {
  const spanned = new Set<string>();
  const point = new Vector3();
  const step = 2;
  for (let d = 0; d < route.length; d += step) {
    route.pointAt(d, point);
    for (const [id, entry] of PARK_LAYOUT.entries) {
      if (spanned.has(id)) continue;
      if (Math.hypot(point.x - entry.x, point.z - entry.z) < entry.boundingRadius) {
        spanned.add(id);
      }
    }
  }
  return spanned;
}


/**
 * **A post standing under this rail point**: the ground it stands on, and how
 * tall it is up to the rail. One owner for the plan's ask
 * ({@link plannedSpotRefusal}) and the pylon placed ({@link planCruiserPylons}),
 * so the two cannot measure a post two ways. Still the rail's y over the
 * ground, as the placed pylon has always measured it (`check:flat-primitives`'
 * baseline holds it, once): `altitude()` would move posts and re-plan the
 * parks, which is a change of its own.
 */
function postUnder(point: Vector3): { readonly ground: number; readonly height: number } {
  const ground = terrainHeight(point.x, point.z);
  return { ground, height: point.y - ground };
}

/**
 * **The part of "may a pylon stand here?" the plan can answer** before anything
 * is built: the post tall enough to be a post, clear of the paving, and out of
 * the plots this ride does not span (a ride that flies over the castle cannot
 * also keep 21.4 m clear of it — see the header). `tryPlace` asks it first;
 * the plan's path screen asks it of the paving it is about to draw
 * ({@link longestRunWithoutASupportSpot}). One owner, so the two cannot
 * disagree about where a post may go.
 */
function plannedSpotRefusal(
  point: Vector3,
  spanned: ReadonlySet<string>,
  pavingDistance: (x: number, z: number) => number,
): string | null {
  const { height } = postUnder(point);
  if (height < MIN_PYLON_HEIGHT) return `too low (${height.toFixed(2)} m < ${MIN_PYLON_HEIGHT})`;
  const paving = pavingDistance(point.x, point.z);
  if (paving < PATH_CLEARANCE) return `paving ${paving.toFixed(2)} m < ${PATH_CLEARANCE}`;
  const pinches = [...PARK_LAYOUT.entries].some(
    ([id, entry]) =>
      !spanned.has(id) && Math.hypot(point.x - entry.x, point.z - entry.z) < entry.boundingRadius + PLOT_SKIRT,
  );
  return pinches ? 'a plot it does not span' : null;
}

/**
 * **The longest stretch of the Sky Cruiser's loop with no spot a post may
 * stand on**, as far as the plan can tell — between consecutive spots
 * {@link plannedSpotRefusal} allows, every {@link GAP_FILL_STEP} along the
 * loop, round its seam as the invariant measures. With a pylon on every one
 * of those spots the longest gap is this, so it is a floor under the gap the
 * built park can leave: over {@link CRUISER_MAX_UNSUPPORTED_SPAN} and no
 * placement can carry the track.
 *
 * Asked by the plan's path screen of the paving about to be drawn. Build J's
 * seed 7 restart 2 ran the track 75 m along a street (paving under every spot
 * from 96 m to 205 m) and was refused only once the park was finished, for a
 * 110 m span.
 */
export function longestRunWithoutASupportSpot(
  route: RailSampler,
  pavingDistance: (x: number, z: number) => number,
): { readonly length: number; readonly from: number; readonly x: number; readonly z: number } {
  const spanned = plotsThisRideSpans(route);
  const point = new Vector3();
  const allowed: number[] = [];
  for (let at = 0; at < route.length; at += GAP_FILL_STEP) {
    route.pointAt(at, point);
    if (!plannedSpotRefusal(point, spanned, pavingDistance)) allowed.push(at);
  }
  if (allowed.length === 0) {
    route.pointAt(route.length / 2, point);
    return { length: route.length, from: 0, x: point.x, z: point.z };
  }
  let length = 0;
  let from = 0;
  for (let i = 0; i < allowed.length; i += 1) {
    const here = allowed[i] as number;
    const next = allowed[i + 1] ?? (allowed[0] as number) + route.length;
    if (next - here > length) {
      length = next - here;
      from = here;
    }
  }
  route.pointAt((from + length / 2) % route.length, point);
  return { length, from, x: point.x, z: point.z };
}

/**
 * Chooses where the Sky Cruiser's pylons stand. Pure — no scene, no collision
 * registration; the caller does both.
 */
export function planCruiserPylons(
  route: RailSampler,
  isClear: (x: number, z: number, radius: number, height?: number) => boolean,
  clearTreesNear: (x: number, z: number, radius: number) => number,
): CruiserPylon[] {
  const spanned = plotsThisRideSpans(route);
  const pylons: CruiserPylon[] = [];
  const walked = groundRoundTheBooths();
  const point = new Vector3();
  const attempts = Math.floor(route.length / PYLON_SPACING);
  /** The even spacing the slots below aim for — the promise this planner makes. */
  const slotSpacing = route.length / attempts;
  let refusal = '';

  /**
   * **The one owner of "may a pylon stand here?".** Both the slot pass and the
   * gap-filling pass below ask exactly this, so the two can never drift into
   * separate ideas of a legal support (CLAUDE.md, "two definitions of one
   * thing"). Returns the pylon, or `null` having set {@link refusal}.
   */
  const tryPlace = (at: number): CruiserPylon | null => {
    if (at < 0 || at >= route.length) {
      refusal = 'off the end of the route';
      return null;
    }
    route.pointAt(at, point);
    const { ground, height } = postUnder(point);
    const planned = plannedSpotRefusal(point, spanned, distanceToPath);
    if (planned) {
      refusal = planned;
      return null;
    }
    if (walked.some(({ shape }) => distanceOutside(point.x, point.z, shape) < POST_FOOT_RADIUS + WALK_MARGIN)) {
      refusal = "in the way round a ride's booth";
      return null;
    }
    // Not too close to one already placed. Slots are spaced along the route,
    // which is not the same as being spaced apart on the ground: this loop
    // doubles back past the castle, so two slots far apart along the track can
    // stand almost on the same spot. Checked before ground clearance below,
    // for the same reason path and plot clearance are: this is independent
    // of any tree, so it must reject a doomed candidate before that
    // candidate gets a chance to cost anybody a tree.
    const crowds = pylons.some(
      (placed) =>
        Math.hypot(point.x - placed.x, point.z - placed.z) < 2 * POST_FOOT_RADIUS + WALKABLE_GAP,
    );
    if (crowds) {
      refusal = 'crowds a pylon already placed';
      return null;
    }
    // Ground clearance is checked last, once every other test on this spot
    // has already passed. A tree is only ever cut down for a spot that
    // would otherwise be built on; checking this earlier would fell trees
    // for candidates the path, a plot or a neighbouring pylon was always
    // going to refuse anyway.
    if (!isClear(point.x, point.z, GROUND_CLEARANCE)) {
      // A spot that is otherwise good but has a tree standing on it should
      // lose the tree, not the support — a real park would clear the
      // ground it needs to hold a ride up (Jim, issue #301: "it is very
      // reasonable to assume that the park would cut down trees that would
      // stop them supporting their rides"). Only *this* candidate's own
      // circle is asked to clear: felling is real and permanent
      // (`Scenery.clearTreesNear`), so a spot blocked by something that is
      // not a tree — a wall, a booth, the paved network — still refuses it
      // exactly as before, because there is nothing here for felling to
      // remove.
      if (clearTreesNear(point.x, point.z, GROUND_CLEARANCE) === 0) {
        refusal = `ground blocked at (${point.x.toFixed(1)}, ${point.z.toFixed(1)}), nothing fellable there`;
        return null;
      }
      if (!isClear(point.x, point.z, GROUND_CLEARANCE)) {
        refusal = `ground still blocked at (${point.x.toFixed(1)}, ${point.z.toFixed(1)}) after felling`;
        return null;
      }
    }
    // **The whole post, not just its foot.** The ground ask above stands a
    // child-tall column; the post goes all the way up to the rail, through
    // anything overhead — the ginormous slide's chute (seed 7 restart 0 put a
    // pylon through it, which `nothingStandsInTheSlide` then refused the whole
    // park for), a deck, a canopy. Asked here, at placement, so the slot
    // slides on to clear air instead.
    const column = height - COLUMN_TOP_ALLOWANCE;
    if (column > 0 && !isClear(point.x, point.z, POST_FOOT_RADIUS + COLUMN_MARGIN, column)) {
      refusal = `something overhead at (${point.x.toFixed(1)}, ${point.z.toFixed(1)}), under the rail`;
      return null;
    }
    return { x: point.x, z: point.z, ground, height, at };
  };

  for (let slot = 0; slot < attempts; slot += 1) {
    const wanted = slot * slotSpacing;
    refusal = 'no nudge in range';
    for (const nudge of NUDGES) {
      const placed = tryPlace(wanted + nudge);
      if (!placed) continue;
      pylons.push(placed);
      refusal = '';
      break;
    }
    if (refusal && DEBUG_PYLONS) {
      // eslint-disable-next-line no-console
      console.log(`[pylon] slot ${slot} at ${wanted.toFixed(1)} m refused: ${refusal}`);
    }
  }

  // **Backtrack on the gaps the nudges opened** (issue #301).
  //
  // A slot that cannot stand on its even mark slides up to 6 m to find clear
  // ground, and the slide is one-sided: seed 11's slot 2 wanted 24.5 m, found
  // 0 and +/-1.5 and +/-3 all blocked, and took +4.5 — leaving **16.8 m** of
  // unsupported track behind it, over open lawn. Neither sign of the nudge
  // fixes that on its own (-4.5 merely moves the same gap forward to the next
  // pylon); with `PYLON_SPACING` 12 and a +/-6 budget the reachable worst case
  // is 24 m. The gap was never a *skipped* pylon, which is what that
  // invariant's message had long assumed — every slot here placed one.
  //
  // So rather than accept a span it has already measured as too long, the
  // planner goes back and fills it, which is this codebase's standing rule for
  // every generator (CLAUDE.md: "procgen backtracks on collision, always" —
  // try a different decision, never accept a result that still doesn't clear).
  // The bar is the planner's **own** promise, `slotSpacing`, taken from the
  // route it just measured rather than copied from the invariant's tolerance,
  // so the two stay independent: an ordinary run has every gap exactly
  // `slotSpacing` and fills nothing at all.
  //
  // Filling only ever *adds* a support, and every candidate goes through the
  // same `tryPlace` as the slots did — including the crowding rule, which is
  // what stops a gap being packed. A gap nothing can stand in stays as it is:
  // a park with an honest hole beats one with a pylon in a flowerbed.
  //
  // **The whole gap, longest first** (11 Dec 2026). The fill used to try only
  // the gap's middle +/-6 m, so a gap whose middle lay over the castle or a
  // plot was never filled at all, however much open lawn lay a quarter of the
  // way along it — and `skyCruiserStandsOnItsOwnSupports` then refused the
  // whole finished park for it (3 of build J's 46 tries: 91, 94 and 110 m).
  // Now every spot in the gap is offered, nearest the middle first, and the
  // longest gap is filled first, so the rule that judges the built park
  // ({@link CRUISER_MAX_UNSUPPORTED_SPAN}) is met here as the pylons are placed.
  for (let pass = 0; pass < GAP_FILL_PASSES; pass += 1) {
    pylons.sort((a, b) => a.at - b.at);
    // Round the loop's seam too, as the invariant measures it: slot 0 is not
    // always placed, and the last pylon's gap then runs on past 0 m.
    const gaps = pylons
      .map((here, i) => ({ from: here.at, until: pylons[i + 1]?.at ?? (pylons[0] as CruiserPylon).at + route.length }))
      .filter((gap) => gap.until - gap.from > slotSpacing + GAP_EPSILON)
      .sort((a, b) => b.until - b.from - (a.until - a.from));
    let filled = false;
    for (const { from, until } of gaps) {
      const middle = (from + until) / 2;
      const reach = (until - from) / 2 - GAP_FILL_STEP;
      refusal = 'no spot in the gap';
      for (let k = 0; k * GAP_FILL_STEP <= reach && !filled; k += 1) {
        for (const sign of k === 0 ? [1] : [1, -1]) {
          const placed = tryPlace((middle + sign * k * GAP_FILL_STEP) % route.length);
          if (!placed) continue;
          pylons.push(placed);
          filled = true;
          if (DEBUG_PYLONS) {
            // eslint-disable-next-line no-console
            console.log(
              `[pylon] filled ${(until - from).toFixed(1)} m gap after ${from.toFixed(1)} m ` +
                `with a pylon at ${placed.at.toFixed(1)} m`,
            );
          }
          break;
        }
      }
      if (filled) break;
      if (DEBUG_PYLONS) {
        // eslint-disable-next-line no-console
        console.log(`[pylon] ${(until - from).toFixed(1)} m gap after ${from.toFixed(1)} m cannot be filled: ${refusal}`);
      }
    }
    if (!filled) break;
  }
  pylons.sort((a, b) => a.at - b.at);
  const longest = pylons.reduce(
    (most, here, i) => Math.max(most, (pylons[i + 1]?.at ?? route.length + (pylons[0]?.at ?? 0)) - here.at),
    pylons.length === 0 ? route.length : 0,
  );
  if (longest > CRUISER_MAX_UNSUPPORTED_SPAN) {
    // No spot in the gap can hold a post: said, so the acceptance tripwire
    // that refuses the park is never the first anyone hears of it.
    const nodeProcess = (globalThis as { process?: { stderr?: { write: (s: string) => unknown } } }).process;
    nodeProcess?.stderr?.write(
      `[pylons] ${longest.toFixed(1)} m of Sky Cruiser track left without a support (bar ` +
        `${CRUISER_MAX_UNSUPPORTED_SPAN} m): no spot in the gap can hold a post\n`,
    );
  }

  return pylons;
}
