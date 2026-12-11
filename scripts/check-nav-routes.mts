/**
 * **Can a tap get you between the levels of a room?**
 *
 * ```
 * npm run check:nav-routes
 * ```
 *
 * Jim, playing the deployed game (8 August 2026): *"went up to mezzanine
 * level, then tapping back on the lower level didn't path find correctly down
 * the stairs."* Keys descended fine — the stair's walk surfaces are sound —
 * so the failure was the **route**, and the mirror case (floor → deck) failed
 * too, one organ earlier: the tap's pick ray sailed through the visible deck
 * and buried the target at y = 0 inside the gallery's solid mass.
 *
 * Jim's ruling that followed: *"Route planning in general needs to work
 * between levels. It can't be a purely 2D algo."* — see
 * ARCHITECTURE-DECISIONS.md Decision 11. These probes hold the router to it,
 * measured on the real built hotel, with every coordinate **derived from the
 * lobby's own plan** (`layout.ts`) rather than typed in beside it.
 *
 * The lobby is the **imperial composition** now — two mirrored curves to a
 * landing at 3.84, one straight flight on to the gallery at 5.44 — which is
 * the exact multi-flight case Decision 11 named as its test: each flight is
 * one declared edge, and floor → gallery must fall out as a **multi-hop**
 * (curve, landing, straight flight) with no further declaration.
 *
 * 1. **Floor → gallery,** and it must pass BOTH a curve's floor mouth and
 *    the straight flight — the multi-hop, upward.
 * 2. **Gallery → floor,** the same chain downward — Jim's exact report.
 * 3. **Floor → landing:** one hop, ending on the intermediate level.
 * 4. **Gallery → floor just over the balustrade.** The cruellest case: the
 *    tapped point is 1.2 m away planar and 5.44 m down. The route must go the
 *    long way round through both flights, never "arrive" on the deck edge.
 * 5. **The pick lands on what you see** — the gallery's top surface from an
 *    iso ray, not the hollow beneath it.
 * 6. **The pick sees through the arch.** A ray through the open archway must
 *    land on the walk-through floor a child can plainly see (y ≈ 0), not
 *    snap 3.84 m up onto the landing's front edge. Proven red against the
 *    unbounded pick march (this file, 9 Aug 2026): it answered y = 3.84 at
 *    the arch mouth.
 *
 * The original single-stair probes were proven RED against the 2D router
 * (8 failures, 3.20 m vertical errors); the multi-hop probes here were proven
 * red again by deleting the connector registration in `Hotel.buildMezzanine`.
 * The park's own single-level routing is guarded separately by `check:park`.
 */

import './headless-canvas.mjs';
import { Ray, Vector3 } from 'three';
import { buildHeadlessPark } from './park-harness.mts';
import { NavGrid, MAX_ROUTE_WAYPOINTS } from '../src/world/NavGrid.ts';
import { Physics } from '../src/physics/Physics.ts';
import { CharacterBody } from '../src/physics/CharacterBody.ts';
import { capMesh } from '../src/world/terrain.ts';
import { pickWalkablePoint } from '../src/world/pickWalkable.ts';
import { circleBoundary, PARK_BOUNDARY, type ParkBoundary } from '../src/world/boundary.ts';
import {
  CAMERA_PITCH_DEGREES,
  HOTEL_PLAY_RADIUS,
  PLAYER_MAX_SPEED,
} from '../src/core/constants.ts';
import { PLAYER_PUT_DOWN } from '../src/entities/Player.ts';
import { LOBBY, mezzanineWalkConnectors } from '../src/world/hotel/layout.ts';
import { CEILING_SUFFIX } from '../src/world/ceilings.ts';

const failures: string[] = [];
const check = (ok: boolean, what: string): void => {
  console.log(`${ok ? '  ok ' : 'FAIL '} ${what}`);
  if (!ok) failures.push(what);
};

const park = buildHeadlessPark();

