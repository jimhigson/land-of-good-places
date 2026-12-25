/**
 * **`check:fast-coaster`: the rollercoaster is fast, holds together and clears
 * itself** — measured on the circuit as it is run (`fastCoaster/circuit.ts`)
 * and the supports as they are planned.
 * One design in every park, so this is every park's.
 */
import { Vector3 } from 'three';
import { FAST_CIRCUIT, FAST_CREST, FAST_LENGTH } from '../src/world/fastCoaster/circuit.ts';
import { FAST_COURSE } from '../src/world/fastCoaster/course.ts';
import { FAST_CAR_PITCH, FAST_CARS, FAST_ENVELOPE, FAST_NOSE } from '../src/world/fastCoaster/dimensions.ts';
import { FAST_FOOTPRINT_RADIUS, FAST_PLOT_CENTRE } from '../src/world/fastCoaster/plot.ts';
import { FAST_STATION, outsideTheTrain, planSupports } from '../src/world/fastCoaster/track.ts';
import { RIDE_LIFT_CROWN_OVER_TOP, RIDE_LIFT_HALF_DEPTH, RIDE_LIFT_HALF_WIDTH } from '../src/world/lift/rideLiftDimensions.ts';
import { stationLift } from '../src/world/thrillRide/station.ts';

const problems: string[] = [];
const say = (ok: boolean, what: string): void => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`);
  if (!ok) problems.push(what);
};
/** The Skyride's own top speed (`coaster/Coaster.ts`): this one has to beat it clearly. */
const SKYRIDE_TOP = 15;

const top = Math.max(...FAST_CIRCUIT.map((c) => c.v));
say(top >= SKYRIDE_TOP * 1.3, `top speed ${top.toFixed(1)} m/s, against the Skyride's ${SKYRIDE_TOP}`);
const lowest = Math.min(...FAST_CIRCUIT.filter((c) => c.s > 100).map((c) => c.p[1]));
say(FAST_CREST - lowest >= 20, `the drop is ${(FAST_CREST - lowest).toFixed(1)} m`);
const upsideDown = FAST_CIRCUIT.filter((c) => c.up[1] < -0.9);
say(upsideDown.length > 0, `it goes upside down: ${upsideDown.length} points of the loop with the riders' heads down`);
const loopV = Math.min(...upsideDown.map((c) => c.v));
say(loopV > 9, `slowest at the top of the loop ${loopV.toFixed(1)} m/s`);
const pulls = FAST_CIRCUIT.map((c) => c.pull);
say(Math.max(...pulls) < 5.2 && Math.min(...pulls) > -0.6, `pull through the seat ${Math.min(...pulls).toFixed(2)} to ${Math.max(...pulls).toFixed(2)} g`);
const sideways = Math.max(...FAST_CIRCUIT.map((c) => Math.abs(c.side)));
say(sideways < 1.5, `the corners are banked for their speed: ${sideways.toFixed(2)} g left sideways at worst`);

// The whole train's space never meets another part of the track, or the train on it.
let nearest = Infinity;
let where = '';
const N = FAST_CIRCUIT.length;
const q = new Vector3();
for (let i = 0; i < N; i += 2) {
  const a = FAST_CIRCUIT[i]!;
  const up = new Vector3(...a.up);
  const side = new Vector3().crossVectors(up, new Vector3(...a.t));
  for (let j = 0; j < N; j += 2) {
    const round = Math.min(Math.abs(i - j), N - Math.abs(i - j)) * (FAST_LENGTH / N);
    if (round < 7) continue;
    const b = FAST_CIRCUIT[j]!;
    if (Math.hypot(a.p[0] - b.p[0], a.p[1] - b.p[1], a.p[2] - b.p[2]) > 8) continue;
    const bp = new Vector3(...b.p);
    const bup = new Vector3(...b.up);
    const bt = new Vector3(...b.t);
    const bs = new Vector3().crossVectors(bup, bt);
    for (const x of [-1, 0, 1]) for (const y of [-FAST_ENVELOPE.below, FAST_ENVELOPE.above / 2, FAST_ENVELOPE.above]) {
      q.set(...a.p).addScaledVector(side, x * FAST_ENVELOPE.halfWidth).addScaledVector(up, y).sub(bp);
      if (Math.abs(q.dot(bt)) > 0.6) continue;
      const across = Math.abs(q.dot(bs)) - FAST_ENVELOPE.halfWidth;
      const rise = q.dot(bup);
      const over = Math.max(rise - FAST_ENVELOPE.above, -FAST_ENVELOPE.below - rise);
      const gap = across > 0 && over > 0 ? Math.hypot(across, over) : Math.max(across, over);
      if (gap < nearest) {
        nearest = gap;
        where = `${a.s.toFixed(0)} m and ${b.s.toFixed(0)} m round`;
      }
    }
  }
}
say(nearest > 0.4, `nearest the train comes to its own track and riders: ${nearest.toFixed(2)} m (${where})`);

const reach = Math.max(...FAST_CIRCUIT.map((c) => Math.hypot(c.p[0] - FAST_PLOT_CENTRE.x, c.p[2] - FAST_PLOT_CENTRE.z)));
say(reach + FAST_ENVELOPE.halfWidth <= FAST_FOOTPRINT_RADIUS + 0.05, `inside its plot: ${(reach + FAST_ENVELOPE.halfWidth).toFixed(2)} of ${FAST_FOOTPRINT_RADIUS} m`);

// Designed flat; the whole ride is curved with the planet after (`thrillRide/frame.ts`).
const supports = planSupports(() => 0);
const at = supports.map((s) => s.spine);
let longest = 0;
let last: number | null = null;
let first = 0;
for (let i = 0; i < N; i += 1) {
  const p = new Vector3(...FAST_CIRCUIT[i]!.p);
  if (!at.some((s) => s.distanceTo(p) < 0.6)) continue;
  const s = FAST_CIRCUIT[i]!.s;
  if (last === null) first = s;
  else longest = Math.max(longest, s - last);
  last = s;
}
longest = Math.max(longest, first + FAST_LENGTH - (last ?? 0));
say(longest < 22, `${supports.length} supports, the longest stretch without one ${longest.toFixed(1)} m`);
let tight = Infinity;
for (const { foot, head, spine } of supports) {
  for (let k = 0; k <= 40; k += 1) {
    q.lerpVectors(foot, head, k / 40);
    tight = Math.min(tight, outsideTheTrain(q, q.distanceTo(spine) < 1.1 ? spine : undefined));
  }
}
say(tight > 0.3, `the train passes every post by at least ${tight.toFixed(2)} m`);
const lift = stationLift(FAST_STATION);
let byLift = Infinity;
for (let x = -1; x <= 1; x += 0.25) for (let z = -1; z <= 1; z += 0.25) for (let y = 0; y <= FAST_STATION.deckY + RIDE_LIFT_CROWN_OVER_TOP; y += 0.25) {
  byLift = Math.min(byLift, outsideTheTrain(q.set(lift.x + x * RIDE_LIFT_HALF_DEPTH, y, lift.z + z * RIDE_LIFT_HALF_WIDTH)));
}
say(byLift > 0.3, `the train passes the lift by at least ${byLift.toFixed(2)} m`);
const length = (FAST_CARS - 1) * FAST_CAR_PITCH + FAST_NOSE;
say(length < 12, `a train ${length.toFixed(1)} m from first seat to last, and ${FAST_COURSE.seconds.toFixed(1)} s round`);

if (problems.length > 0) {
  console.error(`check:fast-coaster: ${problems.length} problem(s)`);
  process.exit(1);
}
