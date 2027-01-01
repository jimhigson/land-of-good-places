import { beforeAll, describe, expect, it } from 'vitest';
import type { Player } from '../../src/entities/Player';
import type { ParkBoundary } from '../../src/world/boundary';
import type { ArrivalSequence } from '../../src/world/entrance/ArrivalSequence';

/**
 * **Two players and the cat bus**: both ride in, step off one after the other
 * through the gate, and are each standing inside the park, apart, with her
 * controls, when the arrival lets them go: sat through, and let go at any
 * moment of it. And with no bus, a second child is never put down outside
 * the park's edge.
 *
 * Headless: the real `ArrivalSequence` and two real `Player`s on open ground
 * (the park's own ground round the gate, with nothing on it), stepped as `World.update` steps
 * them. Every park module is imported after the checked-in park is offered
 * (`test/lazy/castleDoor.test.ts` says why).
 */

interface Rig {
  readonly arrival: ArrivalSequence;
  readonly one: Player;
  readonly two: Player | null;
  /** Seconds of the arrival, a 60th at a time. Stops early when `until` says so. */
  run(seconds: number, until?: () => boolean): void;
}

let makeRig: (players: 1 | 2) => Rig;
let park: ParkBoundary;
let besideSpot: typeof import('../../src/game/session/besideSpot').besideSpot;
let playerRadius = 0;
let gateZ = 0;
let inGate: (x: number, z: number) => boolean;
let controlAt = 0;
let apart = 0;
let stand = { x: 0, z: 0 };

beforeAll(async () => {
  const BUILT_PARKS = '../../scripts/lib/builtParks.mts';
  const { builtParkFileOf } = (await import(/* @vite-ignore */ BUILT_PARKS)) as {
    builtParkFileOf: (root: string, seed: number, env: Readonly<Record<string, string | undefined>>) => unknown;
  };
  (globalThis as { __LGP_RESOLVE_PARK_FILE__?: (seed: number) => unknown }).__LGP_RESOLVE_PARK_FILE__ = (asked) =>
    builtParkFileOf(new URL('../..', import.meta.url).pathname.replace(/\/$/, ''), asked, process.env);
  const HEADLESS_CANVAS = '../../scripts/headless-canvas.mjs';
  await import(/* @vite-ignore */ HEADLESS_CANVAS);
  const { Vector3 } = await import('three');
  const { IsoCamera } = await import('../../src/core/IsoCamera');
  const { PLAYER_RADIUS } = await import('../../src/core/constants');
  const { Player: PlayerClass } = await import('../../src/entities/Player');
  const { Physics } = await import('../../src/physics/Physics');
  const { PARK_BOUNDARY } = await import('../../src/world/boundary');
  const { terrainHeight } = await import('../../src/world/terrain');
  const { ArrivalSequence: Arrival, ARRIVAL_CONTROL_AT, ARRIVAL_SECOND_APART } = await import('../../src/world/entrance/ArrivalSequence');
  const layout = await import('../../src/world/entrance/layout');
  besideSpot = (await import('../../src/game/session/besideSpot')).besideSpot;
  park = PARK_BOUNDARY;
  playerRadius = PLAYER_RADIUS;
  gateZ = layout.ENTRANCE_GATE_Z;
  inGate = (x, z) => layout.isInEntranceGateOpening(x, z);
  controlAt = ARRIVAL_CONTROL_AT;
  apart = ARRIVAL_SECOND_APART;
  stand = { x: layout.ENTRANCE_PLAYER_X, z: layout.ENTRANCE_PLAYER_Z };

  makeRig = (players) => {
    const physics = new Physics();
    // The park's own ground with nothing on it, round the gate: the pavement
    // the bus stops at, the gateway and the way in. A metre a square.
    const half = 50;
    const side = half * 2 + 1;
    const vertices = new Float32Array(side * side * 3);
    const indices = new Uint32Array(half * 2 * half * 2 * 6);
    for (let j = 0; j < side; j += 1) {
      for (let i = 0; i < side; i += 1) {
        const x = layout.ENTRANCE_GATE_X - half + i;
        const z = layout.ENTRANCE_GATE_Z - half + j;
        vertices.set([x, terrainHeight(x, z), z], (j * side + i) * 3);
      }
    }
    let next = 0;
    for (let j = 0; j < side - 1; j += 1) {
      for (let i = 0; i < side - 1; i += 1) {
        const a = j * side + i;
        indices.set([a, a + side, a + 1, a + 1, a + side, a + side + 1], next);
        next += 6;
      }
    }
    physics.addStatic(physics.R.ColliderDesc.trimesh(vertices, indices), 'ground');
    physics.step(0);
    const arrival = new Arrival({ physics });
    const one = new PlayerClass(physics, new IsoCamera(), new Vector3(0, 0, 0));
    if (players === 2) arrival.forTwo();
    arrival.attachPlayer(one);
    let two: Player | null = null;
    if (players === 2) {
      two = new PlayerClass(physics, new IsoCamera(), new Vector3(0, 0, 0));
      arrival.attachSecond(two);
    }
    let elapsed = 0;
    let frame = 0;
    const dt = 1 / 60;
    return {
      arrival,
      one,
      two,
      run(seconds, until) {
        for (let i = 0; i < Math.round(seconds / dt); i += 1) {
          if (until?.()) return;
          elapsed += dt;
          frame += 1;
          arrival.update({ dt, elapsed, frame } as never);
          arrival.reassertPlayerPose();
          physics.step(dt);
        }
      },
    };
  };
}, 120_000);