// The lobby's own play bounds, exactly as `Hotel.boundTo` sets them.
const lobbyBounds = circleBoundary(HOTEL_PLAY_RADIUS, LOBBY.originX, LOBBY.originZ);

// Her own lattice (`playerNavGrid`'s body and connectors), on the park's
// physics world, bounded by the lobby.
const navGrid = new NavGrid(park.world.physics, PLAYER_PUT_DOWN, lobbyBounds, park.world.routeConnectors);

// ---------------------------------------------------------------- the plan
// Everything below is derived from LOBBY's own declaration. If a flight
// moves, these move with it; nothing here can go stale.
const plan = LOBBY.mezzanine;
if (!plan) throw new Error('the lobby no longer declares a mezzanine — retire or rewrite this probe');
const world = (x: number, z: number): { x: number; z: number } => ({
  x: LOBBY.originX + x,
  z: LOBBY.originZ + z,
});

// The flights' walk paths — the same derivation `Hotel.buildMezzanine`
// registers, asked of the same owner. Two curves then the straight flight.
const paths = mezzanineWalkConnectors(plan);
if (paths.length !== 3) throw new Error(`expected 3 stair walk paths, got ${paths.length}`);
const curveMouths = paths.slice(0, 2).map((path) => {
  const p = path[0];
  if (!p) throw new Error('empty curve walk path');
  return world(p.x, p.z);
});
// "Via the straight flight" is membership of the flight's own plan rectangle,
// not proximity to its connector endpoint: the 3.6 m flight is wide enough
// that the (cell, level) lattice can climb its ramp slices in any lane
// (Decision 11 — a ramp joins its levels by being walkable, no declaration
// needed), so a route may ascend it a stride away from the declared path.
// Measured along the route's legs, not only at its waypoints: a climb straight
// up the flight is one leg, and string-pulling leaves its two waypoints on the
// landing and the gallery either side of the rectangle (#891, where the
// physics world's treads carry the route up the flight with no connector
// spliced in). A point inside the rectangle itself, no margin, counts.
const straightRect = {
  minX: plan.straight.centreX - plan.straight.walkWidth / 2,
  maxX: plan.straight.centreX + plan.straight.walkWidth / 2,
  minZ: plan.maxZ,
  maxZ: plan.straight.frontZ,
};

/** A point on the gallery deck, in the east bay, clear of nook furniture. */
const deckPoint = world(6, (plan.minZ + plan.maxZ) / 2);
/** Open lobby floor, on the room's centreline toward the front door. */
const floorPoint = world(0, LOBBY.halfZ - 4);
/** The landing's open stage, between the arch rail and the grand flight. */
const landingPoint = world(0, (plan.landing.maxZ + plan.straight.frontZ) / 2);
/** Floor just past the gallery's front balustrade, right below its edge. */
const overRail = world(6, plan.maxZ + 1.2);
/** Walk-through floor under the arch, 1.5 m in under the landing; see probe 6 for which x. */
const archZ = plan.landing.maxZ - 1.5;

const DECK_Y = plan.height;
const LANDING_Y = plan.landing.height;
const FLOOR_Y = 0;

// -------------------------------------------------------------- the router
const out = new Float32Array(MAX_ROUTE_WAYPOINTS * 2);

interface Route {
  readonly count: number;
  readonly reachedGoal: boolean;
  readonly end: { x: number; z: number };
  readonly endY: number;
  readonly viaCurveMouth: boolean;
  readonly viaStraight: boolean;
  readonly points: readonly { x: number; z: number }[];
}

