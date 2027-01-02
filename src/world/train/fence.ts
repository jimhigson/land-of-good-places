import {
  BoxGeometry,
  CylinderGeometry,
  Group,
  InstancedMesh,
  Matrix4,
  Quaternion,
  Vector3,
} from 'three';
import type { TrainRoute } from './route';
import { TRACK_CLEARANCE } from './route';
import type { Bridge } from './bridges';
import { BETWEEN_PLATFORMS, FENCE_HALF_THICKNESS, FENCE_OFFSET, FENCE_SEAM_MARGIN, STATION_GAP } from './clearance';
import { COPLANAR_SEAM_BAND, PLAYER_RADIUS } from '../../core/constants';
import type { Physics } from '../../physics/Physics';
import { PALETTE } from '../../core/palette';
import { toonMaterial } from '../../art/style/materials';
import { placeOnSphere, terrainHeight } from '../terrain';
import { worldYAtRadius } from '../geo/ground';
import { PLANET_RADIUS } from '../geo/Geo';
import { closeTheRoute } from '../closures';
import { isBoundaryMasonry } from '../boundary';
import { noteAnswer, readAnswer } from '../prebuilt/answers';

/**
 * The railway's fence — Decision 4 §6.
 *
 * Two picket runs offset either side of the solved loop: a pink post-and-rail
 * fence, knee-high, and **solid exactly as tall as it is drawn** (the engine
 * rework, PR #722: Jim, 17 Oct 2026 — anything should be jumpable, and what
 * stops her is what she can see). A child can hop it onto the line and hop
 * back out (Jim, 19 Oct 2026: *"jumping onto the train tracks sounds ok so
 * long as the train stops if there's someone on the tracks"*); the train
 * stops for her (`ParkTrain`'s `wayAhead`). A gap along every platform, for
 * boarding, which the platform's barriers shut (`barrier.ts`); no gap anywhere else — not even at a crossing, since issue #116
 * (Decision 8) a path crosses on a bridge, and the fence runs on underneath
 * it.
 *
 * What the fence still is to the router and the crowd: the closed stretches
 * between platforms, sealed — their sides by the fence itself, which nobody
 * but her climbs, and the track down their middle and across each end by
 * closures (`closeTheRoute`): sensors in the physics world, so no tap
 * is routed onto the line and nothing is placed on it (`Physics.groundClear`
 * sees them), and no body meets them, so she never meets an invisible wall. That is what closes `check:park`'s
 * rail.exclusion and rail.walkable ratchets.
 */

const STEP = 2.4;
/** A fence post: its foot radius, its length, and where its middle stands above the ground. */
const POST_RADIUS = 0.11;
const POST_LENGTH = 0.95;
const POST_MIDDLE = 0.48;
/** The rail: its centre's height above the ground, and its own depth. */
const RAIL_CENTRE = 0.62;
const RAIL_DEPTH = 0.1;
/** A rail's drawn width, and a post's drawn top radius: what of each she could put a foot on — not enough. */
const RAIL_WIDTH = 0.09;
const POST_TOP_RADIUS = 0.09;
/** Where the post between a platform's barrier and the closed stretch beyond stands, as a share of the way out. */
const MIDDLE_POST = 0.65;
/** Where her middle is, to the side of a rail she has walked up to, metres. */
const BODY_BESIDE = PLAYER_RADIUS + RAIL_WIDTH / 2;
// Re-exported so existing importers keep one obvious home for it; the value
// itself lives in the leaf module (see clearance.ts's own note).
export { STATION_GAP } from './clearance';

interface StationSpan {
  readonly distance: number;
  /** Each platform: its side of the track, and its two barrier posts' feet on its deck, the near one to the train first (`barrierLine`). */
  readonly platforms: readonly { readonly side: 1 | -1; readonly posts: readonly [Post, Post] }[];
}

/** A fence post's foot: where it stands, and the ground under it. */
interface Post {
  readonly x: number;
  readonly z: number;
  readonly y: number;
}

/**
 * A rail as laid: its middle, yaw and length, and the posts it hangs on —
 * `from` at its start, `to` at its end; `null` for the open end of a cap's
 * stub, over the track.
 */
