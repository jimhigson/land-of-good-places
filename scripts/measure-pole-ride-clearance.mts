/**
 * **Every fairy-light pole of a checked-in park, against the Skyride's swept
 * car** — validate, never re-solve. The pole builder refused any pole whose
 * drawn geometry (post, knob, cables and bulbs to its standing neighbours)
 * came nearer the car's swept envelope than {@link POLE_RIDE_CLEARANCE}
 * (`procgen/world/fairyPoleBuilder.ts`); this asks the same question of the
 * poles the park file stands, with the car as `cart.ts` has it now.
 *
 * `LGP_SEED=n` picks the park; the park file is hydrated, nothing is solved.
 */
import './headless-canvas.mjs';
import { readFileSync } from 'node:fs';
import { COASTER_PLANS } from '../src/world/coaster/plan.ts';
import { Vector3 } from 'three';
import { CART_BODY_LENGTH, CART_ENVELOPE } from '../src/world/coaster/cart.ts';
import { drawnOnSphere, railFrameAt, type RailFrame } from '../src/world/rail/sweptRail.ts';
import { fairyOccupiedPoints } from '../procgen/world/fairyPoleBuilder.ts';
import { WIDEST_DRAWN_RADIUS } from '../src/world/FairyLights.ts';
import { PLAYER_RADIUS } from '../src/core/constants.ts';
import { terrainHeight } from '../src/world/terrain.ts';

const POLE_RIDE_CLEARANCE = PLAYER_RADIUS; // fairyPoleBuilder.ts's own threshold
type Slot = { x: number; z: number } | null;
const PARK_SEED = process.env['LGP_SEED'] ?? '5';
const file = JSON.parse(readFileSync(new URL(`../parks/${PARK_SEED}.json`, import.meta.url), 'utf8')) as {
  features: { world: { fairyPoles: { closed: boolean; slots: Slot[] }[] } };
};
const route = COASTER_PLANS.cruiser.route;

/**
 * **The true gap**, the same box swept the same way as `clearance.ts`'s
 * `cruiserClearanceForPoints` (a frame every 0.5 m along the drawn loop, the
 * car's box about each) — but with no early return. That function hands back
 * a lower bound for anything outside the loop's bounding sphere, which is
 * right for "is it at least this clear?" and wrong for "how clear is it?":
 * measured with it, a longer car made two parks *clearer*.
 */
const frames: RailFrame[] = [];
{
  const drawn = drawnOnSphere(route);
  for (let d = 0; d < route.length; d += 0.5) {
    frames.push(railFrameAt(drawn, d, { position: new Vector3(), forward: new Vector3(), side: new Vector3(), up: new Vector3() }));
  }
}
const offset = new Vector3();
function trueGap(points: readonly Vector3[], radius: number, halfLength: number): number {
  const { halfWidth, above, below } = CART_ENVELOPE;
  let best = Infinity;
  for (const frame of frames) {
    for (const point of points) {
      offset.subVectors(point, frame.position);
      const dx = Math.max(0, Math.abs(offset.dot(frame.forward)) - halfLength);
      const dz = Math.max(0, Math.abs(offset.dot(frame.side)) - halfWidth);
      const up = offset.dot(frame.up);
      const dy = up > 0 ? Math.max(0, up - above) : Math.max(0, -up - below);
      best = Math.min(best, Math.hypot(dx, dy, dz) - radius);
    }
  }
  return best;
}
const BEFORE = 2.2; // the car before this change, for comparison

// Control: a pole stood under the lowest drawn point of the loop (the
// station, 3 m up, under a 4.4 m pole) must measure as struck — a negative
// gap. An instrument that cannot go red asserts nothing.
{
  let on = frames[0]!.position;
  for (const frame of frames) {
    if (frame.position.y - terrainHeight(frame.position.x, frame.position.z) < on.y - terrainHeight(on.x, on.z)) on = frame.position;
  }
  const control = trueGap(fairyOccupiedPoints(on.x, on.z, []), WIDEST_DRAWN_RADIUS, CART_BODY_LENGTH / 2);
  console.log(`seed ${process.env['LGP_SEED'] ?? '5'} control: a pole on the track measures ${control.toFixed(3)} m${control < 0 ? ' (struck, as it must)' : ' — THE INSTRUMENT CANNOT SEE A STRIKE'}`);
  if (control >= 0) process.exitCode = 1;
}
let worst = Infinity;
let worstBefore = Infinity;
let worstAt = '';
let poles = 0;
for (const [c, chain] of file.features.world.fairyPoles.entries()) {
  const { slots, closed } = chain;
  for (let i = 0; i < slots.length; i += 1) {
    const pole = slots[i];
    if (!pole) continue;
    const neighbours: { x: number; z: number }[] = [];
    const take = (j: number): void => {
      const other = slots[j];
      if (other) neighbours.push(other);
    };
    if (i > 0) take(i - 1);
    if (i < slots.length - 1) take(i + 1);
    if (closed && i === slots.length - 1) take(0);
    if (closed && i === 0) take(slots.length - 1);
    const points = fairyOccupiedPoints(pole.x, pole.z, neighbours);
    const gap = trueGap(points, WIDEST_DRAWN_RADIUS, CART_BODY_LENGTH / 2);
    worstBefore = Math.min(worstBefore, trueGap(points, WIDEST_DRAWN_RADIUS, BEFORE / 2));
    poles += 1;
    if (gap < worst) {
      worst = gap;
      worstAt = `chain ${c} slot ${i} (${pole.x.toFixed(1)}, ${pole.z.toFixed(1)})`;
    }
  }
}
const ok = worst >= POLE_RIDE_CLEARANCE;
console.log(
  `seed ${PARK_SEED}: ${poles} poles; nearest with the ${BEFORE} m car ${worstBefore.toFixed(3)} m, with the ${CART_BODY_LENGTH} m car ${worst.toFixed(3)} m at ${worstAt} — ${ok ? 'clear' : `FAILS (needs ${POLE_RIDE_CLEARANCE} m)`}`,
);
if (poles === 0) console.log(`seed ${PARK_SEED}: no poles measured — asserts nothing`);
if (!ok) process.exitCode = 1;