function route(
  from: { x: number; z: number },
  fromY: number,
  to: { x: number; z: number },
  toY: number,
): Route {
  const count = navGrid.findRoute(from.x, from.z, fromY, to.x, to.z, toY, out);
  const endX = count > 0 ? (out[(count - 1) * 2] ?? NaN) : from.x;
  const endZ = count > 0 ? (out[(count - 1) * 2 + 1] ?? NaN) : from.z;
  let viaCurveMouth = false;
  let viaStraight = false;
  const points: { x: number; z: number }[] = [];
  const inStraight = (wx: number, wz: number, margin: number): boolean => {
    const lx = wx - LOBBY.originX;
    const lz = wz - LOBBY.originZ;
    return (
      lx >= straightRect.minX - margin &&
      lx <= straightRect.maxX + margin &&
      lz >= straightRect.minZ - margin &&
      lz <= straightRect.maxZ + margin
    );
  };
  for (let i = 0; i < count; i += 1) {
    const wx = out[i * 2] ?? NaN;
    const wz = out[i * 2 + 1] ?? NaN;
    points.push({ x: wx, z: wz });
    if (curveMouths.some((m) => Math.hypot(wx - m.x, wz - m.z) <= 1.6)) viaCurveMouth = true;
    if (inStraight(wx, wz, 0.6)) viaStraight = true;
    const previous = points[i - 1];
    if (previous && !viaStraight) {
      const length = Math.hypot(wx - previous.x, wz - previous.z);
      const samples = Math.ceil(length / 0.1);
      for (let k = 1; k < samples && !viaStraight; k += 1) {
        const t = k / samples;
        if (inStraight(previous.x + (wx - previous.x) * t, previous.z + (wz - previous.z) * t, 0)) viaStraight = true;
      }
    }
  }
  return {
    count,
    reachedGoal: navGrid.lastRouteReachedGoal,
    end: { x: endX, z: endZ },
    // The level the route itself says it ends on — never re-derived from a
    // sampler that could flatter the wrong level into looking right.
    endY: navGrid.lastRouteEndY,
    viaCurveMouth,
    viaStraight,
    points,
  };
}

/**
 * Walks a route's smoothed waypoints with her own body (`CharacterBody`, her
 * size and her rules, on the park's physics world) — the flesh of the walk,
 * not the graph of it. Returns the body's final position, or where it wedged
 * when a leg could not be finished.
 *
 * Exists because a route can be valid end-to-end while a *leg* of it is
 * unwalkable: the lattice crossed the grand flight's unstamped flank
 * sideways, so the route stepped onto the flight from the landing beside it
 * instead of climbing it, and the live walk ground against the gallery rail
 * at 3.84 m for ever, seeking a 5.44 m waypoint (9 Aug 2026). Every route
 * probe above stayed green through that, because they ask where a route
 * *ends* and never whether its legs can be *walked*.
 */
function walkRoute(
  from: { x: number; z: number },
  fromY: number,
  r: Route,
): { x: number; z: number; y: number; wedgedAt: number } {
  const dt = 1 / 60;
  const physics = park.world.physics;
  const body = new CharacterBody(physics, { radius: PLAYER_PUT_DOWN.radius, height: PLAYER_PUT_DOWN.height }, 'check:nav-routes walk');
  try {
    const start = body.floorBelow(from.x, fromY + 1, from.z, 3);
    if (!start) return { x: from.x, z: from.z, y: NaN, wedgedAt: 0 };
    body.place(start.x, start.y, start.z);
    let wedgedAt = -1;
    for (let leg = 0; leg < r.points.length; leg += 1) {
      const wp = r.points[leg]!;
      let arrived = false;
      for (let step = 0; step < 60 * 12; step += 1) {
        const dx = wp.x - body.feet.x;
        const dz = wp.z - body.feet.z;
        const planar = Math.hypot(dx, dz);
        if (planar < 0.4) {
          arrived = true;
          break;
        }
        const speed = Math.min(PLAYER_MAX_SPEED, planar / dt);
        body.velocity.set((dx / planar) * speed, 0, (dz / planar) * speed);
        body.move(dt);
        physics.step(dt);
      }
      if (!arrived) {
        wedgedAt = leg;
        break;
      }
    }
    return { x: body.feet.x, z: body.feet.z, y: body.feet.y, wedgedAt };
  } finally {
    body.dispose();
  }
}

