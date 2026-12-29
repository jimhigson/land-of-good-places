import { BufferGeometry, Color, Float32BufferAttribute, ShapeUtils, Vector2 } from 'three';
import { cornerClosedSpans, segmentsMinusGaps } from './wallRuns';

/**
 * **A room's walls as one skin** — the one owner of drawing walls that meet.
 *
 * Jim, 29 Dec 2026, of the suite: *"these need to be a mesh where the walls
 * are all the same mesh, not cuboids overlapping each other"*. A wall used to
 * be a box a span, pushed into the next one where they met, so every corner
 * hid faces inside the wall, laid two tops in one plane, and had an ink line
 * drawn across it.
 *
 * Say where the walls are, as blocks that may meet or cross however is easiest
 * ({@link WallBlock}; {@link wallRun} cuts a run's doorways out), and
 * {@link joinWalls} returns the outside of all of them together: every face
 * that can be seen, once, and none that cannot. Trims (a stripe, a skirting)
 * are blocks too, of their own colour, and turn the corners with the wall.
 *
 * Where two blocks overlap, the **earlier** one's colour is seen. Faces of one
 * colour in one plane are one shape. Corners are shared by every triangle
 * that touches them, so no seam can open. The feet are left open: they stand
 * on a floor.
 */
export interface WallBlock {
  readonly minX: number;
  readonly maxX: number;
  readonly minZ: number;
  readonly maxZ: number;
  /** Its foot; 0, on the floor, if not said. */
  readonly bottom?: number;
  readonly top: number;
  readonly colour: number;
  /** The share of its colour it gives out besides the light on it (`toonMaterial`'s `lift`). None, if not said. */
  readonly lift?: number;
}

export interface WallRun {
  /** The axis it runs along. */
  readonly along: 'x' | 'z';
  /** Its centre line, on the other axis. */
  readonly at: number;
  readonly from: number;
  readonly to: number;
  /** How far it goes on past `from` and `to`: the half-thickness of what it meets, so a corner of two runs' ends is whole. */
  readonly past?: number;
  /** Half its thickness. */
  readonly half: number;
  /** Doorways: spans of it that are not there. */
  readonly gaps?: readonly (readonly [number, number])[];
  readonly bottom?: number;
  readonly top: number;
  readonly colour: number;
  readonly lift?: number;
}

/** A block from a wall's line and the span of it that stands. */
export function wallSpan(run: Omit<WallRun, 'from' | 'to' | 'gaps'>, from: number, to: number): WallBlock {
  const look = { ...(run.bottom === undefined ? {} : { bottom: run.bottom }), top: run.top, colour: run.colour, ...(run.lift === undefined ? {} : { lift: run.lift }) };
  return run.along === 'x'
    ? { minX: from, maxX: to, minZ: run.at - run.half, maxZ: run.at + run.half, ...look }
    : { minX: run.at - run.half, maxX: run.at + run.half, minZ: from, maxZ: to, ...look };
}

/** A straight run of wall, as the blocks between its doorways. */
export function wallRun(run: WallRun): WallBlock[] {
  const spans = segmentsMinusGaps(run.from, run.to, run.gaps ?? []).filter(([a, b]) => b - a >= 0.05);
  return cornerClosedSpans(spans, run.from, run.to, run.past ?? 0)
    .map(([a, b]) => wallSpan(run, a, b));
}

/** What fills a cell of the grid that is another skin's. */
const NEXT_DOOR = 255;

/** Two planes nearer than this are one, metres. */
const SAME = 1e-5;

/** The lines a set of numbers make, in order, each once. */
function linesOf(values: readonly number[]): number[] {
  const lines: number[] = [];
  for (const value of [...values].sort((a, b) => a - b)) if (lines.length === 0 || value - lines[lines.length - 1]! > SAME) lines.push(value);
  return lines;
}
const lineAt = (lines: readonly number[], value: number): number => {
  const i = lines.findIndex((line) => Math.abs(line - value) <= SAME);
  if (i < 0) throw new Error(`joinWalls: ${value} is on no line`);
  return i;
};