interface Rail {
  readonly x: number;
  readonly z: number;
  readonly y: number;
  readonly yaw: number;
  readonly length: number;
  /** How much higher the ground is at its end than at its start, metres; left out, it lies level where it stands. */
  readonly rise?: number;
  readonly from: Post | null;
  readonly to: Post | null;
}

/** The part of a rail that is drawn: metres along it from its `from` end. */
interface RailPiece {
  readonly rail: Rail;
  readonly from: number;
  readonly to: number;
}

const _flat = new Vector3();
const _along = new Vector3();
const _turned = new Quaternion();
const ACROSS = new Vector3(1, 0, 0);

/** Where a post is drawn: upright on the sphere at its foot. */
function postPose(post: Post, position: Vector3, rotation: Quaternion): void {
  _flat.set(post.x, post.y + POST_MIDDLE, post.z);
  placeOnSphere(_flat, 0, position, rotation);
}

/**
 * Where the point `at` metres along a rail is drawn, and the rail's turn. A
 * rail is placed from its own midpoint while the two posts carrying it lean at
 * their own feet, and climbs from one to the other. Over a fence bay that is a
 * fraction of a degree apart, and it is what keeps the run reading as one fence rather than as posts and rails
 * leaning by different amounts. A piece of a rail keeps the whole rail's pose,
 * so a trimmed rail is exactly the part of the rail it was cut from.
 */
function railPose(rail: Rail, at: number, position: Vector3, rotation: Quaternion): void {
  _flat.set(rail.x, rail.y, rail.z);
  placeOnSphere(_flat, rail.yaw, position, rotation);
  if (rail.rise !== undefined) {
    // From post to post up the hill, not flat across the middle of it: a flat rail is a step's height at its upper end.
    _along.set(Math.sin(rail.yaw) * rail.length, rail.rise, Math.cos(rail.yaw) * rail.length).applyQuaternion(_turned.copy(rotation).invert());
    rotation.multiply(_turned.setFromAxisAngle(ACROSS, -Math.atan2(_along.y, _along.z)));
  }
  position.add(_along.set(0, 0, at - rail.length / 2).applyQuaternion(rotation));
}

/** How finely a rail that meets the stone is cut back, in metres. */
const MASONRY_SLICE = 0.02;
/** The shortest piece of rail worth drawing on a post: less is a nub. */
const SHORTEST_RAIL = 0.2;

/**
 * **The railway fence keeps out of the boundary wall's stone.**
 *
 * The railway may run its centre line 1.8 m from the park's edge, and its
 * outer fence stands 2.0 m out from that: wherever the line hugs the rim, the
 * outer fence ran into the wall, through the blocks and the pillars, for 5 to
 * 15 m on most parks (measured on the 16 park files). Mostly hidden in the
 * stone; but where a rail's top or bottom lay within a centimetre of a course
 * of the wall, the two fought for the same pixels — `check:coplanar`'s
 * boundary-blocks | rail-fence, four of the sixteen first complaints that
 * forced a park to restart.
 *
 * So the fence asks the physics world as it stands (the wall is built first,
 * by `Garden`) whether each post and rail, as drawn and grown by the
 * {@link COPLANAR_SEAM_BAND}, meets the wall's stone. A post that does is not
 * drawn; a rail that does is cut back to the parts that do not, and a part is
 * drawn only if it hangs on a post that stands. A post left holding no rail is
 * not drawn either. Nothing here is moved: the stone is the park's edge, and
 * where it stands it already is the fence — the strip a dropped bay leaves
 * between the line and the wall is narrower than she is.
 */
