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
 *   follows the path's curve; the core round the tunnel is carried across
 *   unstretched, and the ramps stretch to the crossing's own length;
 * - **in height**, between levels the real bridge owns — the foundation, the
 *   soffit, the road bed and the parapet's top ({@link BridgeShape}) — so a
 *   point of the model a fraction of the way from the soffit to the road bed is
 *   that fraction of the way between the real ones. Every level is the game's
 *   own function at the point's own plan position, so the hump, the planet's
 *   lean across the road and the rigid arch all come out exactly: the road bed
 *   is `heightAt − BRIDGE_ROAD_BED_DROP`, the soffit is the arch the train is
 *   cleared against, and the parapet's top is the parapet line its colliders
 *   stand to (`parapetLineOf`).
 *
 * - **standing up along the planet's up** above the road: what stands on the
 *   deck — the parapets, their coping — is carried up from the road bed
 *   under it along `upAt` there, not along the world's y. Jim, 12 Sep 2026
 *   (`up.ts`): *"up everywhere means away from the centre of the sphere"*.
 *   She stands along that up, and a parapet stood along the world's y leaned
 *   15° over her on the downhill side out at the bridges: her body met it
 *   0.82 m across a deck she should use to 0.9 m (the procgen deck-edge
 *   probe, seeds 0-4, 6, 8, 9 and 12). The road bed stays where it was (the
 *   surface, 6 cm over it, moves 1.6 cm in plan and 2 mm down at 15°), and
 *   everything under it (the masonry, the arch the train is cleared against)
 *   is carried as before.
 *
 * It is one function of the model's own position, continuous within every
 * stretch of the parapet line, and increasing in height wherever the model's
 * is (every band maps onto a band in the same order), so **a closed model
 * comes out closed and nothing folds**: `check:bridge-shell` proves both on
 * every bridge of every shipped park.
 */
import { BufferAttribute, BufferGeometry, Vector3 } from 'three';
import type { BridgeShape } from './bridgeShape';
import { ARCH_SPAN_HALF, BRIDGE_FOUNDATION, COPING_LIFT, parapetLineOf } from './bridgeShape';
import { BRIDGE_ROAD_BED_DROP } from './clearance';
import { atOnce, type Slices } from '../../core/slices';
import { scratchGeo } from '../geo';
import { upAt } from '../terrain';
import {
  CANONICAL_HALF_ACROSS,
  CANONICAL_LENGTH,
  CANONICAL_ROAD_HALF,
  canonicalCopedAt,
  canonicalShape,
  canonicalTopAt,
} from './bridgeCanonical';

/**
 * Where a ramp begins to stretch: the tunnel wall. The core round the tunnel
 * is carried across unstretched, so the arch keeps its shape.
 */
const RAMP_FROM = ARCH_SPAN_HALF;
/**
 * **How far past the tunnel wall the soffit's level eases out.** Over the
 * opening the soffit is the real arch, rigid in the crossing's tangent plane;
 * past the wall there is no soffit, only solid masonry, which bends with the
 * planet like the ramp. Its knot eases from the one to the other over this
 * stretch, gently enough that no course of stones beside the tunnel is bent
 * more than its own chamfer can take.
 */
const SOFFIT_EASE_TO = ARCH_SPAN_HALF + 1.8;
/**
 * How near a ring of the parapet line a point of the model has to be to count
 * as on it: the model's positions are quantized (`KHR_mesh_quantization`, a
 * step of about half a millimetre over its length).
 */
const ON_RING = 2e-3;
/**
 * **How far under the road a ramp's toe runs the masonry's top**, at the very
 * foot. The road comes down to the ground with zero slope (`profileDrop`), and
 * where the parapet has gone the model's top is the road's own surface — so
 * left alone the last metre of each strip either side of the road lay *on*
 * the grass, parallel to it and a few millimetres off it: a maintained
 * stand-off (`check:coplanar`, 0.05–0.12 m² a bridge on eight parks). The toe
 * instead dives under the ground, crossing it at an angle rather than
 * running along it. A centimetre less than `BRIDGE_ROAD_BED_DROP`, so the
 * masonry's top never meets the road bed it stands beside.
 */
