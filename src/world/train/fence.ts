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
import { FENCE_HALF_THICKNESS, FENCE_OFFSET, FENCE_SEAM_MARGIN, STATION_GAP } from './clearance';
import { PLAYER_RADIUS } from '../../core/constants';
import type { CollisionWorld } from '../Collision';
import { PALETTE } from '../../core/palette';
import { toonMaterial } from '../../art/style/materials';
import { placeOnSphere, terrainHeight } from '../terrain';
import { upFor } from '../up';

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
 * boarding; no gap anywhere else — not even at a crossing, since issue #116
 * (Decision 8) a path crosses on a bridge, and the fence runs on underneath
 * it.
 *
 * What the fence still is to the router and the crowd: the closed stretches
 * between platforms, sealed — their sides by the fence itself, which nobody
 * but her climbs, and the track down their middle and across each end by
 * closures ({@link closeTheRoute}): sensors in the physics world, so no tap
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
// Re-exported so existing importers keep one obvious home for it; the value
// itself lives in the leaf module (see clearance.ts's own note).
export { STATION_GAP } from './clearance';

interface StationSpan {
  readonly distance: number;
}

export function buildRailFence(
  route: TrainRoute,
  collision: CollisionWorld,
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
    // step" rule `WalkSurfaces.sample` already uses). This answers a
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
  interface Post {
    x: number;
    z: number;
    y: number;
  }
  interface Rail {
    x: number;
    z: number;
    y: number;
    yaw: number;
    length: number;
  }
  const posts: Post[] = [];
  const rails: Rail[] = [];

  const sideAt = (distance: number, side: number): Post => {
    route.pointAt(distance + seam, point);
    route.tangentAt(distance + seam, tangent);
    const x = point.x + tangent.z * side * FENCE_OFFSET;
    const z = point.z - tangent.x * side * FENCE_OFFSET;
    return { x, z, y: terrainHeight(x, z) };
  };
  /**
   * The closure that seals the line where nothing drawn does — down the track
   * and across each box's end — for the router and the planner, never for
   * her ({@link closeTheRoute}). Under a deck, to just under the deck, so the
   * bridge's walkers are not closed off.
   */
  const linkClosure = (a: Post, b: Post, half: number): void => {
    const deckY = deckSpanForSegment(a, b, half);
    closeTheRoute(collision, a, b, half, deckY === null ? null : deckY - FENCE_SEAM_MARGIN);
  };
  const link = (a: Post, b: Post) => {
    rails.push({
      x: (a.x + b.x) / 2,
      z: (a.z + b.z) / 2,
      y: (a.y + b.y) / 2 + RAIL_CENTRE,
      yaw: Math.atan2(b.x - a.x, b.z - a.z),
      length: Math.hypot(b.x - a.x, b.z - a.z),
    });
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
      [a, { x: a.x + (b.x - a.x) * stub, z: a.z + (b.z - a.z) * stub, y: a.y }],
      [b, { x: b.x + (a.x - b.x) * stub, z: b.z + (a.z - b.z) * stub, y: b.y }],
    ] as const) {
      rails.push({
        x: (from.x + to.x) / 2,
        z: (from.z + to.z) / 2,
        y: (from.y + to.y) / 2 + RAIL_CENTRE,
        yaw: Math.atan2(to.x - from.x, to.z - from.z),
        length: Math.hypot(to.x - from.x, to.z - from.z),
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

  // --- 3. the far rail of every platform stays fenced ----------------------
  // A station's gap exists so a child can board from the platform — the
  // *park* side. Open on both sides (as it first shipped), the gap was also
  // the cheapest way ACROSS the railway, and the tap-to-move router found
  // it: once issue #241 spread the plots to both sides of the loop, walks
  // to anything beyond it cut straight over the rails at a platform
  // (`check:park`'s route.crossesRail). Crossing belongs to bridges;
  // boarding belongs to platforms; so the platform's far side carries the
  // same fence as any closed stretch, with no break — if a bridge happens to
  // stand in a platform's window, the run goes on under its deck as it does
  // anywhere else a deck crosses it.
  const stationRun = (station: StationSpan) => {
    route.pointAt(station.distance, point);
    route.tangentAt(station.distance, tangent);
    // Same side math as `train/plan.ts`'s `stationStand`: the platform is on
    // the park side (towards the origin); the fence goes opposite.
    const parkIsRight = tangent.z * -point.x - tangent.x * -point.z >= 0;
    const farSide = parkIsRight ? -1 : 1;
    let previous: Post | null = null;
    const steps = Math.max(2, Math.ceil((STATION_GAP * 2) / STEP));
    for (let i = 0; i <= steps; i += 1) {
      const distance = route.wrap(station.distance - STATION_GAP + (STATION_GAP * 2 * i) / steps);
      route.pointAt(distance, point);
      route.tangentAt(distance, tangent);
      const x = point.x + tangent.z * farSide * FENCE_OFFSET;
      const z = point.z - tangent.x * farSide * FENCE_OFFSET;
      const post: Post = { x, z, y: terrainHeight(x, z) };
      posts.push(post);
      if (previous) link(previous, post);
      previous = post;
    }
  };
  for (const station of stations) stationRun(station);

  const postMaterial = toonMaterial(PALETTE.stonePink);
  const railMaterial = toonMaterial(PALETTE.stonePinkLight);
  const postMesh = new InstancedMesh(new CylinderGeometry(POST_TOP_RADIUS, POST_RADIUS, POST_LENGTH, 6), postMaterial, posts.length);
  const railMesh = new InstancedMesh(new BoxGeometry(RAIL_WIDTH, RAIL_DEPTH, 1), railMaterial, rails.length);
  postMesh.castShadow = false;
  railMesh.castShadow = false;

  const matrix = new Matrix4();
  const rotation = new Quaternion();
  const one = new Vector3(1, 1, 1);
  const position = new Vector3();
  const flat = new Vector3();
  posts.forEach((post, index) => {
    flat.set(post.x, post.y + POST_MIDDLE, post.z);
    placeOnSphere(flat, 0, position, rotation);
    matrix.compose(position, rotation, one);
    postMesh.setMatrixAt(index, matrix);
  });
  const stretch = new Vector3();
  rails.forEach((rail, index) => {
    // A rail is placed from its own midpoint while the two posts carrying it
    // lean at their own feet. Over a fence bay that is a fraction of a degree
    // apart, and it is what keeps the run reading as one fence rather than as
    // posts and rails leaning by different amounts.
    flat.set(rail.x, rail.y, rail.z);
    placeOnSphere(flat, rail.yaw, position, rotation);
    stretch.set(1, 1, rail.length);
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
  collision.physics.solidInstances(railMesh, 'box', 'railway fence');
  collision.physics.solidInstances(postMesh, 'hull', 'railway fence post');

  // The crossings themselves no longer get a flat timber deck here — every
  // one now has a real hump-back bridge, built and added to the scene by
  // `bridges.ts`/`ParkTrain` alongside this fence.

  return group;
}

/** How far under the ground a closure reaches, and how far over it where no deck stands over it. */
const CLOSURE_BELOW = 3;
const CLOSURE_ABOVE = 30;
const _closeUp = /* @__PURE__ */ new Vector3();
const _closeAlong = /* @__PURE__ */ new Vector3();
const _closeAcross = /* @__PURE__ */ new Vector3();
const _closeBasis = /* @__PURE__ */ new Matrix4();
const _closeTurn = /* @__PURE__ */ new Quaternion();

/**
 * **Ground the routes keep off, where nothing drawn stands**: a sensor in the
 * physics world, `half` either side of the line from `a` to `b` and from under
 * the ground up to `top` (world `y`, just under a bridge's deck) or well over
 * anyone's head. Nobody meets it — her body, the crowd's and every question
 * a body asks pass through sensors — but `Physics.groundClear` sees it, so
 * nothing is placed on the line and no route is laid along it.
 */
function closeTheRoute(
  collision: CollisionWorld,
  a: { x: number; z: number; y: number },
  b: { x: number; z: number; y: number },
  half: number,
  top: number | null,
): void {
  const physics = collision.physics;
  const midX = (a.x + b.x) / 2;
  const midZ = (a.z + b.z) / 2;
  const midY = terrainHeight(midX, midZ);
  upFor(midX, midY, midZ, _closeUp);
  _closeAlong.set(b.x - a.x, b.y - a.y, b.z - a.z);
  _closeAlong.addScaledVector(_closeUp, -_closeAlong.dot(_closeUp));
  const length = _closeAlong.length();
  if (length < 1e-6) return;
  _closeAlong.multiplyScalar(1 / length);
  _closeAcross.crossVectors(_closeAlong, _closeUp);
  _closeBasis.makeBasis(_closeAlong, _closeUp, _closeAcross);
  _closeTurn.setFromRotationMatrix(_closeBasis);
  const above = top === null ? CLOSURE_ABOVE : top - midY;
  if (!(above > -CLOSURE_BELOW)) return;
  const middle = (above - CLOSURE_BELOW) / 2;
  physics.addStatic(
    physics.R.ColliderDesc.cuboid(length / 2 + half, (above + CLOSURE_BELOW) / 2, half)
      .setTranslation(midX + _closeUp.x * middle, midY + _closeUp.y * middle, midZ + _closeUp.z * middle)
      .setRotation(_closeTurn)
      .setSensor(true),
    'railway corridor (not drawn)',
  );
}
