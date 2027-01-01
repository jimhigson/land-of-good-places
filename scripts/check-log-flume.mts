/**
 * **`check:log-flume`: the flume goes all the way round, the logs stay in their
 * channel, and nobody is ever stuck in it** — the circuit as it is run
 * (`flume/circuit.ts`), which is one design in every park, and then the flume
 * as it is built on one park: its solids, its views, and her body wading.
 */
import { buildHeadlessPark } from './park-harness.mts';
import { Group, Quaternion, Vector3 } from 'three';
import { JUMP_SPEED, PLAYER_MAX_SPEED, PLAYER_RADIUS } from '../src/core/constants.ts';
import { KID_EYE_HEIGHT } from '../src/art/models/kid.ts';
import { KID_HEIGHT } from '../src/art/models/kidHeight.ts';
import { CharacterBody } from '../src/physics/CharacterBody.ts';
import type { Collider, SolidInfo } from '../src/physics/Physics.ts';
import { rapier } from '../src/physics/rapier.ts';
import { FLUME_CHANNEL_FROM, FLUME_CHANNEL_TO, FLUME_STATION, planTrestles } from '../src/world/flume/channel.ts';
import { FLUME_CIRCUIT, FLUME_LENGTH, FLUME_MARKS, FLUME_TOP, FLUME_WATER } from '../src/world/flume/circuit.ts';
import { FLUME_WAY, flumeCourse } from '../src/world/flume/course.ts';
import {
  FLUME_CHANNEL_HALF,
  FLUME_ENVELOPE,
  FLUME_FEET,
  FLUME_FLOOR,
  FLUME_LOG_HALF_LENGTH,
  FLUME_LOG_HALF_WIDTH,
  FLUME_OUTSIDE,
  FLUME_POST,
  FLUME_ROWS,
  FLUME_SEAT_X,
} from '../src/world/flume/dimensions.ts';
import { flumeNode } from '../src/world/flume/kit.ts';
import { FLUME_HER_EYE, FLUME_LAGS, FLUME_SHOTS } from '../src/world/flume/LogFlume.ts';
import { FLUME_FOOTPRINT_RADIUS, FLUME_PLOT_CENTRE } from '../src/world/flume/plot.ts';
import { inPool } from '../src/world/flume/pool.ts';
import type { CompanionSeat, RideHolder } from '../src/entities/Player.ts';
import { flumeOnFoot } from './lib/flumeOnFoot.mts';
import { flumePets } from './lib/flumePets.mts';
import { runTrains } from './lib/trainsApart.mts';
import { RidePlace } from '../src/world/thrillRide/frame.ts';
import { thrillRideService } from '../src/world/thrillRide/service.ts';
import type { ThrillRide } from '../src/world/thrillRide/ThrillRide.ts';
import { rideStairsOnFoot } from './lib/rideStairsOnFoot.mts';
import { stationLift } from '../src/world/thrillRide/station.ts';
import { RIDE_LIFT_HALF_DEPTH, RIDE_LIFT_HALF_WIDTH } from '../src/world/lift/rideLiftDimensions.ts';