const TOE_SINK = BRIDGE_ROAD_BED_DROP - 0.01;
/**
 * The hump at which the toe's dive has faded out. Twice {@link TOE_SINK}: the
 * top then crosses the ground with the hump about a third of the way into
 * this window, where the ground is already falling away from the road. Every
 * face of the shell within a centimetre of the ground meets it at 3.7° or
 * more on all sixteen parks (measured 7 Dec 2026, seed 15), against
 * `check:coplanar`'s half a degree.
 */
const TOE_SINK_HUMP = 2 * TOE_SINK;

/**
 * **Where the model must carry extra edges for the bend**: an edge loop
 * straight across the whole model at every `|along|` at which the bend has a
 * crease — the tunnel wall, where the ramp begins to stretch.
 *
 * The bend carries points, and a flat face is carried as the chord between its
 * corners. One spanning a crease can be turned over: on seed 5 a 5 cm chamfer
 * strip spanning the ramp's start came out 96° from the bend's own surface.
 * `art/blend/bridge_shell_build.py` cuts the model on these (they travel in
 * the canonical skeleton); `check:bridge-shell` and the invariants measure
 * the result.
 */
export function bendSeams(): { readonly along: readonly number[] } {
  return { along: [RAMP_FROM] };
}

/** The height levels at one plan point, low to high. */
interface Levels {
  readonly foundation: number;
  readonly soffit: number;
  readonly bed: number;
  readonly top: number;
}

const _up = /* @__PURE__ */ new Vector3();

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
  /** The real `(along, across)` a canonical `(along, across)` is carried to. */
  planOf(along0: number, across0: number): { along: number; across: number };
  /**
   * **The parapet's drawn top on `side`, `along` the spine**: the parapet line
   * its colliders stand to (`parapetLineOf`), and the model's coping on it
   * where the model has one.
   */
  topAt(along: number, side: 1 | -1): number;
  /** Carries one canonical point (`x` along, `y` height, `z` across) into the world. */
  point(x0: number, y0: number, z0: number, out: Vector3): Vector3;
}

