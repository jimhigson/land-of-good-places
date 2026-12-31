/**
 * **The balloon always comes home** — a hundred flights by its burner, its vent
 * and the wind (`world/balloon/BalloonFlight.ts`), in the park as built, with no
 * picture: from different moments, and drawn at different frame rates.
 *
 * ```
 * pnpm run check:balloon-flight
 * LGP_SEED=0 node --no-warnings --import ./scripts/ts-extension-resolver-register.mjs scripts/check-balloon-flight.mts --csv flight.csv
 * ```
 *
 * Every flight must end down on the deck, near its middle, softly, facing as it
 * stood, in about the time a flight takes; must never come nearer than a metre
 * to anything solid, or nearer than the route's clearance over a Skyride rail
 * (which has no collider); must never move further in a step than it could be
 * going; and its burner must be on only to warm the air: never with the vent
 * open, never for less than a real blast, never well above the height it wants.
 * And the same moment must fly the same at any frame rate.
 *
 * **Controls**, or a clean run means nothing: the same measures are asked of a
 * balloon with a pilot who never burns, of one with no wind, and of one flown
 * along a route as low as the treetops, and each must be found wanting.
 *
 * `--csv <file>` writes the first flight, twenty rows a second, for a graph.
 */
import './headless-canvas.mjs';
import { writeFileSync } from 'node:fs';
import { Quaternion, Vector3 } from 'three';
import { buildHeadlessPark, quietly } from './park-harness.mts';
import { BALLOON_BASKET_HALF_WIDTH, BALLOON_ENVELOPE_RADIUS, BALLOON_RIM_TOP, BALLOON_THROAT_Y } from '../src/art/models/hotAirBalloon.ts';
import { BalloonFlight, STEP_SECONDS } from '../src/world/balloon/BalloonFlight.ts';
import { CLEARANCE, DRIFT, SAG, SETS_OFF_AT, type BalloonRoute } from '../src/world/balloon/route.ts';
import { DECK_HEIGHT } from '../src/world/balloon/site.ts';
import { PARK_BOUNDARY } from '../src/world/boundary.ts';
import { EDGE_IN_THE_BALLOONS_WAY, PARK_EDGE_SOLID } from '../src/world/parkEdgeLeash.ts';
import { altitudeAt, planetRadiusAt } from '../src/world/terrain.ts';
import { upFor } from '../src/world/up.ts';
import { PARK_SEED } from '../src/world/parkManifest.ts';
import type { Collider } from '../src/physics/Physics.ts';

const FLIGHTS = 100;
/** Frame rates the flights are drawn at, a second, and one that stutters. */
const RATES = [120, 60, 30, 20, 0] as const;
/** Down within this of the deck's middle, metres, turned no more than this from how it stood, radians, no faster than this, metres a second. */
const OFF_MIDDLE = 0.6;
const OFF_FACING = 0.35;
const SOFT = 0.9;
/** A flight is no shorter and no longer than this, seconds. */
const SHORTEST = 95;
const LONGEST = 175;
/** Nothing solid within this of the basket or the envelope, metres. */
const ROOM = 1;
/** The shortest blast, seconds; and the rest between two. */
const REAL_BLAST = 0.28;
/** Leaning further than this is not a balloon, radians. */
const MOST_LEAN = 0.45;

const { world } = quietly(() => buildHeadlessPark());
const { physics } = world;
const { R } = physics;
const { balloon } = world;
if (!balloon) {
  process.stderr.write(`check:balloon-flight — park ${PARK_SEED} has no balloon deck: nothing flown, nothing asserted\n`);
  process.exit(1);
}
const { site } = balloon;
const route = balloon.plannedRoute();

