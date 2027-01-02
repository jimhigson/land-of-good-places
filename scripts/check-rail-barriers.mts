/**
 * **`check:rail-barriers`: the barriers along the railway's platforms**
 * (`src/world/train/barrier.ts`), as built, with the real trains and the real
 * `Player`.
 *
 * Down with no train near, up for the whole of every stop; no way on to the
 * line past them but a hop, and a hop is a way off it from either side; clear
 * of the train and the canopy as they turn; and never down on anybody.
 *
 * `PROVE=<name>` breaks one thing on purpose, and the check must then fail:
 * `ghost-arms` (the arms stop nobody), `no-fence-ends` (the fence does not come in
 * to the platforms), `late` (they start up as the train stands), `early` (they
 * come down with the train still there), `on-her` (they come down whoever is
 * under them), `tall` (an arm four metres tall), `long` (arms half as long
 * again: into the canopy).
 */
import { Matrix4, Object3D, Quaternion, Vector3 } from 'three';
import { buildHeadlessPark, quietly } from './park-harness.mts';
import { RealPlayer } from './realPlayer.mts';
import { KID_HEIGHT } from '../src/art/models/kidHeight.ts';
import { NPC_RADIUS } from '../src/core/constants.ts';
import type { Collider, Mover } from '../src/physics/Physics.ts';
import { STATION_GAP } from '../src/world/train/clearance.ts';
import type { Station } from '../src/world/train/station.ts';
import type { Train } from '../src/world/train/Train.ts';

