import type { Object3D } from 'three';
import { CAMERA_FACING_YAW } from '../core/constants';
import { createCatBus } from '../world/entrance/catBus';
import type { World } from '../world/World';
import type { AnchorId } from '../world/anchors';
import type { ModelIconView } from './modelIcon';
import type { MapFeature } from './parkMapContent';

/**
 * **Which real model each picture on the park map is of** (Jim, 19 December
 * 2026: *"a flat version of the real model is perfect … In particular, the
 * train station looks nothing like in the game."*).
 *
 * A join and nothing else: each feature, by id, to the group the park itself
 * drew it in, asked of that group's owner. The picture is then made from that
 * group by `modelIcon.ts`, so what the map shows is what the park draws — a
 * station's new sign is on the map's station the day it is on the platform.
 */

/**
 * The tilt down onto every building, in radians: level, so each picture is a
 * flat front elevation (*"an orthographic projection taken from the front"*).
 */
export const MAP_PICTURE_PITCH = 0;

/**
 * **From where the park camera looks** (`CAMERA_FACING_YAW`), in the world's
 * frame: the side of each thing a child sees in the game. Every sign and
 * counter in the park is built facing it (#269), and the map is turned to it
 * (#925), so a picture's front is the front she knows, the right way round.
 */
const PARK_VIEW: ModelIconView = { yaw: CAMERA_FACING_YAW, pitch: MAP_PICTURE_PITCH, frame: 'world' };

/**
 * The cat bus, side on from its door side (its own −X, where `catBus.ts` hangs
 * the door): the bus a child climbs off. It is not in the park most of the
 * time, so it is pictured as built rather than as parked.
 */
const BUS_VIEW: ModelIconView = { yaw: -Math.PI / 2, pitch: MAP_PICTURE_PITCH, frame: 'model' };

export interface MapModel {
  readonly root: Object3D;
  readonly view: ModelIconView;
  /** Lets go of a model built only to be pictured; nothing for one standing in the park. */
  dispose(): void;
}

const keep = (): void => {};

/** The model a feature's picture is made from, or `null` if the park has none for it. */
export function mapModelOf(world: World, feature: MapFeature): MapModel | null {
  const live = (root: Object3D | null | undefined): MapModel | null =>
    root ? { root, view: PARK_VIEW, dispose: keep } : null;
  switch (feature.kind) {
    case 'castle':
    case 'anchor':
      return live(world.anchorPlots.getGroup(feature.id as AnchorId));
    case 'stall':
      if (feature.id === 'facePaint') return live(world.facePaintStall.group);
      if (feature.id === 'keychain') return live(world.keychainShop.group);
      return live(world.stalls.group.getObjectByName(`stall:${feature.id}`));
    case 'ride':
      return live(world.coaster.group.getObjectByName('skyCruiser:station'));
    case 'fountain':
      return live(world.fountain.group);
    case 'station':
      return live(world.train.stations.find((station) => `station:${station.name}` === feature.id)?.group);
    case 'gate':
      return live(world.entrance.group.getObjectByName('park-gate-arch'));
    case 'catBus': {
      const bus = createCatBus();
      return { root: bus.root, view: BUS_VIEW, dispose: () => bus.dispose() };
    }
    default:
      return null;
  }
}