function clearOfTheMasonry(
  physics: Physics,
  posts: readonly Post[],
  rails: readonly Rail[],
  postGeometry: CylinderGeometry,
  railGeometry: BoxGeometry,
): {
  readonly posts: readonly Post[];
  readonly rails: readonly RailPiece[];
  readonly tally: { readonly postsDropped: number; readonly railsDropped: number; readonly railsCut: number };
} {
  // Which of them meet it is saved with the park: a letter for each thing
  // asked, in the order they are asked.
  const saved = readAnswer<string>('railFence', (answer) => answer.length >= posts.length + rails.length);
  let asked = '';
  if (saved === undefined) physics.flush();
  const R = physics.R;
  const grow = COPLANAR_SEAM_BAND + 1e-3;
  postGeometry.computeBoundingBox();
  railGeometry.computeBoundingBox();
  const postHalf = postGeometry.boundingBox!.getSize(new Vector3()).multiplyScalar(0.5);
  const railHalf = railGeometry.boundingBox!.getSize(new Vector3()).multiplyScalar(0.5);
  const position = new Vector3();
  const rotation = new Quaternion();
  const meetsStone = (shape: InstanceType<typeof R.Cuboid>): boolean => {
    const meets = saved === undefined ? askStone(shape) : saved[asked.length] === '1';
    asked += meets ? '1' : '0';
    return meets;
  };
  const askStone = (shape: InstanceType<typeof R.Cuboid>): boolean => {
    let meets = false;
    physics.world.intersectionsWithShape(position, rotation, shape, (collider) => {
      if (!isBoundaryMasonry(physics.infoOf(collider))) return true;
      meets = true;
      return false;
    }, R.QueryFilterFlags.EXCLUDE_SENSORS);
    return meets;
  };

  const postShape = new R.Cuboid(postHalf.x + grow, postHalf.y + grow, postHalf.z + grow);
  const postStands = new Map<Post, boolean>();
  for (const post of posts) {
    postPose(post, position, rotation);
    postStands.set(post, !meetsStone(postShape));
  }
  const hangsOn = (post: Post | null): post is Post => post !== null && postStands.get(post) === true;

  const pieces: RailPiece[] = [];
  const held = new Set<Post>();
  let railsDropped = 0;
  let railsCut = 0;
  for (const rail of rails) {
    railPose(rail, rail.length / 2, position, rotation);
    const whole = !meetsStone(new R.Cuboid(railHalf.x + grow, railHalf.y + grow, rail.length * railHalf.z + grow));
    const runs: [number, number][] = [];
    const slices = Math.max(1, Math.ceil(rail.length / MASONRY_SLICE));
    if (whole) {
      runs.push([0, slices]);
    } else {
      const width = rail.length / slices;
      const slice = new R.Cuboid(railHalf.x + grow, railHalf.y + grow, (width / 2) * (2 * railHalf.z) + grow);
      let start = -1;
      for (let i = 0; i <= slices; i += 1) {
        let clear = false;
        if (i < slices) {
          railPose(rail, (i + 0.5) * width, position, rotation);
          clear = !meetsStone(slice);
        }
        if (clear && start < 0) start = i;
        if (!clear && start >= 0) {
          runs.push([start, i]);
          start = -1;
        }
      }
    }
    let kept = 0;
    for (const [first, end] of runs) {
      const from = (first / slices) * rail.length;
      const to = (end / slices) * rail.length;
      const onFrom = first === 0 && hangsOn(rail.from);
      const onTo = end === slices && hangsOn(rail.to);
      if (!(onFrom || onTo) || to - from < Math.min(SHORTEST_RAIL, rail.length)) continue;
      pieces.push({ rail, from, to });
      if (onFrom && rail.from) held.add(rail.from);
      if (onTo && rail.to) held.add(rail.to);
      kept += 1;
    }
    if (kept === 0) railsDropped += 1;
    else if (!whole) railsCut += 1;
  }
  if (saved === undefined) noteAnswer('railFence', asked);
  const standing = posts.filter((post) => held.has(post));
  return {
    posts: standing,
    rails: pieces,
    tally: { postsDropped: posts.length - standing.length, railsDropped, railsCut },
  };
}