const basketShape = new R.Cuboid(BALLOON_BASKET_HALF_WIDTH + ROOM, BALLOON_RIM_TOP / 2 + ROOM, BALLOON_BASKET_HALF_WIDTH + ROOM);
const envelopeShape = new R.Ball(BALLOON_ENVELOPE_RADIUS + ROOM);
const up = new Vector3();
function touching(at: Vector3, turn: Quaternion): string | null {
  let found: string | null = null;
  const each = (collider: Collider): boolean => {
    const info = physics.infoOf(collider);
    found = `${info?.owner ?? '?'}/${info?.what ?? '?'}`;
    return false;
  };
  // The unseen edge of the park is there for the balloon only so far up; the rest of it is for her with her jet pack.
  const overTheEdge = altitudeAt(at.x, at.y, at.z) > EDGE_IN_THE_BALLOONS_WAY;
  const skip = (collider: Collider): boolean => {
    const what = physics.infoOf(collider)?.what;
    if (what === PARK_EDGE_SOLID && overTheEdge) return false;
    return what !== 'ground' && what !== 'balloon deck' && physics.moverOf(collider) === undefined && !collider.isSensor();
  };
  // flat-ok: the balloon's own up, by its own turn
  up.set(0, 1, 0).applyQuaternion(turn);
  physics.world.intersectionsWithShape(at.clone().addScaledVector(up, BALLOON_RIM_TOP / 2), turn, basketShape, each, undefined, undefined, undefined, undefined, skip);
  if (!found) physics.world.intersectionsWithShape(at.clone().addScaledVector(up, BALLOON_THROAT_Y + BALLOON_ENVELOPE_RADIUS), turn, envelopeShape, each, undefined, undefined, undefined, undefined, skip);
  return found;
}
const rails: Vector3[] = [];
for (let d = 0; d < world.coaster.route.length; d += 2) rails.push(world.coaster.route.pointAt(d).clone());

/** What is changed about a flight, for a control. */
interface Broken {
  readonly route?: BalloonRoute;
  readonly each?: (flight: BalloonFlight) => void;
}
interface Flown {
  readonly faults: string[];
  readonly seconds: number;
  readonly off: number;
  readonly speed: number;
  readonly lean: number;
  readonly rail: number;
  readonly highest: number;
  readonly outside: number;
  readonly drift: number;
  readonly blasts: number;
  readonly burnt: number;
  readonly end: Vector3;
}

