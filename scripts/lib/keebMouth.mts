/**
 * **The mouth in Keeb-Kerb's face, and the shape key that opens it**, for
 * `scripts/quarter-keeb-kerb.mts`. The lower half of his face is laid out again
 * round a slit along his smile; behind the slit is a hollow with a tongue in it,
 * folded flat while it is shut. Its shape is `minigames/keebKerb/mouth.ts`'s.
 *
 * Opening it slides every place on his front out of the way along his own round
 * body, less and less from the lips to {@link RIM}, so nothing crosses: the edge
 * of his face goes with it. His chin comes down and forward, his cheeks a little out.
 */
import { lipsAt } from '../../src/minigames/keebKerb/mouth.ts';

/** Everything the file says of one corner, `WIDE` numbers: 0 place, 3 way out, 6 picture, 8 and 11 cheekPuff, 14 and 17 inhale, 20 and 23 mouthOpen. */
export type Corner = Float32Array;
export const WIDE = 26;
/** `part`: a quarter (0 to 3), 4 and 5 the eyes' and the mouth's halves of his face, 6 the hollow and 7 the tongue. */
export interface Triangle {
  readonly corners: readonly [Corner, Corner, Corner];
  readonly part: number;
}
type Place = readonly [number, number, number];
type Flat = readonly [number, number];

/** His middle, seen from which every place on him is one way out; how far that way round and up is measured flat, in body widths at about his own radius. */
const MIDDLE = 0.45;
const ROUND = 0.49;
const RISE = 0.45;
/** Where nothing moves any more, laid flat: how far round him, and its top, middle and bottom, which is under him. Its middle is well over the slit, as its corners turn up. */
const RIM = { round: 0.62, top: 0.84, middle: 0.62, bottom: -0.07 };
/** How far his chin goes down and forward, and his cheeks forward. */
const CHIN = { down: 0.012, out: 0.05, cheeks: 0.02 };

/** An eye: laid flat, its middle, how far it reaches, how far round that the rest catches up, where it goes, and how long a side about it may be. It goes whole, or it would be pulled out of shape. */
const EYE = { at: [0.13, 0.545], reach: [0.063, 0.068], round: 0.6, to: [0.05, 0.03], sides: 0.028 } as const;

const smooth = (x: number): number => {
  const t = Math.max(0, Math.min(1, x));
  return t * t * (3 - 2 * t);
};
const flat = ([x, y, z]: Place): Flat => [Math.atan2(x, z) * ROUND, MIDDLE + RISE * Math.atan2(y - MIDDLE, Math.hypot(x, z))];
const cross2 = (a: Flat, b: Flat): number => a[0] * b[1] - a[1] * b[0];
const sub = (a: Place, b: Place): Place => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: Place, b: Place): Place => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a: Place, b: Place): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = (a: Place): Place => {
  const long = Math.hypot(...a) || 1;
  return [a[0] / long, a[1] / long, a[2] / long];
};
export const placeOf = (corner: Corner): Place => [corner[0]!, corner[1]!, corner[2]!];
const openPlace = (corner: Corner): Place => [corner[0]! + corner[20]!, corner[1]! + corner[21]!, corner[2]! + corner[22]!];

const ANGLES = 512;
/** The lips laid flat, shut and open, all the way round: read off his body once ({@link opening}). */
const lipsFlat: { shut: Flat[]; open: Flat[] } = { shut: [], open: [] };
const round = (of: readonly Flat[], angle: number): Flat => {
  const at = ((angle / (2 * Math.PI) + 1) % 1) * ANGLES;
  const [a, b, t] = [of[Math.floor(at) % ANGLES]!, of[(Math.floor(at) + 1) % ANGLES]!, at % 1];
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
};

/** The slit, the open lips and the rim at `angle`, laid flat. */
function fan(angle: number): { readonly shut: Flat; readonly open: Flat; readonly rim: Flat } {
  const [across, up] = [Math.cos(angle), Math.sin(angle)];
  return {
    shut: round(lipsFlat.shut, angle),
    open: round(lipsFlat.open, angle),
    rim: [RIM.round * across, RIM.middle + (up > 0 ? RIM.top - RIM.middle : RIM.middle - RIM.bottom) * up],
  };
}