const PROVE = process.env['PROVE'] ?? '';
const problems: string[] = [];
const say = (ok: boolean, what: string): void => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`);
  if (!ok) problems.push(what);
};

const { world } = buildHeadlessPark();
const { physics, train: railway } = world;
const { route, stations, barriers } = railway;
physics.flush();
physics.step(0);

interface Gate { readonly station: Station; readonly arms: readonly { readonly pivot: Object3D; readonly mover: Mover }[] }
const inside = barriers as unknown as { gates: readonly Gate[]; someoneUnder(gate: Gate): boolean; trainNear(station: Station, trains: readonly Train[]): boolean };
const armsOf = inside.gates.flatMap((gate) => gate.arms);
say(stations.length > 0 && armsOf.length === stations.length * 4, `${armsOf.length} arms at ${stations.length} stations: two to a platform`);

const near = (what: string, reach: number): Collider[] => {
  const found: Collider[] = [];
  physics.world.forEachCollider((c) => {
    const t = c.translation();
    if (physics.infoOf(c)?.what === what && stations.some((s) => Math.hypot(t.x - s.standX, t.z - s.standZ) < reach)) found.push(c);
  });
  return found;
};

if (PROVE === 'ghost-arms') physics.setMoverEnabled = () => undefined;
if (PROVE === 'ghost-arms') for (const { mover } of armsOf) mover.body.setEnabled(false);
if (PROVE === 'no-fence-ends') for (const c of [...near('railway fence', STATION_GAP), ...near('railway fence post', STATION_GAP)]) c.setEnabled(false);
if (PROVE === 'late') inside.trainNear = (station, trains) => trains.some((t) => t.stoppedAt() === station.index);
if (PROVE === 'early') {
  const real = inside.trainNear.bind(barriers);
  let stood = 0;
  inside.trainNear = (station, trains) => {
    const here = trains.some((t) => t.stoppedAt() === station.index);
    stood = here ? stood + 1 : 0;
    return stood > 300 ? false : real(station, trains);
  };
}
if (PROVE === 'on-her') inside.someoneUnder = () => false;
if (PROVE === 'tall') for (const { mover } of armsOf) for (const c of mover.colliders) c.setHalfExtents({ ...c.halfExtents(), y: 4 });

let elapsed = 0;
const away = new Vector3(0, -500, 0);
const trains = (dt: number): void => {
  elapsed += dt;
  railway.update({ dt, elapsed, frame: 0, playerPosition: away, input: { justPressed: () => false } } as never);
};
// ------------------------------------------------------------ up and down, with the trains

{
  let stops = 0;
  let notUp = 0;
  let notDown = 0;
  let downFrames = 0;
  let underTheTrain = 0;
  let leastLead = Infinity;
  let mostLead = 0;
  let mostAfter = 0;
  for (const dt of [1 / 120, 1 / 60, 1 / 20]) {
    const was = stations.map(() => false);
    const upAt = stations.map(() => NaN);
    const leftAt = stations.map(() => NaN);
    for (let t = 0; t < 240; t += dt) {
      trains(dt);
      stations.forEach((station, i) => {
        const lift = barriers.liftAt(i);
        const standing = railway.trains.some((each) => each.stoppedAt() === i);
        if (standing && lift !== 1) notUp += 1;
        // Asked of where the cars are drawn, not of the rule the barriers go by.
        const gaps = railway.trains.flatMap((each) => each.cars.map((car) => Math.hypot(car.root.position.x - station.standX, car.root.position.z - station.standZ)));
        const nearest = Math.min(...gaps);
        if (nearest > 24) {
          downFrames += 1;
          if (lift !== 0) notDown += 1;
        }
        if (nearest < 4.5 && lift < 1) underTheTrain += 1;
        if (lift === 1 && Number.isNaN(upAt[i])) upAt[i] = elapsed;
        if (lift < 1) upAt[i] = NaN;
        if (standing && !was[i] && t > 20) {
          stops += 1;
          leastLead = Math.min(leastLead, elapsed - upAt[i]!);
          mostLead = Math.max(mostLead, elapsed - upAt[i]!);
        }
        if (!standing && was[i]) leftAt[i] = elapsed;
        if (lift === 0 && !Number.isNaN(leftAt[i])) {
          mostAfter = Math.max(mostAfter, elapsed - leftAt[i]!);
          leftAt[i] = NaN;
        }
        was[i] = standing;
      });
    }
  }
  say(stops >= 12 && notUp === 0, `up for the whole of ${stops} stops (${notUp} frames not), at 20, 60 and 120 frames a second`);
  say(leastLead > 0.5, `all the way up ${leastLead.toFixed(1)} to ${mostLead.toFixed(1)} s before the train stands`);
  say(underTheTrain === 0, `never less than up with a carriage beside the platform (${underTheTrain} frames)`);
  say(downFrames > 1000 && notDown === 0, `down with no train near: ${downFrames} frames, ${notDown} not; down again at most ${mostAfter.toFixed(1)} s after the train starts off`);
}

/** Runs the trains on till this station is shut, and leaves them there. */
const shut = (i: number): void => {
  for (let t = 0; barriers.liftAt(i) !== 0 && t < 200; t += 1 / 60) trains(1 / 60);
  physics.step(0);
  if (barriers.liftAt(i) !== 0) say(false, `${stations[i]!.name}: never shut in 200 s`);
};

// ------------------------------------------------------------ clear of the train, the canopy and each other

{
  const isTrain = (c: Collider): boolean => /^train /.test(physics.infoOf(c)?.what ?? '');
  const isRoof = (c: Collider): boolean => /^station (canopy|bench|platform)/.test(physics.infoOf(c)?.what ?? '');
  const beside = [...near('railway fence', STATION_GAP + 1), ...near('railway fence post', STATION_GAP + 1), ...near('station barrier post', 20)];
  const meets = new Set<string>();
  const pose = new Matrix4();
  const at = new Vector3();
  const turn = new Quaternion();
  let asked = 0;
  for (let f = 0; f < 60 * 90; f += 1) {
    trains(1 / 60);
    if (f % 3 !== 0) continue;
    physics.step(0);
    for (const gate of inside.gates) {
      for (const { pivot, mover } of gate.arms) {
        for (const c of mover.colliders) {
          const half = c.halfExtents()!;
          const { x, y, z } = c.translationWrtParent()!;
          const long = PROVE === 'long' ? 1.5 : 1;
          pose.copy(pivot.matrixWorld).multiply(new Matrix4().makeTranslation(x, y, z * long)).decompose(at, turn, new Vector3());
          asked += 1;
          physics.world.intersectionsWithShape(at, turn, new physics.R.Cuboid(half.x, half.y, half.z * long), (o) => { meets.add(`an arm meets a ${physics.infoOf(o)?.what}`); return true; }, undefined, undefined, undefined, undefined, (c2) => isTrain(c2) || isRoof(c2));
        }
      }
    }
    for (const c of beside) physics.world.intersectionsWithShape(c.translation(), c.rotation(), c.shape, () => { meets.add(`a train meets a ${physics.infoOf(c)?.what}`); return true; }, undefined, undefined, undefined, undefined, isTrain);
  }
  say(meets.size === 0 && asked > 10000 && beside.length >= stations.length * 8, `the arms turn clear of the trains and the canopies, and the trains pass clear of the posts and the fence's ends (${beside.length} of them)${meets.size > 0 ? `: ${[...meets].join('; ')}` : ''}`);
}

