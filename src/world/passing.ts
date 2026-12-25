import { MAX_ROUTE_WAYPOINTS, type NavGrid } from './NavGrid';
import { RouteRequest, type RouteScheduler } from './routeScheduler';
import { PassingWatch } from './visitors';

/** How much of a walk is planned again to pass somebody, metres. */
const STRETCH = 14;
/**
 * A stretch planned again may be this much longer than the one it replaces and
 * no more. Going to the edge of a path and back is well under a metre; anything
 * dearer is a way round, and stepping aside will do.
 */
const LONGER = 1.5;

/** A walk being followed: `x, z` pairs and, for her own, what `NavGrid` says of each. */
export interface FollowedRoute {
  readonly points: Float32Array;
  readonly jumps?: Uint8Array;
  readonly heights?: Float32Array;
}

/**
 * **Passing somebody on a path** (#1090): when another visitor is coming, or
 * in the way ({@link PassingWatch}), the next {@link STRETCH} metres of a walk
 * are planned again leaving them room, and joined to the rest of it. One per
 * walker — a child of the crowd (`journey.ts`), and her own tap-walk
 * (`TapNavigator`) — so the two keep the same manners.
 *
 * A short search, asked of the scheduler like any other, so it never costs a
 * frame; she walks on along the old way until it is answered. Off the paving
 * nothing is asked: there are no edges there to keep to.
 */
export class Passing {
  private readonly watch = new PassingWatch();
  private readonly request: RouteRequest;
  private asked: RouteScheduler | null = null;
  /** Waypoints of the old walk still to come after the join, and what the stretch replaced is long. */
  private after = 0;
  private replaced = 0;

  constructor(priority: number) {
    this.request = new RouteRequest(priority);
    this.request.passing = true;
  }

  /** The walk it was for is over, or was planned afresh. */
  drop(): void {
    this.asked?.cancel(this.request);
    this.asked = null;
    this.request.status = 'idle';
  }

  /**
   * One frame of a walk at waypoint `index` of `length`, from `(x, y, z)` at
   * `speed`. Returns the walk's new length, with {@link FollowedRoute} spliced
   * and to be followed from its first waypoint, or -1 to walk on as before.
   */
  step(dt: number, grid: NavGrid, routes: RouteScheduler | null, x: number, y: number, z: number, speed: number, route: FollowedRoute, length: number, index: number): number {
    const request = this.request;
    if (request.status === 'done') return this.join(x, z, route, length, index);
    if (request.pending || index >= length) return -1;
    const { points } = route;
    const dx = (points[index * 2] ?? x) - x;
    const dz = (points[index * 2 + 1] ?? z) - z;
    const leg = Math.hypot(dx, dz);
    if (leg < 1e-3 || !this.watch.due(dt, x, y, z, dx / leg, dz / leg, speed) || !grid.isPaved(x, z)) return -1;

    let left = STRETCH;
    let px = x;
    let pz = z;
    let endX = x;
    let endZ = z;
    let endY = y;
    let at = index;
    for (; at < length; at += 1) {
      // A hop is planned whole or not at all.
      if (route.jumps?.[at] === 1) return -1;
      const wx = points[at * 2] ?? px;
      const wz = points[at * 2 + 1] ?? pz;
      const long = Math.hypot(wx - px, wz - pz);
      const share = long > left ? left / long : 1;
      endX = px + (wx - px) * share;
      endZ = pz + (wz - pz) * share;
      endY += ((route.heights?.[at] ?? endY) - endY) * share;
      left -= long * share;
      if (share < 1) break;
      px = wx;
      pz = wz;
    }
    this.replaced = STRETCH - left;
    this.after = length - at;
    if (this.replaced < 2) return -1;
    if (routes) {
      this.asked = routes;
      routes.ask(request, grid, x, z, y, endX, endZ, endY);
      return -1;
    }
    request.count = grid.findRoute(x, z, y, endX, endZ, endY, request.out, false, true);
    request.reachedGoal = grid.lastRouteReachedGoal;
    request.heights.set(grid.lastRouteHeights);
    return this.join(x, z, route, length, index);
  }

  private join(x: number, z: number, route: FollowedRoute, length: number, index: number): number {
    const { request, after } = this;
    request.status = 'idle';
    this.asked = null;
    const from = length - after;
    const count = request.count;
    // Walked past the join while it was being planned, or no way through.
    if (!request.reachedGoal || count === 0 || from < index || count + after > MAX_ROUTE_WAYPOINTS) return -1;
    let long = 0;
    let px = x;
    let pz = z;
    for (let i = 0; i < count; i += 1) {
      const wx = request.out[i * 2] ?? px;
      const wz = request.out[i * 2 + 1] ?? pz;
      long += Math.hypot(wx - px, wz - pz);
      px = wx;
      pz = wz;
    }
    if (long > this.replaced + LONGER) return -1;
    route.points.copyWithin(count * 2, from * 2, length * 2);
    route.points.set(request.out.subarray(0, count * 2));
    if (route.jumps) {
      route.jumps.copyWithin(count, from, length);
      route.jumps.fill(0, 0, count);
    }
    if (route.heights) {
      route.heights.copyWithin(count, from, length);
      route.heights.set(request.heights.subarray(0, count));
    }
    return count + after;
  }
}
