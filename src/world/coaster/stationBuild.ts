import { Vector3, type Group, type Mesh } from 'three';
import { createCruiserStation } from '../../art/models/cruiserStation';
import type { Physics } from '../../physics/Physics';
import { stairRampCollider, type StairPoint } from '../../physics/stairRamp';
import { isBentOntoSphere, unwarpFromSphere, warpToSphere } from '../geo/warp';
import { standOnSphere } from '../terrain';
import {
  FLIGHT_RISERS,
  FLIGHTS_Z0,
  FLIGHTS_Z1,
  LANDING_Y,
  LANDING_Z1,
  LOWER_FLIGHT_X1,
  UPPER_FLIGHT_X0,
  stationFloorAt,
  type CruiserStationPose,
} from './cruiserStation';
import { STATION_HEIGHT, STATION_PLATFORM_OUTER_X, STATION_STAIR_TREAD } from './cruiserStationDimensions';
import type { CoasterRoute } from './route';

/** The staircase's node in the model: drawn only — her body climbs ramps ({@link stairRamps}). */
const STAIRS = 'cs-stairs';
/** The deck's node: the upper flight's ramp arrives at its drawn nose. */
const DECK = 'cs-deck';

/**
 * **The Sky Cruiser's station, standing where its pose says** — the Blender
 * model (`art/models/cruiserStation.ts`) turned and, for a station on the
 * other hand, mirrored; stood on the planet; and solid as drawn.
 *
 * Its deck is the track's own height at the stop: the model's origin goes
 * {@link STATION_HEIGHT} under the rail where the cart stops, so the deck she
 * steps off and the cart's floor are one number (`cruiserStationDimensions.ts`)
 * whatever the ground does between the track and the station.
 *
 * Everything she can touch but the stairs is solid from its own drawn
 * triangles — deck, posts, every rail and newel, the roof she would bump her
 * head on jumping, the sign's board (CLAUDE.md, "anything that looks solid
 * must be solid"). The sign's letters are drawn only: they stand on the roof.
 * The stairs are drawn as treads and climbed as ramps (Jim, 17 Dec 2026:
 * *"walking up stairs is slow and awkward, maybe we need to model them for
 * physics as slopes instead, and just render stairs"*).
 */
export function buildCruiserStation(physics: Physics, route: CoasterRoute, pose: CruiserStationPose): Group {
  const model = createCruiserStation(pose.mirrored);
  const rail = route.pointAt(pose.at, new Vector3());
  model.root.position.set(pose.x, rail.y - STATION_HEIGHT, pose.z);
  model.root.rotation.y = pose.yaw;
  standOnSphere(model.root);
  const stairs = model.solidParts.find((part) => part.name === STAIRS);
  const deck = model.solidParts.find((part) => part.name === DECK);
  if (!stairs) throw new Error(`cruiserStation: no '${STAIRS}' to climb`);
  if (!deck) throw new Error(`cruiserStation: no '${DECK}' to climb to`);
  physics.ownedBy('sky cruiser', () => {
    physics.solid(
      model.solidParts.filter((part) => part !== stairs),
      'mesh',
      'sky cruiser station',
    );
    stairRamps(physics, model.root, stairs, deckNose(deck), pose.mirrored);
  });
  return model.root;
}

/**
 * **One ramp per flight, and the landing between them as a block**, for her
 * body: each flight the convex hull of its treads (`physics/stairRamp.ts`),
 * its foot one tread out on what it climbs from and its top at the edge of
 * what it climbs to, so its top face is one slope over every tread's nose.
 *
 * The treads are the station frame's own (`stationFloorAt`, the one owner of
 * the staircase's shape; the Blender build lays the same cells), taken down to
 * the bottom of the drawn stairs, which stand on the ground: so a ramp is solid
 * underneath, as the drawn stairs are, and nothing gets under a flight. Each
 * point goes where the drawing's own vertices went — mirrored with the model,
 * bent onto the planet with it (`warpToSphere`, as `bendOntoSphere` bends the
 * mesh), and stood with its root.
 */