function assertRoute(
  label: string,
  r: Route,
  to: { x: number; z: number },
  toY: number,
  via: { curve?: boolean; straight?: boolean },
): void {
  const planarGap = Math.hypot(r.end.x - to.x, r.end.z - to.z);
  const verticalGap = Math.abs(r.endY - toY);
  check(
    r.count > 0 && planarGap <= 1.6,
    `${label}: route ends ${planarGap.toFixed(2)} m planar from the target (waypoints: ${r.count})`,
  );
  check(
    verticalGap <= 0.62,
    `${label}: route ends ${verticalGap.toFixed(2)} m vertical from the target's level`,
  );
  if (via.curve) check(r.viaCurveMouth, `${label}: route passes a curve's floor mouth`);
  if (via.straight) {
    check(r.viaStraight, `${label}: route passes the straight flight (the multi-hop)`);
  }
}

console.log('— level-aware tap routes, measured on the built imperial lobby —');

// 1. Floor → gallery: the multi-hop up, through a curve AND the grand flight.
assertRoute(
  'floor → gallery',
  route(floorPoint, FLOOR_Y, deckPoint, DECK_Y),
  deckPoint,
  DECK_Y,
  { curve: true, straight: true },
);

// 2. Gallery → floor: Jim's exact report, two flights down.
assertRoute(
  'gallery → floor',
  route(deckPoint, DECK_Y, floorPoint, FLOOR_Y),
  floorPoint,
  FLOOR_Y,
  { curve: true, straight: true },
);

// 3. Floor → landing: one hop, ending on the intermediate level.
assertRoute(
  'floor → landing',
  route(floorPoint, FLOOR_Y, landingPoint, LANDING_Y),
  landingPoint,
  LANDING_Y,
  { curve: true },
);

// 4. Gallery → floor just over the rail: must go the long way round.
assertRoute(
  'gallery → floor over the rail',
  route(deckPoint, DECK_Y, overRail, FLOOR_Y),
  overRail,
  FLOOR_Y,
  { curve: true, straight: true },
);

// 4b. **The route's legs are walkable flesh.** The live repro: a tap on the
// gallery's east lane beside the grand flight. The route was valid — and its
// smoothed chord cut across the landing beside the flight's ramp, wedging the
// walk against the gallery rail at 3.84 m (see `walkRoute`'s header). So the
// smoothed waypoints are *walked*, by her own body on the physics world, and
// the body must genuinely arrive on the gallery. Proven red by taking
// `navStamped` off the grand flight's flanks: wedged on leg 18 at
// (2.8, 3.84, −5.7) local, exactly the live symptom.
//
// z is `plan.maxZ - 1.6` rather than a bare literal — this file's own header
// promises every coordinate is derived from the lobby's plan, and a literal
// here (found as −9.2, once `LOBBY_FOYER_GROWTH` moved the gallery 7 m north)
// is exactly the "two definitions" trap CLAUDE.md warns about: it drifted out
// from under the real gallery silently until this probe wedged on the stale
// spot instead of the real east lane.
{
  const eastLane = world(2.9, plan.maxZ - 1.6);
  const r = route(floorPoint, FLOOR_Y, eastLane, DECK_Y);
  const walked = walkRoute(floorPoint, FLOOR_Y, r);
  const planar = Math.hypot(walked.x - eastLane.x, walked.z - eastLane.z);
  check(
    walked.wedgedAt === -1 && planar <= 1.0 && Math.abs(walked.y - DECK_Y) <= 0.62,
    `walking the floor → gallery-east route arrives (body at (${(walked.x - LOBBY.originX).toFixed(1)}, ` +
      `${walked.y.toFixed(2)}, ${(walked.z - LOBBY.originZ).toFixed(1)}) local` +
      `${walked.wedgedAt >= 0 ? `, wedged on leg ${walked.wedgedAt}` : ''})`,
  );
}

// What a tap's pick asks for the floor under a point: her lattice's own floors,
// as `TapNavigator` asks it.
const floors = (x: number, z: number, y: number): number => navGrid.floorBelow(x, z, y);

