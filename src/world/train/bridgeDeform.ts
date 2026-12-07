/**
 * **Bends the one bridge model onto a crossing.**
 *
 * Jim, 7 Dec 2026: *"so we need a deformable mesh, right? ie, can bend around
 * corners, have a slight twist, whatever?"* — and, on the stones it stretches,
 * *"stretching the stones is fine, they are just stones"*. The model is
 * authored once, on the canonical bridge (`bridgeCanonical.ts`: straight, on
 * level ground); this carries every point of it to the real crossing:
 *
 * - **in plan**, along the crossing's own spine (`SpineFrame.worldAt`), so it
 *   follows the path's curve; the ramps stretch to the crossing's own length,
 *   and through the tunnel each side wall is carried onto the railway fence's
 *   own line, wherever the rail takes it (#813);
 * - **in height**, between levels the real bridge owns — the foundation, the
 *   soffit, the road bed and the parapet's top ({@link BridgeShape}) — so a
 *   point of the model a fraction of the way from the soffit to the road bed is
 *   that fraction of the way between the real ones. Every level is the game's
 *   own function at the point's own plan position, so the hump, the planet's
 *   lean across the road and the rigid arch all come out exactly: the road bed
 *   is `heightAt − BRIDGE_ROAD_BED_DROP`, the soffit is the arch the train is
 *   cleared against.
 *
 * It is one function of the model's own position, continuous, and increasing
 * in height wherever the model's is (every band maps onto a band in the same
 * order), so **a closed model comes out closed and nothing folds**:
 * `check:bridge-shell` proves both on every bridge of every shipped park. The
 * colliders and the walk surface are cut from the same levels
 * (`bridges.ts`), so what she stands on is what is drawn.
 */
import { BufferAttribute, BufferGeometry, Vector3 } from 'three';
import type { BridgeShape } from './bridgeShape';
import { ARCH_SPAN_HALF, BRIDGE_FOUNDATION } from './bridgeShape';
import {
  CANONICAL_HALF_ACROSS,
  CANONICAL_LENGTH,
  CANONICAL_ROAD_HALF,
  COPING_LIFT,
  TUNNEL_WALL_OFFSET,
  canonicalAlongs,
  canonicalCoped,
  canonicalCopingSteps,
  canonicalShape,
  canonicalTopAt,
} from './bridgeCanonical';
import type { TrainRoute } from './route';

/**
 * Where a ramp begins to stretch: past the arch's own span, the core round
 * the tunnel is carried across unstretched (bar its walls), so the arch keeps
 * its shape.
 */
const RAMP_FROM = ARCH_SPAN_HALF;
/**
 * Over this stretch of the spine the height bands give way from the arch's
 * (foundation, soffit, road bed, top) to the ramp's (foundation, road bed,
 * top): the soffit's plane is rigid, the ramps bend with the planet, and the
 * further from the arch the more the two disagree.
 */
const BLEND_FROM = ARCH_SPAN_HALF + 0.2;
const BLEND_TO = ARCH_SPAN_HALF + 1.8;
/**
 * **Where the model must carry an edge loop straight across**: every `|along|`
 * at which the bend has a crease — the tunnel wall, and the start of the ramp
 * (where the along map changes scale and the arch's soffit stops). The
 * bend carries points, and a flat face spanning a crease is carried as the
 * chord between its corners, which can turn it over: on seed 5 a 5 cm chamfer
 * strip spanning the ramp's start came out 96° from the bend's own surface.
 * With a loop on every seam no face spans one, and every face is bent within
 * one smooth piece. `art/blend/bridge_shell_build.py` cuts the model on these
 * (they travel in the canonical skeleton); the invariants measure the result.
 */
export function bendSeams(): readonly number[] {
  return [TUNNEL_WALL_OFFSET, RAMP_FROM];
}

