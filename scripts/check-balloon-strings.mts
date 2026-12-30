/**
 * **`check:balloon-strings`: every balloon's string goes to the knot of the
 * balloon as it is drawn**, for every kind and every way one is shown. Jim, 29
 * December 2026, of the snake: *"the string didn't go to it correctly"*.
 *
 * ```
 * pnpm run check:balloon-strings
 * MUTATE=knot pnpm run check:balloon-strings   # each balloon drawn 3 cm to one side of its string: must go red
 * ```
 *
 * Measured on the drawn triangles and not on what the game thinks its knot is:
 * the balloon is sliced across, from its lowest point up, and the knot is the
 * first place it is drawn in. Seen red on the snake there was before that day:
 * its body hung 9.8 cm over its knot with nothing between, and 10.2 cm to one
 * side of it.
 */
import './headless-canvas.mjs';
import { Group, InstancedMesh, Matrix4, Mesh, Vector3, type Object3D } from 'three';
import { BALLOON_KINDS, bulkOf, createBalloon, STRING_LENGTH } from '../src/art/models/balloons.ts';
import { BALLOON_SCALE } from '../src/art/models/balloonShape.ts';
import { BalloonBunch, SAIL, STRING_POINTS, TetheredBalloon } from '../src/entities/balloonBunch.ts';
import { TiedBalloons } from '../src/entities/TiedBalloons.ts';
import { BalloonSellersBunch } from '../src/world/building/shops/BalloonSellersBunch.ts';
import { windAt } from '../src/world/wind.ts';
import { toys } from './lib/lateModels.mts';

const MUTATE = process.env['MUTATE'] ?? '';
if (!['', 'knot'].includes(MUTATE)) throw new Error(`MUTATE=${MUTATE}: the mutation is 'knot'`);
/** What is allowed, metres: the string's end to the middle of the knot; and the middle of the body's neck, this far over the knot, to the line through it. */
const TO_KNOT = 0.005;
const TO_NECK = 0.03;
const NECK_AT = 0.12;

let failures = 0;
const say = (ok: boolean, line: string): void => {
  if (!ok) failures += 1;
  console.log(`  ${ok ? '✓' : '✗'} ${line}`);
};
const cm = (metres: number): string => `${(metres * 100).toFixed(1)} cm`;

/** Every triangle drawn under `root`, in `root`'s own frame, `size` times as big: but for a string of its own. */
function drawn(root: Object3D, size: number): Vector3[] {
  root.updateMatrixWorld(true);
  const home = root.matrixWorld.clone().invert();
  const out: Vector3[] = [];
  root.traverseVisible((node) => {
    if (!(node instanceof Mesh) || node.name === 'facePatch' || node.parent === root && node.geometry.type === 'CylinderGeometry') return;
    const at = node.geometry.getAttribute('position');
    const index = node.geometry.index;
    const count = index?.count ?? at.count;
    const one = new Matrix4();
    for (let k = 0; k < (node instanceof InstancedMesh ? node.count : 1); k += 1) {
      if (node instanceof InstancedMesh) node.getMatrixAt(k, one);
      const into = home.clone().multiply(node.matrixWorld).multiply(one);
      for (let i = 0; i < count; i += 1) out.push(new Vector3().fromBufferAttribute(at, index?.getX(i) ?? i).applyMatrix4(into).multiplyScalar(size));
    }
  });
  return out;
}