const parked = new Vector3();
function fly(moment: number, rate: number, broken: Broken = {}, rows?: string[]): Flown {
  const flight = new BalloonFlight(R, route.deck, site.facing, moment);
  // Warmed, as it is while she gets in.
  flight.ready = true;
  flight.advance(1);
  flight.castOff(broken.route ?? route);
  const faults = new Set<string>();
  parked.copy(flight.at);
  const before = flight.at.clone();
  let lean = 0;
  let rail = Infinity;
  let highest = 0;
  let outside = 0;
  let drift = 0;
  let speed = 0;
  let blasts = 0;
  let burnt = 0;
  let clock = 0;
  let wasBurning = false;
  let since = 9;
  let asked = 0;
  const asks: number[] = [];
  for (let frame = 0; flight.phase !== 'moored' && clock < LONGEST + 30; frame += 1) {
    const dt = rate > 0 ? 1 / rate : [1 / 60, 1 / 20, 1 / 111, 1 / 33][frame % 4]!;
    // What came of the step before is what it lands at.
    speed = flight.velocity.length();
    broken.each?.(flight);
    flight.advance(dt);
    clock += dt;
    since += dt;
    if (before.distanceTo(flight.at) > 12 * (dt + STEP_SECONDS)) faults.add(`jumped ${before.distanceTo(flight.at).toFixed(2)} m in a frame at ${clock.toFixed(1)} s`);
    before.copy(flight.at);
    if (![flight.at.x, flight.at.y, flight.at.z].every(Number.isFinite)) {
      faults.add(`lost at ${clock.toFixed(1)} s`);
      break;
    }
    highest = Math.max(highest, flight.height);
    upFor(flight.at.x, flight.at.y, flight.at.z, up);
    // flat-ok: the basket's own up, against the planet's
    lean = Math.max(lean, up.angleTo(new Vector3(0, 1, 0).applyQuaternion(flight.turn)));
    if (flight.burning) burnt += dt;
    if (flight.burning && flight.venting) faults.add('burning with the vent open');
    if (flight.burning !== wasBurning) {
      if (since < REAL_BLAST - dt) faults.add(`burner on or off for only ${since.toFixed(2)} s at ${clock.toFixed(1)} s`);
      if (flight.burning) blasts += 1;
      wasBurning = flight.burning;
      since = 0;
    }
    if (clock >= asked) {
      asked += 0.25;
      rows?.push([clock.toFixed(2), flight.height.toFixed(3), flight.wanted.toFixed(3), flight.burning ? 1 : 0, flight.venting ? 1 : 0, flight.warmth.toFixed(4)].join(','));
      const under = flight.at.clone().addScaledVector(up, -flight.height);
      outside = Math.max(outside, -PARK_BOUNDARY.distanceToEdge(under.x, under.z));
      drift = Math.max(drift, flight.drift);
      if (flight.wayHeight - flight.height > SAG) faults.add(`${(flight.wayHeight - flight.height).toFixed(1)} m under its way at ${clock.toFixed(0)} s: only ${SAG} m is allowed for`);
      // What it wants is for a few seconds on: here, it is what it wanted then.
      asks.push(flight.wanted);
      const wants = Math.max(...asks.slice(-17));
      if (flight.phase === 'round' && flight.burning && flight.height > wants + 7) faults.add(`burning ${(flight.height - wants).toFixed(1)} m over the height it wants at ${clock.toFixed(0)} s`);
      if (flight.at.distanceTo(parked) > 1) {
        const hit = touching(flight.at, flight.turn);
        if (hit) faults.add(`within ${ROOM} m of ${hit} at ${clock.toFixed(0)} s, ${flight.height.toFixed(1)} m up`);
      }
      for (const p of rails) {
        if (Math.hypot(p.x - flight.at.x, p.z - flight.at.z) > BALLOON_ENVELOPE_RADIUS + ROOM) continue;
        rail = Math.min(rail, planetRadiusAt(flight.at.x, flight.at.y, flight.at.z) - planetRadiusAt(p.x, p.y, p.z));
      }
    }
  }
  const { cameDown } = flight;
  const off = flight.phase === 'moored' ? cameDown.off : Math.hypot(flight.at.x - site.x, flight.at.z - site.z);
  const over = altitudeAt(flight.at.x, flight.at.y, flight.at.z) - DECK_HEIGHT;
  if (flight.phase !== 'moored') faults.add(`not down after ${clock.toFixed(0)} s: ${flight.phase}, ${flight.height.toFixed(1)} m up, ${off.toFixed(1)} m from the deck`);
  else {
    if (off > OFF_MIDDLE) faults.add(`down ${off.toFixed(2)} m from the deck's middle`);
    if (Math.abs(over) > 0.1) faults.add(`down ${over.toFixed(2)} m over the deck`);
    if (cameDown.speed > SOFT) faults.add(`came down at ${cameDown.speed.toFixed(2)} m/s`);
    if (cameDown.turned > OFF_FACING) faults.add(`down turned ${cameDown.turned.toFixed(2)} rad from how it stood`);
    if (clock < SHORTEST || clock > LONGEST) faults.add(`took ${clock.toFixed(0)} s`);
  }
  if (lean > MOST_LEAN) faults.add(`the basket leant ${lean.toFixed(2)} rad`);
  if (drift > DRIFT) faults.add(`${drift.toFixed(1)} m off its way: the heights are only measured ${DRIFT} m wide of it`);
  if (rail < CLEARANCE) faults.add(`${rail.toFixed(1)} m over a Skyride rail`);
  const end = flight.at.clone();
  const touched = cameDown.speed;
  flight.dispose();
  return { faults: [...faults], seconds: clock, off, speed: touched || speed, lean, rail, highest, outside, drift, blasts, burnt, end };
}