/**
 * **The line each tunnel wall stands on, in the bridge's own frame**: the
 * railway fence's line moved out by {@link TUNNEL_WALL_OFFSET} − its own
 * offset, as an `along` for every `across`.
 */
export interface TunnelWalls {
  /** The `along` of the wall face on `side` (+1: along +, −1: along −) at `across`; signed. */
  at(across: number, side: 1 | -1): number;
}

/**
 * The tunnel walls at a real crossing: the rail's own offset curves at
 * {@link TUNNEL_WALL_OFFSET}, sampled where they pass under the bridge and
 * read in its frame. The same offset `fence.ts` puts the fence on
 * (`railOffsetPoint`), so the wall is the fence's line, not a copy of it.
 */
export function tunnelWallsAt(
  route: TrainRoute,
  railDistance: number,
  shape: Pick<BridgeShape, 'frame' | 'shift' | 'halfAcross'>,
  offsetPoint: (route: TrainRoute, distance: number, offset: number) => { x: number; z: number },
): TunnelWalls {
  const reach = shape.halfAcross + 3;
  const lines: { across: number[]; along: number[] }[] = [];
  for (const offset of [TUNNEL_WALL_OFFSET, -TUNNEL_WALL_OFFSET]) {
    const pts: { across: number; along: number }[] = [];
    for (let d = -reach * 2; d <= reach * 2 + 1e-9; d += 0.05) {
      const p = offsetPoint(route, railDistance + d, offset);
      const q = shape.frame.project(p.x, p.z, shape.shift);
      if (Math.abs(q.across) <= reach) pts.push(q);
    }
    pts.sort((p, q) => p.across - q.across);
    lines.push({ across: pts.map((p) => p.across), along: pts.map((p) => p.along) });
  }
  // Which offset is on the bridge's `along +` side.
  const meanAlong = (line: { along: number[] }): number => line.along.reduce((s, v) => s + v, 0) / Math.max(1, line.along.length);
  const [first, second] = lines as [(typeof lines)[number], (typeof lines)[number]];
  const plus = meanAlong(first) >= meanAlong(second) ? first : second;
  const minus = plus === first ? second : first;
  for (const [line, name] of [
    [plus, 'along +'],
    [minus, 'along −'],
  ] as const) {
    if (line.across.length < 2 || (line.across[0] as number) > -shape.halfAcross || (line.across[line.across.length - 1] as number) < shape.halfAcross) {
      throw new Error(`bridgeDeform: the rail's ${name} wall line does not pass under the whole bridge (${line.across.length} samples) — is this a crossing at all?`);
    }
  }
  const read = (line: { across: number[]; along: number[] }, across: number): number => {
    const xs = line.across;
    let lo = 0;
    let hi = xs.length - 1;
    if (across <= (xs[0] as number)) return line.along[0] as number;
    if (across >= (xs[hi] as number)) return line.along[hi] as number;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if ((xs[mid] as number) <= across) lo = mid;
      else hi = mid;
    }
    const t = (across - (xs[lo] as number)) / ((xs[hi] as number) - (xs[lo] as number) || 1);
    return (line.along[lo] as number) + ((line.along[hi] as number) - (line.along[lo] as number)) * t;
  };
  return { at: (across, side) => read(side > 0 ? plus : minus, across) };
}

/** The canonical bridge's own walls: straight across, at {@link TUNNEL_WALL_OFFSET} either side. */
export const CANONICAL_WALLS: TunnelWalls = { at: (_across, side) => side * TUNNEL_WALL_OFFSET };

/** The height levels at one plan point, low to high. */
interface Levels {
  readonly foundation: number;
  readonly soffit: number;
  readonly bed: number;
  readonly top: number;
}

const smoothstep = (t: number): number => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));