/** Which way from the slit a flat place is, and how far on the way to the rim: 0 on the slit, 1 on the rim. */
function wayTo(at: Flat): { angle: number; far: number } {
  const side = (angle: number): { cross: number; far: number } => {
    const { shut, rim } = fan(angle);
    const way: Flat = [rim[0] - shut[0], rim[1] - shut[1]];
    const here: Flat = [at[0] - shut[0], at[1] - shut[1]];
    return { cross: cross2(way, here), far: (way[0] * here[0] + way[1] * here[1]) / (way[0] ** 2 + way[1] ** 2) };
  };
  const STEPS = 96;
  let best = { angle: 0, far: Infinity };
  for (let k = 0; k < STEPS; k += 1) {
    let [a, b] = [(k / STEPS) * 2 * Math.PI, ((k + 1) / STEPS) * 2 * Math.PI];
    const start = side(a).cross;
    if (start * side(b).cross > 0) continue;
    for (let i = 0; i < 40; i += 1) {
      const middle = (a + b) / 2;
      if (start * side(middle).cross > 0) a = middle;
      else b = middle;
    }
    const { far } = side((a + b) / 2);
    if (far >= -1e-6 && far < best.far) best = { angle: (a + b) / 2, far };
  }
  if (best.far === Infinity) throw new Error(`his face: no way from his mouth to ${at.join()}`);
  return best;
}

/** His own round body: how far a line from `from` goes to the last of it. */
function surfaceOf(body: readonly Triangle[]): (from: Place, out: Place) => number {
  const triangles = body.map(({ corners }) => {
    const [a, b, c] = corners.map(placeOf) as [Place, Place, Place];
    return { a, e1: sub(b, a), e2: sub(c, a) };
  });
  return (from, out) => {
    let far = 0;
    for (const { a, e1, e2 } of triangles) {
      const p = cross(out, e2);
      const det = dot(e1, p);
      if (Math.abs(det) < 1e-12) continue;
      const s = sub(from, a);
      const u = dot(s, p) / det;
      if (u < -1e-5 || u > 1 + 1e-5) continue;
      const q = cross(s, e1);
      const v = dot(out, q) / det;
      if (v < -1e-5 || u + v > 1 + 2e-5) continue;
      far = Math.max(far, dot(e2, q) / det);
    }
    return far;
  };
}

/** What opening his mouth does to him. */
export interface Opening {
  readonly wholeEyes: boolean;
  /** Writes into `corner` where it goes and how it is turned. `lip`: it is on the lips, this way round them. */
  move(corner: Corner, lip?: number): void;
}

