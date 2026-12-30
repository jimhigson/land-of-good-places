import { BufferAttribute, BufferGeometry, Vector3, type Matrix4 } from 'three';
import { RAIL_GAUGE, RAIL_RADIUS, TIE_DROP, TIE_THICKNESS } from '../../coaster/cruiserDimensions';
import type { CoasterRoute } from '../../coaster/route';
import { drawnOnSphere, railFrameAt, type RailFrame } from '../../rail/sweptRail';

/** Half a tie, across the track and along it (`Coaster.buildTrack`). */
const TIE_HALF = { across: 0.75, along: 0.15 } as const;

/** Heights up a leaf's hinge from its foot, and the nearest to the hinge, metres. */
export interface AtHinge {
  low: number;
  high: number;
  near: number;
}

/**
 * **The track as a leaf meets it**: the drawn rails, and the ties under them that stick out to
 * either side, by the doorway at `trackAt`, wherever the route has them, as the leaf hung at
 * `hinge` (turning about `up`, both seen through `toRoot`), `reach` long and `thick` through,
 * comes round on the side `outwards` is. Null when it never does.
 */
export function trackAtHinge(route: CoasterRoute, trackAt: number, toRoot: Matrix4, hinge: Vector3, up: Vector3, outwards: Vector3, reach: number, thick: number): { readonly rails: AtHinge; readonly ties: AtHinge } | null {
  const drawn = drawnOnSphere(route);
  const frame: RailFrame = { position: new Vector3(), forward: new Vector3(), side: new Vector3(), up: new Vector3() };
  const rails: AtHinge = { low: Infinity, high: -Infinity, near: Infinity };
  const ties: AtHinge = { low: Infinity, high: -Infinity, near: Infinity };
  const meet = (what: AtHinge, across: number, rise: number, along: number, round: number): void => {
    const at = frame.position.clone().addScaledVector(frame.side, across).addScaledVector(frame.up, rise).addScaledVector(frame.forward, along).applyMatrix4(toRoot).sub(hinge);
    const height = at.dot(up);
    if (at.dot(outwards) < -thick - round) return;
    const away = at.addScaledVector(up, -height).length() - round;
    if (away > reach) return;
    what.low = Math.min(what.low, height - round);
    what.high = Math.max(what.high, height + round);
    what.near = Math.min(what.near, away);
  };
  for (let d = trackAt - reach * 2; d <= trackAt + reach * 2; d += 0.05) {
    railFrameAt(drawn, route.wrap(d), frame);
    for (const side of [-1, 1]) {
      meet(rails, (side * RAIL_GAUGE) / 2, 0, 0, RAIL_RADIUS);
      for (const edge of [-1, 1]) for (const along of [-1, 0, 1]) meet(ties, side * TIE_HALF.across, -TIE_DROP + (edge * TIE_THICKNESS) / 2, along * TIE_HALF.along, 0);
    }
  }
  return rails.near < Infinity && ties.near < Infinity ? { rails, ties } : null;
}

type Corner = readonly number[];

/**
 * `from` with a slot right through it, front to back: everything past `x` between the heights
 * `low` and `high` gone, and the cut closed. For something with its thickness to both sides of
 * z = 0, as a door is. A new shape, with no index.
 */
export function slotted(from: BufferGeometry, x: number, low: number, high: number): BufferGeometry {
  const plain = from.index ? from.toNonIndexed() : from;
  const read = ['position', 'normal', 'color'].map((name) => plain.getAttribute(name));
  const kept: Corner[] = [];
  const corner = (i: number): Corner => read.flatMap((attribute) => [attribute!.getX(i), attribute!.getY(i), attribute!.getZ(i)]);
  /** The part of `shape` over `at` on `axis` (`side` 1) or under it (-1), and the edge it is cut along. */
  const cut = (shape: readonly Corner[], axis: 0 | 1, at: number, side: 1 | -1): { rest: Corner[]; edge: Corner[] } => {
    const rest: Corner[] = [];
    const edge: Corner[] = [];
    shape.forEach((a, k) => {
      const b = shape[(k + 1) % shape.length]!;
      const here = (a[axis]! - at) * side;
      const there = (b[axis]! - at) * side;
      if (here >= 0) rest.push(a);
      if (here >= 0 === there >= 0) return;
      const mid = a.map((value, i) => value + ((b[i]! - value) * here) / (here - there));
      rest.push(mid);
      edge.push(mid);
    });
    return { rest, edge };
  };
  const keep = (shape: readonly Corner[]): void => {
    for (let k = 2; k < shape.length; k += 1) kept.push(shape[0]!, shape[k - 1]!, shape[k]!);
  };
  /** Closes the cut from its `edge` on the skin to the middle of its thickness, facing `way` along `axis`. */
  const close = (edge: readonly Corner[], axis: 0 | 1, way: 1 | -1): void => {
    const [a, b] = edge;
    if (!a || !b) return;
    const to = (c: Corner, z: number): Corner => [c[0]!, c[1]!, z, axis === 0 ? way : 0, axis === 1 ? way : 0, 0, ...c.slice(6)];
    const quad = [to(a, a[2]!), to(b, b[2]!), to(b, 0), to(a, 0)];
    const [p, q, r, s] = quad.map((c) => new Vector3(c[0], c[1], c[2])) as [Vector3, Vector3, Vector3, Vector3];
    const faces = new Vector3().subVectors(r, p).cross(new Vector3().subVectors(s, q));
    keep(faces.getComponent(axis) * way >= 0 ? quad : quad.reverse());
  };
  for (let i = 0; i < read[0]!.count; i += 3) {
    const whole = [corner(i), corner(i + 1), corner(i + 2)];
    const hinge = cut(whole, 0, x, -1);
    const past = cut(whole, 0, x, 1).rest;
    keep(hinge.rest);
    const over = cut(past, 1, high, 1);
    const under = cut(past, 1, low, -1);
    keep(over.rest);
    keep(under.rest);
    close(over.edge, 1, -1);
    close(under.edge, 1, 1);
    const [a, b] = hinge.edge;
    if (!a || !b) continue;
    // Of the cut across by the hinge, only what is between the two.
    const [bottom, top] = a[1]! < b[1]! ? [a, b] : [b, a];
    if (top[1]! <= low || bottom[1]! >= high || top[1] === bottom[1]) continue;
    const at = (y: number): Corner => bottom.map((value, k) => value + ((top[k]! - value) * (y - bottom[1]!)) / (top[1]! - bottom[1]!));
    close([at(Math.max(low, bottom[1]!)), at(Math.min(high, top[1]!))], 0, 1);
  }
  const shape = new BufferGeometry();
  ['position', 'normal', 'color'].forEach((name, n) => shape.setAttribute(name, new BufferAttribute(new Float32Array(kept.flatMap((c) => c.slice(n * 3, n * 3 + 3))), 3)));
  return shape;
}