/** A corner of the grid the blocks' own faces make: which x, y and z line. */
type Corner = readonly [number, number, number];

/**
 * The outside of all the blocks together: `position`, `normal` and a `color`
 * of four, the paint and how much of itself it gives out (`toonMaterial`'s `lift`).
 * `beside`: walls in another skin already, which these stop at. `after`: walls
 * in another skin that stop at these.
 */
export function joinWalls(blocks: readonly WallBlock[], beside: readonly WallBlock[] = [], after: readonly WallBlock[] = []): BufferGeometry {
  const all = [...beside, ...blocks, ...after];
  const lines = [
    linesOf(all.flatMap((b) => [b.minX, b.maxX])),
    linesOf(all.flatMap((b) => [b.bottom ?? 0, b.top])),
    linesOf(all.flatMap((b) => [b.minZ, b.maxZ])),
  ] as const;
  const [nx, ny, nz] = [lines[0].length - 1, lines[1].length - 1, lines[2].length - 1];
  // Which paint fills each cell of the grid; 0 for the room, `NEXT_DOOR` for another skin.
  const paints: { colour: number; lift: number }[] = [];
  const cells = new Uint8Array(Math.max(0, nx * ny * nz));
  const cellAt = (c: Corner): number => (c[0] < 0 || c[1] < 0 || c[2] < 0 || c[0] >= nx || c[1] >= ny || c[2] >= nz ? 0 : cells[(c[1] * nz + c[2]) * nx + c[0]]!);
  for (const [n, block] of all.entries()) {
    const lift = block.lift ?? 0;
    let paint = n < beside.length || n >= beside.length + blocks.length ? NEXT_DOOR : paints.findIndex((p) => p.colour === block.colour && p.lift === lift) + 1;
    if (paint === 0) paint = paints.push({ colour: block.colour, lift });
    const [x0, x1] = [lineAt(lines[0], block.minX), lineAt(lines[0], block.maxX)];
    const [y0, y1] = [lineAt(lines[1], block.bottom ?? 0), lineAt(lines[1], block.top)];
    const [z0, z1] = [lineAt(lines[2], block.minZ), lineAt(lines[2], block.maxZ)];
    for (let y = y0; y < y1; y += 1) for (let z = z0; z < z1; z += 1) for (let x = x0; x < x1; x += 1) {
      const at = (y * nz + z) * nx + x;
      if (cells[at] === 0) cells[at] = paint;
    }
  }

  // Every flat face, as the outline of one colour in one plane.
  interface Face { readonly axis: 0 | 1 | 2; readonly sign: 1 | -1; readonly paint: number; readonly loops: Corner[][] }
  const faces: Face[] = [];
  for (const axis of [0, 1, 2] as const) {
    // `u` then `v` then the axis is a right-handed turn, so a loop that goes round by u then v faces along +axis.
    const u = ((axis + 1) % 3) as 0 | 1 | 2;
    const v = ((axis + 2) % 3) as 0 | 1 | 2;
    const cells3 = [nx, ny, nz] as const;
    for (const sign of [1, -1] as const) {
      for (let plane = 0; plane <= cells3[axis]; plane += 1) {
        // The feet stand on the floor and are never seen.
        if (axis === 1 && sign === -1 && lines[1][plane] === 0) continue;
        const at = (a: number, i: number, j: number): Corner => {
          const c: [number, number, number] = [0, 0, 0];
          c[axis] = a;
          c[u] = i;
          c[v] = j;
          return c;
        };
        const [nu, nv] = [cells3[u], cells3[v]];
        const shown = (i: number, j: number): number => {
          if (i < 0 || j < 0 || i >= nu || j >= nv) return 0;
          const own = cellAt(at(sign > 0 ? plane - 1 : plane, i, j));
          return own !== 0 && own !== NEXT_DOOR && cellAt(at(sign > 0 ? plane : plane - 1, i, j)) === 0 ? own : 0;
        };
        const present = new Set<number>();
        for (let i = 0; i < nu; i += 1) for (let j = 0; j < nv; j += 1) present.add(shown(i, j));
        present.delete(0);
        for (const paint of present) {
          for (const loops of outlines(nu, nv, (i, j) => shown(i, j) === paint)) {
            faces.push({ axis, sign, paint, loops: loops.map((loop) => loop.map(([i, j]) => at(plane, i, j))) });
          }
        }
      }
    }
  }

  // Every corner any face has: where one lies along another face's edge, that edge is cut there too.
  const corners = new Map<string, Corner>();
  for (const face of faces) for (const loop of face.loops) for (const c of loop) corners.set(c.join(), c);
  /** The corners along each line of the grid, in order. */
  const along = new Map<string, number[]>();
  const lineKey = (axis: number, c: Corner): string => `${axis}|${c[(axis + 1) % 3]}|${c[(axis + 2) % 3]}`;
  for (const c of corners.values()) for (const axis of [0, 1, 2]) {
    const key = lineKey(axis, c);
    const list = along.get(key);
    if (list) list.push(c[axis]!);
    else along.set(key, [c[axis]!]);
  }
  /** A corner strictly between two others on one line of the grid, if there is one. */
  const between = (a: Corner, b: Corner): Corner | null => {
    const axis = a[0] !== b[0] ? 0 : a[1] !== b[1] ? 1 : 2;
    if (a.filter((n, i) => n !== b[i]).length !== 1) return null;
    const [low, high] = [Math.min(a[axis], b[axis]), Math.max(a[axis], b[axis])];
    const at = along.get(lineKey(axis, a))!.find((n) => n > low && n < high);
    if (at === undefined) return null;
    const c: [number, number, number] = [a[0], a[1], a[2]];
    c[axis] = at;
    return c;
  };

  const position: number[] = [];
  const normal: number[] = [];
  const colour: number[] = [];
  const paint = new Color();
  const add = (face: Face, triangle: readonly [Corner, Corner, Corner]): void => {
    for (const [i, j, k] of [[0, 1, 2], [1, 2, 0], [2, 0, 1]] as const) {
      const [a, b, c] = [triangle[i], triangle[j], triangle[k]];
      const mid = between(a, b);
      if (!mid) continue;
      add(face, [a, mid, c]);
      add(face, [mid, b, c]);
      return;
    }
    const { colour: hex, lift } = paints[face.paint - 1]!;
    paint.setHex(hex);
    for (const c of face.sign > 0 ? triangle : [triangle[0], triangle[2], triangle[1]] as const) {
      position.push(lines[0][c[0]]!, lines[1][c[1]]!, lines[2][c[2]]!);
      normal.push(face.axis === 0 ? face.sign : 0, face.axis === 1 ? face.sign : 0, face.axis === 2 ? face.sign : 0);
      colour.push(paint.r, paint.g, paint.b, lift);
    }
  };
  for (const face of faces) {
    const [u, v] = [(face.axis + 1) % 3, (face.axis + 2) % 3] as const;
    const flat = (loop: readonly Corner[]): Vector2[] => loop.map((c) => new Vector2(lines[u]![c[u]!]!, lines[v]![c[v]!]!));
    const [outside, ...holes] = face.loops;
    const corner = face.loops.flat();
    for (const [a, b, c] of ShapeUtils.triangulateShape(flat(outside!), holes.map(flat)) as [number, number, number][]) {
      add(face, [corner[a]!, corner[b]!, corner[c]!]);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(position, 3));
  geometry.setAttribute('normal', new Float32BufferAttribute(normal, 3));
  geometry.setAttribute('color', new Float32BufferAttribute(colour, 4));
  return geometry;
}

/**
 * The outlines of the marked squares of a grid: one list of loops for each
 * patch that hangs together by its squares' sides, its outside first (round by
 * i then j) and then its holes (the other way), corners only.
 */
function outlines(ni: number, nj: number, marked: (i: number, j: number) => boolean): [number, number][][][] {
  const patchOf = new Map<number, number>();
  const key = (i: number, j: number): number => i * nj + j;
  let patches = 0;
  for (let i = 0; i < ni; i += 1) for (let j = 0; j < nj; j += 1) {
    if (!marked(i, j) || patchOf.has(key(i, j))) continue;
    const patch = patches++;
    const waiting: [number, number][] = [[i, j]];
    patchOf.set(key(i, j), patch);
    for (let at = waiting.pop(); at; at = waiting.pop()) {
      for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
        const [a, b] = [at[0] + di, at[1] + dj];
        if (a < 0 || b < 0 || a >= ni || b >= nj || !marked(a, b) || patchOf.has(key(a, b))) continue;
        patchOf.set(key(a, b), patch);
        waiting.push([a, b]);
      }
    }
  }
  const found: [number, number][][][] = Array.from({ length: patches }, () => []);
  const inPatch = (i: number, j: number, patch: number): boolean => i >= 0 && j >= 0 && i < ni && j < nj && patchOf.get(key(i, j)) === patch;
  for (let patch = 0; patch < patches; patch += 1) {
    // Each side of a square with nothing of the patch past it, walked with the patch on the left.
    const sides = new Map<string, [number, number][]>();
    const side = (a: [number, number], b: [number, number]): void => {
      const list = sides.get(a.join());
      if (list) list.push(b);
      else sides.set(a.join(), [b]);
    };
    for (const [cell, own] of patchOf) {
      if (own !== patch) continue;
      const [i, j] = [Math.floor(cell / nj), cell % nj];
      if (!inPatch(i, j - 1, patch)) side([i, j], [i + 1, j]);
      if (!inPatch(i + 1, j, patch)) side([i + 1, j], [i + 1, j + 1]);
      if (!inPatch(i, j + 1, patch)) side([i + 1, j + 1], [i, j + 1]);
      if (!inPatch(i - 1, j, patch)) side([i, j + 1], [i, j]);
    }
    const loops: [number, number][][] = [];
    while (sides.size > 0) {
      const start = sides.keys().next().value!.split(',').map(Number) as [number, number];
      const loop: [number, number][] = [];
      let here = start;
      let heading: readonly [number, number] = [0, 0];
      do {
        const ways = sides.get(here.join())!;
        // Where two corners of a patch touch, keep left, so each loop stays simple.
        let pick = 0;
        for (let w = 1; w < ways.length; w += 1) {
          const turn = (to: [number, number]): number => heading[0] * (to[1] - here[1]) - heading[1] * (to[0] - here[0]);
          if (turn(ways[w]!) > turn(ways[pick]!)) pick = w;
        }
        const next = ways.splice(pick, 1)[0]!;
        if (ways.length === 0) sides.delete(here.join());
        const going = [next[0] - here[0], next[1] - here[1]] as const;
        if (going[0] !== heading[0] || going[1] !== heading[1]) loop.push(here);
        heading = going;
        here = next;
      } while (here[0] !== start[0] || here[1] !== start[1]);
      // The walk may have begun half way along a side.
      const [first, second] = [loop[0]!, loop[1]!];
      if (Math.sign(second[0] - first[0]) === heading[0] && Math.sign(second[1] - first[1]) === heading[1]) loop.shift();
      loops.push(loop);
    }
    const area = (loop: readonly [number, number][]): number => loop.reduce((sum, [i, j], n) => sum + i * loop[(n + 1) % loop.length]![1] - loop[(n + 1) % loop.length]![0] * j, 0);
    found[patch] = loops.sort((a, b) => area(b) - area(a));
  }
  return found;
}
