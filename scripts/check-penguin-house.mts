/**
 * **`check:penguin-house`: feeding time can be won and only by feeding all six,
 * and nobody can get stuck in there.** Built from the room itself
 * (`world/penguinHouse/room.ts`) in a physics world of its own.
 */
import './headless-canvas.mjs';
import { Box3, BoxGeometry, Group, Mesh, Vector3 } from 'three';
import { Rng } from '../src/core/mathUtils.ts';
import { SECRETS } from '../src/state/secrets.ts';
import { PENGUIN_HOUSE_IN_PARK } from '../src/world/penguinHouse/dimensions.ts';
import { gameStore } from '../src/state/store.ts';
import { quietly } from './park-harness.mts';
import { RealPlayer } from './realPlayer.mts';
import { Physics } from '../src/physics/Physics.ts';
import { FeedingGame } from '../src/world/penguinHouse/feedingGame.ts';
import { PENGUIN_ARRIVAL, PENGUIN_FLOOR_Y, PENGUIN_ORIGIN_X, PENGUIN_ORIGIN_Z, PENGUIN_ROOM_RADIUS, SLIDE_TOP_SPOT, amongPenguins, fenceZ, inWater, gripAt, poolDepth, slidePath, toPicture, toRoom } from '../src/world/penguinHouse/layout.ts';
import { mirrorRime, RIME_FROM } from '../src/world/penguinHouse/rime.ts';
import { WATER_BOX } from '../src/world/penguinHouse/water.ts';