// ------------------------------------------------------------ her

const her = quietly(() => new RealPlayer(physics, 0, 0));
const point = new Vector3();
const tangent = new Vector3();
/** World place `along` the line from a station's middle and `across` it, on whatever is underfoot there. */
const place = (station: Station, along: number, across: number): Vector3 => {
  const d = route.wrap(station.distance + along);
  route.pointAt(d, point);
  route.tangentAt(d, tangent);
  const x = point.x + tangent.z * across;
  const z = point.z - tangent.x * across;
  const hit = physics.world.castRay(new physics.R.Ray({ x, y: point.y + 1.2, z }, { x: 0, y: -1, z: 0 }), 6, true, physics.R.QueryFilterFlags.EXCLUDE_SENSORS, undefined, undefined, undefined, (c) => /^(ground|station platform|railway ballast)$/.test(physics.infoOf(c)?.what ?? ''));
  return new Vector3(x, hit ? point.y + 1.2 - hit.timeOfImpact : point.y, z);
};
/** How far off the line's middle she is, metres, on `side`. */
const offLine = (side: number): number => {
  const d = route.distanceNear(her.position.x, her.position.z);
  route.pointAt(d, point);
  route.tangentAt(d, tangent);
  return ((her.position.x - point.x) * tangent.z - (her.position.z - point.z) * tangent.x) * side;
};
const alongLine = (station: Station): number => {
  const gap = route.forwardGap(station.distance, route.distanceNear(her.position.x, her.position.z));
  return gap > route.length / 2 ? gap - route.length : gap;
};

/** Pushed square over the line from `from` across to `to`; true if she gets there. */
const cross = (station: Station, along: number, from: number, to: number, side: number, sprint: boolean, hop: boolean): boolean => {
  const start = place(station, along, from * side);
  const goal = place(station, along, to * side);
  her.put(start.setY(start.y + 0.02));
  for (let k = 0; k < 120; k += 1) {
    her.step(1 / 60, goal.x - start.x, goal.z - start.z, sprint, hop && k % 15 === 5);
    const off = offLine(side);
    if (from > to ? off <= to : off >= to) return true;
  }
  return false;
};

