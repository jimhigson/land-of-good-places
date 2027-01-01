import { Vector3, type Object3D, type WebGLRenderer } from 'three';
import { CAMERA_FACING_YAW, CAMERA_PITCH_DEGREES } from '../core/constants';
import { createCatBus } from '../world/entrance/catBus';
import { createHotAirBalloon } from '../art/models/hotAirBalloon';
import { createPicnicPiece } from '../art/models/picnicArea';
import { createOwnCart } from '../world/railRace/RailRace';
import { createThreeBalls } from '../world/building/BallPit';
import type { World } from '../world/World';
import type { AnchorId } from '../world/anchors';
import { FRONT_VIEW, renderModelIcon, type BatchedSources, type ModelIcon, type ModelIconView } from './modelIcon';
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
 * **A thing that is barely there from the front is drawn as the game sees it.**
 * The dodgems' arena or the water-fight pools, in a level front
 * elevation, are a strip a few pixels high: their whole look is on top. A
 * picture less than this share as tall as it is wide is drawn again from the
 * park camera's own tilt (`CAMERA_PITCH_DEGREES`) — the angle she sees it
 * from in the game. Measured off the level pictures: the water fight 0.06, the
 * dodgems 0.32, the Skyride's deck 0.32; the flattest building, the cat bus
 * side on, 0.42.
 */
export const FLAT_FROM_THE_FRONT = 0.35;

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

/** A big ride's car or log, from over its front corner, whichever way it stands on its track. */
const VEHICLE_VIEW: ModelIconView = { yaw: 0.85, pitch: 0.42, frame: 'model' };

/** The Rail Race's cart, further round and from higher: into its open tub, its four dark wheels in two pairs. */
const RACE_CART_VIEW: ModelIconView = { yaw: 1.1, pitch: 0.55, frame: 'model' };

export interface MapModel {
  readonly root: Object3D;
  readonly view: ModelIconView;
  /** Lets go of a model built only to be pictured; nothing for one standing in the park. */
  dispose(): void;
}

const keep = (): void => {};

const _side = new Vector3();

/**
 * **A train station, square to its platform**, on whichever long side the
 * park camera is on (`frame: 'model'`; the station's own +Z runs along the
 * track, so its long sides are ±X). A station turns with the track, so from
 * the camera's bearing alone half of them are seen end on — a canopy's edge
 * and two posts — which is what Jim found: *"the train station looks nothing
 * like in the game."*
 */
function squareToPlatform(root: Object3D): ModelIconView {
  root.updateWorldMatrix(true, false);
  _side.set(1, 0, 0).transformDirection(root.matrixWorld);
  const towardCamera = _side.x * Math.sin(CAMERA_FACING_YAW) + _side.z * Math.cos(CAMERA_FACING_YAW);
  return { yaw: towardCamera >= 0 ? Math.PI / 2 : -Math.PI / 2, pitch: MAP_PICTURE_PITCH, frame: 'model' };
}

/** The model a feature's picture is made from, or `null` if the park has none for it. */
export function mapModelOf(world: World, feature: MapFeature): MapModel | null {
  const live = (root: Object3D | null | undefined): MapModel | null =>
    root ? { root, view: PARK_VIEW, dispose: keep } : null;
  switch (feature.kind) {
    case 'castle':
    case 'anchor':
      // The rollercoaster and the log flume (#1073), as what she rides in: a whole track is a few hairlines this small.
      for (const ride of world.thrillRides) if (ride.name === feature.id) return { root: ride.vehicle, view: VEHICLE_VIEW, dispose: keep };
      if (feature.id === 'ballPit') {
        const balls = createThreeBalls();
        return { root: balls.root, view: FRONT_VIEW, dispose: () => balls.dispose() };
      }
      return live(world.anchorPlots.getGroup(feature.id as AnchorId));
    case 'stall':
      if (feature.id === 'facePaint') return live(world.facePaintStall.group);
      if (feature.id === 'keychain') return live(world.keychainShop.group);
      if (feature.id === 'chips') return live(world.chipStall.group);
      return live(world.stalls.group.getObjectByName(`stall:${feature.id}`));
    case 'ride':
      if (feature.id === 'railRace') {
        // One of its carts (Jim, 27 December 2026: *"a cart from that race, not the stairs"*).
        const cart = createOwnCart();
        return { root: cart.root, view: RACE_CART_VIEW, dispose: () => cart.dispose() };
      }
      if (feature.id === 'hotAirBalloon') {
        // Pictured as built, like the cat bus: the park's own balloon spends
        // half its time up in the sky, away from the deck the map marks.
        const balloon = createHotAirBalloon();
        return { root: balloon.root, view: PARK_VIEW, dispose: () => balloon.dispose() };
      }
      // Its sign, with the bursts on it: the tables themselves are a few brown lines this small.
      if (feature.id === 'fireworks') return { root: createPicnicPiece('sign'), view: { yaw: 0, pitch: MAP_PICTURE_PITCH }, dispose: keep };
      return live(world.coaster.group.getObjectByName('skyCruiser:station'));
    case 'fountain':
      return live(world.fountain.group);
    case 'station': {
      const station = world.train.stations.find((each) => `station:${each.name}` === feature.id);
      return station ? { root: station.group, view: squareToPlatform(station.platforms[0].group), dispose: keep } : null;
    }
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

/**
 * **A feature's picture, from its real model** — level from its front, or,
 * for a thing that is barely there from the front, from the park camera's own
 * tilt ({@link FLAT_FROM_THE_FRONT}). `null` when the park has no model for it.
 * A model built only to be pictured is let go of afterwards.
 */
export function mapPictureOf(
  world: World,
  feature: MapFeature,
  renderer: WebGLRenderer,
  size: number,
  batched: (root: Object3D) => BatchedSources,
): ModelIcon | null {
  const model = mapModelOf(world, feature);
  if (!model) return null;
  try {
    const options = { size, batched: batched(model.root) };
    const level = renderModelIcon(renderer, model.root, { ...options, view: model.view });
    if (!level || level.canvas.height >= level.canvas.width * FLAT_FROM_THE_FRONT) return level;
    const pitch = (CAMERA_PITCH_DEGREES * Math.PI) / 180;
    return renderModelIcon(renderer, model.root, { ...options, view: { ...model.view, pitch } }) ?? level;
  } finally {
    model.dispose();
  }
}
