/**
 * **`check:rail-barriers`: the barriers across the railway line, before and
 * after each station** (`src/world/train/barrier.ts`), as built, with the real
 * trains and the real `Player`.
 *
 * Down with no train near, up for the whole of every stop and while any of a
 * train goes through; no way along the line past them but a hop; clear of the
 * train as they turn; never down on anybody; and no hindrance to crossing the
 * track from one platform to the other.
 *
 * `PROVE=<name>` breaks one thing on purpose, and the check must then fail:
 * `ghost-arms` (the arms stop nobody), `late` (they start up as the train
 * stands), `early` (they come down with the train still there), `always-up`
 * (they never come down), `on-her` (they come down whoever is under them),
 * `tall` (an arm four metres tall), `edges` (something shuts the platforms'
 * edges), `paused` (they go on turning with the game paused).
 */
import { Matrix4, Object3D, Quaternion, Vector3 } from 'three';
import { buildHeadlessPark, quietly } from './park-harness.mts';
import { RealPlayer } from './realPlayer.mts';
import { KID_HEIGHT } from '../src/art/models/kidHeight.ts';
import { NPC_RADIUS } from '../src/core/constants.ts';
import type { Collider, Mover } from '../src/physics/Physics.ts';
import { upAt } from '../src/world/terrain.ts';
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

interface Gate { readonly distance: number; readonly arms: readonly { readonly pivot: Object3D; readonly mover: Mover }[] }
const inside = barriers as unknown as { gates: readonly Gate[]; someoneUnder(gate: Gate): boolean; trainNear(at: { readonly distance: number }, trains: readonly Train[]): boolean };
const armsOf = inside.gates.flatMap((gate) => gate.arms);
say(stations.length > 0 && armsOf.length === stations.length * 2, `${armsOf.length} arms at ${stations.length} stations: one before it and one after`);

const near = (what: string, reach: number): Collider[] => {
  const found: Collider[] = [];
  physics.world.forEachCollider((c) => {
    const t = c.translation();
    if (physics.infoOf(c)?.what === what && armsOf.some(({ pivot }) => Math.hypot(t.x - pivot.position.x, t.z - pivot.position.z) < reach)) found.push(c);
  });
  return found;
};

if (PROVE === 'ghost-arms') physics.setMoverEnabled = () => undefined;
if (PROVE === 'ghost-arms') for (const { mover } of armsOf) mover.body.setEnabled(false);
if (PROVE === 'always-up') inside.trainNear = () => true;
if (PROVE === 'late') inside.trainNear = (at, trains) => trains.some((t) => stations[t.stoppedAt() ?? -1]?.distance === at.distance);
if (PROVE === 'early') {
  const real = inside.trainNear.bind(barriers);
  let stood = 0;
  inside.trainNear = (at, trains) => {
    const here = trains.some((t) => stations[t.stoppedAt() ?? -1]?.distance === at.distance);
    stood = here ? stood + 1 : 0;
    return stood > 300 ? false : real(at, trains);
  };
}
if (PROVE === 'edges') {
  for (const platform of stations.flatMap((station) => station.platforms)) {
    const at = new Vector3();
    const turn = new Quaternion();
    platform.group.matrix.clone().multiply(new Matrix4().makeTranslation(-platform.side * 1.1, 0.9, 0)).decompose(at, turn, new Vector3());
    physics.world.createCollider(physics.R.ColliderDesc.cuboid(0.05, 0.05, 3.5).setTranslation(at.x, at.y, at.z).setRotation(turn));
  }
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
  let passes = 0;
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
        const passing = inside.gates[i]!.arms.some(({ pivot }) => railway.trains.some((each) => each.cars.some((car) => Math.hypot(car.root.position.x - pivot.position.x, car.root.position.z - pivot.position.z) < 2)));
        if (passing) passes += 1;
        if (passing && lift < 1) underTheTrain += 1;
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
  say(passes > 1000 && underTheTrain === 0, `never less than up with a carriage going through (${underTheTrain} frames of ${passes})`);
  say(downFrames > 1000 && notDown === 0, `down with no train near: ${downFrames} frames, ${notDown} not; down again at most ${mostAfter.toFixed(1)} s after the train starts off`);
}

/** Runs the trains on till this station is shut, and leaves them there. */
const shut = (i: number): void => {
  for (let t = 0; barriers.liftAt(i) !== 0 && t < 200; t += 1 / 60) trains(1 / 60);
  physics.step(0);
  if (barriers.liftAt(i) !== 0) say(false, `${stations[i]!.name}: never shut in 200 s`);
};

// ------------------------------------------------------------ clear of the train and the station

