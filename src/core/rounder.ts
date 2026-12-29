import { BufferAttribute, BufferGeometry } from 'three';

/**
 * **The same shape with rounder curves**, for when it fills the screen.
 *
 * A model's corners lie on the curve it stands for, and each carries the
 * direction the surface faces there, so the curve between two corners is
 * already in the model (the "PN triangle" idea). An edge whose curve bulges
 * from it by more than `off` metres is cut in two, the new corner on the
 * curve, and again until none does. So there is no second model to keep in
 * step, every corner of the first stays exactly where it was, and the
 * triangles go only where an outline would show a corner: a flat face or a
 * straight edge gets none.
 *
 * Where two surfaces meet at an edge — a hem, a brim, a sole — the edge
 * follows the line the two make, so it is rounded along itself and stays sharp
 * across. Both sides of an edge ask the same question of the same numbers, so
 * nothing opens between them.
 */

/** Halvings of an edge, at most: eight pieces. */
const PASSES = 3;
/** Two normals this alike (the cosine between them) are one surface, seamed for its picture. */
const ONE_SURFACE = 0.94;
/** An edge that leaves the surface more steeply than this (the sine) turns a corner and is not a curve: a ring of five sides is a pentagon, and of six is round. */
const A_CORNER = 0.55;
/** Corners this near are one, metres. */
const WELD = 1e-5;

/** A number for each pair of numbers, counted from 0 in the order they are first asked for. */
class Pairs {
  private readonly slots: Int32Array;
  private readonly keys: Int32Array;
  count = 0;

  constructor(most: number) {
    let size = 16;
    while (size < most * 2) size *= 2;
    this.slots = new Int32Array(size);
    this.keys = new Int32Array(most * 2);
  }

  /** The number of the pair, whichever way round; new if `count` went up. */
  of(a: number, b: number): number {
    const lo = a < b ? a : b;
    const hi = a < b ? b : a;
    const mask = this.slots.length - 1;
    let slot = (Math.imul(lo, 0x9e3779b1) ^ Math.imul(hi, 0x85ebca6b)) >>> 0;
    slot = (slot ^ (slot >>> 15)) & mask;
    for (;;) {
      const at = this.slots[slot]! - 1;
      if (at < 0) {
        this.slots[slot] = this.count + 1;
        this.keys[this.count * 2] = lo;
        this.keys[this.count * 2 + 1] = hi;
        return this.count++;
      }
      if (this.keys[at * 2] === lo && this.keys[at * 2 + 1] === hi) return at;
      slot = (slot + 1) & mask;
    }
  }
}

/**
 * What is known of one end of an edge: the first normal met there, the sum of
 * those like it, another unlike it, and how many surfaces that makes (3: a corner).
 */
const END = 10;
const SURFACES = 9;

function meet(ends: Float64Array, at: number, x: number, y: number, z: number): void {
  // A corner of nothing but slivers faces nowhere, and says nothing.
  if (x * x + y * y + z * z < 0.25) return;
  const surfaces = ends[at + SURFACES]!;
  if (surfaces === 0) {
    ends[at] = ends[at + 3] = x;
    ends[at + 1] = ends[at + 4] = y;
    ends[at + 2] = ends[at + 5] = z;
    ends[at + SURFACES] = 1;
    return;
  }
  const alike = ends[at]! * x + ends[at + 1]! * y + ends[at + 2]! * z;
  // Facing straight back is the lining of the same surface.
  if (alike < -ONE_SURFACE) return;
  if (alike > ONE_SURFACE) {
    ends[at + 3]! += x;
    ends[at + 4]! += y;
    ends[at + 5]! += z;
  } else if (surfaces === 1) {
    ends[at + 6] = x;
    ends[at + 7] = y;
    ends[at + 8] = z;
    ends[at + SURFACES] = 2;
  } else if (ends[at + 6]! * x + ends[at + 7]! * y + ends[at + 8]! * z < ONE_SURFACE) ends[at + SURFACES] = 3;
}