/** Piecewise-linear through `from` → `to` (both non-decreasing), extending at slope 1 past either end. */
function throughKnots(h: number, from: readonly number[], to: readonly number[]): number {
  const n = from.length;
  if (h <= (from[0] as number)) return (to[0] as number) + (h - (from[0] as number));
  for (let i = 0; i + 1 < n; i += 1) {
    const f0 = from[i] as number;
    const f1 = from[i + 1] as number;
    if (h <= f1) {
      const t0 = to[i] as number;
      const t1 = to[i + 1] as number;
      if (f1 - f0 < 1e-9) return t1;
      return t0 + ((h - f0) / (f1 - f0)) * (t1 - t0);
    }
  }
  return (to[n - 1] as number) + (h - (from[n - 1] as number));
}

/** One crossing's bend: where every point of the canonical model goes. */
export interface BridgeBend {
  readonly shape: BridgeShape;
  readonly walls: TunnelWalls;
  /** The real `(along, across)` a canonical `(along, across)` is carried to. */
  planOf(along0: number, across0: number): { along: number; across: number };
  /** The canonical `along` that comes to `along` at `across` — {@link planOf}'s inverse. */
  canonicalAlongOf(along: number, across: number): number;
  /** Does the model carry a coping on `side` where it comes to `along` at `across`? */
  copedAt(along: number, across: number, side: 1 | -1): boolean;
  /** The canonical `along`s where the model's coping on `side` starts or stops. */
  copingSteps(side: 1 | -1): readonly number[];
  /**
   * The real parapet's drawn top on `side`, `along` the spine at `across`: the
   * game's parapet line, plus the coping where the model has one (`coped`,
   * when the caller already knows which side of a step it means).
   */
  topAt(along: number, across: number, side: 1 | -1, coped?: boolean): number;
  /** The masonry's outer faces in plan, as drawn: a point per canonical ring, each side. */
  outline(): { readonly plus: readonly { x: number; z: number }[]; readonly minus: readonly { x: number; z: number }[] };
  /** Carries one canonical point (`x` along, `y` height, `z` across) into the world. */
  point(x0: number, y0: number, z0: number, out: Vector3): Vector3;
}