/**
 * **How far along the track the deck's drawn edge reaches over the upper
 * flight**, in the station's own frame: the deck runs a few centimetres over
 * the top step (`art/blend/cruiser_station_build.py`), so the ramp's top is
 * there and not at the flights' start — ended short of it, the deck's edge
 * stood 3 cm proud of the ramp (seed 5, probed). Read off the drawing, unbent.
 */
function deckNose(deck: Mesh): number {
  const position = deck.geometry.getAttribute('position');
  const bent = isBentOntoSphere(deck.geometry);
  const point = new Vector3();
  let nose = -Infinity;
  for (let i = 0; i < position.count; i += 1) {
    point.fromBufferAttribute(position, i);
    if (bent) unwarpFromSphere(point, point);
    nose = Math.max(nose, point.z);
  }
  return nose;
}

function stairRamps(physics: Physics, root: Group, stairs: Mesh, deckNoseZ: number, mirrored: boolean): void {
  root.updateMatrixWorld(true);
  const bent = isBentOntoSphere(stairs.geometry);
  stairs.geometry.computeBoundingBox();
  const bottom = stairs.geometry.boundingBox!.min.y;
  const at = (x: number, y: number, z: number): StairPoint => {
    const local = new Vector3(mirrored ? -x : x, y, z);
    if (bent) warpToSphere(local, local);
    return root.localToWorld(local);
  };
  const options = bent ? ({ warped: true } as const) : {};

  // Both flights over the same run along the track: the lower climbs +Z from
  // the ground to the landing, the upper −Z from the landing to the deck.
  const treads: number[] = [];
  for (let i = 0; i < FLIGHT_RISERS; i += 1) treads.push(FLIGHTS_Z0 + i * STATION_STAIR_TREAD);
  const flights = [
    { x0: STATION_PLATFORM_OUTER_X, x1: LOWER_FLIGHT_X1, footZ: FLIGHTS_Z0 - STATION_STAIR_TREAD, footY: 0, topZ: FLIGHTS_Z1, topY: LANDING_Y },
    { x0: UPPER_FLIGHT_X0, x1: STATION_PLATFORM_OUTER_X, footZ: FLIGHTS_Z1 + STATION_STAIR_TREAD, footY: LANDING_Y, topZ: deckNoseZ, topY: STATION_HEIGHT },
  ];
  for (const { x0, x1, footZ, footY, topZ, topY } of flights) {
    const drawn: StairPoint[] = [];
    for (let i = 0; i + 1 < treads.length; i += 1) {
      const z0 = treads[i]!;
      const z1 = treads[i + 1]!;
      const top = stationFloorAt((x0 + x1) / 2, (z0 + z1) / 2);
      for (const x of [x0, x1]) for (const z of [z0, z1]) for (const y of [bottom, top]) drawn.push(at(x, y, z));
    }
    physics.addStatic(
      stairRampCollider(physics.R, {
        drawn,
        foot: [at(x0, footY, footZ), at(x1, footY, footZ)],
        top: [at(x0, topY, topZ), at(x1, topY, topZ)],
      }),
      'sky cruiser stairs',
      options,
    );
  }
  // The landing, flat, the width of both flights.
  const corners: number[] = [];
  for (const x of [UPPER_FLIGHT_X0, LOWER_FLIGHT_X1]) {
    for (const z of [FLIGHTS_Z1, LANDING_Z1]) {
      for (const y of [bottom, LANDING_Y]) {
        const p = at(x, y, z);
        corners.push(p.x, p.y, p.z);
      }
    }
  }
  const landing = physics.R.ColliderDesc.convexHull(new Float32Array(corners));
  if (!landing) throw new Error('cruiserStation: the landing has no volume');
  physics.addStatic(landing, 'sky cruiser landing', options);
}