const problems: string[] = [];
const say = (ok: boolean, what: string): void => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`);
  if (!ok) problems.push(what);
};
const N = FLUME_CIRCUIT.length;
const step = FLUME_LENGTH / N;
const pose = { position: new Vector3(), turn: new Quaternion() };
const base = { position: new Vector3(), turn: new Quaternion() };
const p = new Vector3();
const q = new Vector3();

// ------------------------------------------------------------ the circuit

let jump = 0;
let kink = 0;
FLUME_CIRCUIT.forEach((c, i) => {
  const next = FLUME_CIRCUIT[(i + 1) % N]!;
  jump = Math.max(jump, Math.hypot(...c.p.map((v, k) => next.p[k]! - v)));
  kink = Math.max(kink, Math.acos(Math.min(1, c.t.reduce((sum, v, k) => sum + v * next.t[k]!, 0))));
});
say(jump < step * 1.02 && kink < 0.16, `the circuit closes: ${FLUME_LENGTH.toFixed(1)} m round, no step over ${jump.toFixed(3)} m nor turn over ${((kink * 180) / Math.PI).toFixed(1)} degrees between one point and the next, the last and the first included`);

const speedOver = (from: number, to: number): { least: number; most: number } => {
  const v = FLUME_CIRCUIT.filter((c) => c.s >= from && c.s < to).map((c) => c.v);
  return { least: Math.min(...v), most: Math.max(...v) };
};
const drop = speedOver(FLUME_MARKS.lip, FLUME_MARKS.splash + 2);
const rest = { ...speedOver(0, FLUME_MARKS.lip) };
const pool = speedOver(FLUME_MARKS.splash + 14, FLUME_MARKS.poolOut);
say(drop.most > 12 && drop.most < 17, `the drop is ${(FLUME_TOP - FLUME_WATER).toFixed(1)} m, at up to ${drop.most.toFixed(1)} m/s`);
say(rest.least > 1 && rest.most < 3, `everywhere before it the water ambles, ${rest.least.toFixed(1)} to ${rest.most.toFixed(1)} m/s`);
say(pool.most < 2.6, `and it is slow again across the pool, ${pool.most.toFixed(1)} m/s at most`);
const pulls = FLUME_CIRCUIT.map((c) => c.pull);
const sideways = Math.max(...FLUME_CIRCUIT.map((c) => Math.abs(c.side)));
say(Math.max(...pulls) < 3.2 && Math.min(...pulls) > 0 && sideways < 0.6, `gentle: ${Math.min(...pulls).toFixed(2)} to ${Math.max(...pulls).toFixed(2)} g through her seat, ${sideways.toFixed(2)} g sideways`);
say(FLUME_WAY.seconds > 45 && FLUME_WAY.seconds < 80, `${FLUME_WAY.seconds.toFixed(0)} s round`);

// The logs, as modelled, in the channel as drawn.
const course = flumeCourse({ now: 0 });
const outline: Vector3[] = [];
for (const node of ['log_bark', 'log_sawn', 'log_ring', 'log_leaf'] as const) {
  const position = flumeNode(node).getAttribute('position');
  for (let i = 0; i < position.count; i += 1) outline.push(new Vector3().fromBufferAttribute(position, i));
}
// flat-ok: the log model's own frame
const hull = outline.filter((v) => v.y < 0.42);
let wall = Infinity;
let floor = Infinity;
let wallAt = 0;
let floorAt = 0;
let poolWall = true;
const near = (at: Vector3, s: number): number => {
  // The point of the way nearest `at`, close by `s`: two rounds of stepping along it.
  let along = s;
  for (let k = 0; k < 4; k += 1) {
    FLUME_WAY.poseAt(along, base);
    q.subVectors(at, base.position);
    along += q.dot(p.set(0, 0, 1).applyQuaternion(base.turn));
  }
  FLUME_WAY.poseAt(along, base);
  q.subVectors(at, base.position).applyQuaternion(base.turn.clone().invert());
  return along;
};
const v = new Vector3();
for (let s = 0; s < FLUME_LENGTH; s += 0.5) {
  course.poseAt(s, pose);
  const inTheChannel = s < FLUME_CHANNEL_TO - 2 || s > FLUME_LENGTH + FLUME_CHANNEL_FROM + 2;
  for (const corner of hull) {
    v.copy(corner).applyQuaternion(pose.turn).add(pose.position);
    if (inTheChannel) {
      near(v, s + corner.z);
      const side = FLUME_CHANNEL_HALF - Math.abs(q.x);
      const over = q.y - FLUME_FLOOR;
      if (side < wall) [wall, wallAt] = [side, s];
      if (over < floor) [floor, floorAt] = [over, s];
    } else if (s > FLUME_CHANNEL_TO + 3 && s < FLUME_LENGTH + FLUME_CHANNEL_FROM - 3 && !inPool(v.x, v.z)) poolWall = false;
  }
}
say(wall > 0.02, `a log keeps inside its channel's walls, by ${wall.toFixed(3)} m at the tightest (${wallAt.toFixed(0)} m round)`);
say(floor > -0.03, `and rides over its floor, by ${floor.toFixed(3)} m at the lowest (${floorAt.toFixed(0)} m round)`);
say(poolWall, 'and turns in the pool without touching its wall');

