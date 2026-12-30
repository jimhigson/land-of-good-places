/**
 * **Corners for the long edges of the bridge's stones to bend at.** The model
 * was cut flat, so where a joint between two stones meets the long edge of the
 * course over it, that edge runs straight past with no corner of its own, and
 * a face as wide as the joint (3.5 cm) reaches half a metre along to its end.
 * Bent, the edge stays a straight line while the joint follows the bend, and
 * the thin face turns over. So each such edge is given a corner opposite the
 * joint, once, as the model is read.
 */

/** A model's faces as they are packed: whole steps of position, and what goes with each corner. */
export interface PackedShell {
  /** Three to a corner, whole numbers of 16 bits. */
  position: number[];
  /** Two to a corner. */
  uv: number[];
  /** Red, green, blue, and the corner's smoothing fan. */
  colour: number[];
  index: number[];
}

/** A joint's face: one side no longer than this, metres, and one at least this. */
const JOINT = 0.05;
const REACH = 0.45;
/** How near the joint the long edge runs, metres. */
const BESIDE = 0.07;
/** The longest edge that is a stone's; past that it is the foundation's, under the ground. */
const STONE = 2.5;

/** `shell` with a corner on every long edge opposite a joint. `metres`: the size of a step along x, y and z. */
export function cornersAtTheJoints(shell: PackedShell, metres: readonly [number, number, number]): PackedShell {
  const position = [...shell.position];
  const uv = [...shell.uv];
  const colour = [...shell.colour];
  const index = [...shell.index];
  const at = (i: number, k: number): number => position[i * 3 + k]!;
  const point = (i: number): number => ((at(i, 0) + 32768) * 65536 + at(i, 1) + 32768) * 65536 + at(i, 2) + 32768;
  const between = (i: number, j: number): number => Math.hypot((at(i, 0) - at(j, 0)) * metres[0], (at(i, 1) - at(j, 1)) * metres[1], (at(i, 2) - at(j, 2)) * metres[2]);
  /** The corners of the face with an edge from `p` to `q`, that edge first, for each edge asked. */
  const facesWith = (edges: readonly (readonly [number, number])[]): ((p: number, q: number) => { face: number; corners: [number, number, number] } | null) => {
    const starts = new Set(edges.map(([p]) => point(p)));
    const found = new Map<string, { face: number; corners: [number, number, number] }>();
    for (let t = 0; t < index.length; t += 3) {
      for (let e = 0; e < 3; e += 1) {
        const p = index[t + e]!;
        const from = point(p);
        if (!starts.has(from)) continue;
        const q = index[t + ((e + 1) % 3)]!;
        found.set(`${from}>${point(q)}`, { face: t, corners: [p, q, index[t + ((e + 2) % 3)]!] });
      }
    }
    return (p, q) => found.get(`${point(p)}>${point(q)}`) ?? null;
  };
  /** A new corner `t` of the way from `a` to `b`. */
  const corner = (a: number, b: number, t: number, fan: number): number => {
    const mix = (from: readonly number[], size: number, k: number): number => from[a * size + k]! + (from[b * size + k]! - from[a * size + k]!) * t;
    for (let k = 0; k < 3; k += 1) position.push(Math.round(mix(position, 3, k)));
    for (let k = 0; k < 2; k += 1) uv.push(Math.round(mix(uv, 2, k)));
    for (let k = 0; k < 3; k += 1) colour.push(Math.round(mix(colour, 4, k)));
    colour.push(fan);
    return position.length / 3 - 1;
  };

  for (let pass = 0; pass < 4; pass += 1) {
    // Each joint's face [d, c, b], and the end of the joint its long edge leaves from.
    const joints: { face: number; d: number; c: number; b: number; far: boolean }[] = [];
    for (let t = 0; t < index.length; t += 3) {
      for (let e = 0; e < 3; e += 1) {
        const [d, c, b] = [index[t + e]!, index[t + ((e + 1) % 3)]!, index[t + ((e + 2) % 3)]!];
        if (between(c, b) > REACH && between(d, c) < JOINT) joints.push({ face: t, d, c, b, far: true }, { face: t, d, c, b, far: false });
      }
    }
    const beside = facesWith(joints.map(({ d, c, b, far }) => (far ? [b, c] : [d, b])));
    const long: { joint: (typeof joints)[number]; face: number; a: number; b: number; t: number }[] = [];
    for (const joint of joints) {
      const { d, c, b, far } = joint;
      const next = far ? beside(b, c) : beside(d, b);
      if (!next) continue;
      const a = next.corners[2];
      const own = far ? next.corners[0] : next.corners[1];
      const near = far ? c : d;
      let [dot, length2] = [0, 0];
      for (let k = 0; k < 3; k += 1) {
        const run = (at(own, k) - at(a, k)) * metres[k]!;
        dot += run * (at(near, k) - at(a, k)) * metres[k]!;
        length2 += run * run;
      }
      const t = length2 > 0 ? dot / length2 : 0;
      const length = Math.sqrt(length2);
      const off = Math.sqrt(Math.max(0, between(a, near) ** 2 - (t * length) ** 2));
      if (t * length > JOINT && (1 - t) * length > JOINT && length < STONE && off < BESIDE) long.push({ joint, face: next.face, a, b: own, t });
    }
    const over = facesWith(long.map(({ joint, a, b }) => (joint.far ? [b, a] : [a, b])));
    const changed = new Set<number>();
    for (const { joint, face, a, b, t } of long) {
      const { d, c, far } = joint;
      const other = far ? over(b, a) : over(a, b);
      if (!other || changed.has(joint.face) || changed.has(face) || changed.has(other.face)) continue;
      for (const f of [joint.face, face, other.face]) changed.add(f);
      const p = corner(a, b, t, 0);
      const [oa, ob] = far ? [other.corners[1], other.corners[0]] : [other.corners[0], other.corners[1]];
      const q = corner(oa, ob, t, oa === a && ob === b ? 0 : 1);
      const put = (at: number, ...corners: [number, number, number]): void => corners.forEach((i, k) => (index[at + k] = i));
      const add = (...corners: [number, number, number]): number => index.push(...corners);
      const end = joint.b;
      if (far) {
        put(face, p, c, a);
        put(joint.face, d, c, p);
        add(d, p, end);
        put(other.face, ob, q, other.corners[2]);
        add(q, oa, other.corners[2]);
      } else {
        put(face, p, a, d);
        put(joint.face, d, c, p);
        add(c, end, p);
        put(other.face, oa, q, other.corners[2]);
        add(q, ob, other.corners[2]);
      }
    }
    if (changed.size === 0) break;
  }
  return { position, uv, colour, index };
}