/** Bends the canonical bridge onto `shape`. */
export function bridgeBend(shape: BridgeShape): BridgeBend {
  const canonical = canonicalShape();
  const { frame, shift, roadHalf, halfAcross, lengthNeg, lengthPos } = shape;
  const R0 = CANONICAL_ROAD_HALF;
  const H0 = CANONICAL_HALF_ACROSS;
  const line = parapetLineOf(shape);

  const acrossOf = (c0: number): number => {
    const u = Math.abs(c0);
    const v = u <= R0 ? (u * roadHalf) / R0 : roadHalf + ((u - R0) * (halfAcross - roadHalf)) / (H0 - R0);
    return Math.sign(c0) * v;
  };
  const alongOf = (a0: number): number => {
    const u = Math.abs(a0);
    if (u <= RAMP_FROM) return a0;
    const length = a0 >= 0 ? lengthPos : lengthNeg;
    return Math.sign(a0) * (RAMP_FROM + ((u - RAMP_FROM) * (length - RAMP_FROM)) / (CANONICAL_LENGTH - RAMP_FROM));
  };

  /** The canonical `along` that comes to `along` — the inverse of {@link alongOf}. */
  const canonicalAlongOf = (along: number): number => {
    const v = Math.abs(along);
    if (v <= RAMP_FROM) return along;
    const length = along >= 0 ? lengthPos : lengthNeg;
    return Math.sign(along) * (RAMP_FROM + ((v - RAMP_FROM) * (CANONICAL_LENGTH - RAMP_FROM)) / (length - RAMP_FROM));
  };
  /**
   * The parapet's drawn top: the parapet line, and the model's own coping on
   * it where the model has one. The coping is laid where the canonical
   * parapet is a block tall, and the real parapet line is not the canonical
   * one, so the two need not agree on where a coping belongs — and the
   * parapet's collider steps where the real line says (`parapetLineOf`).
   */
  const topAt = (along: number, side: 1 | -1): number =>
    line.lineTop(along, side) + (canonicalCopedAt(canonicalAlongOf(along), side, ON_RING) ? COPING_LIFT : 0);
  /**
   * The real parapet top over `(along, across)` — and never below the road's
   * own surface at that point. Where the parapet has gone (a ramp's foot) the
   * line is the road's surface at the bridge's *outer* edge, and on a bridge
   * leaning across the road that is lower than the road at the parapet's
   * inner face: left alone, the model's last stub of parapet there was
   * squashed flat and turned over (11 of the 16 parks). Everywhere the
   * parapet stands, it is far above the road and this changes nothing.
   */
  const realTop = (a: number, side: 1 | -1, x: number, z: number): number => {
    const surface = shape.surfaceY(x, z, a);
    const top = Math.max(topAt(a, side), surface);
    // At a ramp's toe, under the ground rather than along it (`TOE_SINK`).
    const hump = shape.humpAbove(x, z, surface);
    return top - TOE_SINK * (1 - smoothstep(hump / TOE_SINK_HUMP));
  };

  // The soffit is a level only over the opening: there it is the real arch,
  // at the real along. Past the tunnel wall the masonry is solid, and the
  // model's knot keeps the springing's share of the stone under the road —
  // rather than following the arch's curve on down through the stone. The
  // real knot eases from the real springing to wherever the ramp's own
  // straight map from foundation to road bed carries the model's
  // (`SOFFIT_EASE_TO`), so from there on the map *is* the ramp's: no second
  // map to blend into, and no band squeezed against its neighbour.
  const canonicalLevels = (a0: number, c0: number): Levels => {
    const side: 1 | -1 = c0 >= 0 ? 1 : -1;
    const foundation = -BRIDGE_FOUNDATION;
    const bed = canonical.roadBedY(a0, c0, a0);
    let soffit: number;
    if (Math.abs(a0) <= RAMP_FROM) soffit = canonical.arch.soffitAt(Math.abs(a0));
    else {
      // Past the wall: the springing's own share of the masonry under the
      // road, kept. A knot at the springing's height would meet the road bed
      // where the ramp comes down past it and put a crease through every
      // course there.
      const wallSide = Math.sign(a0) * RAMP_FROM;
      const bedAtWall = canonical.roadBedY(wallSide, c0, wallSide);
      soffit = foundation + ((canonical.arch.soffitAt(RAMP_FROM) - foundation) * (bed - foundation)) / (bedAtWall - foundation);
    }
    // On a ring where the model's coping ends, its top is the coping's: the
    // coping's end face hangs from that corner.
    return { foundation, soffit, bed, top: canonicalTopAt(a0, side, canonicalCopedAt(a0, side, ON_RING)) };
  };
  /**
   * The foundation along one outer edge of the bridge: straight from the end
   * of a ramp to the tunnel wall, across the opening, and out to the other
   * end, and nowhere nearer the ground than `BRIDGE_FOUNDATION`. The model's
   * lowest edge has no corners between those four places, and the course over
   * it has many: following a hill, the ground under a ramp bowed further than
   * that course is deep and turned its faces over (seed 5, 29 December 2026).
   */
  const footing = (across: number): ((along: number) => number) => {
    const deep = (along: number): number => {
      const at = frame.worldAt(along, across, shift);
      return shape.foundationY(at.x, at.z);
    };
    const alongs = [-lengthNeg, -RAMP_FROM, RAMP_FROM, lengthPos];
    const ys = alongs.map(deep);
    for (let k = 0; k < 3; k += 1) {
      const [from, to] = [alongs[k] as number, alongs[k + 1] as number];
      let lower = 0;
      for (let t = 0.05; t < 1; t += 0.05) lower = Math.max(lower, (ys[k] as number) * (1 - t) + (ys[k + 1] as number) * t - deep(from + (to - from) * t));
      ys[k] = (ys[k] as number) - lower;
      ys[k + 1] = (ys[k + 1] as number) - lower;
    }
    return (along) => {
      const k = along < -RAMP_FROM ? 0 : along < RAMP_FROM ? 1 : 2;
      const [from, to] = [alongs[k] as number, alongs[k + 1] as number];
      return (ys[k] as number) + ((ys[k + 1] as number) - (ys[k] as number)) * ((along - from) / (to - from));
    };
  };
  const footingPlus = footing(halfAcross);
  const footingMinus = footing(-halfAcross);
  /**
   * The foundation under `(along, across)`: the {@link footing}'s at the
   * bridge's two outer edges, and straight between them. Every course of the
   * model below the road takes a share of it, and the ground beside the rail
   * is not straight across the bridge; followed point by point, its curve bent
   * the tunnel wall's long footing courses over. It is buried well under the
   * ground, so nothing that is seen moves.
   */
  const foundationAt = (a: number, c: number): number => {
    const t = (c + halfAcross) / (2 * halfAcross);
    return footingMinus(a) + (footingPlus(a) - footingMinus(a)) * t;
  };
  const realLevels = (a: number, c: number, a0: number, x: number, z: number, from: Levels): Levels => {
    const side: 1 | -1 = c >= 0 ? 1 : -1;
    const foundation = foundationAt(a, c);
    const bed = shape.roadBedY(x, z, a);
    const archAt = (along: number): number => shape.tangentY(x, z, shape.arch.soffitAt(Math.min(along, ARCH_SPAN_HALF)));
    let soffit: number;
    if (Math.abs(a0) <= RAMP_FROM) soffit = archAt(Math.abs(a));
    else {
      const springing = archAt(ARCH_SPAN_HALF);
      const bed0 = Math.max(from.bed, from.foundation);
      const knot0 = Math.min(Math.max(from.soffit, from.foundation), bed0);
      const asRamp =
        bed0 - from.foundation > 1e-9
          ? foundation + ((knot0 - from.foundation) * (Math.max(bed, foundation) - foundation)) / (bed0 - from.foundation)
          : foundation;
      const t = smoothstep((Math.abs(a0) - RAMP_FROM) / (SOFFIT_EASE_TO - RAMP_FROM));
      soffit = springing + (asRamp - springing) * t;
    }
    return { foundation, soffit, bed, top: realTop(a, side, x, z) };
  };
  const knots = (l: Levels): number[] => {
    const bed = Math.max(l.bed, l.foundation);
    const top = Math.max(l.top, bed);
    return [l.foundation, Math.min(Math.max(l.soffit, l.foundation), bed), bed, top];
  };

  return {
    shape,
    planOf: (a0, c0) => ({ along: alongOf(a0), across: acrossOf(c0) }),
    topAt,
    point: (x0, y0, z0, out) => {
      const c = acrossOf(z0);
      const a = alongOf(x0);
      const p = frame.worldAt(a, c, shift);
      const from = canonicalLevels(x0, z0);
      const to = realLevels(a, c, x0, p.x, p.z, from);
      const real = knots(to);
      const y = throughKnots(y0, knots(from), real);
      // Above the road bed, up along the planet's up from the bed under it.
      // From the bed knot, not the road's surface 6 cm over it: the model has
      // an edge loop on the knot, and a crease in the bend anywhere else cuts
      // across faces — a 4 mm sliver of the outer wall at the ramp's toe,
      // spanning the surface, came out turned over on every bridge.
      const bed = real[2] as number;
      const above = y - bed;
      if (above <= 0) return out.set(p.x, y, p.z);
      const up = upAt(p.x, bed, p.z, _up);
      return out.set(p.x + up.x * above, bed + up.y * above, p.z + up.z * above);
    },
  };
}