// Its space against every other part of the channel, and the logs against each other.
let nearest = Infinity;
let where = '';
for (let i = 0; i < N; i += 2) {
  const a = FLUME_CIRCUIT[i]!;
  for (let j = 0; j < N; j += 2) {
    const round = Math.min(Math.abs(i - j), N - Math.abs(i - j)) * step;
    if (round < 9) continue;
    const b = FLUME_CIRCUIT[j]!;
    if (inPool(a.p[0], a.p[2]) && inPool(b.p[0], b.p[2])) continue;
    const up = b.p[1] - a.p[1];
    const gapUp = up > 0 ? up + FLUME_FLOOR - 0.2 - FLUME_ENVELOPE.above : -up + FLUME_FLOOR - 0.2 - FLUME_ENVELOPE.above;
    const gapSide = Math.hypot(a.p[0] - b.p[0], a.p[2] - b.p[2]) - FLUME_OUTSIDE - FLUME_ENVELOPE.halfWidth;
    const gap = Math.max(gapUp, gapSide);
    if (gap < nearest) [nearest, where] = [gap, `${a.s.toFixed(0)} m and ${b.s.toFixed(0)} m round`];
  }
}
say(nearest > 0.35, `nearest a log and its riders come to another stretch of channel: ${nearest.toFixed(2)} m (${where})`);

let closest = Infinity;
let onTheDrop = 0;
const { seconds } = FLUME_WAY;
const placeOf = (lag: number, t: number): number => FLUME_WAY.distanceAt((((t - lag) % seconds) + seconds) % seconds);
for (let t = 0; t < seconds; t += 0.1) {
  const at = FLUME_LAGS.map((lag) => placeOf(lag, t));
  at.forEach((a, i) => at.forEach((b, j) => {
    if (i < j) closest = Math.min(closest, Math.abs(a - b), FLUME_LENGTH - Math.abs(a - b));
  }));
}
for (const lag of FLUME_LAGS) {
  const s = placeOf(lag, 0);
  if (s > FLUME_MARKS.lip - 4 && s < FLUME_MARKS.poolOut - 8) onTheDrop += 1;
}
say(closest > 2 * FLUME_LOG_HALF_LENGTH + 2, `two logs are never nearer than ${closest.toFixed(1)} m round`);
say(onTheDrop === 0, 'no log is left standing on the drop while one is at the platform');

// Its ground.
const from = (x: number, z: number): number => Math.hypot(x - FLUME_PLOT_CENTRE.x, z - FLUME_PLOT_CENTRE.z);
const reach = Math.max(...FLUME_CIRCUIT.map((c) => from(c.p[0], c.p[2]))) + FLUME_OUTSIDE;
say(reach <= FLUME_FOOTPRINT_RADIUS + 0.05, `inside its plot: ${reach.toFixed(2)} of ${FLUME_FOOTPRINT_RADIUS} m`);

