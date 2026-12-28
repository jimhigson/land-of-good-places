import '../../scripts/headless-canvas.mjs';
import { Color, Mesh, Vector3, type BufferGeometry } from 'three';
import { expect, it } from 'vitest';
import { createChipStall } from '../../src/art/models/chipStall.ts';
import { CHIP_STALL_COLOURS } from '../../src/art/models/chipStallStyles.ts';
import { CHIP_BOX_CORNER, CHIP_BOX_HIGH, CHIP_BOX_RIM, CHIP_HEAP_TOP, CHIP_ROOM } from '../../src/world/chipStall/dimensions.ts';

/**
 * Jim, 28 Dec 2026: *"the fries looks a bit too perfect. They should be modelled
 * to sometimes be cut at an angle, be different thicknesses etc"*, and then: *"their direction/orientation should be more
 * regular"*, *"not always a rectangle"*. Measured on the drawn shape, each chip
 * a closed shape of its own in it.
 */
interface Chip {
  readonly corners: readonly Vector3[];
  /** Metres: as thick as a square chip of the same stuff. */
  readonly thick: number;
  /** How far off straight its end is cut, degrees. */
  readonly slant: number;
  /** Its middle where it comes out of the carton, and how far aside it goes for each metre up. */
  readonly at: readonly [number, number];
  readonly lean: readonly [number, number];
  /** How much of the closest rectangle round it it fills, sawn through half way: 1 is a rectangle. */
  readonly square: number;
}

type Face = readonly [Vector3, Vector3, Vector3];
/** Sawn through: the outline, as the ends of each face's cut. */
function sawn(faces: readonly Face[], through: Vector3, way: Vector3): [Vector3, Vector3][] {
  const cuts: [Vector3, Vector3][] = [];
  for (const face of faces) {
    const over = face.map((at) => at.clone().sub(through).dot(way));
    const ends: Vector3[] = [];
    for (let i = 0; i < 3; i += 1) {
      const j = (i + 1) % 3;
      if (over[i]! > 0 !== over[j]! > 0) ends.push(face[i]!.clone().lerp(face[j]!, over[i]! / (over[i]! - over[j]!)));
    }
    if (ends.length === 2) cuts.push([ends[0]!, ends[1]!]);
  }
  return cuts;
}
/** The middle of an outline. */
function middleOf(cuts: readonly (readonly [Vector3, Vector3])[]): Vector3 {
  const middle = new Vector3();
  let round = 0;
  for (const [a, b] of cuts) {
    const long = a.distanceTo(b);
    middle.addScaledVector(a, long / 2).addScaledVector(b, long / 2);
    round += long;
  }
  return middle.divideScalar(round);
}
function squareness(cuts: readonly (readonly [Vector3, Vector3])[], way: Vector3): number {
  const middle = middleOf(cuts);
  let area = 0;
  let least = Infinity;
  for (const [a, b] of cuts) {
    area += a.clone().sub(middle).cross(b.clone().sub(middle)).length() / 2;
    if (a.distanceTo(b) < 0.02) continue;
    const u = b.clone().sub(a).normalize();
    const v = u.clone().cross(way);
    const wide = (one: Vector3): number => {
      const all = cuts.flat().map((at) => at.dot(one));
      return Math.max(...all) - Math.min(...all);
    };
    least = Math.min(least, wide(u) * wide(v));
  }
  return area / least;
}

const { root } = createChipStall();
const heap = (root.getObjectByName('chip-stall:chips') as Mesh).geometry as BufferGeometry;

function chipsOf(geometry: BufferGeometry): Chip[] {
  const position = geometry.getAttribute('position');
  const colour = geometry.getAttribute('color');
  const bed = new Color(CHIP_STALL_COLOURS.chips_bed);
  const key = (at: Vector3): string => at.toArray().map((v) => Math.round(v * 1e4)).join();
  const kin = new Map<string, string>();
  const eldest = (one: string): string => {
    let at = one;
    while (kin.get(at) !== at) at = kin.get(at)!;
    return at;
  };
  const faces: Face[] = [];
  for (let i = 0; i < position.count; i += 3) {
    if (Math.abs(colour.getX(i) - bed.r) + Math.abs(colour.getY(i) - bed.g) + Math.abs(colour.getZ(i) - bed.b) < 1e-3) continue;
    const face = [0, 1, 2].map((j) => new Vector3().fromBufferAttribute(position, i + j)) as unknown as Face;
    faces.push(face);
    for (const at of face) if (!kin.has(key(at))) kin.set(key(at), key(at));
    for (const at of face) kin.set(eldest(key(at)), eldest(key(face[0])));
  }
  const each = new Map<string, Face[]>();
  for (const face of faces) {
    const whose = eldest(key(face[0]));
    each.set(whose, [...(each.get(whose) ?? []), face]);
  }
  return [...each.values()].map((mine) => {
    const corners = mine.flat();
    const UP = new Vector3(0, 1, 0); // flat-ok: the stall's own frame
    const top = Math.max(...corners.map(({ y }) => y));
    const [foot, higher] = [CHIP_BOX_HIGH, CHIP_BOX_HIGH + (top - CHIP_BOX_HIGH) * 0.45].map((y) => middleOf(sawn(mine, new Vector3(0, y, 0), UP))) as [Vector3, Vector3];
    const up = higher.y - foot.y; // flat-ok: the stall's own frame
    const along = higher.clone().sub(foot).normalize();
    let volume = 0;
    for (const [a, b, c] of mine) volume += a.dot(b.clone().cross(c)) / 6;
    const ways = corners.map((at) => at.dot(along));
    const long = Math.max(...ways) - Math.min(...ways);
    const ends = new Map<string, { way: Vector3; area: number }>();
    for (const [a, b, c] of mine) {
      const way = b.clone().sub(a).cross(c.clone().sub(a));
      const area = way.length() / 2;
      way.normalize();
      if (way.dot(along) < 0.5) continue;
      const same = way.toArray().map((v) => v.toFixed(2)).join();
      ends.set(same, { way, area: area + (ends.get(same)?.area ?? 0) });
    }
    const [end] = [...ends.values()].sort((a, b) => b.area - a.area);
    return { corners, thick: Math.sqrt(volume / long), slant: end ? (Math.acos(Math.min(1, end.way.dot(along))) * 180) / Math.PI : 90, at: [foot.x, foot.z], lean: [(higher.x - foot.x) / up, (higher.z - foot.z) / up], square: squareness(sawn(mine, higher, along), along) };
  });
}
const chips = chipsOf(heap);
const seen = chips.map(({ thick, slant }) => `${thick.toFixed(2)} m, ${slant.toFixed(0)}°`).join('; ');