/** Bends the canonical bridge onto `shape`, its tunnel walls on `walls`. */
export function bridgeBend(shape: BridgeShape, walls: TunnelWalls): BridgeBend {
  const canonical = canonicalShape();
  const { frame, shift, roadHalf, halfAcross, lengthNeg, lengthPos } = shape;
  const R0 = CANONICAL_ROAD_HALF;
  const H0 = CANONICAL_HALF_ACROSS;
  const wall0 = TUNNEL_WALL_OFFSET;

  const acrossOf = (c0: number): number => {
    const u = Math.abs(c0);
    const v = u <= R0 ? (u * roadHalf) / R0 : roadHalf + ((u - R0) * (halfAcross - roadHalf)) / (H0 - R0);
    return Math.sign(c0) * v;
  };
  const alongOf = (a0: number, c: number): number => {
    const side: 1 | -1 = a0 >= 0 ? 1 : -1;
    const u = Math.abs(a0);
    const wall = Math.abs(walls.at(c, side));
    let v: number;
    if (u <= wall0) v = (u * wall) / wall0;
    else if (u <= RAMP_FROM) v = wall + ((u - wall0) * (RAMP_FROM - wall)) / (RAMP_FROM - wall0);
    else {
      const length = side > 0 ? lengthPos : lengthNeg;
      v = RAMP_FROM + ((u - RAMP_FROM) * (length - RAMP_FROM)) / (CANONICAL_LENGTH - RAMP_FROM);
    }
    return side * v;
  };
  const canonicalAlongOf = (a: number, c: number): number => {
    const side: 1 | -1 = a >= 0 ? 1 : -1;
    const v = Math.abs(a);
    const wall = Math.abs(walls.at(c, side));
    let u: number;
    if (v <= wall) u = (v * wall0) / wall;
    else if (v <= RAMP_FROM) u = wall0 + ((v - wall) * (RAMP_FROM - wall0)) / (RAMP_FROM - wall);
    else {
      const length = side > 0 ? lengthPos : lengthNeg;
      u = RAMP_FROM + ((v - RAMP_FROM) * (CANONICAL_LENGTH - RAMP_FROM)) / (length - RAMP_FROM);
    }
    return side * u;
  };

  const copedAt = (a: number, c: number, side: 1 | -1): boolean => canonicalCoped(canonicalAlongOf(a, c), side);
  /** The real parapet top: the game's parapet line, with the coping the model has there. */
  const topAt = (a: number, c: number, side: 1 | -1, coped = copedAt(a, c, side)): number =>
    shape.parapetTop(a, side) + (coped ? COPING_LIFT : 0);

  const canonicalLevels = (a0: number, c0: number): Levels => {
    const side: 1 | -1 = c0 >= 0 ? 1 : -1;
    return {
      foundation: -BRIDGE_FOUNDATION,
      soffit: canonical.arch.soffitAt(Math.min(Math.abs(a0), ARCH_SPAN_HALF)),
      bed: canonical.roadBedY(a0, c0, a0),
      top: canonicalTopAt(a0, side),
    };
  };
  const realLevels = (a: number, c: number, a0: number, x: number, z: number): Levels => {
    const side: 1 | -1 = c >= 0 ? 1 : -1;
    return {
      foundation: shape.foundationY(x, z),
      soffit: shape.tangentY(x, z, shape.arch.soffitAt(Math.min(Math.abs(a), ARCH_SPAN_HALF))),
      bed: shape.roadBedY(x, z, a),
      top: shape.parapetTop(a, side) + (canonicalCoped(a0, side) ? COPING_LIFT : 0),
    };
  };
  const knots = (l: Levels, withSoffit: boolean): number[] => {
    const bed = Math.max(l.bed, l.foundation);
    const top = Math.max(l.top, bed);
    if (!withSoffit) return [l.foundation, bed, top];
    return [l.foundation, Math.min(Math.max(l.soffit, l.foundation), bed), bed, top];
  };

  return {
    shape,
    walls,
    planOf: (a0, c0) => {
      const across = acrossOf(c0);
      return { along: alongOf(a0, across), across };
    },
    canonicalAlongOf,
    copedAt,
    copingSteps: canonicalCopingSteps,
    topAt,
    outline: () => {
      const plusAcross = acrossOf(H0);
      const minusAcross = acrossOf(-H0);
      const at = (a0: number, across: number): { x: number; z: number } => frame.worldAt(alongOf(a0, across), across, shift);
      const alongs = canonicalAlongs();
      return { plus: alongs.map((a0) => at(a0, plusAcross)), minus: alongs.map((a0) => at(a0, minusAcross)) };
    },
    point: (x0, y0, z0, out) => {
      const c = acrossOf(z0);
      const a = alongOf(x0, c);
      const p = frame.worldAt(a, c, shift);
      const from = canonicalLevels(x0, z0);
      const to = realLevels(a, c, x0, p.x, p.z);
      const w = 1 - smoothstep((Math.abs(x0) - BLEND_FROM) / (BLEND_TO - BLEND_FROM));
      let y: number;
      if (w >= 1) y = throughKnots(y0, knots(from, true), knots(to, true));
      else if (w <= 0) y = throughKnots(y0, knots(from, false), knots(to, false));
      else y = w * throughKnots(y0, knots(from, true), knots(to, true)) + (1 - w) * throughKnots(y0, knots(from, false), knots(to, false));
      return out.set(p.x, y, p.z);
    },
  };
}

/**
 * **The canonical model, bent** — a new geometry in world coordinates, the
 * model's own untouched. Each distinct point of the model is carried once
 * (`glTF` splits a point into copies at a crease or a seam; the copies go
 * together, so a closed model stays closed), and the normals are worked out
 * afresh from the bent faces, smooth exactly where the model was: copies that
 * shared a normal in the model share one here.
 */
