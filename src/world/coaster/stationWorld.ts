import { Vector3 } from 'three';
import { KID_HEIGHT } from '../../art/models/kidHeight';
import { PLAYER_RADIUS } from '../../core/constants';
import type { Physics } from '../../physics/Physics';
import { EXIT_INSIDE_EDGE, PARK_BOUNDARY } from '../boundary';
import { isOnPath } from '../pathGraph';
import { terrainHeight } from '../terrain';
import type { Bridge } from '../train/bridges';
import { cruiserClearanceForPoints } from './clearance';
import type { CoasterRoute } from './route';
import type { StationRoute, StationWorld } from './cruiserStation';

/**
 * **What the station planner asks, answered by the world as it stands** — one
 * owner, so the ride's own search (`Coaster`, in a fresh solve) and the one-off
 * that placed the checked-in parks' stations (`scripts/place-cruiser-station.mts`,
 * against the finished park) ask the same questions.
 *
 * Clear ground is the physics world's (`Physics.groundClear`: every solid built
 * so far) and the bridges' own footprints, exactly as the pylons ask.
 */
export function stationWorld(physics: Physics, bridges: readonly Bridge[]): StationWorld {
  return {
    isClear: (x, z, radius, height) =>
      physics.groundClear(x, z, radius, height) && !bridges.some((bridge) => bridge.footprintNear(x, z, radius)),
    blockerAt: (x, z, radius, height) => {
      const names = (physics.groundBlockers(x, z, radius, height) ?? []).map((c) => physics.infoOf(c)?.what ?? 'an unnamed solid');
      if (bridges.some((bridge) => bridge.footprintNear(x, z, radius))) names.push('a bridge');
      return names.length > 0 ? names.join(', ') : 'no ground';
    },
    solidUnder: (x, z, radius, height) => {
      const solid = physics.groundBlockers(x, z, radius, height)?.find((c) => !c.isSensor());
      return solid ? (physics.infoOf(solid)?.what ?? 'an unnamed solid') : null;
    },
    onPath: (x, z, margin) => isOnPath(x, z, margin),
    inPark: (x, z) => PARK_BOUNDARY.distanceToEdge(x, z) >= EXIT_INSIDE_EDGE,
    groundAt: (x, z) => terrainHeight(x, z),
    kidHeight: KID_HEIGHT,
    kidRadius: PLAYER_RADIUS,
  };
}

/** The route, as the planner reads it: fresh vectors, never the route's shared scratch. */
export function stationRoute(route: CoasterRoute): StationRoute {
  return {
    stationDistance: route.stationDistance,
    pointAt: (distance) => route.pointAt(distance, new Vector3()),
    tangentAt: (distance) => route.tangentAt(distance),
    clearanceAt: (distance) => route.clearanceAt(distance),
    envelopeGap: (points, radius) => cruiserClearanceForPoints(route, points, radius),
  };
}