const run = new Float64Array(3);
/** Into {@link run}: which way the curve runs at the end `at` of an edge `d` long. */
function along(ends: Float64Array, at: number, other: number, dx: number, dy: number, dz: number): void {
  run[0] = dx;
  run[1] = dy;
  run[2] = dz;
  const long = Math.hypot(dx, dy, dz);
  if (ends[at + SURFACES] === 2) {
    // A crease at this end alone is the point of a spike, and the way up to it is straight.
    if (ends[other + SURFACES] !== 2) return;
    const nx = ends[at]!, ny = ends[at + 1]!, nz = ends[at + 2]!;
    const ox = ends[at + 6]!, oy = ends[at + 7]!, oz = ends[at + 8]!;
    const x = ny * oz - nz * oy, y = nz * ox - nx * oz, z = nx * oy - ny * ox;
    const size = Math.hypot(x, y, z);
    const with_ = x * dx + y * dy + z * dz;
    if (Math.abs(with_) < size * long * Math.sqrt(1 - A_CORNER * A_CORNER)) return;
    const by = (Math.sign(with_) * long) / size;
    run[0] = x * by;
    run[1] = y * by;
    run[2] = z * by;
  } else if (ends[at + SURFACES] === 1) {
    let x = ends[at + 3]!, y = ends[at + 4]!, z = ends[at + 5]!;
    const size = Math.hypot(x, y, z) || 1;
    x /= size;
    y /= size;
    z /= size;
    const lean = x * dx + y * dy + z * dz;
    if (Math.abs(lean) > A_CORNER * long) return;
    run[0] = dx - lean * x;
    run[1] = dy - lean * y;
    run[2] = dz - lean * z;
  }
}

/** `source` with its curves within `off` of true, or `null` if they are already. */
export function rounder(source: BufferGeometry, off: number): BufferGeometry | null {
  const work = rounding(source, off);
  for (;;) {
    const { done, value } = work.next();
    if (done) return value;
  }
}

/** Triangles looked at between one rest and the next: a millisecond's worth on a phone. */
const REST = 1500;