const flat = (a: { x: number; z: number }, b: { x: number; z: number }): number => Math.hypot(a.x - b.x, a.z - b.z);

/** Both are on their own feet, inside the park and clear of its edge, and not standing on each other. */
function expectBothInThePark(rig: Rig, when: string): void {
  const one = rig.one.position;
  const two = rig.two!.position;
  expect(rig.one.riding, `player one has her controls (${when})`).toBe(false);
  expect(rig.two!.riding, `player two has her controls (${when})`).toBe(false);
  expect(park.distanceToEdge(one.x, one.z), `player one is inside the park (${when})`).toBeGreaterThan(playerRadius);
  expect(park.distanceToEdge(two.x, two.z), `player two is inside the park (${when}), at (${two.x.toFixed(1)}, ${two.z.toFixed(1)})`).toBeGreaterThan(playerRadius);
  expect(flat(one, two), `they are not standing on each other (${when})`).toBeGreaterThan(playerRadius * 2);
}

describe('two players and the cat bus', () => {
  it('both ride in, step off one after the other through the gate, and stand inside the park', () => {
    const rig = makeRig(2);
    const one = rig.one.position;
    const two = rig.two!.position;

    rig.run(1);
    expect(rig.one.riding && rig.two!.riding, 'both are held by the bus on the way in').toBe(true);
    expect(park.contains(two.x, two.z), 'control: the bus is outside the park, and she is on it').toBe(false);
    const seatsApart = flat(one, two);
    expect(seatsApart, 'she has a seat of her own').toBeGreaterThan(0.8);
    expect(seatsApart, 'across the gangway from player one').toBeLessThan(3);

    // The moment each goes through the gate line, and where.
    let oneThrough = Number.NaN;
    let twoThrough = Number.NaN;
    let closest = Infinity;
    let clock = 1;
    while (rig.arrival.holdsPlayers && clock < 30) {
      rig.run(1 / 60);
      clock += 1 / 60;
      if (Number.isNaN(oneThrough) && one.z <= gateZ) {
        oneThrough = clock;
        expect(inGate(one.x, one.z), 'player one goes in through the gate').toBe(true);
      }
      if (Number.isNaN(twoThrough) && two.z <= gateZ) {
        twoThrough = clock;
        expect(inGate(two.x, two.z), 'player two goes in through the gate').toBe(true);
      }
      // Once both are on their feet on the way in.
      if (!Number.isNaN(oneThrough)) closest = Math.min(closest, flat(one, two));
    }
    process.stderr.write(
      `busArrival: through the gate at ${oneThrough.toFixed(2)} s and ${twoThrough.toFixed(2)} s, never nearer than ${closest.toFixed(2)} m on the way in, ` +
        `handed over at ${clock.toFixed(2)} s, ${flat(one, two).toFixed(2)} m apart\n`,
    );
    expect(clock, 'they are handed their controls when one player is').toBeCloseTo(controlAt, 0);
    expect(oneThrough, 'player one goes through the gate').not.toBeNaN();
    expect(twoThrough, 'player two goes through the gate').not.toBeNaN();
    expect(twoThrough - oneThrough, 'player two after player one').toBeGreaterThan(0.3);
    expect(closest, 'player two never walks into player one on the way in').toBeGreaterThan(playerRadius * 2);
    expectBothInThePark(rig, 'sat through');
    expect(flat(one, stand), 'player one is where one player is put').toBeLessThan(0.05);
    expect(flat(one, two), 'player two is put down beside her').toBeCloseTo(apart, 1);
  });

  it('let go at any moment of it, by either of them, both are inside the park', () => {
    for (const at of [0, 1.5, 3.4, 4.2, 5, 6, 7.5, 9, 9.9]) {
      for (const who of [0, 1] as const) {
        const rig = makeRig(2);
        rig.run(at);
        expect(rig.arrival.holdsPlayers, `control: the arrival still has them at ${at} s`).toBe(true);
        (who === 0 ? rig.one : rig.two!).letGo();
        expect(rig.arrival.finished, 'letting one go ends it for both').toBe(true);
        expectBothInThePark(rig, `player ${who + 1} let go at ${at} s`);
        // And nothing puts either back on the bus.
        rig.run(1);
        expectBothInThePark(rig, `a second after player ${who + 1} was let go at ${at} s`);
      }
    }
  });

  it('one player is handed over as she always was', () => {
    const rig = makeRig(1);
    rig.run(30, () => !rig.arrival.holdsPlayers);
    expect(rig.one.riding).toBe(false);
    expect(flat(rig.one.position, stand), 'at the spot by the stop').toBeLessThan(0.05);
    expect(rig.arrival.elapsed, 'when she always was').toBeCloseTo(controlAt, 1);
    expect(rig.arrival.secondStandsAt, 'and there is no second child').toBeNull();
  });
});