// What holds it up.
const trestles = planTrestles(() => 0);
const gaps = trestles.map((t, i) => (i === 0 ? t.along - FLUME_CHANNEL_FROM : t.along - trestles[i - 1]!.along));
say(Math.max(...gaps) < 9, `${trestles.length} trestles, never more than ${Math.max(...gaps).toFixed(1)} m of channel between two (up to ${trestles[gaps.indexOf(Math.max(...gaps))]!.along.toFixed(0)} m round)`);
let post = Infinity;
for (const { along, posts } of trestles) {
  for (const [foot, head] of posts) {
    for (let k = 0; k <= 30; k += 1) {
      p.lerpVectors(foot, head, k / 30);
      for (const c of FLUME_CIRCUIT) {
        const round = Math.abs(c.s - along);
        if (Math.min(round, FLUME_LENGTH - round) < 3 || p.y < c.p[1] - 0.5 || p.y > c.p[1] + FLUME_ENVELOPE.above) continue;
        post = Math.min(post, Math.hypot(p.x - c.p[0], p.z - c.p[2]) - FLUME_ENVELOPE.halfWidth - FLUME_POST);
      }
    }
  }
}
say(post > 0.3, `a log passes every post by at least ${post.toFixed(2)} m`);
const lift = stationLift(FLUME_STATION);
let byLift = Infinity;
for (const c of FLUME_CIRCUIT) {
  if (c.p[1] > FLUME_WATER + 5) continue;
  byLift = Math.min(byLift, Math.hypot(Math.max(0, Math.abs(c.p[0] - lift.x) - RIDE_LIFT_HALF_DEPTH), Math.max(0, Math.abs(c.p[2] - lift.z) - RIDE_LIFT_HALF_WIDTH)) - FLUME_OUTSIDE);
}
say(byLift > 0, `the channel passes the lift by ${byLift.toFixed(2)} m`);

// ------------------------------------------------------------ as it is built

const { world } = buildHeadlessPark();
const { physics } = world;
physics.flush();
physics.step(1 / 60);
const ride = world.thrillRides.find((each) => each.name === 'logFlume') as ThrillRide | undefined;
if (!ride) {
  console.error('check:log-flume: the park has no log flume');
  process.exit(1);
}
const place = new RidePlace('logFlume', FLUME_PLOT_CENTRE);
const what = (c: Collider): SolidInfo | undefined => physics.infoOf(c);
const aLog = (c: Collider): boolean => what(c)?.what.startsWith('flume log') ?? false;
const { Ball, Cuboid, Ray } = rapier();
const none = new Quaternion();
const touching = (at: Vector3, turn: Quaternion, shape: Collider['shape']): string[] => {
  const found = new Set<string>();
  physics.world.intersectionsWithShape(at, turn, shape, (c) => {
    if (!c.isSensor() && !aLog(c)) found.add(what(c)?.what ?? 'an unnamed solid');
    return true;
  });
  return [...found];
};

// She, her pet and the children behind: from the log's side up, through everything built.
const swept = new Set<string>();
const box = new Cuboid(FLUME_LOG_HALF_WIDTH, (FLUME_ENVELOPE.above - 0.45) / 2, 0.4);
const drawn = place.curvedCourse(course);
const lean = place.root.getWorldQuaternion(new Quaternion());
for (let s = 0; s < FLUME_LENGTH; s += 0.5) {
  drawn.poseAt(s, pose);
  const turn = pose.turn.clone().premultiply(lean);
  const at = place.root.localToWorld(new Vector3(0, (FLUME_ENVELOPE.above + 0.45) / 2, 0).applyQuaternion(pose.turn).add(pose.position));
  for (const each of touching(at, turn, box)) swept.add(`${each} at ${s.toFixed(0)} m`);
}
say(swept.size === 0, `nothing built touches a rider anywhere round it${swept.size > 0 ? `: ${[...swept].slice(0, 4).join(', ')}` : ''}`);

