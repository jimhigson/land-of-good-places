/**
 * **A room's walls are one skin** (`world/joinedWalls.ts`), held to by the skin
 * itself: every edge is shared by just two triangles facing out, bar the feet;
 * it holds as much as the blocks do together, once; and no corner lies part
 * way along another triangle's edge, where a seam could open.
 */
import { describe, expect, it } from 'vitest';
import { joinWalls, wallRun, wallSpan, type WallBlock } from '../src/world/joinedWalls.ts';

const look = { half: 0.25, top: 3, colour: 0xff0000, lift: 0.16 };

function measure(blocks: readonly WallBlock[]): { triangles: number; openEdges: number; crowdedEdges: number; volume: number; tJunctions: number } {
  const position = joinWalls(blocks).getAttribute('position');
  const key = (i: number): string => [position.getX(i), position.getY(i), position.getZ(i)].map((n) => n.toFixed(4)).join();
  const edges = new Map<string, number>();
  const points = new Map<string, [number, number, number]>();
  let volume = 0;
  for (let t = 0; t < position.count; t += 3) {
    const [a, b, c] = [t, t + 1, t + 2].map((i): [number, number, number] => [position.getX(i), position.getY(i), position.getZ(i)]) as [[number, number, number], [number, number, number], [number, number, number]];
    volume += (a[0] * (b[1] * c[2] - b[2] * c[1]) + a[1] * (b[2] * c[0] - b[0] * c[2]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6;
    for (const [i, j] of [[t, t + 1], [t + 1, t + 2], [t + 2, t]] as const) edges.set(`${key(i)}|${key(j)}`, (edges.get(`${key(i)}|${key(j)}`) ?? 0) + 1);
    for (const i of [t, t + 1, t + 2]) points.set(key(i), [position.getX(i), position.getY(i), position.getZ(i)]);
  }
  let openEdges = 0;
  let crowdedEdges = 0;
  let tJunctions = 0;
  for (const [edge, count] of edges) {
    const [from, to] = edge.split('|') as [string, string];
    const [p, q] = [points.get(from)!, points.get(to)!];
    if (count > 1) crowdedEdges += 1;
    if (edges.get(`${to}|${from}`) !== count && !(p[1] === 0 && q[1] === 0)) openEdges += 1;
    for (const r of points.values()) {
      const d = [q[0] - p[0], q[1] - p[1], q[2] - p[2]] as const;
      const e = [r[0] - p[0], r[1] - p[1], r[2] - p[2]] as const;
      const s = (d[0] * e[0] + d[1] * e[1] + d[2] * e[2]) / (d[0] ** 2 + d[1] ** 2 + d[2] ** 2);
      if (s > 1e-4 && s < 1 - 1e-4 && Math.hypot(e[0] - s * d[0], e[1] - s * d[1], e[2] - s * d[2]) < 1e-4) tJunctions += 1;
    }
  }
  return { triangles: position.count / 3, openEdges, crowdedEdges, volume, tJunctions };
}
const sound = { openEdges: 0, crowdedEdges: 0, tJunctions: 0 };

describe('joinWalls', () => {
  it('one block is a box without its foot', () => {
    const one = measure([wallSpan({ along: 'x', at: 0, ...look }, -2, 2)]);
    expect(one).toMatchObject({ ...sound, triangles: 10 });
    expect(one.volume).toBeCloseTo(6, 4);
  });

  it('two walls crossing are one shape, their shared middle counted once', () => {
    const both = measure([wallSpan({ along: 'x', at: 0, ...look }, -2, 2), wallSpan({ along: 'z', at: 0, ...look }, -2, 2)]);
    expect(both).toMatchObject(sound);
    expect(both.volume).toBeCloseTo(12 - 0.75, 4);
  });

  it('a closed room with a doorway, a lower wall across it and a stripe round it', () => {
    const blocks = [
      ...wallRun({ along: 'x', at: -4, from: -5.25, to: 5.25, gaps: [[-1, 1]], ...look }),
      ...wallRun({ along: 'x', at: 4, from: -5.25, to: 5.25, ...look }),
      ...wallRun({ along: 'z', at: -5, from: -4, to: 4, ...look }),
      ...wallRun({ along: 'z', at: 5, from: -4, to: 4, ...look }),
      ...wallRun({ along: 'z', at: 2, from: -4, to: 4, gaps: [[-1, 1]], ...look, half: 0.2, top: 2.2 }),
      ...wallRun({ along: 'x', at: 3.7, from: -5, to: 5, half: 0.3, bottom: 2, top: 2.4, colour: 0x00ff00 }),
      ...wallRun({ along: 'z', at: 4.7, from: -4, to: 4, half: 0.3, bottom: 2, top: 2.4, colour: 0x00ff00 }),
    ];
    const room = measure(blocks);
    expect(room).toMatchObject(sound);
    const inAny = (x: number, y: number, z: number): boolean => blocks.some((b) => x > b.minX && x < b.maxX && y > (b.bottom ?? 0) && y < b.top && z > b.minZ && z < b.maxZ);
    let filled = 0;
    const step = 0.05;
    for (let x = -5.5 + step / 2; x < 5.5; x += step) for (let y = step / 2; y < 3; y += step) for (let z = -4.5 + step / 2; z < 4.5; z += step) if (inAny(x, y, z)) filled += step ** 3;
    expect(room.volume).toBeCloseTo(filled, 1);
  });

  it('the control: a box pushed into another, not joined, is caught by the same measure', () => {
    const apart = [wallSpan({ along: 'x', at: 0, ...look }, -2, 2), wallSpan({ along: 'z', at: 0, ...look }, 0, 2)].map((b) => measure([b]));
    expect(apart[0]!.volume + apart[1]!.volume).toBeGreaterThan(measure([wallSpan({ along: 'x', at: 0, ...look }, -2, 2), wallSpan({ along: 'z', at: 0, ...look }, 0, 2)]).volume + 0.3);
  });
});