/**
 * **The canonical model, bent** — a new geometry in world coordinates, the
 * model's own untouched. Each distinct point of the model is carried once
 * (`glTF` splits a point into copies at a crease or a seam; the copies go
 * together, so a closed model stays closed), and the normals are worked out
 * afresh from the bent faces, smooth exactly where the model was: copies of a
 * point in one smoothing fan of the model (its `fan` attribute,
 * `bridgeShellModel`) share one here.
 */
export function bendGeometry(model: BufferGeometry, bend: BridgeBend): BufferGeometry {
  return atOnce(bendInSlices(model, bend));
}

/** Corners bent, or faces measured, between two looks at the clock. */
const AT_A_TIME = 256;

/** Which corners of a model go together, whatever it is bent onto. */
interface Together {
  /** The first corner at the same place as this one: itself, if it is the first. */
  readonly twin: Uint32Array;
  /** Its smoothing group: copies of one point in one fan of the model. */
  readonly group: Uint32Array;
  readonly groups: number;
}

const togetherOf = new WeakMap<BufferGeometry, Together>();

function* together(model: BufferGeometry): Slices<Together> {
  const known = togetherOf.get(model);
  if (known) return known;
  const position = model.getAttribute('position');
  const fan = model.getAttribute('fan');
  const count = position.count;
  const twin = new Uint32Array(count);
  const group = new Uint32Array(count);
  const places = new Map<string, number>();
  const groups = new Map<number, number>();
  for (let i = 0; i < count; i += 1) {
    if (i % AT_A_TIME === AT_A_TIME - 1) yield;
    const key = `${Math.round(position.getX(i) * 1e4)},${Math.round(position.getY(i) * 1e4)},${Math.round(position.getZ(i) * 1e4)}`;
    let first = places.get(key);
    if (first === undefined) places.set(key, (first = i));
    twin[i] = first;
    const inFan = first * 256 + fan.getX(i);
    let g = groups.get(inFan);
    if (g === undefined) groups.set(inFan, (g = groups.size));
    group[i] = g;
  }
  const found = { twin, group, groups: groups.size };
  togetherOf.set(model, found);
  return found;
}