// Every view, every half metre of its shot.
const shotAt = (s: number): (typeof FLUME_SHOTS)[number] => [...FLUME_SHOTS].reverse().find((shot) => s >= shot.from)!;
const lens = new Ball(0.12);
const looks = { eyes: 0, her: 0, outside: 0 };
const bad: string[] = [];
for (let s = 0; s < FLUME_LENGTH; s += 0.5) {
  const shot = shotAt(s);
  looks[shot.view] += 1;
  drawn.poseAt(s, pose);
  const inWorld = (x: number, y: number, z: number): Vector3 => place.root.localToWorld(new Vector3(x, y, z).applyQuaternion(pose.turn).add(pose.position));
  const head = inWorld(-FLUME_SEAT_X, FLUME_FEET + KID_EYE_HEIGHT, FLUME_ROWS[0]);
  const eye =
    shot.view === 'eyes' ? head : shot.view === 'her' ? inWorld(...FLUME_HER_EYE) : place.world({ x: shot.eye![0], y: shot.eye![1], z: shot.eye![2] }, new Vector3());
  const inside = touching(eye, none, lens);
  if (inside.length > 0) bad.push(`${shot.view} at ${s.toFixed(0)} m is inside ${inside.join(', ')}`);
  if (shot.view === 'eyes') continue;
  const way = new Vector3().subVectors(head, eye);
  const far = way.length();
  way.normalize();
  const hit = physics.world.castRay(new Ray(eye, way), far - 0.3, true, undefined, undefined, undefined, undefined, (c) => !c.isSensor() && !aLog(c));
  if (hit) bad.push(`${shot.view} at ${s.toFixed(0)} m is blocked by ${what(hit.collider)?.what ?? 'an unnamed solid'}`);
}
say(bad.length === 0, `every view is clear, all the way through its shot (half metres of each: ${JSON.stringify(looks)})${bad.length > 0 ? `: ${bad.length} not, as ${bad.slice(0, 4).join('; ')}` : ''}`);
say(looks.eyes > 0 && looks.her > 0 && looks.outside > 0 && shotAt(FLUME_MARKS.lip + 2).view === 'eyes' && shotAt(FLUME_MARKS.lip + 9).view === 'her' && shotAt(FLUME_MARKS.splash).view === 'outside', 'her eyes go over the top, her face falls, and the log is seen hitting the water');

// A child who gets in can always get out: jumping, whichever way she goes.
const body = new CharacterBody(physics, { radius: PLAYER_RADIUS, height: KID_HEIGHT }, 'log flume wader');
const way = new Vector3();
const DT = 1 / 60;
const inTheWater = (at: Vector3): boolean => {
  const d = place.design(at, q);
  if (inPool(d.x, d.z)) return d.y < FLUME_WATER + 0.2;
  return FLUME_CIRCUIT.some((c) => Math.abs(d.y - c.p[1]) < 0.95 && Math.hypot(d.x - c.p[0], d.z - c.p[2]) < FLUME_CHANNEL_HALF);
};
const stand = (x: number, y: number, z: number): boolean => {
  const at = place.world({ x, y, z }, new Vector3());
  const under = body.floorBelow(at.x, at.y, at.z, 3);
  if (!under) return false;
  body.place(under.x, under.y, under.z);
  return true;
};
const go = (bearing: number, seconds: number): void => {
  const a = place.world({ x: 0, y: 0, z: 0 }, new Vector3());
  const b = place.world({ x: Math.cos(bearing), y: 0, z: Math.sin(bearing) }, new Vector3());
  way.subVectors(b, a).normalize().multiplyScalar(PLAYER_MAX_SPEED);
  for (let t = 0; t < seconds; t += DT) {
    body.velocity.copy(way);
    if (body.supported && body.vUp <= 0) body.vUp = JUMP_SPEED;
    body.move(DT);
    physics.step(DT);
    if (t > 0.3 && !inTheWater(body.feet) && body.supported) return;
  }
};
let tried = 0;
let out = 0;
const dry = new Set<string>();
const stuck: string[] = [];
course.poseAt(FLUME_WAY.distanceAt((seconds - FLUME_LAGS[2]) % seconds), pose);
const empty = pose.position.clone();
const spots: [string, number, number, number][] = [
  ['the pool', -8, FLUME_WATER + 0.5, -2],
  ['the far end of the pool', -15, FLUME_WATER + 0.5, 2],
  ['under the drop', -1, FLUME_WATER + 0.5, -3],
  ['the channel by the platform', 3, FLUME_WATER + 0.5, 7],
  ['the bend to the lift', 17.4, FLUME_WATER + 0.5, -2.5],
  ['the foot of the lift', 7.4, FLUME_WATER + 0.8, -12],
  ['half way up the lift', -2, 8, -12],
  ['along the top', 0, FLUME_TOP + 0.5, -7.9],
  // The third log is empty, and hollow: where it waits as the ride is built.
  ['an empty log', empty.x, empty.y + 1.5, empty.z],
];
for (const [name, x, y, z] of spots) {
  let ways = 0;
  for (let k = 0; k < 8; k += 1) {
    if (!stand(x, y, z)) {
      stuck.push(`${name}: nowhere to stand`);
      break;
    }
    if (!inTheWater(body.feet)) dry.add(`${name} (${place.design(body.feet, q).toArray().map((n) => n.toFixed(2)).join(', ')})`);
    go((k * Math.PI) / 4 + 0.2, 6);
    tried += 1;
    if (!inTheWater(body.feet)) {
      ways += 1;
      out += 1;
    }
  }
  // Up on the lift a jump along the channel lands in the channel; either side of it is out.
  if (ways < 4) stuck.push(`${name}: out on ${ways} of 8 ways`);
}
say(dry.size === 0, `each place she starts from really is in the water${dry.size > 0 ? `, but not ${[...dry].join('; ')}` : ''}`);
say(stuck.length === 0, `a child in the water gets out again, jumping: ${out} of ${tried} tries from ${spots.length} places${stuck.length > 0 ? `; ${stuck.join('; ')}` : ''}`);
body.dispose();