export function buildRailFence(
  route: TrainRoute,
  physics: Physics,
  bridges: readonly Bridge[],
  stations: readonly StationSpan[],
): Group {
  const group = new Group();
  group.name = 'rail-fence';

  /**
   * The deck height directly over `(x, z)`, or `null` off every bridge —
   * consulted by every wall segment this function adds, so a run of fence
   * that happens to fall under a deck gets the `topIsAbsolute` seam instead
   * of the ordinary always-solid wall. See the file header.
   *
   * `margin` pads `deckCovers`'s own exact edge outward — see that method's
   * own doc comment on why a caller whose wall has real thickness needs one:
   * an un-seamed wall run just past the deck's exact geometric edge can
   * still physically reach a probe standing on the deck, because its own
   * half-thickness extends the collision boundary past where its centreline
   * stops. Each call site below sizes its own margin off its own wall's
   * half-thickness.
   */
  const deckSpanAt = (x: number, z: number, margin: number): number | null => {
    // NOTE (2026-08-23 humpback rework): the height returned is the
    // bridge's own LOCAL surface at this point (`heightAt`), not one flat
    // `deckY` — the hump's surface at the fence line sits below the crown,
    // and a seam pinned at the crown minus the margin would stand ABOVE a
    // walker's feet there, blocking her on her own bridge.
    // The *lowest* deck over this point, not the first in list order and
    // — this is the one place in the whole feature that is deliberately
    // NOT `bridgeHeightAt`'s own "tallest, never first" rule, despite
    // looking like the same situation. `bridgeHeightAt` answers "how high
    // does a walker actually stand here", and the highest overlapping
    // surface is the right answer to that (the same "highest within a
    // step" rule `groundNear` uses). This answers a
    // different question — "at what height does the ground-level fence
    // stop blocking" — and a *single* `topIsAbsolute` wall has only one
    // threshold, so when two crossings close enough together genuinely
    // overlap the same fence run at two different deck heights, picking
    // the TALLER one strands a walker on the SHORTER deck below the seam:
    // still genuinely on a real deck, still genuinely blocked (issue #116,
    // canonical seed: a 4.62 m deck sat under a neighbour's 5.05 m seam,
    // and a probe standing on its own deck was pushed off). Picking the
    // lower one instead opens the fence the moment EITHER deck's own
    // walker reaches it, and never opens it for anyone actually still on
    // the ground — the lowest bridge rise in this whole park is still
    // several metres up, so there is no height between "on the ground"
    // and "on the lower of two decks" for this to open early for.
    let best: number | null = null;
    for (const bridge of bridges) {
      if (!bridge.deckCovers(x, z, margin)) continue;
      // The LOWEST surface within the wall's own collision reach of this
      // point, not just the surface directly above it. The hump slopes:
      // a walker is stopped by this wall while her body is still `margin`
      // (the wall's half-thickness plus her own radius) short of the wall
      // line, where the surface — and so her feet — are genuinely lower
      // than at the line itself. A seam pinned to the at-the-line height
      // stood 0.26 m proud of her feet at that approach and jammed her on
      // her own bridge (real-browser QA, canonical seed, bridge A's south
      // slope). Ground walkers are unaffected: every sampled surface is
      // still several metres up.
      for (const [ox, oz] of [
        [0, 0],
        [margin, 0],
        [-margin, 0],
        [0, margin],
        [0, -margin],
      ] as const) {
        // Only a probe the bridge actually covers may vote. An offset that
        // falls just OFF the deck's end reads the ground there, and the
        // minimum then set the seam's top at ground level beside the deck —
        // a half-metre of bare rail a child could stand on, `check:park`'s
        // `rail.walkable: 1` on seeds 4, 6 and 9 (one sample each, always the
        // sample just before a deck begins).
        if ((ox !== 0 || oz !== 0) && !bridge.covers(x + ox, z + oz)) continue;
        const height = bridge.heightAt(x + ox, z + oz);
        if (best === null || height < best) best = height;
      }
    }
    return best;
  };

  /**
   * The same question, asked of a whole SEGMENT rather than one point.
   *
   * A fence segment is `STEP` (2.4 m) long, and a deck's own edge does not
   * fall on a post — so the one segment straddling that edge has one end
   * genuinely under the deck and the other genuinely not. Testing only the
   * midpoint (the original approach) can miss both: a short, off-centre
   * deck can leave the midpoint just outside `deckCovers` while one whole
   * end sits under it, and that segment then goes up as an ordinary
   * always-solid wall — ordinary walls ignore a mover's real elevation
   * entirely, so it blocks a probe standing on the deck above it exactly
   * like any other relative-height collider would (see
   * `bridgeKeepout.ts`'s own note on the same failure mode). Found live,
   * issue #116 seed 11: the centre-line run one segment short of a tight
   * (halfGap-floor) crossing was still an `Inf`-height wall, and a probe
   * standing on the real deck above it was pushed sideways.
   *
   * Sampling both endpoints as well as the midpoint and taking whichever
   * gives the LOWEST deck (never "first covered", same "lowest, not
   * highest" convention as `deckSpanAt` above, for the same reason) means a
   * segment gets the seam the moment ANY part of it is under a deck —
   * erring toward one short (<= 2.4 m) stretch of fence reading as
   * open-above when a sliver of it is not, rather than leaving a hole in
   * "the deck is walkable" that a child actually finds — while still never
   * stranding a walker on whichever of two overlapping decks happens to be
   * shorter.
   */
  const deckSpanForSegment = (a: Post, b: Post, wallHalfThickness: number): number | null => {
    const margin = wallHalfThickness + PLAYER_RADIUS;
    let best: number | null = null;
    for (const [x, z] of [
      [a.x, a.z],
      [b.x, b.z],
      [(a.x + b.x) / 2, (a.z + b.z) / 2],
    ] as const) {
      const deckY = deckSpanAt(x, z, margin);
      if (deckY !== null && (best === null || deckY < best)) best = deckY;
    }
    return best;
  };

  // --- 1. the open intervals: platforms only --------------------------------
  // Everything else is a CLOSED stretch, and each closed stretch is fenced as
  // a sealed box: both sides, plus an end cap at each end. Airtight by
  // construction — overlapping gaps and station spacing can change where the
  // boxes are, never whether they seal. (The first version fenced the loop
  // with gaps and added compartment walls separately; overlapping gaps let a
  // child slalom around a compartment wall whose side fence was absent —
  // measured as 229 of 392 track points strollable.) A crossing no longer
  // opens one of these — issue #116/Decision 8, the fence runs on underneath
  // every bridge instead.
  interface Interval {
    from: number;
    to: number;
  }
  const length = route.length;
  const open: Interval[] = [];
  for (const station of stations) {
    open.push({ from: station.distance - STATION_GAP, to: station.distance + STATION_GAP });
  }
  // The fence opens ONLY at stations. A crossing never opens it: every
  // crossing carries a bridge over the fence line (Jim, 2 Sep 2026 — the
  // ground-level fallback gap died with the level tier).
  // Unwrap the circle at a seam that lies in CLOSED track, so no open
  // interval straddles it. (Seaming at the middle of the first gap fenced
  // half of that very gap — the wrap-adjusted span ran past the loop's end
  // and the complement swallowed the other half.)
  const contains = (interval: Interval, d: number): boolean => {
    const span = ((interval.to - interval.from) % length + length) % length;
    const into = ((d - interval.from) % length + length) % length;
    return into <= span;
  };
  let seam = open.length ? ((open[0] as Interval).to % length + length) % length + 0.01 : 0;
  for (let guard = 0; guard < open.length + 1; guard += 1) {
    const inside = open.find((interval) => contains(interval, seam));
    if (!inside) break;
    seam = ((inside.to % length + length) % length) + 0.01;
  }
  const unwrap = (d: number): number => {
    let value = (d - seam) % length;
    if (value < 0) value += length;
    return value;
  };
  const spans = open
    .map((interval) => {
      const from = unwrap(interval.from);
      let to = unwrap(interval.to);
      if (to < from) to += length; // cannot straddle the seam; guard anyway
      return { from, to };
    })
    .sort((a, b) => a.from - b.from);
  const merged: Interval[] = [];
  for (const span of spans) {
    const last = merged[merged.length - 1];
    if (last && span.from <= last.to + 0.5) last.to = Math.max(last.to, span.to);
    else merged.push({ ...span });
  }
  const closed: Interval[] = [];
  let cursor = 0;
  for (const span of merged) {
    if (span.from > cursor + 1) closed.push({ from: cursor, to: span.from });
    cursor = Math.max(cursor, span.to);
  }
  if (cursor < length - 1) closed.push({ from: cursor, to: length });
  if ((globalThis as { process?: { env?: Record<string, string> } }).process?.env?.['LGP_DEBUG_FENCE']) {
    const say = (s: string) =>
      (globalThis as unknown as { process: { stdout: { write: (s: string) => void } } }).process.stdout.write(s + '\n');
    say('fence seam ' + seam.toFixed(1));
    say('fence open ' + open.map((i) => `[${i.from.toFixed(1)},${i.to.toFixed(1)}]`).join(' '));
    say('fence merged(unwrapped) ' + merged.map((i) => `[${i.from.toFixed(1)},${i.to.toFixed(1)}]`).join(' '));
    say('fence closed(unwrapped) ' + closed.map((i) => `[${i.from.toFixed(1)},${i.to.toFixed(1)}]`).join(' '));
  }

  // --- 2. build each sealed box -------------------------------------------
  const point = new Vector3();
  const tangent = new Vector3();
  const posts: Post[] = [];
  const rails: Rail[] = [];

  const groundAt = (x: number, z: number): Post => ({ x, z, y: terrainHeight(x, z) });
  /** How high the ground stands over the bare ball there. */
  const hillAt = (x: number, z: number): number => terrainHeight(x, z) - worldYAtRadius(x, z, PLANET_RADIUS);
  /**
   * How far the ground a child meets a rail from — under it, and as near each
   * side as her body gets — comes up over the straight line between its two
   * feet, metres: a rail hangs that much higher, or she would walk up it.
   */
  const groundOver = (a: Post, b: Post): number => {
    const length = Math.hypot(b.x - a.x, b.z - a.z);
    const foot = hillAt(a.x, a.z);
    const climb = hillAt(b.x, b.z) - foot;
    let over = 0;
    for (let i = 0; i <= 4; i += 1) {
      const t = i / 4;
      for (const side of [-BODY_BESIDE, 0, BODY_BESIDE]) {
        const x = a.x + (b.x - a.x) * t + ((b.z - a.z) / length) * side;
        const z = a.z + (b.z - a.z) * t - ((b.x - a.x) / length) * side;
        over = Math.max(over, hillAt(x, z) - foot - climb * t);
      }
    }
    return over;
  };
  /** The ground `across` metres to the right of the rails. */
  const beside = (distance: number, across: number): Post => {
    route.pointAt(distance, point);
    route.tangentAt(distance, tangent);
    const x = point.x + tangent.z * across;
    const z = point.z - tangent.x * across;
    return groundAt(x, z);
  };
  const sideAt = (distance: number, side: number): Post => beside(distance + seam, side * FENCE_OFFSET);
  /**
   * The closure that seals the line where nothing drawn does — down the track
   * and across each box's end — for the router and the planner, never for
   * her (`closeTheRoute`). Under a deck, to just under the deck, so the
   * bridge's walkers are not closed off.
   */
  const linkClosure = (a: Post, b: Post, half: number): void => {
    const deckY = deckSpanForSegment(a, b, half);
    closeTheRoute(physics, a, b, half, deckY === null ? null : deckY - FENCE_SEAM_MARGIN, 'railway corridor (not drawn)');
  };
  const railBetween = (a: Post, b: Post): Rail => ({
    x: (a.x + b.x) / 2,
    z: (a.z + b.z) / 2,
    y: (a.y + b.y) / 2 + groundOver(a, b) + RAIL_CENTRE,
    yaw: Math.atan2(b.x - a.x, b.z - a.z),
    length: Math.hypot(b.x - a.x, b.z - a.z),
    rise: b.y - a.y, // flat-ok: the y of the vector from foot to foot, for the rail's slope in the world: not a height
    from: a,
    to: b,
  });
  const link = (a: Post, b: Post) => {
    rails.push(railBetween(a, b));
  };
  /**
   * A box end cap crosses the track, and the train drives through it four
   * times a lap — so the *visible* rail is two short stubs flanking the rails
   * with the middle left open, and each stub is solid as it is drawn. The
   * middle is open to her, as it looks (and so is a way off the line, along
   * the track to the platform): only the router's closure spans it.
   */
  const cap = (a: Post, b: Post) => {
    linkClosure(a, b, FENCE_HALF_THICKNESS);
    const span = Math.hypot(b.x - a.x, b.z - a.z);
    const stub = Math.max(0, span / 2 - 1.1) / span; // fraction of the way in
    for (const [from, to] of [
      [a, groundAt(a.x + (b.x - a.x) * stub, a.z + (b.z - a.z) * stub)],
      [b, groundAt(b.x + (a.x - b.x) * stub, b.z + (a.z - b.z) * stub)],
    ] as const) {
      rails.push({
        x: (from.x + to.x) / 2,
        z: (from.z + to.z) / 2,
        y: (from.y + to.y) / 2 + groundOver(from, to) + RAIL_CENTRE,
        yaw: Math.atan2(to.x - from.x, to.z - from.z),
        length: Math.hypot(to.x - from.x, to.z - from.z),
        rise: to.y - from.y, // flat-ok: as above
        from,
        to: null, // the stub's open end, over the track: no post
      });
    }
  };

  for (const box of closed) {
    let previousLeft: Post | null = null;
    let previousRight: Post | null = null;
    const steps = Math.max(2, Math.ceil((box.to - box.from) / STEP));
    for (let i = 0; i <= steps; i += 1) {
      const distance = box.from + ((box.to - box.from) * i) / steps;
      const left = sideAt(distance, 1);
      const right = sideAt(distance, -1);
      posts.push(left);
      posts.push(right);
      if (previousLeft && previousRight) {
        link(previousLeft, left);
        link(previousRight, right);
      } else {
        cap(left, right); // the cap at this end of the box
      }
      previousLeft = left;
      previousRight = right;
    }
    if (previousLeft && previousRight) cap(previousLeft, previousRight); // far cap
  }

  // --- 2b. the rail itself, down the centre of every closed stretch --------
  // The two flanking runs above are thin (FENCE_HALF_THICKNESS) lines offset FENCE_OFFSET
  // either side of the centre line — collision-solid, but only *there*.
  // Nothing ever stamped the ground *between* them, so a walker's own
  // fattened reach (`walkerRadius`) from each flank reaches a couple of
  // steps in and no further, leaving an un-stamped strip down the middle of
  // the whole loop. Nobody could walk there from open ground (the flanks
  // still block that), but the strip is internally connected end to end —
  // exactly a `check:park` invariant 4 finding waited for: one bridge
  // giving that strip a single legitimate connection to the rest of the
  // lattice let `NavGrid` route the *entire uncovered ring* as reachable,
  // not just the bridge's own cells. A third, invisible run straight down
  // the rail — half of `TRACK_CLEARANCE` wider than the flanks reach solo —
  // closes it, and gets the same `topIsAbsolute` seam under a bridge deck,
  // so nothing here narrows what a bridge already opened.
  //
  // **A closure, not a body** (`linkClosure`, PR #722): it is invisible, so it
  // is never what stops her — she may walk the line (Jim, 19 Oct 2026), and
  // the train stops for her. It is here for the router and the planner: no
  // tap is routed along the track and nothing is placed on it.
  for (const box of closed) {
    let previousCentre: Post | null = null;
    const steps = Math.max(2, Math.ceil((box.to - box.from) / STEP));
    for (let i = 0; i <= steps; i += 1) {
      const distance = box.from + ((box.to - box.from) * i) / steps;
      const centre = sideAt(distance, 0);
      if (previousCentre) linkClosure(previousCentre, centre, TRACK_CLEARANCE);
      previousCentre = centre;
    }
  }

  // --- 3. nobody is sent over the track between two platforms --------------
  // A station has a platform either side of the track, and its fence is open on
  // both: a child boards from either. Open on both sides, the gap is also the
  // cheapest way ACROSS the railway, and the tap-to-move router found it once
  // (`check:park`'s route.crossesRail). Crossing belongs to bridges, so **the
  // track between the platforms is closed to routes** (`linkClosure`) from one
  // platform's edge to the other's. A closure is a sink to her map (`NavGrid`'s
  // `CLOSED_COST`): she may still tap the track and go there, and no route
  // passes through.
  const stationRun = (station: StationSpan) => {
    let previous: Post | null = null;
    const steps = Math.max(2, Math.ceil((STATION_GAP * 2) / STEP));
    for (let i = 0; i <= steps; i += 1) {
      const here = beside(route.wrap(station.distance - STATION_GAP + (STATION_GAP * 2 * i) / steps), 0);
      if (previous) linkClosure(previous, here, BETWEEN_PLATFORMS);
      previous = here;
    }
  };
  for (const station of stations) stationRun(station);

  // --- 4. from each end of the closed stretches in to the platform there ----
  // On to the barrier's own post, so that the barrier is the only way through
  // and there is no walking round its ends on to the line.
  const closing: { readonly posts: Post[]; readonly rails: Rail[] } = { posts: [], rails: [] };
  for (const station of stations) {
    for (const { side, posts: barrierPosts } of station.platforms) {
      barrierPosts.forEach((to, end) => {
        const at = beside(route.wrap(station.distance + (end === 0 ? -STATION_GAP : STATION_GAP)), side * FENCE_OFFSET);
        const from = posts.find((post) => Math.hypot(post.x - at.x, post.z - at.z) < 0.05) ?? at;
        if (from === at) closing.posts.push(at);
        // A post between, by the line itself, which may bend there: nearer the
        // closed stretch's end, out of her step from the platform's deck.
        const near = route.distanceNear(to.x, to.z);
        route.pointAt(near, point);
        const off = Math.hypot(to.x - point.x, to.z - point.z);
        const run = end === 0 ? -route.forwardGap(route.wrap(station.distance - STATION_GAP), near) : route.forwardGap(near, route.wrap(station.distance + STATION_GAP));
        const middle = beside(route.wrap(near + run * MIDDLE_POST), side * (off + (FENCE_OFFSET - off) * MIDDLE_POST));
        closing.posts.push(middle);
        closing.rails.push(railBetween(from, middle), railBetween(middle, to));
      });
    }
  }

  const postGeometry = new CylinderGeometry(POST_TOP_RADIUS, POST_RADIUS, POST_LENGTH, 6);
  const railGeometry = new BoxGeometry(RAIL_WIDTH, RAIL_DEPTH, 1);
  const clear = clearOfTheMasonry(physics, posts, rails, postGeometry, railGeometry);
  // The runs in to the platforms go away from the wall, where a platform already stands clear of it: never asked.
  const standing = [...clear.posts, ...closing.posts];
  const hung = [...clear.rails, ...closing.rails.map((rail): RailPiece => ({ rail, from: 0, to: rail.length }))];
  group.userData['clearOfTheMasonry'] = clear.tally;

  const postMaterial = toonMaterial(PALETTE.stonePink);
  const railMaterial = toonMaterial(PALETTE.stonePinkLight);
  const postMesh = new InstancedMesh(postGeometry, postMaterial, standing.length);
  const railMesh = new InstancedMesh(railGeometry, railMaterial, hung.length);
  postMesh.castShadow = false;
  railMesh.castShadow = false;

  const matrix = new Matrix4();
  const rotation = new Quaternion();
  const one = new Vector3(1, 1, 1);
  const position = new Vector3();
  standing.forEach((post, index) => {
    postPose(post, position, rotation);
    matrix.compose(position, rotation, one);
    postMesh.setMatrixAt(index, matrix);
  });
  const stretch = new Vector3();
  hung.forEach((piece, index) => {
    railPose(piece.rail, (piece.from + piece.to) / 2, position, rotation);
    stretch.set(1, 1, piece.to - piece.from);
    matrix.compose(position, rotation, stretch);
    railMesh.setMatrixAt(index, matrix);
  });
  postMesh.instanceMatrix.needsUpdate = true;
  railMesh.instanceMatrix.needsUpdate = true;
  group.add(postMesh, railMesh);
  // Solid as drawn: every rail (its underside 0.57 m up, too low for her to
  // duck under) and every post, so she hops it, and stands on neither (a
  // 9 cm rail is an edge, not a ledge). The closures above stay the
  // router's and the placers' alone.
  physics.solidInstances(railMesh, 'box', 'railway fence');
  physics.solidInstances(postMesh, 'hull', 'railway fence post');

  // The crossings themselves no longer get a flat timber deck here — every
  // one now has a real hump-back bridge, built and added to the scene by
  // `bridges.ts`/`ParkTrain` alongside this fence.

  return group;
}
