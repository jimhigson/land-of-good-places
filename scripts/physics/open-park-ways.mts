/**
 * **The open park's ways through, on the physics world**: everywhere a solid
 * made from its drawing must still let her by.
 *
 * Walks the Rapier character body along a line, waypoint to waypoint, and
 * says whether she got to the end and how far her feet were from the height
 * she should be walking at:
 *
 * - **the park gate**, down its middle and 1.5 m either side: clear from
 *   8 m in right up to the edge, and stopped there walking on — she can
 *   never be outside the park, as always (`Garden.ts`' `parkEdgeLeash`; the
 *   bus brings her in through it on a ride);
 * - **every railway bridge**: up one ramp, over the deck and down the other,
 *   along the road's middle and half way to each parapet, both ways, her feet
 *   asked against the road's own height (`BridgeShape.heightAt`) on the deck;
 * - **under every bridge**: along the line, through the tunnel;
 * - **every station**: up onto the platform from the park side at its open
 *   end, to its middle, and along it both ways, her feet against the deck's
 *   drawn top (`Station.surfaceYAt`).
 *
 * `--control` proves it can fail: a 3 m box is put in the gateway, under
 * each bridge's crown and on each platform, and every bridge and platform is
 * taken away, so every walk must come out **blocked** or **off the deck**.
 *
 * Seed 5 (the harness's default park).
 */
import '../headless-canvas.mjs';
import { Vector3 } from 'three';
import { buildHeadlessPark, quietly } from '../park-harness.mts';
import { CharacterBody } from '../../src/physics/CharacterBody.ts';
import { PLAYER_RADIUS } from '../../src/core/constants.ts';
import { KID_HEIGHT } from '../../src/art/models/kidHeight.ts';
import { ENTRANCE_ANGLE, ENTRANCE_GATE_X, ENTRANCE_GATE_Z } from '../../src/world/entrance/layout.ts';
import { PARK_BOUNDARY } from '../../src/world/boundary.ts';
import { unplaceFromSphere } from '../../src/world/terrain.ts';

const CONTROL = process.argv.includes('--control');
const DT = 1 / 60;
const WALK = 4;
/** How close to the last waypoint counts as arriving, metres. */
const ARRIVED = 0.6;
/** How far off the surface she should be on her feet may be and still count as walking it, metres. */
const ON_IT = 0.25;

const park = quietly(() => buildHeadlessPark());
const physics = park.world.physics;
const R = physics.R;
physics.flush();
// People and the train are not what this measures (`train.mts` is the
// train's): the crowd stands where the park put it, and a child on a
// bridge's crown blocks a walk over it (Rosa, seed 5); the train starts
// standing at station 0, and the engine's cab eave, 1.71 m up over the
// platform's edge, stops her 2.12 m head on the walk along it.
physics.world.forEachCollider((c) => {
  const what = physics.infoOf(c)?.what ?? '';
  if (what.startsWith('child: ') || what.startsWith('companion: ')) c.setEnabled(false);
  if (what === 'train engine' || what === 'train carriage') c.setEnabled(false);
});
physics.stepWorld();
const body = new CharacterBody(physics, { radius: PLAYER_RADIUS, height: KID_HEIGHT }, 'walker');

const train = park.world.train;
const bridges = train.bridges;
const stations = train.stations;

if (CONTROL) {
  physics.world.forEachCollider((c) => {
    const what = physics.infoOf(c)?.what;
    if (what === 'railway bridge' || what === 'station platform') c.setEnabled(false);
  });
  // Queries see a collider's change only after a step.
  physics.stepWorld();
  const block = (x: number, z: number, half = 1.5): void => {
    const y = floorAt(x, z, 20);
    physics.addStatic(R.ColliderDesc.cuboid(half, 1.5, half).setTranslation(x, y + 1.5, z), 'control block');
  };
  // Wide enough to shut the whole gateway: its lanes run 1.5 m either side.
  block(ENTRANCE_GATE_X, ENTRANCE_GATE_Z, 3);
  for (const bridge of bridges) {
    const { frame, shift } = bridge.bend.shape;
    const crown = frame.worldAt(0, 0, shift);
    block(crown.x, crown.z);
  }
  for (const station of stations) block(station.standX, station.standZ);
  physics.stepWorld();
}

/** The highest floor straight below `(x, z)` from `from` metres up. */
function floorAt(x: number, z: number, from: number): number {
  const hit = physics.world.castRay(new R.Ray({ x, y: from, z }, { x: 0, y: -1, z: 0 }), from + 200, true, R.QueryFilterFlags.EXCLUDE_SENSORS, undefined, body.collider);
  return hit ? from - hit.timeOfImpact : Number.NaN;
}