/** {@link bendGeometry}, a bit at a time. */
export function* bendInSlices(model: BufferGeometry, bend: BridgeBend): Slices<BufferGeometry> {
  const position = model.getAttribute('position');
  const index = model.getIndex();
  if (!position || !model.getAttribute('fan') || !index) throw new Error('bridgeDeform: the bridge model has no positions, smoothing fans or index.');
  const { twin, group, groups } = yield* together(model);
  const count = position.count;
  const out = new Float32Array(count * 3);
  const scratch = new Vector3();
  for (let i = 0; i < count; i += 1) {
    if (i % AT_A_TIME === AT_A_TIME - 1) yield;
    const first = twin[i] as number;
    if (first !== i) out.copyWithin(i * 3, first * 3, first * 3 + 3);
    else bend.point(position.getX(i), position.getY(i), position.getZ(i), scratch).toArray(out, i * 3);
  }

  const sums = new Float64Array(groups * 3);
  const a = new Vector3();
  const b = new Vector3();
  const c = new Vector3();
  const idx = index.array;
  for (let t = 0; t < idx.length; t += 3) {
    if (t % (AT_A_TIME * 3) === 0) yield;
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
    if (i % AT_A_TIME === AT_A_TIME - 1) yield;
    const g = (group[i] as number) * 3;
    a.set(sums[g] as number, sums[g + 1] as number, sums[g + 2] as number);
    // A fan with no area at all (never, in a closed model): the ground's up
    // there, not NaN.
    if (a.lengthSq() < 1e-20) scratchGeo().setFromWorld(out[i * 3] as number, out[i * 3 + 1] as number, out[i * 3 + 2] as number).up(a);
    a.normalize();
    normals[i * 3] = a.x;
    normals[i * 3 + 1] = a.y;
    normals[i * 3 + 2] = a.z;
  }

  yield;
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
  yield;
  bent.computeBoundingSphere();
  bent.computeBoundingBox();
  return bent;
}