const say = (line: string): void => void process.stdout.write(`${line}\n`);
const problems: string[] = [];
say(`check:balloon-flight — park ${PARK_SEED}, ${route.length.toFixed(0)} m round by ${route.waypoints.length} waypoints, highest ${Math.max(...route.waypoints.map((w) => w.height)).toFixed(0)} m`);

const controls: readonly (readonly [string, RegExp, Broken])[] = [
  ['a pilot who never burns', /^not down/, { each: (flight) => void (flight.burning = false, flight.warmth = Math.min(flight.warmth, 0.97)) }],
  ['no wind', /^not down/, { each: (flight) => void flight.becalm() }],
  ['a burner left on', /^burning/, { each: (flight) => void (flight.phase === 'round' && flight.clock > 40 && (flight.burning = true, flight.venting = false, flight.warmth += 0.0006)) }],
  ['a route among the treetops', /^within/, { route: { ...route, waypoints: route.waypoints.map((w) => ({ ...w, height: Math.min(w.height, SETS_OFF_AT * 0.55) })) } }],
];
for (const [what, wanted, broken] of controls) {
  const { faults } = fly(3, 60, broken);
  say(`  control: ${what}: ${faults.find((fault) => wanted.test(fault)) ?? 'NOT FOUND'}`);
  if (!faults.some((fault) => wanted.test(fault))) problems.push(`control: ${what} was not found wanting — the flights below mean nothing`);
}

const csvAt = process.argv.indexOf('--csv');
const rows = csvAt > 0 ? ['t,height,wanted,burning,venting,warmth'] : undefined;
const flown: Flown[] = [];
const started = performance.now();
for (let i = 0; i < FLIGHTS; i += 1) {
  // Four at a time from the one moment, at different rates: those must be the one flight.
  const flight = fly(Math.floor(i / RATES.length) * 7.3, RATES[i % RATES.length]!, {}, i === 0 ? rows : undefined);
  flown.push(flight);
  for (const fault of flight.faults) problems.push(`flight ${i} (moment ${(Math.floor(i / RATES.length) * 7.3).toFixed(1)}, ${RATES[i % RATES.length] || 'uneven'} fps): ${fault}`);
  const first = flown[i - (i % RATES.length)]!;
  if (first.end.distanceTo(flight.end) > 0.05) problems.push(`flight ${i}: down ${first.end.distanceTo(flight.end).toFixed(2)} m from where the same flight comes down at another frame rate`);
}
if (rows && csvAt > 0) writeFileSync(process.argv[csvAt + 1]!, rows.join('\n'));
const range = (of: (f: Flown) => number, digits = 1): string => `${Math.min(...flown.map(of)).toFixed(digits)}–${Math.max(...flown.map(of)).toFixed(digits)}`;
say(
  `  ${flown.length} flights in ${((performance.now() - started) / 1000).toFixed(1)} s: ${range((f) => f.seconds, 0)} s long; down ${range((f) => f.off, 2)} m off the middle at ${range((f) => f.speed, 2)} m/s; ` +
    `highest ${range((f) => f.highest)} m; ${range((f) => f.outside)} m past the wall; ${range((f) => f.drift)} m off its way; basket leant up to ${range((f) => f.lean, 3)} rad; ${range((f) => f.blasts, 0)} blasts, ${range((f) => f.burnt, 0)} s of burning; ` +
    (flown.some((f) => Number.isFinite(f.rail)) ? `over the Skyride ${range((f) => f.rail)} m` : 'never over the Skyride'),
);
const seen = [...new Set(problems)];
for (const problem of seen.slice(0, 25)) console.error(`  ✗ ${problem}`);
if (seen.length > 25) console.error(`  … and ${seen.length - 25} more`);
say(seen.length ? `check:balloon-flight FAILED — ${seen.length} problem(s)` : 'check:balloon-flight OK');
process.exit(seen.length ? 1 : 0);
