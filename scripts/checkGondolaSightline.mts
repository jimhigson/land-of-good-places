/**
 * **The bench in the space wheel's cars, and who sits on it** (Jim, 28 Dec
 * 2026: *"The bench in the cabin looks quite strange and its legs don't join,
 * and the pet should be sat beside you on the bench"*).
 *
 * 1. The bench holds together: it stands on the floor, each of its pieces goes
 *    into the next, and it is inside the glass, in every kind of car.
 * 2. Everything that can be her companion, sat by the game's own `sitOnBench`:
 *    its lowest point is the top of the seat, it is on the seat and not off its
 *    edge, it goes neither into the bench's back nor into her, and it is
 *    inside the glass of every kind of car.
 * 3. There is sky enough through the front window, and room over her head.
 *
 * All of it is measured on the models as they are built.
 */
import './headless-dom.mjs';
import './headless-canvas.mjs';
import './lib/eagerInteriors.mts';
import { Box3, Vector3 } from 'three';
import { BENCH, CAR_FLOOR_RADIUS, CAR_KINDS, CAR_ROOM_RADIUS, CAR_WINDOW, GONDOLA_EYE as EYE, PET_FROM_HER, PLAYER_SEAT_X } from '../src/minigames/ferrisWheel/carPlan.ts';
import { BENCH_PARTS, buildBench, sitOnBench } from '../src/minigames/ferrisWheel/bench.ts';
import { balloonTiedAt } from '../src/minigames/ferrisWheel/gondola.ts';
import { glassAt } from '../src/minigames/ferrisWheel/spaceCars.ts';
import { ALL_CATALOGUE_ITEMS } from '../src/world/building/shops/catalogue.ts';
import { visiblePoints } from '../src/art/style/measure.ts';
import type { CreatureHandle } from '../src/art/style/asset.ts';