// ------------------------------------------------------------ the ride, run

/** Only what the ride asks of her. */
const player = {
  model: { root: new Group() },
  position: new Vector3(0, -500, 0),
  riding: false,
  ended: null as { x: number; y: number; z: number } | null,
  holder: null as RideHolder | null,
  beginRide(holder: RideHolder): void {
    this.riding = true;
    this.holder = holder;
  },
  endRide(at: { x: number; y: number; z: number }): void {
    this.riding = false;
    this.ended = at;
    this.position.set(at.x, at.y, at.z);
  },
  setRideFrame(at: Vector3): void {
    this.position.copy(at);
  },
  teleportTo(x: number, y: number, z: number): void {
    this.position.set(x, y, z);
  },
};
ride.attachPlayer(player as never);
let elapsed = 0;
const run = (seconds_: number, until: () => boolean = () => false): number => {
  let t = 0;
  for (; t < seconds_ && !until(); t += 1 / 30) {
    elapsed += 1 / 30;
    ride.update({ dt: 1 / 30, elapsed, frame: Math.round(elapsed * 30) } as never);
  }
  return t;
};
const safe = (): string | null => {
  const at = player.ended;
  if (!at) return 'she was never let off';
  const d = place.design(at, new Vector3());
  if (Math.abs(d.y - FLUME_STATION.deckY) > 0.05 || Math.abs(d.x) > FLUME_STATION.half || d.z < FLUME_STATION.edgeZ + PLAYER_RADIUS - 0.05) return `let off at ${d.x.toFixed(1)}, ${d.y.toFixed(1)}, ${d.z.toFixed(1)}`;
  if (!physics.standsClear({ radius: PLAYER_RADIUS, height: KID_HEIGHT }, at.x, at.y + 0.02, at.z, { people: false } as never)) return 'let off inside something';
  return null;
};
if (!ride.requestBoard()) say(false, 'she could not get on');
const lapTime = run(200, () => !player.riding);
const whole = safe();
say(whole === null && lapTime > seconds, `a whole ride of ${lapTime.toFixed(0)} s ends with her standing on the platform${whole ? `: ${whole}` : ''}`);
const early: string[] = [];
for (let t = 1; t < seconds; t += 5) {
  player.ended = null;
  ride.requestBoard();
  ride.setLap(t);
  run(0.2);
  ride.endRide();
  const wrong = safe();
  if (wrong) early.push(`${t} s in, ${wrong}`);
}
say(early.length === 0, `and so does getting off early, at any point of it${early.length > 0 ? `: ${early.join('; ')}` : ''}`);