/** `wholeEyes`: keep his eyes the shape they are, for a face with corners enough. */
export function opening(body: readonly Triangle[], wholeEyes: boolean): Opening {
  const surface = surfaceOf(body);
  const onHim = (at: Flat): Place => {
    const [way, rise] = [at[0] / ROUND, (at[1] - MIDDLE) / RISE];
    const out: Place = [Math.sin(way) * Math.cos(rise), Math.sin(rise), Math.cos(way) * Math.cos(rise)];
    const far = surface([0, MIDDLE, 0], out);
    return [out[0] * far, MIDDLE + out[1] * far, out[2] * far];
  };
  for (const which of ['shut', 'open'] as const) {
    lipsFlat[which] = Array.from({ length: body.length > 0 ? ANGLES : 0 }, (_, k) => {
      const [x, y] = lipsAt((k / ANGLES) * 2 * Math.PI)[which];
      return flat([x, y, surface([x, y, 0], [0, 0, 1])]);
    });
  }
  /** How far a place moves; `way` if it is known already. */
  const moved = (at: Flat, known?: { angle: number; far: number }): Place => {
    const { angle, far } = known ?? wayTo(at);
    if (far >= 1) return [0, 0, 0];
    const { shut, open } = fan(angle);
    // Most of the give is outside his face: the lips keep a chin and cheeks round them.
    const share = 1 - 0.85 * far - 0.15 * far * far;
    const from = Math.hypot((Math.abs(at[0]) - EYE.at[0]) / EYE.reach[0], (at[1] - EYE.at[1]) / EYE.reach[1]);
    const eye = wholeEyes ? 1 - smooth((from - 1) / EYE.round) : 0;
    const mix = (k: 0 | 1, whole: number): number => at[k] + (open[k] - shut[k]) * share * (1 - eye) + whole * eye;
    const to: Flat = [mix(0, EYE.to[0] * Math.sign(at[0])), mix(1, EYE.to[1])];
    const chin = smooth(-Math.sin(angle));
    const out = far < 0.4 ? 0.7 + 0.3 * smooth(far / 0.4) : smooth((1 - far) / 0.6);
    const [was, is] = [onHim(at), onHim(to)];
    return [
      is[0] - was[0],
      is[1] - was[1] - CHIN.down * chin * Math.sin(Math.PI * Math.min(1, far * 1.5)),
      is[2] - was[2] + (CHIN.out * chin + CHIN.cheeks * Math.abs(Math.cos(angle))) * out,
    ];
  };
  return {
    wholeEyes,
    move(corner, lip) {
      corner.fill(0, 20);
      const [x, y, z] = placeOf(corner);
      if (z <= 0) return;
      let at = flat([x, y, z]);
      let known: { angle: number; far: number } | undefined;
      if (lip !== undefined) known = { angle: lip, far: 0 };
      const by = moved(at, known);
      if (by.every((v) => v === 0)) return;
      corner.set(by, 20);
      // How it is turned: two steps along his skin, and where they go.
      if (lip !== undefined) {
        const { shut, rim } = fan(lip);
        at = [shut[0] + 0.05 * (rim[0] - shut[0]), shut[1] + 0.05 * (rim[1] - shut[1])];
      }
      const step = 0.004;
      const [here, right, up] = [at, [at[0] + step, at[1]], [at[0], at[1] + step]].map((one) => {
        const [was, by_] = [onHim(one as unknown as Flat), moved(one as unknown as Flat)];
        return { was, is: [was[0] + by_[0], was[1] + by_[1], was[2] + by_[2]] as Place };
      }) as [{ was: Place; is: Place }, { was: Place; is: Place }, { was: Place; is: Place }];
      const before = unit(cross(sub(right.was, here.was), sub(up.was, here.was)));
      const after = unit(cross(sub(right.is, here.is), sub(up.is, here.is)));
      const turned = unit([corner[3]! + after[0] - before[0], corner[4]! + after[1] - before[1], corner[5]! + after[2] - before[2]]);
      corner.set([turned[0] - corner[3]!, turned[1] - corner[4]!, turned[2] - corner[5]!], 23);
    },
  };
}

const named = (corner: Corner): string => [0, 1, 2].map((k) => corner[k]!.toFixed(5)).join();

/**
 * The long sides of the lower half of his face, and those about his eyes, cut in
 * two, on both sides of them, until none is longer than `most`: straight as they
 * are, they would cut across the round of it once it opens.
 */
