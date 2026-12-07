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
import { ARCH_SPAN_HALF, COPING_LIFT, COPING_MIN_PARAPET, FLAT_GROUND, bridgeShape, type BridgeShape } from './bridgeShape';
import { BRIDGE_RISE } from './clearance';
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

/** Spacing of the canonical bridge's rings along its ramps. */
const RING_STEP = 0.3;
/** Spacing, in arc length, of the rings through the tunnel, wall to wall. */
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
  const archSteps = Math.ceil(arch.arcHalf / ARCH_RING_STEP);
  for (let i = -archSteps; i <= archSteps; i += 1) set.add(round6(arch.at((arch.arcHalf * i) / archSteps).along));
  set.add(0);
  set.add(round6(ARCH_SPAN_HALF));
  set.add(round6(-ARCH_SPAN_HALF));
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

/**
 * **Is the canonical parapet on `side` coped at `along`?** On a ring (to
 * within `onRing`) between a coped stretch and a bare one, it is: the coping's
 * end face hangs from the coping's top corner there.
 */
export function canonicalCopedAt(along: number, side: 1 | -1, onRing = 1e-6): boolean {
  const alongs = canonicalAlongs();
  const { coped } = canonicalParapetLine();
  const k = side === 1 ? 0 : 1;
  const i = stretchOf(alongs, along);
  if ((coped[i] as readonly boolean[])[k]) return true;
  if (i > 0 && Math.abs(along - (alongs[i] as number)) < onRing && (coped[i - 1] as readonly boolean[])[k]) return true;
  const next = alongs[i + 1] as number;
  return i + 1 < coped.length && Math.abs(along - next) < onRing && (coped[i + 1] as readonly boolean[])[k] === true;
}

/**
 * **The top of the canonical model's parapet on `side` at `along`** — the
 * parapet line drawn straight between rings, plus the coping where there is
 * one: exactly the surface the model's top was authored on.
 */
export function canonicalTopAt(along: number, side: 1 | -1, coped = canonicalCopedAt(along, side)): number {
  const alongs = canonicalAlongs();
  const { top } = canonicalParapetLine();
  const i = stretchOf(alongs, along);
  const a0 = alongs[i] as number;
  const a1 = alongs[i + 1] as number;
  const k = side === 1 ? 0 : 1;
  const t = Math.min(1, Math.max(0, (along - a0) / (a1 - a0)));
  const p0 = (top[i] as readonly [number, number])[k];
  const p1 = (top[i + 1] as readonly [number, number])[k];
  return p0 + (p1 - p0) * t + (coped ? COPING_LIFT : 0);
}