// Wherever the logs are when she comes up, the first to reach the platform is hers to ride, and her pet's.
const past = (log: number): number => place.design(ride.cars[log]!.getWorldPosition(p), q).x;
const byPlatform = (log: number): boolean => Math.abs(past(log)) < 1 && q.z > FLUME_STATION.edgeZ - 3 && q.z < FLUME_STATION.edgeZ;
const passed: string[] = [];
const rode = new Set<number>();
let longest = 0;
for (let t = 0.5; t < seconds; t += 2.5) {
  player.position.set(0, -500, 0);
  ride.setLap(t);
  run(0.1);
  const leaving = ride.cars.findIndex((_, log) => byPlatform(log) && past(log) > 0);
  place.world({ x: 0, y: FLUME_STATION.deckY, z: FLUME_STATION.edgeZ + 1.3 }, player.position);
  const here = (): number => ride.cars.findIndex((_, log) => log !== leaving && byPlatform(log) && past(log) > -0.05);
  longest = Math.max(longest, run(90, () => here() >= 0));
  const first = here();
  // It rolls in the last of the way slowly.
  run(1.5, () => ride.interactZones().length > 0);
  const [zone] = ride.interactZones();
  const when = `up ${t.toFixed(0)} s after a log left`;
  if (!zone || zone.highlight?.object !== ride.cars[first]) {
    passed.push(`${when}, log ${first + 1} floats past`);
    continue;
  }
  zone.actions()[0]!.run();
  if (!player.riding) passed.push(`${when}, log ${first + 1} would not have her`);
  run(8);
  const log = ride.cars[first]!;
  log.updateWorldMatrix(true, false);
  const pet = { x: 0, y: 0, z: 0, facing: 0, turn: new Quaternion(), mood: 'happy' } as unknown as CompanionSeat;
  if (log.worldToLocal(v.copy(player.position)).length() > 1) passed.push(`${when}, she is not in log ${first + 1}`);
  if (!player.holder?.companion?.beside(pet) || log.worldToLocal(v.set(pet.x, pet.y, pet.z)).length() > 1.2) passed.push(`${when}, her pet is not in log ${first + 1}`);
  if (ride.camera.position.distanceTo(player.position) > 3) passed.push(`${when}, her eyes are not in log ${first + 1}`);
  player.ended = null;
  run(200, () => !player.riding);
  const wrong = safe();
  if (wrong) passed.push(`${when}, ${wrong}`);
  rode.add(first);
}
say(passed.length === 0, `whenever she comes up, the first log to arrive takes her and her pet, within ${longest.toFixed(0)} s${passed.length > 0 ? `, but not ${passed.length} times: ${passed.slice(0, 5).join('; ')}` : ''}`);
say(rode.size === FLUME_LAGS.length, `and that is every log in its turn: ${rode.size} of ${FLUME_LAGS.length}`);

// A child in one log when she rides off in another is still let out, once hers is home.
let ticket: number | null = thrillRideService('logFlume')!.join();
const child = {
  driver: { thrillTicket: () => ticket },
  position: new Vector3(),
  usesWheelchair: false,
  scripted: false,
  beginScripted(): void {},
  endScripted(): void {},
  setScriptedFace(): void {},
  setScriptedPose(x: number, y: number, z: number): void {
    this.position.set(x, y, z);
  },
  setScriptedSeat(x: number, y: number, z: number): void {
    this.position.set(x, y, z);
  },
};
const withChild = (seconds_: number, until: () => boolean): boolean => {
  for (let t = 0; t < seconds_ && !until(); t += 1 / 30) {
    run(1 / 60);
    if (ticket !== null && thrillRideService('logFlume')!.finished(ticket)) ticket = null;
    ride.carryRiders([child] as never, 1 / 30);
  }
  return until();
};
player.position.set(0, -500, 0);
ride.setLap(seconds - 1);
const childOff = withChild(150, () => ride.riderPhases()[0] === 'riding' && ride.along > 5);
place.world({ x: 0, y: FLUME_STATION.deckY, z: FLUME_STATION.edgeZ + 1.3 }, player.position);
const another = withChild(60, () => ride.interactZones().length > 0);
ride.interactZones()[0]?.actions()[0]!.run();
const together = player.riding && ride.riderPhases()[0] === 'riding';
withChild(120, () => !player.riding);
player.position.set(0, -500, 0);
const home = withChild(150, () => ticket === null);
say(childOff && another && together && home, `a child in another log is let out after her ride (away ${childOff}, she boards the next ${another}, both out ${together}, child home ${home})`);