/** The middle of the cut across `triangles` at `y`, and how far from it the cut reaches: of the piece of it nearest the string's line, and not of a sack hung beside. flat-ok: a balloon in its own frame */
function cut(triangles: readonly Vector3[], y: number): { middle: Vector3; round: number } | null {
  let pieces: Vector3[][] = [];
  for (let i = 0; i < triangles.length; i += 3) {
    const edge: Vector3[] = [];
    for (let k = 0; k < 3; k += 1) {
      const a = triangles[i + k]!;
      const b = triangles[i + ((k + 1) % 3)]!;
      if (a.y > y !== b.y > y) edge.push(a.clone().lerp(b, (y - a.y) / (b.y - a.y))); // flat-ok: the same
    }
    if (edge.length === 0) continue;
    const [touching, apart] = [[] as Vector3[][], [] as Vector3[][]];
    for (const piece of pieces) (piece.some((p) => edge.some((q) => p.distanceToSquared(q) < 1e-7)) ? touching : apart).push(piece);
    pieces = [...apart, [...touching.flat(), ...edge]];
  }
  const cuts = pieces.map((points) => {
    const low = points.reduce((m, p) => m.min(p), points[0]!.clone());
    const high = points.reduce((m, p) => m.max(p), points[0]!.clone());
    const middle = low.add(high).multiplyScalar(0.5);
    return { middle, round: Math.max(...points.map((p) => p.distanceTo(middle))), aside: Math.hypot(middle.x, middle.z) };
  });
  // Of rings one in another (the lip is hollow), the outside.
  const least = Math.min(...cuts.map(({ aside }) => aside));
  return cuts.filter(({ aside }) => aside < least + 0.02).sort((a, b) => b.round - a.round)[0] ?? null;
}

/** Where the knot is drawn in, and the middle of the neck over it, in the balloon's own frame. */
function knotOf(root: Object3D, size = 1): { tie: Vector3; neck: Vector3; gap: number } {
  const triangles = drawn(root, size);
  const bottom = Math.min(...triangles.map((p) => p.y)); // flat-ok: the same
  let tie: Vector3 | null = null;
  let narrowest = Infinity;
  for (let up = 0.002; up < 0.18; up += 0.002) {
    const at = cut(triangles, bottom + up);
    if (!at || at.round >= narrowest) continue;
    narrowest = at.round;
    tie = at.middle;
  }
  if (!tie) throw new Error('check:balloon-strings: a balloon with no knot to measure');
  // Every bit of the way up to its body, or the body floats over a knot of its own.
  let gap = 0;
  let neck = tie;
  for (let up = 0.002; up < 0.5; up += 0.002) {
    const at = cut(triangles, tie.y + up); // flat-ok: the same
    if (!at) gap += 0.002;
    else if (up <= NECK_AT + gap) neck = at.middle;
  }
  return { tie, neck, gap };
}

interface Worst {
  knot: number;
  neck: number;
  gap: number;
}
/** The string's end, brought into the balloon's own frame, against the knot drawn there. */
function measure(root: Object3D, end: Vector3, worst: Worst, size = 1): void {
  const own = new Matrix4().compose(root.position, root.quaternion, new Vector3(1, 1, 1)).invert();
  const at = end.clone().applyMatrix4(own);
  if (MUTATE === 'knot') at.x += 0.03;
  const { tie, neck, gap } = knotOf(root, size);
  worst.gap = Math.max(worst.gap, gap);
  worst.knot = Math.max(worst.knot, at.distanceTo(tie));
  worst.neck = Math.max(worst.neck, Math.hypot(neck.x - at.x, neck.z - at.z));
}
const report = (what: string, { knot, neck, gap }: Worst): void =>
  say(knot < TO_KNOT && neck < TO_NECK && gap === 0, `${what}: its string ends ${cm(knot)} from its knot (${cm(TO_KNOT)} allowed), and its neck is ${cm(neck)} to one side of it (${cm(TO_NECK)})${gap > 0 ? `, with ${cm(gap)} of nothing between knot and body` : ''}`);
const endOf = (balloon: TetheredBalloon): Vector3 => new Vector3().fromArray(balloon.string, (STRING_POINTS - 1) * 3);