// A tap ray exactly as the game casts one: backed out along the iso camera's
// own offset, aimed at the target.
function isoRayAt(target: Vector3): Ray {
  const pitch = (CAMERA_PITCH_DEGREES * Math.PI) / 180;
  const back = new Vector3(1, Math.tan(pitch) * Math.SQRT2, 1).normalize().multiplyScalar(60);
  const origin = target.clone().add(back);
  return new Ray(origin, target.clone().sub(origin).normalize());
}

// 5. The pick: an iso-camera ray at the deck's visible top must land on it.
{
  const target = new Vector3(deckPoint.x, DECK_Y, deckPoint.z);
  const hit = new Vector3();
  // Infinity: the lobby is an open-topped room, everything in it is visible.
  const found = pickWalkablePoint(isoRayAt(target), floors, Infinity, hit);
  check(
    found && Math.abs(hit.y - DECK_Y) <= 0.62 && Math.hypot(hit.x - deckPoint.x, hit.z - deckPoint.z) <= 1.2,
    `pick from the floor lands on the gallery's top (hit ${found ? `(${hit.x.toFixed(1)}, ${hit.y.toFixed(2)}, ${hit.z.toFixed(1)})` : 'nothing'}, wanted y ≈ ${DECK_Y})`,
  );
}

// 6. The pick sees through the arch: a ray at the walk-through floor visible
// under the landing lands on that floor, not on the landing's front edge
// 3.84 m above it. The ray genuinely passes through the archway (it enters
// below the soffit); only the pick's own march could get this wrong, and
// did — the unbounded version answered y = 3.84 here.
//
// Which ray is *through* the arch is asked of the drawn world, not assumed:
// the east curve's balustrade stands between the camera and the arch's
// middle, and its rail is drawn (and solid, #891) — a ray at x = 0 meets the
// rail at 3.96 m before it reaches the arch, so its pick rightly stops on the
// rail. The target is the first point across the arch, from the middle
// westward (away from the camera's side), whose ray's first meeting with
// anything solid is the floor under the landing; finding none is a failure
// of the probe, not a pass. The lobby's ceiling (`world/ceilings.ts`) is
// solid and not drawn — the camera looks into the room through it — so a
// ray passes it.
{
  const physics = park.world.physics;
  const firstHit = (ray: Ray): { y: number; x: number; z: number } | null => {
    let best: { toi: number; y: number; x: number; z: number } | null = null;
    physics.world.intersectionsWithRay(new physics.R.Ray(ray.origin, ray.direction), 200, true, (h) => {
      if (physics.infoOf(h.collider)?.what.endsWith(CEILING_SUFFIX)) return true;
      if (!best || h.timeOfImpact < best.toi) {
        const at = ray.origin.clone().addScaledVector(ray.direction, h.timeOfImpact);
        best = { toi: h.timeOfImpact, x: at.x, y: at.y, z: at.z };
      }
      return true;
    });
    return best;
  };
  let target: Vector3 | null = null;
  const tried: string[] = [];
  for (let lx = 0; lx >= plan.landing.minX / 2; lx -= 0.5) {
    const candidate = new Vector3(world(lx, archZ).x, 0, world(lx, archZ).z);
    const meets = firstHit(isoRayAt(candidate));
    tried.push(`x=${lx}: ${meets ? meets.y.toFixed(2) : 'nothing'}`);
    if (meets && Math.abs(meets.y - FLOOR_Y) <= 0.05 && Math.hypot(meets.x - candidate.x, meets.z - candidate.z) <= 0.1) {
      target = candidate;
      break;
    }
  }
  check(target !== null, `CONTROL: a ray from the camera reaches the floor under the arch with nothing in its way (first solid met, by target x local: ${tried.join(', ')})`);
  if (target) {
    const hit = new Vector3();
    const found = pickWalkablePoint(isoRayAt(target), floors, Infinity, hit);
    check(
      found && Math.abs(hit.y - FLOOR_Y) <= 0.3 && Math.hypot(hit.x - target.x, hit.z - target.z) <= 1.2,
      `pick through the arch lands on the walk-through floor at x = ${(target.x - LOBBY.originX).toFixed(1)} local (hit ${found ? `(${hit.x.toFixed(1)}, ${hit.y.toFixed(2)}, ${hit.z.toFixed(1)})` : 'nothing'}, wanted y ≈ 0)`,
    );
  }
}