// She stands about in the water: whatever comes up behind her waits, clear of her, and the rest float on.
const paddling: string[] = [];
let nearestLog = Infinity;
for (const [name, x, y, z] of spots.slice(0, -1)) {
  player.position.set(0, -500, 0);
  ride.setLap(20);
  place.world({ x, y: y - 0.7, z }, player.position);
  const inPoolNow = inPool(x, z) && y < FLUME_WATER + 1;
  const her = FLUME_CIRCUIT.reduce((a, b) => (Math.hypot(x - b.p[0], z - b.p[2], y - 0.5 - b.p[1]) < Math.hypot(x - a.p[0], z - a.p[2], y - 0.5 - a.p[1]) ? b : a)).s;
  const behind = (log: number): number => (((her - ride.alongOf(log)) % FLUME_LENGTH) + FLUME_LENGTH) % FLUME_LENGTH;
  let before = [0, 1, 2].map((log) => (inPoolNow ? ride.alongOf(log) : behind(log)));
  const start = [...before];
  for (let t = 0; t < 90; t += 0.5) {
    run(0.5);
    before = before.map((was, log) => {
      const now = inPoolNow ? ride.alongOf(log) : behind(log);
      if (inPoolNow ? was < FLUME_MARKS.lip && now > FLUME_MARKS.lip : was < 60 && now > was + 60) paddling.push(`${name}: log ${log} went ${inPoolNow ? 'down the fall at' : 'through'} her`);
      return now;
    });
  }
  if (!inPoolNow) for (const [log, now] of before.entries()) if (start[log]! > 2) nearestLog = Math.min(nearestLog, now);
}
player.position.set(0, -500, 0);
say(paddling.length === 0 && nearestLog > FLUME_LOG_HALF_LENGTH + 1, `standing in the water, no log ever comes down on her or up behind her: they wait ${nearestLog.toFixed(1)} m off${paddling.length > 0 ? `, but ${paddling.join('; ')}` : ''}`);
for (const [name, x, y, z] of [['on the platform', 0, FLUME_STATION.deckY, FLUME_STATION.edgeZ + 1], ['on the lawn', 10, 0, -2], ['under the top', 0, 0, -7.5]] as const) {
  place.world({ x, y, z }, player.position);
  const was = ride.along;
  run(1);
  say(ride.along > was, `and go on with her ${name}`);
}

// An hour of it, with her on and off as she likes.
const ran = runTrains(ride, FLUME_LENGTH, place.world({ x: 0, y: FLUME_STATION.deckY, z: FLUME_STATION.edgeZ + 1.3 }, new Vector3()), 3600, 5);
const ends = ran.nearest - 2 * FLUME_LOG_HALF_LENGTH;
say(ran.laps > 90 && ran.rides > 15 && ends > 2 && ran.problems.length === 0, `an hour of it, ${ran.laps.toFixed(0)} laps and ${ran.rides} rides: no two logs nearer than ${ends.toFixed(1)} m, end to end, and none stops but at the platform${ran.problems.length > 0 ? `; ${ran.problems.slice(0, 5).join('; ')}` : ''}`);

flumeOnFoot(world, ride, place, say);
rideStairsOnFoot(world, ride, place, say);
flumePets(world, ride, place, say);

if (problems.length > 0) {
  console.error(`check:log-flume: ${problems.length} problem(s)`);
  process.exit(1);
}