function withShortSides(triangles: readonly Triangle[], opened: Opening, most: number): Triangle[] {
  const side = (a: Corner, b: Corner): string => [named(a), named(b)].sort().join('|');
  const sidesOf = ({ corners }: Triangle): [Corner, Corner][] => [0, 1, 2].map((k) => [corners[k]!, corners[(k + 1) % 3]!]);
  const others = new Set(triangles.filter(({ part }) => part < 5).flatMap((one) => sidesOf(one).map(([a, b]) => side(a, b))));
  const byEye = (corner: Corner): boolean => {
    const at = flat(placeOf(corner));
    return Math.hypot((Math.abs(at[0]) - EYE.at[0]) / EYE.reach[0], (at[1] - EYE.at[1]) / EYE.reach[1]) < 1 + EYE.round;
  };
  const long = new Set(
    triangles.filter(({ part }) => part === 4 || part === 5).flatMap((one) => sidesOf(one).filter(([a, b]) => Math.hypot(...sub(placeOf(a), placeOf(b))) > (opened.wholeEyes && (byEye(a) || byEye(b)) ? EYE.sides : one.part === 5 ? most : Infinity) && (one.part === 4 || others.has(side(a, b)))).map(([a, b]) => side(a, b))),
  );
  if (long.size === 0) return [...triangles];
  // Each triangle's longest first, or it would end up a splinter; and only where the one beside it agrees, or they would come apart.
  const lengthOf = ([a, b]: [Corner, Corner]): number => (long.has(side(a, b)) ? Math.hypot(...sub(placeOf(a), placeOf(b))) + [...side(a, b)].reduce((sum, c) => (sum * 31 + c.charCodeAt(0)) % 65521, 7) * 1e-12 : 0);
  const longestOf = (one: Triangle): number => {
    const lengths = sidesOf(one).map(lengthOf);
    return lengths.indexOf(Math.max(...lengths));
  };
  const kept = new Set(triangles.flatMap((one) => sidesOf(one).filter((_, k) => k !== longestOf(one)).map(([a, b]) => side(a, b))));
  const out = triangles.flatMap((one): Triangle[] => {
    const k = longestOf(one);
    const [first, second] = sidesOf(one)[k]!;
    if (!long.has(side(first, second)) || kept.has(side(first, second))) return [one];
    const [a, b, c] = [one.corners[k]!, one.corners[(k + 1) % 3]!, one.corners[(k + 2) % 3]!];
    // The same from either side.
    const [from, to] = named(a) < named(b) ? [a, b] : [b, a];
    const middle = from.map((v, i) => (v + to[i]!) / 2);
    middle.set(unit([middle[3]!, middle[4]!, middle[5]!]), 3);
    opened.move(middle);
    return [{ corners: [a, middle, c], part: one.part }, { corners: [middle, b, c], part: one.part }];
  });
  return withShortSides(out, opened, most);
}

/** The triangles between two rows of corners round his mouth: of all the ways there are, the one whose worst is best, shut, half open and open. */
function between(inner: readonly Corner[], outer: readonly Corner[]): [Corner, Corner, Corner][] {
  const laid = (row: readonly Corner[]): Flat[][] => row.map((one) => [0, 0.5, 1].map((t) => flat([0, 1, 2].map((k) => one[k]! + one[20 + k]! * t) as unknown as Place)));
  const [ins, outs] = [laid(inner), laid(outer)];
  const worth = (a: Flat[], b: Flat[], c: Flat[]): number =>
    Math.min(
      ...[0, 1, 2].map((t) => {
        const [p, q, r] = [a[t]!, b[t]!, c[t]!];
        const [e, f]: [Flat, Flat] = [[q[0] - p[0], q[1] - p[1]], [r[0] - p[0], r[1] - p[1]]];
        return cross2(e, f) / (Math.max(e[0] ** 2 + e[1] ** 2, f[0] ** 2 + f[1] ** 2, (e[0] - f[0]) ** 2 + (e[1] - f[1]) ** 2) + 1e-12);
      }),
    );
  const [n, m] = [inner.length, outer.length];
  let best = { worst: -Infinity, steps: [] as boolean[], from: 0 };
  for (let from = 0; from < m; from += 1) {
    // Every way round from `inner[0]` beside `outer[from]`: `worst[i][o]` once `i` and `o` are behind.
    const worst = Array.from({ length: n + 1 }, () => new Float64Array(m + 1).fill(-Infinity));
    const inward = Array.from({ length: n + 1 }, () => new Uint8Array(m + 1));
    worst[0]![0] = Infinity;
    for (let i = 0; i <= n; i += 1) {
      for (let o = 0; o <= m; o += 1) {
        const [a, b] = [i % n, (from + o) % m];
        const byIn = i > 0 ? Math.min(worst[i - 1]![o]!, worth(ins[i - 1]!, outs[b]!, ins[a]!)) : -Infinity;
        const byOut = o > 0 ? Math.min(worst[i]![o - 1]!, worth(ins[a]!, outs[(from + o - 1) % m]!, outs[b]!)) : -Infinity;
        if (i + o === 0) continue;
        worst[i]![o] = Math.max(byIn, byOut);
        inward[i]![o] = byIn >= byOut ? 1 : 0;
      }
    }
    if (worst[n]![m]! <= best.worst) continue;
    const steps: boolean[] = [];
    for (let [i, o] = [n, m]; i + o > 0; ) {
      const step = inward[i]![o] === 1;
      steps.unshift(step);
      if (step) i -= 1;
      else o -= 1;
    }
    best = { worst: worst[n]![m]!, steps, from };
  }
  let [i, o] = [0, best.from];
  return best.steps.map((step) => {
    const [a, b] = [inner[i % n]!, outer[o % m]!];
    return step ? [a, b, inner[(i += 1) % n]!] : [a, b, outer[(o += 1) % m]!];
  });
}