it('the giant chips are of many thicknesses', () => {
  expect(chips.length, 'chips in the heap').toBeGreaterThanOrEqual(45);
  const thick = chips.map((chip) => chip.thick).sort((a, b) => a - b);
  const at = (share: number): number => thick[Math.round(share * (thick.length - 1))]!;
  expect(at(0.9) / at(0.1), seen).toBeGreaterThan(1.5);
  // "Make the chips thinner" (Jim): two thirds of the 0.4 m they were, and none a needle.
  expect(at(0.5), seen).toBeLessThan(0.31);
  expect(at(0), seen).toBeGreaterThan(0.17);
});

it('some of their ends are sawn off slanting, and some straight', () => {
  const slanted = chips.filter(({ slant }) => slant > 18).length / chips.length;
  expect(slanted, seen).toBeGreaterThan(0.3);
  expect(slanted, seen).toBeLessThan(0.8);
});

it('they stand in one even fan, each leaning out by where it stands', () => {
  /** Degrees from the fan that fits them best, in each of the two ways they lean. */
  const off = chips.map(() => [0, 0]);
  for (const axis of [0, 1] as const) {
    const [n, x, l, xx, xl] = chips.reduce(([n, x, l, xx, xl], { at, lean }) => [n + 1, x + at[axis], l + lean[axis], xx + at[axis] ** 2, xl + at[axis] * lean[axis]], [0, 0, 0, 0, 0]) as [number, number, number, number, number];
    const by = (n * xl - x * l) / (n * xx - x * x);
    expect(by, 'outwards').toBeGreaterThan(0.2);
    chips.forEach(({ at, lean }, i) => (off[i]![axis] = ((Math.atan(lean[axis]) - Math.atan((l - by * x) / n + by * at[axis])) * 180) / Math.PI));
  }
  const strays = off.map(([x, z]) => Math.hypot(x!, z!));
  expect(Math.max(...strays), strays.map((one) => one.toFixed(0)).join(' ')).toBeLessThan(10);
});

it('many are no rectangle sawn through, and some are', () => {
  const other = chips.filter(({ square }) => square < 0.965).length / chips.length;
  const all = chips.map(({ square }) => square.toFixed(2)).join(' ');
  expect(other, all).toBeGreaterThan(0.5);
  expect(other, all).toBeLessThan(0.9);
});

it('they stand in the carton, through none of its walls and not in the room below', () => {
  for (const { corners } of chips) {
    const low = Math.min(...corners.map(({ y }) => y));
    expect(low, 'over the ceiling of the room').toBeGreaterThan(CHIP_ROOM.ceiling);
    expect(low, 'in what they stand in').toBeLessThan(CHIP_BOX_HIGH - 0.06);
    expect(Math.max(...corners.map(({ y }) => y))).toBeLessThan(CHIP_HEAP_TOP);
    // Every edge, where it passes the rim.
    for (let i = 0; i < corners.length; i += 3) {
      for (const [a, b] of [[corners[i]!, corners[i + 1]!], [corners[i + 1]!, corners[i + 2]!], [corners[i + 2]!, corners[i]!]] as const) {
        if (a.y >= CHIP_BOX_HIGH === b.y >= CHIP_BOX_HIGH) continue;
        const { x, z } = a.clone().lerp(b, (CHIP_BOX_HIGH - a.y) / (b.y - a.y)); // flat-ok: the stall's own frame
        expect(Math.abs(x)).toBeLessThan(CHIP_BOX_RIM.x);
        expect(Math.abs(z)).toBeLessThan(CHIP_BOX_RIM.z);
        expect(Math.abs(x) + Math.abs(z), 'through a slanted corner').toBeLessThan(CHIP_BOX_RIM.x + CHIP_BOX_RIM.z - CHIP_BOX_CORNER);
      }
    }
  }
});