/** In from outside, and out from the middle of the track: where the barrier, and the fence's ends, are between. */
const ALONG = Array.from({ length: 27 }, (_, i) => -6.5 + i * 0.5);
const INSIDE = 0.45;
{
  const through: string[] = [];
  const noHopOn: string[] = [];
  const noWayOff: string[] = [];
  let walks = 0;
  let hops = 0;
  stations.forEach((station, i) => {
    shut(i);
    for (const side of [1, -1]) {
      for (const along of ALONG) {
        const onDeck = Math.abs(along) < 3.6;
        const outside = onDeck ? 1.85 : 3.3;
        const where = `${station.name}, ${side > 0 ? 'right' : 'left'} platform, ${along.toFixed(1)} m along`;
        for (const sprint of [false, true]) {
          walks += 2;
          if (cross(station, along, outside, INSIDE, side, sprint, false)) through.push(`${where}, on to the line${sprint ? ', running' : ''}`);
          if (cross(station, along, 0, outside, side, sprint, false)) through.push(`${where}, off the line${sprint ? ', running' : ''}`);
        }
        // Hopped where there is nothing of the station's own over it or behind it, nor a barrier's post.
        if ((along < 0.6 && along > -3.4) || Math.abs(along) === 3.5) continue;
        hops += 1;
        if (!cross(station, along, outside, INSIDE, side, false, true)) noHopOn.push(where);
        if (!cross(station, along, 0, outside - 0.2, side, false, true)) noWayOff.push(`${where} (got to ${offLine(side).toFixed(2)} m off, ${alongLine(station).toFixed(1)} along)`);
      }
    }
  });
  say(walks > 200 && through.length === 0, `shut, nobody walks through: ${walks} walks, ${through.length} got by${through.length > 0 ? `: ${through.slice(0, 4).join('; ')}` : ''}`);
  say(hops > 20 && noHopOn.length === 0, `shut, she hops it: on to the line at ${hops - noHopOn.length} places of ${hops}${noHopOn.length > 0 ? `; not ${noHopOn.slice(0, 4).join('; ')}` : ''}`);
  say(hops > 20 && noWayOff.length === 0, `shut, she hops back off the line, either side: at ${hops - noWayOff.length} places of ${hops}${noWayOff.length > 0 ? `; not ${noWayOff.slice(0, 4).join('; ')}` : ''}`);
}

// ------------------------------------------------------------ nobody under one as it comes down

{
  const armSolids = new Set(armsOf.flatMap(({ mover }) => mover.colliders.map((c) => c.handle)));
  const capsule = new physics.R.Capsule(KID_HEIGHT / 2 - 0.5, 0.5);
  const other = new Object3D();
  const child = physics.movingCapsule(other, NPC_RADIUS, KID_HEIGHT, 'somebody under a barrier');
  /** Is anything solid of an arm in a child stood at `at`? */
  const hit = (at: Vector3): boolean => {
    let found = false;
    physics.world.intersectionsWithShape({ x: at.x, y: at.y + KID_HEIGHT / 2, z: at.z }, { x: 0, y: 0, z: 0, w: 1 }, capsule, () => { found = true; return false; }, undefined, undefined, undefined, undefined, (c) => armSolids.has(c.handle));
    return found;
  };
  const gone = (i: number): void => { for (let t = 0; railway.trains.some((each) => inside.trainNear(stations[i]!, [each])) && t < 200; t += 1 / 60) trains(1 / 60); };
  const standing = (i: number): void => { for (let t = 0; !railway.trains.some((each) => each.stoppedAt() === i) && t < 200; t += 1 / 60) trains(1 / 60); };
  let hits = 0;
  let moved = 0;
  let waited = 0;
  let shutAfter = 0;
  let times = 0;
  stations.forEach((station, i) => {
    for (const side of [1, -1]) {
      for (const along of [-2.2, 0, 2]) {
        const under = place(station, along, 1.05 * side);
        // Her, stood there from when it is still up; a child the same.
        for (const who of ['her', 'child'] as const) {
          standing(i);
          gone(i);
          // The trains have gone and it is on its way down: still high as she steps under it.
          if (who === 'her') her.put(under);
          else { other.position.copy(under); other.updateMatrixWorld(true); physics.step(0); }
          const from = her.position.clone();
          times += 1;
          for (let k = 0; k < 60 * 4; k += 1) {
            trains(1 / 60);
            if (who === 'her') her.step(1 / 60, 0, 0, false);
            else physics.step(1 / 60);
            if (hit(under)) hits += 1;
            if (barriers.liftAt(i) > 0) waited += 1;
          }
          if (who === 'her') moved = Math.max(moved, from.distanceTo(her.position));
          her.put(place(station, 2.4, 3.1 * side));
          other.position.set(0, -500, 0);
          other.updateMatrixWorld(true);
          let t = 0;
          for (; barriers.liftAt(i) > 0 && t < 30; t += 1 / 60) { trains(1 / 60); physics.step(1 / 60); }
          shutAfter = Math.max(shutAfter, t);
        }
      }
    }
  });
  say(times > 0 && hits === 0 && waited === times * 240, `with her or a child under it, it waits: ${times} times, ${hits} frames with an arm down on somebody, still up for ${waited} frames of ${times * 240}`);
  say(moved < 0.03, `and moves her nowhere (${(moved * 100).toFixed(1)} cm)`);
  say(shutAfter < 3, `it shuts within ${shutAfter.toFixed(1)} s of their going`);

  // Running in under it, at every moment of its coming down.
  let caught = 0;
  let worst = 0;
  let runs = 0;
  for (let late = 0; late < 90; late += 3) {
    const station = stations[late % stations.length]!;
    const i = station.index;
    standing(i);
    gone(i);
    for (let k = 0; k < late; k += 1) trains(1 / 60);
    const from = place(station, 2, 2.4);
    const to = place(station, 2, 0);
    her.put(from);
    runs += 1;
    for (let k = 0; k < 90; k += 1) {
      const was = her.position.clone();
      trains(1 / 60);
      her.step(1 / 60, to.x - from.x, to.z - from.z, true);
      const inArm = (her.insides.body as unknown as { overlapDepth(): number }).overlapDepth();
      if (inArm > 0.03) caught += 1;
      worst = Math.max(worst, was.distanceTo(her.position));
    }
  }
  say(caught === 0 && worst < 0.35, `running in under it at ${runs} moments of its coming down, it never closes on her (${caught} frames in something) nor throws her (${worst.toFixed(2)} m in a frame at most)`);
  physics.setMoverEnabled(child, false);
}

