/**
 * **`check:station-move-up`: a car waiting to come in and let her off never
 * waits for somebody to get into the one in front** (`src/world/moveUp.ts`).
 *
 * Every ride whose cars share a station, as built, in the park: the Skyride,
 * the park's trains, the rollercoaster and the log flume. For the Skyride and
 * the trains the moment itself is set out, one just in and hers right behind;
 * the other two may never let it happen. Then hours of play, for what a set
 * scene would not find: a platform so full that everything stops.
 */
import { Vector3 } from 'three';
import { buildHeadlessPark } from './park-harness.mts';
import { DT, heldBehind, inside, runSkyride, stubPlayer, type InTheStation } from './lib/skyrideQueue.mts';
import { runTrains } from './lib/trainsApart.mts';
import { TIME_TO_CHOOSE } from '../src/world/moveUp.ts';
import { TRAIN_KEEPS_BACK } from '../src/world/train/ParkTrain.ts';
import type { Train } from '../src/world/train/Train.ts';
import type { ThrillRide } from '../src/world/thrillRide/ThrillRide.ts';
import { FAST_STATION } from '../src/world/fastCoaster/track.ts';
import { FAST_LENGTH } from '../src/world/fastCoaster/circuit.ts';
import { FAST_PLOT_CENTRE } from '../src/world/fastCoaster/plot.ts';
import { FLUME_LENGTH } from '../src/world/flume/circuit.ts';
import { FLUME_STATION } from '../src/world/flume/channel.ts';
import { FLUME_PLOT_CENTRE } from '../src/world/flume/plot.ts';
import { RidePlace } from '../src/world/thrillRide/frame.ts';

const problems: string[] = [];
const say = (ok: boolean, what: string): void => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`);
  if (!ok) problems.push(what);
};

const { world } = buildHeadlessPark();

// ------------------------------------------------------------- the Skyride

const lifts = (dt: number): void => world.rideLifts.update(dt);
/** Seconds from her car stopping behind another to her feet on the platform: at most this. */
const LIMITS: Readonly<Record<InTheStation, number>> = { empty: 10, 'a child getting in': 20, 'every other one empty ahead of hers': 30 };
/** As near as two of its trains come: `Coaster`'s own spacing, read off the queue the ride opens with. */
const spacing = inside(world.coaster).route.wrap(inside(world.coaster).cars[0]!.distance - inside(world.coaster).cars[1]!.distance);
if (!(spacing > 5 && spacing < 20)) throw new Error(`check:station-move-up: the Skyride opens with its trains ${spacing} m apart, which is no queue`);
for (const scene of Object.keys(LIMITS) as InTheStation[]) {
  const { wait, leftHopping } = heldBehind(world.coaster, lifts, scene, spacing, 120);
  say(wait <= LIMITS[scene], `Skyride, ${scene}: she is on the platform ${wait.toFixed(1)} s after stopping behind it (at most ${LIMITS[scene]})`);
  say(!leftHopping, `Skyride, ${scene}: nobody carried off half way in or out`);
}
const HOURS = 2;
for (const lingers of [5, 60]) {
  const ran = runSkyride(world.coaster, lifts, HOURS * 3600, 9, lingers, 7);
  const longest = Math.max(0, ...ran.waits);
  const what = `Skyride, ${HOURS} h with nine children, her ${lingers} s at most on the platform`;
  // The castle takes them one at a time, so that is how often they can go; nine in ten of it, as she keeps one standing now and then.
  say(ran.laps > (0.9 * HOURS * 3600) / inside(world.coaster).headway && ran.rides > HOURS * 20, `${what}: it never stops for good (${ran.laps.toFixed(0)} laps, ${ran.rides} rides)`);
  say(longest <= LIMITS['a child getting in'], `${what}: her car waited behind another ${ran.waits.length} times, ${longest.toFixed(1)} s at the longest`);
  say(ran.childrenWait <= 25, `${what}: children waited ${ran.childrenWait.toFixed(1)} s at the longest`);
  say(ran.offeredFor >= TIME_TO_CHOOSE - 0.1, `${what}: a car offered to her stood ${ran.offeredFor === Infinity ? 'until she took it, always' : `${ran.offeredFor.toFixed(1)} s at the least`}`);
  say(ran.nearest > spacing - 0.01, `${what}: no two trains nearer than ${ran.nearest.toFixed(2)} m, front car to front car`);
  say(ran.problems.size === 0, `${what}: nothing else wrong${ran.problems.size > 0 ? `: ${[...ran.problems].join('; ')}` : ''}`);
}

// --------------------------------------------------------- the park's trains

{
  const railway = world.train;
  const [ahead, hers] = railway.trains as readonly Train[] as [Train, Train];
  const her = stubPlayer();
  railway.attachPlayer(her as never);
  let elapsed = 0;
  const frame = (): void => {
    elapsed += DT;
    railway.update({ dt: DT, elapsed, frame: 0, playerPosition: her.position, input: { justPressed: () => false } } as never);
  };
  for (let t = 0; hers.stoppedAt() === null && t < 120; t += DT) frame();
  if (!hers.requestBoard(her as never, elapsed, () => true)) throw new Error('check:station-move-up: she could not get on the train');
  for (let t = 0; ahead.stoppedAt() !== null && t < 30; t += DT) frame();
  // The one ahead just in, and hers as close behind it as it comes.
  for (let t = 0; ahead.stoppedAt() === null && t < 200; t += DT) frame();
  const stop = ahead.stoppedAt()!;
  const mine = hers as unknown as { distance: number; speed: number; stoppedStop: number | null; dwellRemaining: number; nextStop: number };
  mine.distance = railway.route.wrap(ahead.distance - ahead.length - TRAIN_KEEPS_BACK);
  Object.assign(mine, { speed: 0, stoppedStop: null, dwellRemaining: 0, nextStop: stop });
  const from = elapsed;
  let nearest = Infinity;
  while (hers.stoppedAt() !== stop && elapsed - from < 120) {
    frame();
    nearest = Math.min(nearest, railway.gapAhead(hers));
  }
  hers.requestAlight();
  const wait = elapsed - from;
  say(!her.riding && wait <= 13, `train: she is on the platform ${wait.toFixed(1)} s after stopping behind the other (at most 13)`);
  say(nearest > TRAIN_KEEPS_BACK - 0.2, `train: the two never nearer than ${nearest.toFixed(1)} m, nose to tail`);
}

// ------------------------------------------- the rollercoaster and the flume

for (const [name, length, station, centre] of [
  ['fastCoaster', FAST_LENGTH, FAST_STATION, FAST_PLOT_CENTRE],
  ['logFlume', FLUME_LENGTH, FLUME_STATION, FLUME_PLOT_CENTRE],
] as const) {
  const ride = world.thrillRides.find((each) => each.name === name) as ThrillRide | undefined;
  if (!ride) throw new Error(`check:station-move-up: the park has no ${name}`);
  const deck = new RidePlace(name, centre).world({ x: 0, y: station.deckY, z: station.edgeZ + 1.3 }, new Vector3());
  const ran = runTrains(ride, length, deck, 3600, 9);
  say(ran.problems.length === 0 && ran.rides > 20, `${name}: in ${ran.rides} rides none ever stood outside the station${ran.problems.length > 0 ? `: ${ran.problems.slice(0, 3).join('; ')}` : ''}`);
}

if (problems.length > 0) {
  console.error(`check:station-move-up: ${problems.length} problem(s)`);
  process.exit(1);
}