describe('a second child put down beside player one, with no bus', () => {
  it('is inside the park wherever player one stands in it, whichever way her camera looks', () => {
    let overTheEdgeAtHerRight = 0;
    let asked = 0;
    // Round the park's edge, a child's width inside it, and at the gate.
    const outline = park.outline();
    const spots: { x: number; z: number }[] = [stand];
    for (let i = 0; i < outline.length; i += Math.max(1, Math.floor(outline.length / 90))) {
      const [x, z] = outline[i]!;
      const towardsMiddle = Math.hypot(x, z) || 1;
      for (const inside of [1.5, 2.5, 4]) spots.push({ x: x - (x / towardsMiddle) * inside, z: z - (z / towardsMiddle) * inside });
    }
    for (const at of spots) {
      if (!park.contains(at.x, at.z)) continue;
      for (let turn = 0; turn < 8; turn += 1) {
        const right = { x: Math.cos((turn * Math.PI) / 4), z: Math.sin((turn * Math.PI) / 4) };
        asked += 1;
        if (!park.contains(at.x + right.x * 1.6, at.z + right.z * 1.6)) overTheEdgeAtHerRight += 1;
        const spot = besideSpot(at, right, park);
        expect(park.contains(spot.x, spot.z), `beside (${at.x.toFixed(1)}, ${at.z.toFixed(1)}), camera turn ${turn}`).toBe(true);
      }
    }
    process.stderr.write(`busArrival: ${asked} put-downs asked by the park's edge; ${overTheEdgeAtHerRight} of them are outside the park at her right\n`);
    expect(overTheEdgeAtHerRight, 'control: some of these are over the edge at her right, which is where she used to be put').toBeGreaterThan(0);
  });

  it('is at her right where there is room', () => {
    const spot = besideSpot({ x: 0, z: 0 }, { x: 1, z: 0 }, park);
    expect(spot).toEqual({ x: 1.6, z: 0 });
  });
});
