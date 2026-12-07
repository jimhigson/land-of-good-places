/**
 * **The canonical bridge: the one the model is authored on.**
 *
 * One railway bridge is modelled, once, in Blender (`art/blend/bridge_shell_build.py`),
 * and the game bends that one model onto every crossing (`bridgeDeform.ts`).
 * This is the bridge it is modelled as: straight, along world `+X` with the
 * rail crossing at `x = 0`, on a level plane at `y = 0` — and otherwise the
 * game's own bridge, built by the same {@link bridgeShape} every real crossing
 * is. `scripts/export-bridge-canonical.mts` writes it out for Blender; the
 * deformation asks it for the heights a vertex of the model was authored
 * against. Nothing here knows anything about a park.
 *
 * Coordinates: `x` is the spine's `along`, `z` its `across` (the frame's own
 * `(-dirZ, dirX)`, so the canonical bridge has the handedness every real frame
 * has and the bend never mirrors a triangle), `y` is height.
 */
import { SpineFrame } from './bridgeSpine';
import { FLAT_GROUND, bridgeShape, type BridgeShape } from './bridgeShape';
import { BRIDGE_RISE, FENCE_HALF_THICKNESS, FENCE_OFFSET } from './clearance';
import { BRIDGE_RAMP_GRADIENT, BRIDGE_WALL_THICKNESS, parapetReachFor } from './bridgeFootprint';

/**
 * Half the road's width on the canonical bridge. Every bridge in the sixteen
 * shipped parks has this road (census, 7 Dec 2026); a crossing of another
 * width is bent onto by scaling the road across and keeping the parapet's
 * thickness, so the model never has to be rebuilt for one.
 */
export const CANONICAL_ROAD_HALF = 1.725;
export const CANONICAL_HALF_ACROSS = CANONICAL_ROAD_HALF + BRIDGE_WALL_THICKNESS;
/** How far the canonical bridge reaches either side of the crown: the ideal ramp, the one every shipped bridge has. */
export const CANONICAL_LENGTH = parapetReachFor(BRIDGE_RISE / BRIDGE_RAMP_GRADIENT);

/**
 * **Where the tunnel's side walls stand, from the rail's centre line** (#813):
 * on the railway fence's own line, just outside its solid. The fence is
 * `FENCE_HALF_THICKNESS` thick each side of its line, so the wall stands
 * against it with {@link TUNNEL_WALL_GAP} to spare — no slot a child can come
 * down in between the fence and the masonry (she is 1.24 m across, and the
 * slot used to be 0.73–1.23 m). On a real crossing the wall follows the
 * fence's own line, wherever the rail takes it (`bridgeDeform.ts`).
 */
export const TUNNEL_WALL_GAP = 0.05;
export const TUNNEL_WALL_OFFSET = FENCE_OFFSET + FENCE_HALF_THICKNESS + TUNNEL_WALL_GAP;

/**
 * How far the coping's top stands above the parapet's own line where a
 * coping is laid: the coping band of the model, and the lift the parapet's
 * collider takes there.
 */
export const COPING_LIFT = 0.2;
/** The parapet has to stand at least this far over the road for a coping to sit on it. */
export const COPING_MIN_PARAPET = 0.28;

/** Spacing of the canonical bridge's rings along its ramps. */
const RING_STEP = 0.3;
/** Spacing, in arc length, of the rings through the tunnel. */
const ARCH_RING_STEP = 0.05;

export const CANONICAL_FRAME = new SpineFrame({ x: 0, z: 0, pathDirX: 1, pathDirZ: 0, spine: [] });

let shapeCache: BridgeShape | null = null;
/** The canonical bridge's shape. */
export function canonicalShape(): BridgeShape {
  shapeCache ??= bridgeShape(
    {
      frame: CANONICAL_FRAME,
      shift: 0,
      halfAcross: CANONICAL_HALF_ACROSS,
      roadHalf: CANONICAL_ROAD_HALF,
      lengthNeg: CANONICAL_LENGTH,
      lengthPos: CANONICAL_LENGTH,
    },
    FLAT_GROUND,
  );
  return shapeCache;
}