// ---------------------------------------------------------- the boundary band
//
// `NavGrid` blocks the boundary band by stamping `outline()`'s segments at
// the walker's radius rather than asking `distanceToEdge` per cell (189 ms of
// every lattice build, measured). That rewrite decides where a child may
// walk, so it is held to the per-cell rule here on every run: a lattice on a
// world of bare ground (the planet's cap, nothing standing on it), every cell
// centre (the lattice's own,
// via `forEachCellCentre` — a re-derived layout compared different points and
// reported 104 phantom disagreements once), against
// `!contains || distanceToEdge < walkerRadius`. Exact on the park's spline,
// whose outline IS the table `distanceToEdge` reads; on a circle boundary the
// outline is an inscribed 512-gon, so a cell may legitimately fall within
// r(1 - cos(pi/512)) of the radius on the other side — 0.57 mm at r = 30 —
// and only a disagreement outside that chord error is a fault.
{
  const bandCases: { name: string; boundary: ParkBoundary; tolerance: number }[] = [
    { name: 'park spline', boundary: PARK_BOUNDARY, tolerance: 0 },
    {
      name: 'circle r=30',
      boundary: circleBoundary(30),
      tolerance: 30 * (1 - Math.cos(Math.PI / 512)),
    },
  ];
  for (const { name, boundary, tolerance } of bandCases) {
    const bare = new Physics();
    const ground = capMesh(boundary.extent, 4, 8);
    bare.addStatic(bare.R.ColliderDesc.trimesh(ground.vertices, ground.indices), 'ground');
    const grid = new NavGrid(bare, PLAYER_PUT_DOWN, boundary);
    const radius = PLAYER_PUT_DOWN.radius;
    let cells = 0;
    let blockedByRule = 0;
    const bad: string[] = [];
    grid.forEachCellCentre((x, z, blocked) => {
      cells += 1;
      const d = boundary.distanceToEdge(x, z);
      const ruleBlocked = !boundary.contains(x, z) || d < radius;
      if (ruleBlocked) blockedByRule += 1;
      if (ruleBlocked !== blocked && Math.abs(d - radius) > tolerance) {
        bad.push(`(${x.toFixed(2)}, ${z.toFixed(2)}) d=${d.toFixed(4)} rule=${ruleBlocked} lattice=${blocked}`);
      }
    });
    bare.dispose();
    const verdict = bad.length === 0 && cells > 0 && blockedByRule > 0;
    console.log(
      `  ${verdict ? 'ok  ' : 'FAIL'} boundary band, ${name}: ${cells} cell centres, ${blockedByRule} blocked by the ` +
        `per-cell rule, ${bad.length} disagree beyond ${tolerance.toFixed(4)} m` +
        (bad.length > 0 ? ` — first: ${bad.slice(0, 3).join('; ')}` : ''),
    );
    if (!verdict) {
      failures.push(
        cells === 0 || blockedByRule === 0
          ? `boundary band (${name}): the control saw nothing (${cells} cells, ${blockedByRule} blocked) — it cannot be trusted green`
          : `boundary band (${name}): ${bad.length} cell(s) differ from the per-cell rule: ${bad.slice(0, 3).join('; ')}`,
      );
    }
  }
}

if (failures.length > 0) {
  console.error(`\ncheck:nav-routes — ${failures.length} failure(s):`);
  for (const f of failures) console.error(`  · ${f}`);
  process.exit(1);
}
console.log('\ncheck:nav-routes — all green');
