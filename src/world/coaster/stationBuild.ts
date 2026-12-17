import { Vector3, type Group } from 'three';
import { createCruiserStation } from '../../art/models/cruiserStation';
import type { Physics } from '../../physics/Physics';
import { standOnSphere } from '../terrain';
import type { CruiserStationPose } from './cruiserStation';
import { STATION_HEIGHT } from './cruiserStationDimensions';
import type { CoasterRoute } from './route';

/**
 * **The Sky Cruiser's station, standing where its pose says** — the Blender
 * model (`art/models/cruiserStation.ts`) turned and, for a station on the
 * other hand, mirrored; stood on the planet; and solid exactly as drawn.
 *
 * Its deck is the track's own height at the stop: the model's origin goes
 * {@link STATION_HEIGHT} under the rail where the cart stops, so the deck she
 * steps off and the cart's floor are one number (`cruiserStationDimensions.ts`)
 * whatever the ground does between the track and the station.
 *
 * Everything she can touch is one solid made from its own drawn triangles —
 * deck, every tread and the landing, the posts, every rail and newel, the roof
 * she would bump her head on jumping, the sign's board — so the staircase she
 * climbs is the staircase she sees (CLAUDE.md, "anything that looks solid must
 * be solid"). The sign's letters are drawn only: they stand on the roof.
 */
export function buildCruiserStation(physics: Physics, route: CoasterRoute, pose: CruiserStationPose): Group {
  const model = createCruiserStation(pose.mirrored);
  const rail = route.pointAt(pose.at, new Vector3());
  model.root.position.set(pose.x, rail.y - STATION_HEIGHT, pose.z);
  model.root.rotation.y = pose.yaw;
  standOnSphere(model.root);
  physics.ownedBy('sky cruiser', () => physics.solid(model.solidParts, 'mesh', 'sky cruiser station'));
  return model.root;
}