/** The mouth's half of his face laid out again round the slit, and what is behind it. `lips`: corners round the slit; `rings`: where the face's own rows of corners go, 0 the lips and 1 its edge, whose sides are no longer than `longest`. */
export function withMouth(given: readonly Triangle[], opened: Opening, lips: number, rings: readonly number[], longest: number): Triangle[] {
  const triangles = withShortSides(given, opened, longest);
  const half = triangles.filter(({ part }) => part === 5);
  const out: Triangle[] = triangles.filter(({ part }) => part !== 5);

  // Its edge, once round.
  const sides = new Map<string, [Corner, Corner]>();
  for (const { corners } of half) {
    for (const k of [0, 1, 2]) {
      const [a, b] = [corners[k]!, corners[(k + 1) % 3]!];
      if (!sides.delete(`${named(b)}|${named(a)}`)) sides.set(`${named(a)}|${named(b)}`, [a, b]);
    }
  }
  const nextTo = new Map([...sides.values()].map(([a, b]) => [named(a), b]));
  const edge: { corner: Corner; angle: number; far: number }[] = [];
  let corner = [...sides.values()][0]![0];
  do {
    edge.push({ corner, ...wayTo(flat(placeOf(corner))) });
    corner = nextTo.get(named(corner))!;
  } while (named(corner) !== named(edge[0]!.corner));
  if (edge.length !== sides.size) throw new Error(`his face: its lower half has ${sides.size} sides round it and only ${edge.length} join up`);
  edge.sort((a, b) => a.angle - b.angle);

  /** His face as it was at a flat place. */
  const sample = (at: Flat): Corner => {
    let best: Corner | null = null;
    let off = Infinity;
    for (const { corners } of half) {
      const [a, b, c] = corners.map((one) => flat(placeOf(one))) as [Flat, Flat, Flat];
      const area = cross2([b[0] - a[0], b[1] - a[1]], [c[0] - a[0], c[1] - a[1]]);
      const u = cross2([at[0] - a[0], at[1] - a[1]], [c[0] - a[0], c[1] - a[1]]) / area;
      const v = cross2([b[0] - a[0], b[1] - a[1]], [at[0] - a[0], at[1] - a[1]]) / area;
      const outside = Math.max(0, -u, -v, u + v - 1);
      if (outside >= off) continue;
      off = outside;
      best = corners[0].map((value, k) => value * (1 - u - v) + corners[1][k]! * u + corners[2][k]! * v);
    }
    best!.set(unit([best![3]!, best![4]!, best![5]!]), 3);
    return best!;
  };
  /** How far on the way to the rim his face's edge is, that way. */
  const edgeFar = (angle: number): number => {
    const { shut, rim } = fan(angle);
    const way: Flat = [rim[0] - shut[0], rim[1] - shut[1]];
    let far = Infinity;
    for (const [k, { corner: from }] of edge.entries()) {
      const to = edge[(k + 1) % edge.length]!.corner;
      const [here, next] = [flat(placeOf(from)), flat(placeOf(to))];
      const a: Flat = [here[0] - shut[0], here[1] - shut[1]];
      const along: Flat = [next[0] - here[0], next[1] - here[1]];
      const across = cross2(way, along);
      const t = cross2(way, a) / -across;
      const reach = cross2(a, along) / across;
      if (t >= -1e-6 && t <= 1 + 1e-6 && reach > 0) far = Math.min(far, reach);
    }
    return far;
  };
  const rows: { corner: Corner; angle: number }[][] = [0, ...rings].map((ring) =>
    Array.from({ length: lips }, (_, i) => {
      const angle = (i / lips) * 2 * Math.PI;
      const { shut, rim } = fan(angle);
      const far = ring * edgeFar(angle);
      const made = sample([shut[0] + (rim[0] - shut[0]) * far, shut[1] + (rim[1] - shut[1]) * far]);
      opened.move(made, ring === 0 ? angle : undefined);
      return { corner: made, angle };
    }),
  );
  rows.push(edge);
  for (let r = 0; r + 1 < rows.length; r += 1) {
    for (const corners of between(rows[r]!.map((one) => one.corner), rows[r + 1]!.map((one) => one.corner))) out.push({ corners, part: 5 });
  }

  // Behind the slit: in from the lips, to a back wall. `[in, as big as the lips, how much a tongue lifts it]`.
  const HOLLOW = lips > 16 ? ([[0.06, 0.94, 0], [0.12, 0.84, 0.05], [0.2, 0.7, 0.07]] as const) : ([[0.08, 0.92, 0.02], [0.2, 0.7, 0.07]] as const);
  const middleY = lipsAt(0).open[1];
  const lipsRow = rows[0]!.map(({ corner: lip, angle }) => ({ lip, angle, open: openPlace(lip) }));
  const hollow: Corner[][] = [lipsRow.map(({ lip }) => lip)];
  const deepest = Math.min(...lipsRow.map(({ open }) => open[2])) - HOLLOW.at(-1)![0];
  for (const [k, [deep, size, lift]] of HOLLOW.entries()) {
    const share = (k + 1) / HOLLOW.length;
    hollow.push(
      lipsRow.map(({ lip, angle, open }) => {
        const made = Float32Array.from(lip);
        made[2]! -= deep / 2;
        const tongue = smooth((-Math.sin(angle) - 0.45) / 0.55);
        const to: Place = [open[0] * size, middleY + (open[1] - middleY) * size + lift * tongue, open[2] * (1 - share) + deepest * share];
        made.set(sub(to, placeOf(made)), 20);
        return made;
      }),
    );
  }
  const back = hollow.at(-1)!;
  const middle = Float32Array.from(back[0]!, (_, k) => back.reduce((sum, one) => sum + one[k]!, 0) / back.length);
  const inside: Triangle[] = [];
  /** Facing into the hollow, as it is seen. */
  const face = (a: Corner, b: Corner, c: Corner, part: number): void => {
    const [p, q, r] = [a, b, c].map(openPlace) as [Place, Place, Place];
    const way = cross(sub(q, p), sub(r, p));
    if (Math.hypot(...way) < 1e-9) return;
    inside.push({ corners: dot(way, sub([0, middleY, 0.48], p)) > 0 ? [a, b, c] : [a, c, b], part });
  };
  for (let k = 0; k < hollow.length; k += 1) {
    for (let i = 0; i < lips; i += 1) {
      const j = (i + 1) % lips;
      const on = -Math.sin(((i + 0.5) / lips) * 2 * Math.PI) > 0.5 && k > 0 && k + 1 < hollow.length ? 7 : 6;
      const [a, b] = [hollow[k]![i]!, hollow[k]![j]!];
      if (k + 1 === hollow.length) face(a, b, middle, 6);
      else {
        face(a, b, hollow[k + 1]![i]!, on);
        face(b, hollow[k + 1]![j]!, hollow[k + 1]![i]!, on);
      }
    }
  }
  // Each its own corners, turned as it stands when open: shut, none of it is seen.
  const ways = new Map<string, Place>();
  const key = (one: Corner, part: number): string => `${part}|${openPlace(one).map((v) => v.toFixed(5)).join()}`;
  for (const { corners, part } of inside) {
    const [p, q, r] = corners.map(openPlace) as [Place, Place, Place];
    const way = cross(sub(q, p), sub(r, p));
    for (const one of corners) {
      const sum = ways.get(key(one, part)) ?? [0, 0, 0];
      ways.set(key(one, part), [sum[0] + way[0], sum[1] + way[1], sum[2] + way[2]]);
    }
  }
  for (const { corners, part } of inside) {
    out.push({
      part,
      corners: corners.map((one) => {
        const made = Float32Array.from(one);
        made.set(unit(ways.get(key(one, part))!), 3);
        for (const k of [11, 17, 23]) made.fill(0, k, k + 3);
        return made;
      }) as unknown as [Corner, Corner, Corner],
    });
  }
  return out;
}