// ------------------------------------------------------------ on and off the train, and held still when paused

{
  railway.attachPlayer(her.player);
  const ride = (dt: number): void => { trains(dt); her.step(dt, 0, 0, false); };
  const trips: string[] = [];
  for (const station of stations) {
    for (const platform of station.platforms) {
      shut(station.index);
      her.put(new Vector3(platform.standX, platform.surfaceY + 0.02, platform.standZ));
      let t = 0;
      for (; !railway.requestBoard() && t < 200; t += 1 / 60) ride(1 / 60);
      const aboard = railway.isRiding;
      const stop = railway.ridden?.stoppedAt() ?? -1;
      const upOn = barriers.liftAt(stop) === 1;
      for (t = 0; (railway.ridden?.stoppedAt() ?? stop) === stop && t < 200; t += 1 / 60) ride(1 / 60);
      const off = railway.ridden?.stoppedAt() ?? -1;
      railway.requestAlight();
      for (let k = 0; k < 30; k += 1) ride(1 / 60);
      const down = stations[off]?.covers(her.position.x, her.position.z) ?? false;
      const upOff = barriers.liftAt(off) === 1;
      if (!(aboard && upOn && down && upOff && !railway.isRiding)) trips.push(`${station.name}: aboard ${aboard}, barrier up ${upOn}; off on a platform ${down}, barrier up ${upOff}`);
    }
  }
  say(trips.length === 0, `she gets on from every platform and off at the next, the barriers up both times${trips.length > 0 ? `: ${trips.join('; ')}` : ''}`);

  her.put(new Vector3(0, 0, 0));
  let f = 0;
  while (!(barriers.liftAt(0) > 0.3 && barriers.liftAt(0) < 0.7) && f < 60 * 200) { trains(1 / 60); f += 1; }
  const half = barriers.liftAt(0);
  for (let k = 0; k < 120; k += 1) trains(0);
  say(half > 0 && half < 1 && barriers.liftAt(0) === half, `half way with the game paused, it holds still (${half.toFixed(2)})`);
}

if (problems.length > 0) {
  console.error(`check:rail-barriers: ${problems.length} problem(s)`);
  process.exit(1);
}