interface Walk {
  readonly name: string;
  readonly points: readonly { x: number; z: number }[];
  /** Where she should be walking, when it is asked: the height of the deck she is on, or `null` off it. */
  readonly expect?: (x: number, z: number) => number | null;
  /** Where to look down from for the start's floor. */
  readonly startFrom: number;
  /** She must be stopped, at the park's edge (within her radius and a little), not reach the end. */
  readonly stopsAtEdge?: true;
}

interface Result {
  readonly arrived: boolean;
  readonly worstOff: number;
  readonly worstAt: Vector3 | null;
  readonly stuckAt: Vector3 | null;
}

function walk(w: Walk): Result {
  const first = w.points[0]!;
  const floor = floorAt(first.x, first.z, w.startFrom);
  body.place(first.x, floor + 0.02, first.z);
  let next = 1;
  let worstOff = 0;
  let worstAt: Vector3 | null = null;
  let still = 0;
  const was = new Vector3();
  const limit = w.points.reduce((sum, p, i) => (i === 0 ? 0 : sum + Math.hypot(p.x - w.points[i - 1]!.x, p.z - w.points[i - 1]!.z)), 0) / WALK + 6;
  for (let t = 0; t < limit; t += DT) {
    let target = w.points[next]!;
    while (next < w.points.length - 1 && Math.hypot(target.x - body.feet.x, target.z - body.feet.z) < 0.25) target = w.points[++next]!;
    const dx = target.x - body.feet.x;
    const dz = target.z - body.feet.z;
    const d = Math.hypot(dx, dz);
    if (next === w.points.length - 1 && d < ARRIVED) return { arrived: true, worstOff, worstAt, stuckAt: null };
    body.velocity.set((dx / (d || 1)) * WALK, 0, (dz / (d || 1)) * WALK);
    was.copy(body.feet);
    body.move(DT);
    physics.step();
    const expected = w.expect?.(body.feet.x, body.feet.z);
    if (expected !== null && expected !== undefined && Math.abs(body.feet.y - expected) > worstOff) {
      worstOff = Math.abs(body.feet.y - expected);
      worstAt = body.feet.clone();
    }
    still = Math.hypot(body.feet.x - was.x, body.feet.z - was.z) < WALK * DT * 0.1 ? still + 1 : 0;
    if (still > 30) return { arrived: false, worstOff, worstAt, stuckAt: body.feet.clone() };
  }
  return { arrived: false, worstOff, worstAt, stuckAt: body.feet.clone() };
}

const walks: Walk[] = [];
const out = { x: Math.cos(ENTRANCE_ANGLE), z: Math.sin(ENTRANCE_ANGLE) };
// 3 cm off the gate's own lines: a ray straight down a terrain grid line can slip between its triangles.
for (const off of [-1.47, 0.03, 1.53]) {
  const at = (along: number) => ({ x: ENTRANCE_GATE_X + out.x * along - out.z * off, z: ENTRANCE_GATE_Z + out.z * along + out.x * off });
  walks.push({ name: `park gate, to the edge, ${off} m across`, points: [at(-8), at(-(PLAYER_RADIUS + ARRIVED))], startFrom: 40 });
  walks.push({ name: `park gate, on out, ${off} m across`, points: [at(-8), at(8)], startFrom: 40, stopsAtEdge: true });
}

bridges.forEach((bridge, b) => {
  const shape = bridge.bend.shape;
  const { frame, shift, roadHalf, lengthNeg, lengthPos } = shape;
  for (const across of [-roadHalf / 2, 0, roadHalf / 2]) {
    const points: { x: number; z: number }[] = [];
    for (let along = -lengthNeg - 1.5; along <= lengthPos + 1.5 + 1e-6; along += 1) points.push(frame.worldAt(along, across, shift));
    const expect = (x: number, z: number): number | null => {
      const p = frame.project(x, z, shift);
      const length = p.along >= 0 ? lengthPos : lengthNeg;
      return Math.abs(p.along) <= length - 1 && Math.abs(p.across) <= roadHalf ? shape.heightAt(x, z) : null;
    };
    walks.push({ name: `bridge ${b}, over, ${across.toFixed(2)} m across`, points, expect, startFrom: shape.crownY + 10 });
    walks.push({ name: `bridge ${b}, back, ${across.toFixed(2)} m across`, points: [...points].reverse(), expect, startFrom: shape.crownY + 10 });
  }
  const crossing = train.crossings[b];
  if (crossing) {
    const points: { x: number; z: number }[] = [];
    for (let k = -10; k <= 10; k += 1) {
      const p = train.route.pointAt(crossing.railDistance + k, new Vector3());
      points.push({ x: p.x, z: p.z });
    }
    // Under the bridge: the floor at the start is the line's, never the deck's.
    walks.push({ name: `bridge ${b}, through the tunnel`, points, startFrom: floorAt(points[0]!.x, points[0]!.z, 60) + 1 });
  }
});