export function bendGeometry(model: BufferGeometry, bend: BridgeBend): BufferGeometry {
  const position = model.getAttribute('position');
  const normal = model.getAttribute('normal');
  const index = model.getIndex();
  if (!position || !normal || !index) throw new Error('bridgeDeform: the bridge model has no positions, normals or index.');
  const count = position.count;
  const out = new Float32Array(count * 3);
  const keyOf = (x: number, y: number, z: number): string => `${Math.round(x * 1e4)},${Math.round(y * 1e4)},${Math.round(z * 1e4)}`;
  const done = new Map<string, number>();
  const scratch = new Vector3();
  for (let i = 0; i < count; i += 1) {
    const x = position.getX(i);
    const y = position.getY(i);
    const z = position.getZ(i);
    const key = keyOf(x, y, z);
    const twin = done.get(key);
    if (twin !== undefined) {
      out[i * 3] = out[twin * 3] as number;
      out[i * 3 + 1] = out[twin * 3 + 1] as number;
      out[i * 3 + 2] = out[twin * 3 + 2] as number;
      continue;
    }
    bend.point(x, y, z, scratch);
    out[i * 3] = scratch.x;
    out[i * 3 + 1] = scratch.y;
    out[i * 3 + 2] = scratch.z;
    done.set(key, i);
  }

  // Smoothing groups: copies of one point with one normal in the model.
  const group = new Int32Array(count);
  const groups = new Map<string, number>();
  for (let i = 0; i < count; i += 1) {
    const key = `${keyOf(position.getX(i), position.getY(i), position.getZ(i))}|${Math.round(normal.getX(i) * 1e3)},${Math.round(normal.getY(i) * 1e3)},${Math.round(normal.getZ(i) * 1e3)}`;
    let g = groups.get(key);
    if (g === undefined) {
      g = groups.size;
      groups.set(key, g);
    }
    group[i] = g;
  }
  const sums = new Float64Array(groups.size * 3);
  const a = new Vector3();
  const b = new Vector3();
  const c = new Vector3();
  const idx = index.array;
  for (let t = 0; t < idx.length; t += 3) {
    const i0 = idx[t] as number;
    const i1 = idx[t + 1] as number;
    const i2 = idx[t + 2] as number;
    a.fromArray(out, i0 * 3);
    b.fromArray(out, i1 * 3).sub(a);
    c.fromArray(out, i2 * 3).sub(a);
    b.cross(c); // area-weighted face normal
    for (const i of [i0, i1, i2]) {
      const g = (group[i] as number) * 3;
      sums[g] = (sums[g] as number) + b.x;
      sums[g + 1] = (sums[g + 1] as number) + b.y;
      sums[g + 2] = (sums[g + 2] as number) + b.z;
    }
  }
  const normals = new Float32Array(count * 3);
  for (let i = 0; i < count; i += 1) {
    const g = (group[i] as number) * 3;
    a.set(sums[g] as number, sums[g + 1] as number, sums[g + 2] as number);
    if (a.lengthSq() < 1e-20) a.set(normal.getX(i), normal.getY(i), normal.getZ(i));
    a.normalize();
    normals[i * 3] = a.x;
    normals[i * 3 + 1] = a.y;
    normals[i * 3 + 2] = a.z;
  }

  const bent = new BufferGeometry();
  bent.setAttribute('position', new BufferAttribute(out, 3));
  bent.setAttribute('normal', new BufferAttribute(normals, 3));
  // Copies, not the model's own: a geometry's buffers are freed with it, and
  // the model's outlive every park.
  for (const name of ['uv', 'color']) {
    const attribute = model.getAttribute(name);
    if (attribute) bent.setAttribute(name, attribute.clone());
  }
  bent.setIndex(index.clone());
  bent.computeBoundingSphere();
  bent.computeBoundingBox();
  return bent;
}