/** {@link rounder}, resting every so often, to be done over several frames. */
export function* rounding(source: BufferGeometry, off: number): Generator<undefined, BufferGeometry | null> {
  if (!source.getAttribute('normal') || Object.keys(source.morphAttributes).length > 0) return null;
  const names = Object.keys(source.attributes);
  const sizes = names.map((name) => source.getAttribute(name).itemSize);
  const data: number[][] = names.map(() => []);
  const at = data[names.indexOf('position')]!;
  const facing = data[names.indexOf('normal')]!;

  // Only the corners it draws: a shape with cheaper levels has theirs too.
  const drawn = new Map<number, number>();
  /** Which place each corner is at: a seam has two corners in one place. */
  const place: number[] = [];
  const places = new Map<string, number>();
  let corners: number[] = [];
  const total = source.index?.count ?? source.getAttribute('position').count;
  for (let i = 0; i < total; i += 1) {
    const was = source.index ? source.index.getX(i) : i;
    let now = drawn.get(was);
    if (now === undefined) {
      now = drawn.size;
      drawn.set(was, now);
      names.forEach((name, k) => {
        const attribute = source.getAttribute(name);
        for (let c = 0; c < sizes[k]!; c += 1) data[k]!.push(attribute.getComponent(was, c));
      });
      const key = `${Math.round(at[now * 3]! / WELD)},${Math.round(at[now * 3 + 1]! / WELD)},${Math.round(at[now * 3 + 2]! / WELD)}`;
      let here = places.get(key);
      if (here === undefined) places.set(key, (here = places.size));
      place.push(here);
    }
    corners.push(now);
    if (i % (REST * 3) === REST * 3 - 1) yield;
  }
  let placed = places.size;
  // A part of a mesh drawn in one material each stays one run of corners.
  let groups = source.groups.map(({ start, count, materialIndex }) => ({ start, count, materialIndex }));
  let changed = false;

  for (let pass = 0; pass < PASSES; pass += 1) {
    const most = corners.length;
    const pairs = new Pairs(most);
    const ends = new Float64Array(most * 2 * END);
    /** The two corners of each edge, the lower place first. */
    const tips = new Int32Array(most * 2);
    const edges = new Int32Array(most);
    for (let i = 0; i < most; i += 3) {
      if (i % (REST * 3) === 0) yield;
      for (let k = 0; k < 3; k += 1) {
        const a = corners[i + k]!, b = corners[k === 2 ? i : i + k + 1]!;
        if (place[a] === place[b]) {
          edges[i + k] = -1;
          continue;
        }
        const lo = place[a]! < place[b]! ? a : b;
        const hi = lo === a ? b : a;
        const edge = pairs.of(place[a]!, place[b]!);
        edges[i + k] = edge;
        tips[edge * 2] = lo;
        tips[edge * 2 + 1] = hi;
        meet(ends, edge * 2 * END, facing[lo * 3]!, facing[lo * 3 + 1]!, facing[lo * 3 + 2]!);
        meet(ends, (edge * 2 + 1) * END, facing[hi * 3]!, facing[hi * 3 + 1]!, facing[hi * 3 + 2]!);
      }
    }
    /** How far the curve's middle is from each edge's; and the place put there, from 1, where that is too far. */
    const bulge = new Float64Array(pairs.count * 3);
    const cutAt = new Int32Array(pairs.count);
    const before = placed;
    for (let edge = 0; edge < pairs.count; edge += 1) {
      const lo = tips[edge * 2]! * 3, hi = tips[edge * 2 + 1]! * 3;
      const dx = at[hi]! - at[lo]!, dy = at[hi + 1]! - at[lo + 1]!, dz = at[hi + 2]! - at[lo + 2]!;
      along(ends, edge * 2 * END, (edge * 2 + 1) * END, dx, dy, dz);
      const x = run[0]!, y = run[1]!, z = run[2]!;
      along(ends, (edge * 2 + 1) * END, edge * 2 * END, dx, dy, dz);
      const bx = (x - run[0]!) / 8, by = (y - run[1]!) / 8, bz = (z - run[2]!) / 8;
      if (bx * bx + by * by + bz * bz <= off * off) continue;
      bulge[edge * 3] = bx;
      bulge[edge * 3 + 1] = by;
      bulge[edge * 3 + 2] = bz;
      cutAt[edge] = ++placed;
    }
    if (placed === before) break;
    changed = true;

    const middles = new Pairs(most);
    const madeAt = place.length;
    const middle = (a: number, b: number, edge: number): number => {
      if (edge < 0 || cutAt[edge] === 0) return -1;
      const had = middles.count;
      const now = madeAt + middles.of(a, b);
      if (middles.count === had) return now;
      place.push(cutAt[edge]! - 1);
      for (let k = 0; k < names.length; k += 1) {
        const size = sizes[k]!, values = data[k]!;
        for (let c = 0; c < size; c += 1) values.push((values[a * size + c]! + values[b * size + c]!) / 2);
      }
      for (let c = 0; c < 3; c += 1) at[now * 3 + c]! += bulge[edge * 3 + c]!;
      // It faces as the shading already did there, halfway between its two ends, so no shade's edge moves.
      const x = facing[a * 3]! + facing[b * 3]!, y = facing[a * 3 + 1]! + facing[b * 3 + 1]!, z = facing[a * 3 + 2]! + facing[b * 3 + 2]!;
      const long = Math.hypot(x, y, z) || 1;
      facing[now * 3] = x / long;
      facing[now * 3 + 1] = y / long;
      facing[now * 3 + 2] = z / long;
      return now;
    };
    const apart = (a: number, b: number): number => Math.hypot(at[a * 3]! - at[b * 3]!, at[a * 3 + 1]! - at[b * 3 + 1]!, at[a * 3 + 2]! - at[b * 3 + 2]!);
    const next: number[] = [];
    /** Where each triangle's own pieces start, for the groups. */
    const from = groups.length > 0 ? new Int32Array(most / 3 + 1) : null;
    for (let i = 0; i < most; i += 3) {
      if (i % (REST * 3) === 0) yield;
      if (from) from[i / 3] = next.length;
      const a = corners[i]!, b = corners[i + 1]!, c = corners[i + 2]!;
      const ab = middle(a, b, edges[i]!), bc = middle(b, c, edges[i + 1]!), ca = middle(c, a, edges[i + 2]!);
      const cut = (ab >= 0 ? 1 : 0) + (bc >= 0 ? 1 : 0) + (ca >= 0 ? 1 : 0);
      if (cut === 0) next.push(a, b, c);
      else if (cut === 3) next.push(a, ab, ca, ab, b, bc, ca, bc, c, ab, bc, ca);
      else if (cut === 1) {
        if (ab >= 0) next.push(a, ab, c, ab, b, c);
        else if (bc >= 0) next.push(b, bc, a, bc, c, a);
        else next.push(c, ca, b, ca, a, b);
      } else {
        // `q` between the two cut edges, their middles `pq` and `qr`; the square left is cut the shorter way.
        const [p, q, r, pq, qr] = ca < 0 ? [a, b, c, ab, bc] : ab < 0 ? [b, c, a, bc, ca] : [c, a, b, ca, ab];
        next.push(pq, q, qr);
        if (apart(p, qr) < apart(pq, r)) next.push(p, pq, qr, p, qr, r);
        else next.push(p, pq, r, pq, qr, r);
      }
    }
    if (from) {
      from[most / 3] = next.length;
      groups = groups.map(({ start, count, materialIndex }) => {
        const first = from[start / 3]!;
        return { start: first, count: from[Math.min(most, start + count) / 3]! - first, materialIndex };
      });
    }
    corners = next;
  }
  if (!changed) return null;

  const out = new BufferGeometry();
  out.name = source.name;
  names.forEach((name, k) => out.setAttribute(name, new BufferAttribute(new Float32Array(data[k]!), sizes[k]!)));
  out.setIndex(new BufferAttribute(place.length > 65535 ? new Uint32Array(corners) : new Uint16Array(corners), 1));
  for (const { start, count, materialIndex } of groups) out.addGroup(start, count, materialIndex);
  return out;
}