stations.forEach((station, s) => {
  const tangent = train.route.tangentAt(station.distance, new Vector3());
  // Across the platform towards the park: away from the track's centre line,
  // which the station stands off (`Station`'s `PLATFORM_OFFSET`).
  const centre = train.route.pointAt(station.distance, new Vector3());
  let ax = tangent.z;
  let az = -tangent.x;
  if (ax * (station.standX - centre.x) + az * (station.standZ - centre.z) < 0) {
    ax = -ax;
    az = -az;
  }
  const local = (across: number, along: number) => ({ x: station.standX + ax * across + tangent.x * along, z: station.standZ + az * across + tangent.z * along });
  // Asked only once she is well onto the deck, not while she steps up its edge.
  const inside = (x: number, z: number): boolean =>
    [[0, 0], [0.6, 0], [-0.6, 0], [0, 0.6], [0, -0.6]].every(([dx, dz]) => station.covers(x + dx!, z + dz!));
  const expect = (x: number, z: number): number | null => (inside(x, z) ? station.surfaceYAt(x, z) : null);
  // Up from the park side where nothing stands at its back edge (the canopy
  // posts are at along -2.6 and -0.2 and the bench from -2.4 to -0.4), then
  // along it 0.7 m to the track side of its middle. The bench's front edge is
  // 0.49 m off the middle and the station leans out with the planet (the seat
  // and the posts' tops come towards the track), so a body 0.62 m round
  // walking nearer the middle meets the posts and steps up onto the bench, as
  // it should. Waypoints every half metre, so she keeps to the line.
  const line = (across: number, from: number, to: number): { x: number; z: number }[] => {
    const n = Math.ceil(Math.abs(to - from) / 0.5);
    return Array.from({ length: n + 1 }, (_, i) => local(across, from + ((to - from) * i) / n));
  };
  const ACROSS = -0.7;
  walks.push({ name: `station ${s}, up at its open end, along it`, points: [local(4, 2.8), local(1.5, 2.8), local(ACROSS, 2.8), ...line(ACROSS, 2.8, -3.2)], expect, startFrom: station.surfaceY + 10 });
  walks.push({ name: `station ${s}, up between, and back along it`, points: [local(4, 1.0), local(1.5, 1.0), local(ACROSS, 1.0), ...line(ACROSS, 1.0, 3.2)], expect, startFrom: station.surfaceY + 10 });
});

let failed = 0;
for (const w of walks) {
  const r = walk(w);
  const off = r.worstOff > ON_IT;
  let verdict = !r.arrived ? 'BLOCKED' : off ? 'OFF THE DECK' : 'ok';
  if (w.stopsAtEdge) {
    // Over the ground, the foot of her up-line: how far inside the edge she stopped.
    const foot = r.stuckAt ? unplaceFromSphere(r.stuckAt, new Vector3()) : null;
    const inside = foot ? PARK_BOUNDARY.distanceToEdge(foot.x, foot.z) : -Infinity;
    verdict = r.arrived ? 'GOT OUT' : inside > PLAYER_RADIUS + 0.2 ? `SHORT ${inside.toFixed(2)}` : 'ok';
  }
  if (verdict !== 'ok') failed += 1;
  console.log(
    `${w.name.padEnd(44)} ${verdict.padEnd(12)} feet off the deck by up to ${r.worstOff.toFixed(2)} m${r.worstAt && r.worstOff > ON_IT ? ` at (${r.worstAt.x.toFixed(2)}, ${r.worstAt.y.toFixed(2)}, ${r.worstAt.z.toFixed(2)})` : ''}${r.stuckAt ? `; stopped at (${r.stuckAt.x.toFixed(2)}, ${r.stuckAt.y.toFixed(2)}, ${r.stuckAt.z.toFixed(2)})` : ''}`,
  );
}
console.log(`\n${CONTROL ? 'CONTROL (blocked, bridges and platforms taken away): ' : ''}${walks.length} walks, ${walks.length - failed} ok, ${failed} not`);
// Every walk must be ok; under the control, every walk must not be.
if (CONTROL ? failed < walks.length : failed > 0) process.exitCode = 1;