{
  const isTrain = (c: Collider): boolean => /^train /.test(physics.infoOf(c)?.what ?? '');
  const isRoof = (c: Collider): boolean => /^station (canopy|bench|platform)/.test(physics.infoOf(c)?.what ?? '');
  const beside = [...near('railway fence', 4), ...near('railway fence post', 4), ...near('rail barrier post', 1)];
  const meets = new Set<string>();
  const pose = new Matrix4();
  const at = new Vector3();
  const turn = new Quaternion();
  let asked = 0;
  for (let f = 0; f < 60 * 60; f += 1) {
    trains(1 / 60);
    if (f % 4 !== 0) continue;
    physics.step(0);
    for (const gate of inside.gates) {
      for (const { pivot, mover } of gate.arms) {
        for (const c of mover.colliders) {
          const half = c.halfExtents()!;
          const { x, y, z } = c.translationWrtParent()!;
          pose.copy(pivot.matrixWorld).multiply(new Matrix4().makeTranslation(x, y, z)).decompose(at, turn, new Vector3());
          asked += 1;
          physics.world.intersectionsWithShape(at, turn, new physics.R.Cuboid(half.x, half.y, half.z), (o) => { meets.add(`an arm meets a ${physics.infoOf(o)?.what}`); return true; }, undefined, undefined, undefined, undefined, (c2) => isTrain(c2) || isRoof(c2));
        }
      }
    }
    for (const c of beside) physics.world.intersectionsWithShape(c.translation(), c.rotation(), c.shape, () => { meets.add(`a train meets a ${physics.infoOf(c)?.what}`); return true; }, undefined, undefined, undefined, undefined, isTrain);
  }
  say(meets.size === 0 && asked > 5000 && beside.length >= armsOf.length * 4, `the arms turn clear of the trains and the stations, and the trains pass clear of the posts and the fence's ends (${beside.length} of them)${meets.size > 0 ? `: ${[...meets].join('; ')}` : ''}`);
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
/** Pushed straight from one place to another, `from` and `to` along and across a station's line; true if she gets there. */
const walk = (station: Station, from: readonly [number, number], to: readonly [number, number], sprint: boolean, hop: boolean): boolean => {
  const start = place(station, ...from);
  const goal = place(station, ...to);
  her.put(start.clone().setY(start.y + 0.02));
  const long = Math.hypot(goal.x - start.x, goal.z - start.z);
  for (let k = 0; k < 120; k += 1) {
    her.step(1 / 60, goal.x - start.x, goal.z - start.z, sprint, hop && k % 15 === 5);
    const gone = ((her.position.x - start.x) * (goal.x - start.x) + (her.position.z - start.z) * (goal.z - start.z)) / long;
    if (gone >= long - 0.1) return true;
  }
  return false;
};

/** Where an arm lies along the line from its station's middle: just inside the fence's stubs. */
const ARM_AT = STATION_GAP - 0.17;
{
  const through: string[] = [];
  const noHop: string[] = [];
  const noCrossing: string[] = [];
  let walks = 0;
  let hops = 0;
  let crossings = 0;
  stations.forEach((station, i) => {
    shut(i);
    for (const end of [-1, 1]) {
      for (const across of [-0.6, -0.3, 0, 0.3, 0.6]) {
        for (const [from, to, way] of [[ARM_AT - 1.6, ARM_AT + 1.4, 'out along the line'], [ARM_AT + 1.6, ARM_AT - 1.4, 'in along the line']] as const) {
          const where = `${station.name}, ${end < 0 ? 'before' : 'after'} it, ${across} m across, ${way}`;
          for (const sprint of [false, true]) {
            walks += 1;
            if (walk(station, [end * from, across], [end * to, across], sprint, false)) through.push(`${where}${sprint ? ', running' : ''}`);
          }
          hops += 1;
          if (!walk(station, [end * from, across], [end * to, across], false, true)) noHop.push(where);
        }
      }
    }
    // Over the track from one platform's edge to the other's, with the barriers down: no hop.
    for (const side of [1, -1]) {
      for (let along = -3; along <= 3; along += 0.5) {
        crossings += 1;
        if (!walk(station, [along, 1.5 * side], [along, -1.5 * side], false, false)) noCrossing.push(`${station.name}, ${along} m along, from the ${side > 0 ? 'right' : 'left'} (got to ${offLine(side).toFixed(2)} m)`);
      }
    }
  });
  say(walks >= stations.length * 40 && through.length === 0, `down, nobody walks along the line through one: ${walks} walks, ${through.length} got by${through.length > 0 ? `: ${through.slice(0, 4).join('; ')}` : ''}`);
  say(noHop.length === 0, `down, she hops it, either way: ${hops - noHop.length} of ${hops}${noHop.length > 0 ? `; not ${noHop.slice(0, 4).join('; ')}` : ''}`);
  say(crossings > 0 && noCrossing.length === 0, `down, she walks over the track from platform to platform: ${crossings - noCrossing.length} of ${crossings}${noCrossing.length > 0 ? `; not ${noCrossing.slice(0, 4).join('; ')}` : ''}`);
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
    // Standing up from the ball there, as people and posts both do.
    const up = upAt(at.x, at.y, at.z, new Vector3());
    const turn = new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), up);
    physics.world.intersectionsWithShape(at.clone().addScaledVector(up, KID_HEIGHT / 2), turn, capsule, () => { found = true; return false; }, undefined, undefined, undefined, undefined, (c) => armSolids.has(c.handle));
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
    for (const end of [1, -1]) {
      for (const across of [-0.5, 0, 0.5]) {
        const under = place(station, end * ARM_AT, across);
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
          her.put(place(station, 2.4, 3.1));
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
  say(moved < 0.05, `and moves her nowhere (${(moved * 100).toFixed(1)} cm)`);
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
    const end = late % 4 < 2 ? 1 : -1;
    const from = place(station, end * (ARM_AT - 1.9), 0);
    const to = place(station, end * (ARM_AT + 1), 0);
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
  for (let k = 0; k < 120; k += 1) {
    trains(0);
    if (PROVE === 'paused') barriers.update(1 / 60, railway.trains);
  }
  say(half > 0 && half < 1 && barriers.liftAt(0) === half, `half way with the game paused, it holds still (${half.toFixed(2)})`);
}

if (problems.length > 0) {
  console.error(`check:rail-barriers: ${problems.length} problem(s)`);
  process.exit(1);
}
