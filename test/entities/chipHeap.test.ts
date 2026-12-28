import '../../scripts/headless-canvas.mjs';
import { Color, Mesh, Vector3, type BufferGeometry } from 'three';
import { expect, it } from 'vitest';
import { createChipStall } from '../../src/art/models/chipStall.ts';
import { CHIP_STALL_COLOURS } from '../../src/art/models/chipStallStyles.ts';
import { CHIP_BOX_CORNER, CHIP_BOX_HIGH, CHIP_BOX_RIM, CHIP_HEAP_TOP, CHIP_ROOM } from '../../src/world/chipStall/dimensions.ts';

/**
 * Jim, 28 Dec 2026: *"the fries looks a bit too perfect. They should be modelled
 * to sometimes be cut at an angle, be different thicknesses etc"*. Measured on
 * the drawn shape, each chip a closed shape of its own in it.
 */
interface Chip {
  readonly corners: readonly Vector3[];
  /** Metres: as thick as a square chip of the same stuff. */
  readonly thick: number;
  /** How far off straight its end is cut, degrees. */
  readonly slant: number;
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
  const faces: [Vector3, Vector3, Vector3][] = [];
  for (let i = 0; i < position.count; i += 3) {
    if (Math.abs(colour.getX(i) - bed.r) + Math.abs(colour.getY(i) - bed.g) + Math.abs(colour.getZ(i) - bed.b) < 1e-3) continue;
    const face = [0, 1, 2].map((j) => new Vector3().fromBufferAttribute(position, i + j)) as [Vector3, Vector3, Vector3];
    faces.push(face);
    for (const at of face) if (!kin.has(key(at))) kin.set(key(at), key(at));
    for (const at of face) kin.set(eldest(key(at)), eldest(key(face[0])));
  }
  const each = new Map<string, [Vector3, Vector3, Vector3][]>();
  for (const face of faces) {
    const whose = eldest(key(face[0]));
    each.set(whose, [...(each.get(whose) ?? []), face]);
  }
  return [...each.values()].map((mine) => {
    const corners = mine.flat();
    // Along its longest edge, upwards.
    let along = new Vector3();
    let volume = 0;
    for (const [a, b, c] of mine) {
      volume += a.dot(b.clone().cross(c)) / 6;
      for (const [from, to] of [[a, b], [b, c], [c, a]] as const) {
        const edge = to.clone().sub(from);
        if (edge.length() > along.length()) along = edge;
      }
    }
    // Of a side's two long edges and the line across it, whichever is longest: a few degrees off at most.
    if (along.y < 0) along.negate(); // flat-ok: the stall's own frame
    along.normalize();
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
    return { corners, thick: Math.sqrt(volume / long), slant: end ? (Math.acos(Math.min(1, end.way.dot(along))) * 180) / Math.PI : 90 };
  });
}
const chips = chipsOf(heap);
const seen = chips.map(({ thick, slant }) => `${thick.toFixed(2)} m, ${slant.toFixed(0)}°`).join('; ');

it('the giant chips are of many thicknesses', () => {
  expect(chips.length, 'chips in the heap').toBeGreaterThanOrEqual(20);
  const thick = chips.map((chip) => chip.thick).sort((a, b) => a - b);
  const at = (share: number): number => thick[Math.round(share * (thick.length - 1))]!;
  expect(at(0.9) / at(0.1), seen).toBeGreaterThan(1.6);
});

it('some of their ends are sawn off slanting, and some straight', () => {
  const slanted = chips.filter(({ slant }) => slant > 18).length / chips.length;
  expect(slanted, seen).toBeGreaterThan(0.35);
  expect(slanted, seen).toBeLessThan(0.8);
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