/** The arc length, from the crown, at which the canonical arch meets the tunnel wall. */
export function canonicalWallArc(): number {
  const { arch } = canonicalShape();
  let lo = 0;
  let hi = arch.arcHalf;
  for (let i = 0; i < 60; i += 1) {
    const mid = (lo + hi) / 2;
    if (arch.at(mid).along < TUNNEL_WALL_OFFSET) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}

const round6 = (v: number): number => Math.round(v * 1e6) / 1e6;

let alongsCache: readonly number[] | null = null;
/**
 * **The canonical bridge's rings**: the `along`s the model is swept through,
 * and the ones its parapet line is drawn straight between. Every
 * {@link RING_STEP} along the ramps, and every {@link ARCH_RING_STEP} of arc
 * across the tunnel, so the soffit follows the arch.
 */
export function canonicalAlongs(): readonly number[] {
  if (alongsCache) return alongsCache;
  const set = new Set<number>();
  const steps = Math.round((2 * CANONICAL_LENGTH) / RING_STEP);
  for (let i = 0; i <= steps; i += 1) set.add(round6(-CANONICAL_LENGTH + (2 * CANONICAL_LENGTH * i) / steps));
  const { arch } = canonicalShape();
  const wallArc = canonicalWallArc();
  const archSteps = Math.ceil(wallArc / ARCH_RING_STEP);
  for (let i = -archSteps; i <= archSteps; i += 1) set.add(round6(arch.at((wallArc * i) / archSteps).along));
  set.add(0);
  for (const a of [TUNNEL_WALL_OFFSET]) {
    set.add(round6(a));
    set.add(round6(-a));
  }
  const sorted = [...set].sort((p, q) => p - q);
  const out: number[] = [];
  for (const a of sorted) if (out.length === 0 || a - (out[out.length - 1] as number) > 1e-4) out.push(a);
  alongsCache = out;
  return out;
}

/** Index of the last ring at or before `along` (clamped to a stretch that exists). */
function stretchOf(alongs: readonly number[], along: number): number {
  let lo = 0;
  let hi = alongs.length - 2;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if ((alongs[mid] as number) <= along) lo = mid;
    else hi = mid - 1;
  }
  return lo;
}

interface ParapetLine {
  /** The parapet's top at each ring, `[across +, across −]`. */
  readonly top: readonly (readonly [number, number])[];
  /** Whether each stretch between two rings carries a coping, `[across +, across −]`. */
  readonly coped: readonly (readonly [boolean, boolean])[];
}

let lineCache: ParapetLine | null = null;
/** The canonical parapet's top at every ring, and where it is coped. */
export function canonicalParapetLine(): ParapetLine {
  if (lineCache) return lineCache;
  const shape = canonicalShape();
  const alongs = canonicalAlongs();
  const top = alongs.map((a) => [shape.parapetTop(a, 1), shape.parapetTop(a, -1)] as const);
  const standing = alongs.map((a, i) => {
    const surface = shape.surfaceY(a, 0, a);
    const t = top[i] as readonly [number, number];
    return [t[0] - surface, t[1] - surface] as const;
  });
  const coped = alongs.slice(0, -1).map((_, i) => {
    const s0 = standing[i] as readonly [number, number];
    const s1 = standing[i + 1] as readonly [number, number];
    return [Math.min(s0[0], s1[0]) >= COPING_MIN_PARAPET, Math.min(s0[1], s1[1]) >= COPING_MIN_PARAPET] as const;
  });
  lineCache = { top, coped };
  return lineCache;
}

/** The `along`s where the canonical parapet's coping on `side` starts or stops. */
export function canonicalCopingSteps(side: 1 | -1): readonly number[] {
  const alongs = canonicalAlongs();
  const { coped } = canonicalParapetLine();
  const k = side === 1 ? 0 : 1;
  const out: number[] = [];
  for (let i = 1; i < coped.length; i += 1) {
    if ((coped[i - 1] as readonly boolean[])[k] !== (coped[i] as readonly boolean[])[k]) out.push(alongs[i] as number);
  }
  return out;
}

/** Is the canonical parapet on `side` coped at `along`? */
export function canonicalCoped(along: number, side: 1 | -1): boolean {
  const alongs = canonicalAlongs();
  const i = stretchOf(alongs, along);
  return (canonicalParapetLine().coped[i] as readonly [boolean, boolean])[side === 1 ? 0 : 1];
}

/**
 * **The top of the canonical model's parapet on `side` at `along`** — the
 * parapet line drawn straight between rings, plus the coping where there is
 * one: exactly the surface the model's top was authored on.
 */
export function canonicalTopAt(along: number, side: 1 | -1): number {
  const alongs = canonicalAlongs();
  const { top } = canonicalParapetLine();
  const i = stretchOf(alongs, along);
  const a0 = alongs[i] as number;
  const a1 = alongs[i + 1] as number;
  const k = side === 1 ? 0 : 1;
  const t = Math.min(1, Math.max(0, (along - a0) / (a1 - a0)));
  const p0 = (top[i] as readonly [number, number])[k];
  const p1 = (top[i + 1] as readonly [number, number])[k];
  return p0 + (p1 - p0) * t + (canonicalCoped(along, side) ? COPING_LIFT : 0);
}