const DT = 1 / 60;
for (const kind of BALLOON_KINDS) {
  // The straight string of a picture and a counter: its top, on the way up through the root.
  const stood = createBalloon(toys(), kind);
  const straight: Worst = { knot: 0, neck: 0, gap: 0 };
  measure(stood.root, new Vector3(0, STRING_LENGTH, 0), straight); // flat-ok: the model's own frame
  report(`${kind}, on a straight string`, straight);

  // In the hand, out in the wind, the hand led about.
  const handle = createBalloon(toys(), kind, { includeString: false });
  const body = new TetheredBalloon({ ...bulkOf(kind), string: 2.6 }, 1.3);
  const bunch = new BalloonBunch();
  bunch.balloons.push(body);
  const hand = new Vector3();
  const air = { hand, up: new Vector3(0, 1, 0), wind: new Vector3(), eddies: 1, head: hand, headTop: hand, headRadius: 0, her: null, facing: 0 }; // flat-ok: a hand on its own, with no ground
  const wind = { x: 0, z: 0 };
  const held: Worst = { knot: 0, neck: 0, gap: 0 };
  for (let i = 0; i < 1200; i += 1) {
    windAt(0, 0, i * DT, wind);
    air.wind.set(wind.x * SAIL, 0, wind.z * SAIL);
    hand.set(Math.sin(i * 0.02) * 6, 1, Math.cos(i * 0.013) * 4);
    bunch.update(DT, air, () => 9);
    handle.root.position.copy(body.knot);
    handle.root.quaternion.copy(body.turn);
    handle.update?.(DT, i * DT);
    if (i % 60 === 0) measure(handle.root, endOf(body), held);
  }
  report(`${kind}, in her hand`, held);

  // Tied to something that stands still.
  const tiedHandle = createBalloon(toys(), kind, { includeString: false });
  const tied = new TiedBalloons([{ handle: tiedHandle, at: new Vector3(), facing: 0, size: { ...bulkOf(kind), string: STRING_LENGTH } }]);
  const still: Worst = { knot: 0, neck: 0, gap: 0 };
  for (let i = 0; i < 600; i += 1) {
    tied.update(DT, i * DT);
    if (i % 60 === 0) measure(tiedHandle.root, endOf(tied.balloons[0]!), still);
  }
  report(`${kind}, tied`, still);
}

// The seller's: plain ones, an instance each, and one of each kind sold there, at half the size.
const bunch = new BalloonSellersBunch(new Vector3(0, 1, 0), new Vector3(0.5, 1.4, 0)); // flat-ok: a stall on its own
for (let i = 0; i < 300; i += 1) bunch.update(DT, i * DT, 0);
const sellers: Worst = { knot: 0, neck: 0, gap: 0 };
let looked = 0;
const plain = bunch.group.getObjectByName('balloon-sellers-bunch:plain') as InstancedMesh;
const at = new Matrix4();
for (const body of bunch.bunch.balloons) {
  const end = endOf(body);
  const drawnOne = bunch.group.children.find((child) => child instanceof Group && child.position.distanceTo(end) < 0.001);
  if (drawnOne) {
    // Turned and placed, but its size is its own.
    const size = drawnOne.scale.x;
    const alone = drawnOne.clone();
    alone.position.set(0, 0, 0);
    alone.quaternion.identity();
    const { tie } = knotOf(alone, size);
    const own = new Matrix4().compose(drawnOne.position, drawnOne.quaternion, new Vector3(1, 1, 1));
    sellers.knot = Math.max(sellers.knot, tie.applyMatrix4(own).distanceTo(end));
    if (process.env['LOUD']) console.log(`    one of the seller's: ${cm(tie.distanceTo(end))}`);
    looked += 1;
    continue;
  }
  let nearest = Infinity;
  for (let i = 0; i < plain.count; i += 1) {
    plain.getMatrixAt(i, at);
    nearest = Math.min(nearest, new Vector3().setFromMatrixPosition(at).distanceTo(end));
  }
  sellers.knot = Math.max(sellers.knot, nearest);
  looked += 1;
}
say(looked === bunch.bunch.balloons.length && looked > 10 && sellers.knot < TO_KNOT, `the seller's ${looked}: no string ends more than ${cm(sellers.knot)} from its balloon's knot (${cm(TO_KNOT)} allowed)`);

if (failures > 0) {
  console.error(`\ncheck:balloon-strings: ${failures} failed.`);
  process.exit(1);
}
console.log(`check:balloon-strings: every string goes to its knot, balloons drawn ${BALLOON_SCALE} times their model.`);
