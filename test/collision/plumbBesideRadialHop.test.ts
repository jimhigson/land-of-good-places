import { describe, expect, it } from 'vitest';
import { CollisionWorld } from '../../src/world/Collision.ts';
import type { ParkBoundary } from '../../src/world/boundary.ts';
import { GROUND_SPHERE_RADIUS, MAX_FRAME_DELTA, PLAYER_RADIUS } from '../../src/core/constants.ts';
import { terrainHeight } from '../../src/world/terrain.ts';
import { JUMP_SPEED, SimPlayer, type SimOptions } from '../../scripts/playerSim.mts';

/**
 * **A hop beside a solid standing plumb sets her down where she took off**
 * (#842, seed 8's carriage 1).
 *
 * Her hop runs along the planet's up (`entities/movement/gravity.ts`), so at
 * the park's rim it leans out from the middle: up, she drifts outward; down,
 * back in. A solid standing plumb — the train's pieces and the child riding
 * in a seat, all moving boxes up the world's `y` — leans across that line. On
 * its downhill face (further from the middle) the way up presses her into it
 * and is refused; the way down is free. Taken again, every hop set her down
 * nearer the middle by what the face refused: seed 8's carriage 1, 100 m out,
 * a child riding in it at her side, a third of a metre a hop until she came
 * down beside the carriage. So what a solid refused going up is handed back
 * against the way down (`Player.flightRefused`).
 *
 * Its control goes red where it must: with the refusal taken again
 * (`flightRefusal: 'lost'`) the downhill face sets her down well short.
 */

const R = GROUND_SPHERE_RADIUS;
const DT = 1 / 60;
const GAP = 0.01;
const BOX = { halfX: 0.6, halfZ: 1.5, top: 3 } as const;

function boundless(): CollisionWorld {
  const world = new CollisionWorld();
  const edge: ParkBoundary = {
    contains: () => true,
    distanceToEdge: () => 1e6,
    area: Infinity,
    perimeter: Infinity,
    maxRadius: 1e6,
    extent: { minX: -1e6, maxX: 1e6, minZ: -1e6, maxZ: 1e6 },
    outline: () => [],
  };
  world.setPlayBounds(edge);
  return world;
}

interface Hop {
  /** How far from where she took off she was set down, in metres, against the same hop with no box. */
  setDown: number;
  /** The furthest the box ever had her from where the same hop with no box put her, in metres. */
  push: number;
  /** Frames she spent in the air: the hop happened. */
  airborne: number;
  /** She was on her feet again at the end. */
  landed: boolean;
}

/**
 * A plumb box a body's width from `atX`, on side `side` of her (+1: its
 * downhill side, further from the origin; -1: its uphill side), its top over
 * her apex; she stands on the grass `GAP` clear of it and hops straight up.
 */
function hopBeside(atX: number, side: 1 | -1, options: Pick<SimOptions, 'flightRefusal'> = {}, dt = DT): Hop {
  const ground = (x: number, z: number) => terrainHeight(x, z);
  const boxX = atX + side * (PLAYER_RADIUS + GAP + BOX.halfX);
  const top = terrainHeight(boxX, 0) + BOX.top;
  const withBox = boundless();
  withBox.addBox(boxX, 0, BOX.halfX, BOX.halfZ, 0, 0, top, false, true);
  const players = [withBox, boundless()].map((collision) => {
    const player = new SimPlayer(collision, { ground, ...options });
    player.placeOnGround(atX, 0);
    return player;
  });
  const [inIt, free] = players as [SimPlayer, SimPlayer];
  const fromX = inIt.position.x;
  const fromZ = inIt.position.z;
  for (const player of players) {
    player.verticalVelocity = JUMP_SPEED;
    player.airborne = true;
  }
  const hop: Hop = { setDown: 0, push: 0, airborne: 0, landed: false };
  for (let frame = 0; frame < 1.5 / dt; frame += 1) {
    inIt.step(dt, 0, 0, false);
    free.step(dt, 0, 0, false);
    if (inIt.airborne) hop.airborne += 1;
    hop.push = Math.max(hop.push, inIt.position.distanceTo(free.position));
  }
  hop.landed = !inIt.airborne && !free.airborne;
  // Against the free hop's own landing, so only what the box did is counted.
  hop.setDown = Math.hypot(inIt.position.x - free.position.x, inIt.position.z - free.position.z);
  // And the free hop itself comes down where it went up.
  expect(Math.hypot(free.position.x - fromX, free.position.z - fromZ)).toBeLessThan(0.002);
  return hop;
}

/** 26 degrees out: `R sin 26°`. */
const RIM = R * Math.sin((26 * Math.PI) / 180);

describe('a hop beside a plumb box, 26 degrees out', () => {
  for (const [face, side] of [['downhill', 1], ['uphill', -1]] as const) {
    it(`beside its ${face} face, sets her down where she took off`, () => {
      const hop = hopBeside(RIM, side);
      expect(hop.airborne).toBeGreaterThan(30);
      expect(hop.landed).toBe(true);
      process.stderr.write(`plumbBesideRadialHop: ${face} face, set down ${hop.setDown.toFixed(4)} m from the free hop's landing (pushed up to ${hop.push.toFixed(4)} m on the way)\n`);
      expect(hop.setDown).toBeLessThan(0.005);
    });
  }

  it('control: with what the face refused taken again on the way down, the downhill face sets her down short', () => {
    const hop = hopBeside(RIM, 1, { flightRefusal: 'lost' });
    process.stderr.write(`plumbBesideRadialHop: refusal lost, downhill face, set down ${hop.setDown.toFixed(4)} m from the free hop's landing\n`);
    expect(hop.landed).toBe(true);
    expect(hop.setDown).toBeGreaterThan(0.1);
  });

  it(`sets her down where she took off at every frame clock down to MAX_FRAME_DELTA (${Math.round(1 / MAX_FRAME_DELTA)} fps)`, () => {
    for (const dt of [MAX_FRAME_DELTA, 1 / 30, 1 / 120]) {
      const fps = Math.round(1 / dt);
      const hop = hopBeside(RIM, 1, {}, dt);
      process.stderr.write(`plumbBesideRadialHop: at ${fps} fps, downhill face, set down ${hop.setDown.toFixed(4)} m from the free hop's landing\n`);
      expect(hop.landed, `${fps} fps: landed`).toBe(true);
      expect(hop.setDown, `${fps} fps: set down`).toBeLessThan(0.01);
    }
  });

  it('control: at the origin, where nothing leans, both are clean', () => {
    for (const options of [{}, { flightRefusal: 'lost' as const }]) {
      const hop = hopBeside(0.5, 1, options);
      expect(hop.airborne).toBeGreaterThan(30);
      expect(hop.setDown).toBeLessThan(0.001);
    }
  });
});