const failures: string[] = [];
const say = (ok: boolean, line: string): void => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${line}`);
  if (!ok) failures.push(line);
};
const cm = (metres: number): string => `${(metres * 100).toFixed(1)} cm`;

// --- 1. the bench ---------------------------------------------------------------
const seatEdge = { x: 0, z: 0 };
for (const far of [false, true]) {
  const parts = buildBench(far, { base: 0, seat: 0, rest: 0 }).map((shape) => {
    const at = shape.getAttribute('position');
    let [out, inner] = [0, Infinity];
    for (let i = 0; i < at.count; i += 1) {
      const from = Math.hypot(at.getX(i), at.getZ(i));
      [out, inner] = [Math.max(out, from), Math.min(inner, from)];
    }
    return { box: new Box3().setFromBufferAttribute(at as never), out, inner };
  });
  const [base, seat, rest] = parts as [(typeof parts)[0], (typeof parts)[0], (typeof parts)[0]];
  const which = far ? 'on the wheel' : 'hers';
  // flat-ok: a bench in its own car
  say(Math.abs(base.box.min.y) < 0.001, `bench ${which}: its base stands ${cm(base.box.min.y)} over the floor`);
  for (const [i, name] of BENCH_PARTS.entries()) {
    if (i === 0) continue;
    // flat-ok: a bench in its own car
    const sunk = parts[i - 1]!.box.max.y - parts[i]!.box.min.y;
    const across = parts[i - 1]!.box.clone().intersect(parts[i]!.box).getSize(new Vector3());
    say(sunk > 0.01 && across.x > 0.5 && across.z > 0.1, `bench ${which}: its ${name} goes ${cm(sunk)} into its ${BENCH_PARTS[i - 1]}, ${across.x.toFixed(2)} by ${across.z.toFixed(2)} m of it`);
  }
  say(Math.max(seat.out, rest.out) < CAR_ROOM_RADIUS - 0.05 && base.out < CAR_ROOM_RADIUS - 0.05, `bench ${which}: reaches ${Math.max(seat.out, rest.out, base.out).toFixed(2)} m out; the glass is at ${CAR_ROOM_RADIUS}`);
  // flat-ok: a bench in its own car
  say(Math.abs(seat.box.max.y - BENCH.top) < 0.002 && Math.abs(seat.box.min.z - BENCH.front) < 0.002 && Math.abs(rest.inner - BENCH.back) < 0.04, `bench ${which}: is the size carPlan.ts says: top ${seat.box.max.y.toFixed(3)}, front ${seat.box.min.z.toFixed(3)}, back ${rest.inner.toFixed(3)}`);
  say(base.box.min.z > 0.45, `bench ${which}: the glass floor is clear as far back as ${base.box.min.z.toFixed(2)} m behind the middle, of ${CAR_FLOOR_RADIUS}`);
  seatEdge.x = seat.box.max.x;
  seatEdge.z = seat.box.min.z;
}

// --- 2. who sits on it -------------------------------------------------------------
/** How wide she is each side of her middle, sat down. */
const HER_HALF = 0.42;
const companions = ALL_CATALOGUE_ITEMS.filter(({ kind }) => kind === 'pet' || kind === 'toy' || kind === 'balloon');
let [pets, smallest, largest] = [0, Infinity, 0];
for (const item of companions) {
  const handle = item.model() as CreatureHandle;
  const limbs = typeof handle.setWalkPhase === 'function' && handle.head ? handle.limbs : null;
  const at = sitOnBench(handle.root, limbs ?? null);
  const tied = item.kind === 'balloon';
  if (tied) at.y = balloonTiedAt(handle.root);
  let [low, top, spare, left, right, back, count] = [Infinity, 0, Infinity, Infinity, -Infinity, 0, 0];
  visiblePoints(handle.root, (p) => {
    // Turned about: it faces the car's front, `-Z`.
    const [x, y, z] = [at.x - p.x, at.y + p.y, at.z - p.z];
    [low, top, left, right] = [Math.min(low, y), Math.max(top, y), Math.min(left, x), Math.max(right, x)];
    if (z > BENCH.front) back = Math.max(back, Math.hypot(x, z));
    // Over the glass is the roof, hollow, with room for the top of a balloon.
    for (const kind of CAR_KINDS) if (y < CAR_WINDOW[kind].head - 0.25) spare = Math.min(spare, glassAt(kind, y) - Math.hypot(x, z));
    count += 1;
  });
  if (count === 0) throw new Error(`check:gondola-sightline: nothing of ${item.id} was measured`);
  if (item.kind === 'pet') {
    pets += 1;
    smallest = Math.min(smallest, right - left);
    largest = Math.max(largest, right - left);
  }
  const sits = tied || (Math.abs(low - BENCH.top) < 0.005 && at.z > seatEdge.z + 0.03 && at.x < seatEdge.x);
  const clear = left >= PET_FROM_HER - 0.005 && left >= PLAYER_SEAT_X + HER_HALF - 0.01;
  const inside = spare > 0 && top < 3;
  const rests = back < BENCH.back;
  say(sits && clear && inside && rests, `${item.id.padEnd(18)} ${tied ? 'tied    ' : `${cm(low - BENCH.top)} off the seat`}, back ${cm(BENCH.back - back)} from the bench's, its middle ${cm(at.z - seatEdge.z)} in from the edge, ${cm(left - PLAYER_SEAT_X - HER_HALF)} from her, ${cm(spare)} from the glass, top at ${top.toFixed(2)} m`);
  handle.dispose?.();
}
say(pets >= 7 && smallest < 0.8 && largest > 1.1, `${pets} pets, from ${smallest.toFixed(2)} to ${largest.toFixed(2)} m across`);

// --- 3. what she sees over and under -------------------------------------------------
for (const kind of CAR_KINDS) {
  const { sill, head } = CAR_WINDOW[kind];
  const across = CAR_ROOM_RADIUS + EYE.z;
  const up = (Math.atan2(head - EYE.y, across) * 180) / Math.PI;
  const down = (Math.atan2(EYE.y - sill, across) * 180) / Math.PI;
  say(up >= 12.5 && down >= 12.5 && head - EYE.y >= 0.5, `${kind}: clear from ${down.toFixed(1)} degrees below the horizon to ${up.toFixed(1)} above it, ${(head - EYE.y).toFixed(2)} m over her eye`);
}

if (failures.length > 0) {
  console.error(`\ncheck:gondola-sightline: ${failures.length} failed.`);
  process.exit(1);
}
console.log('check:gondola-sightline: the bench holds together, and everyone who can ride sits on it.');
