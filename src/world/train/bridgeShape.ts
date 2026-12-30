/**
 * **A railway bridge's shape, as functions** — the one owner of every height a
 * bridge is drawn to, stands her on, or clears the train by.
 *
 * Jim, 7 Dec 2026, on the bridge being baked per park: *"how can a bridge's
 * RENDERING be so tied into the park's DATA?"* — and then *"so we need a
 * deformable mesh, right? ie, can bend around corners, have a slight twist,
 * whatever?"*. So there is one bridge model, authored once in Blender, and the
 * game bends it onto each crossing (`bridgeDeform.ts`). Bending needs two of
 * these shapes: the **canonical** one the model was authored on (a straight
 * bridge on flat ground, {@link FLAT_GROUND}) and the **real** one at the
 * crossing (on the planet, {@link PLANET_GROUND}). Both are built by
 * {@link bridgeShape} from the same code, so the model and the bend cannot
 * disagree about what a road bed or a soffit is.
 *
 * Everything here is a height at a plan point; nothing here draws.
 */
import { Vector3 } from 'three';
import type { SpineFrame } from './bridgeSpine';
import { BRIDGE_DECK_DEPTH, BRIDGE_RISE, BRIDGE_ROAD_BED_DROP } from './clearance';
import { DECK_HALF_LENGTH, HUMP_BLEND } from './bridgeFootprint';
import { TRACK_CLEARANCE } from './route';
import { BUILDING_STEP_UP } from '../../core/constants';
import { smoothGroundHeight } from '../hills';
import { Geo, groundRadiusToward, scratchGeo, worldYAtAltitude } from '../geo';

// ---------------------------------------------------------------------------
// The ground a bridge stands on.
// ---------------------------------------------------------------------------

/**
 * The ground a bridge's shape is measured against: the planet for a real
 * crossing, a level plane for the canonical bridge the model is authored on.
 */
export interface BridgeGround {
  /** World `y` of the ground at a plan point. */
  groundY(x: number, z: number): number;
  /** World `y` of the point `alt` metres above the ground at a plan point, along the local up. */
  yAtAltitude(x: number, z: number, alt: number): number;
  /** How far a world point stands above the ground under it, along the local up. */
  altitudeOf(x: number, y: number, z: number): number;
  /** The ground point at `(x, z)`, and the local up there. */
  groundFrame(x: number, z: number, origin: Vector3, up: Vector3): void;
}

/** The park's own ground: the terrain on the planet, its creases rounded off for the masonry to bend over. */
export const PLANET_GROUND: BridgeGround = {
  groundY: smoothGroundHeight,
  yAtAltitude: (x, z, alt) => worldYAtAltitude(x, z, alt, smoothGroundHeight),
  altitudeOf: (x, y, z) => {
    const geo = scratchGeo().setFromWorld(x, y, z);
    return geo.radius() - groundRadiusToward(geo.up(_toward), smoothGroundHeight);
  },
  groundFrame: (x, z, origin, up) => {
    const geo = Geo.fromWorld(x, smoothGroundHeight(x, z), z);
    geo.up(up);
    geo.toWorld(origin);
  },
};
const _toward = new Vector3();

/** A level plane at `y = 0` — the ground the canonical bridge is authored on. */
export const FLAT_GROUND: BridgeGround = {
  groundY: () => 0,
  yAtAltitude: (_x, _z, alt) => alt,
  altitudeOf: (_x, y) => y,
  groundFrame: (x, z, origin, up) => {
    origin.set(x, 0, z);
    // flat-ok: the canonical bridge is authored on a level plane, and this is that plane's own up
    up.set(0, 1, 0);
  },
};

// ---------------------------------------------------------------------------
// Constants of the shape.
// ---------------------------------------------------------------------------

/**
 * Parapet height above the local road surface where the hump is at full
 * height. Child-scale but high enough that a walker on the crown cannot step
 * over it.
 */
export const PARAPET_HEIGHT = 0.72;
/**
 * The hump height at which the parapet reaches its full {@link PARAPET_HEIGHT}
 * — and the one over which a parapet is solid at all: below it the road's edge
 * is a kerb, and a wall there would sever the path junctions a ramp's foot
 * lands in (`bridges.ts`).
 */
export const PARAPET_MIN_HUMP = BUILDING_STEP_UP;
/**
 * The hump height below which there is no parapet at all: the ramp's foot,
 * where the road is near enough the ground to step off it anywhere.
 */
export const PARAPET_GONE_HUMP = 0.25;
/** How much higher the parapet stands at the crown than at its full-height
 * shoulder: a crowned wall, as a hump-backed bridge has. */
export const PARAPET_CROWN_LIFT = 0.45;

/** How high the parapet stands over the road, for a hump `humpHeight` over the ground. */
function parapetHeightFor(humpHeight: number): number {
  const t = (humpHeight - PARAPET_GONE_HUMP) / (PARAPET_MIN_HUMP - PARAPET_GONE_HUMP);
  const taper = t < 0 ? 0 : t > 1 ? 1 : t;
  const arc = clamp01(humpHeight / BRIDGE_RISE);
  return (PARAPET_HEIGHT + PARAPET_CROWN_LIFT * arc) * taper;
}

/** Half the span the train needs at full height, centred on the crossing. */
export const ARCH_CLEAR_HALF = TRACK_CLEARANCE + 0.5;
/** Half the arch's whole span: the springing stands this far from the crown, along the path. */
export const ARCH_SPAN_HALF = DECK_HALF_LENGTH;
/**
 * How far the arch's crown stands above its soffit at {@link ARCH_CLEAR_HALF}:
 * the dip a real arch has across the clear span, and the reason the crown is
 * solved this much higher (see {@link bridgeShape}).
 */
export const ARCH_CROWN_DIP = 0.18;

/** Extra headroom over the worst ground, on top of the train's own clearance. */
const HEIGHT_MARGIN = 0.05;
/** Spacing of the ground samples the crown is solved over. */
const GROUND_SAMPLE_STEP = 0.3;

/** How far below the ground the masonry's foundation goes, along the local up. */
export const BRIDGE_FOUNDATION = 0.6;

function clamp01(value: number): number {
  return value < 0 ? 0 : value > 1 ? 1 : value;
}

/**
 * Normalised drop of the hump profile: 0 at the crown (`q = 0`), 1 at the
 * foot (`q = 1`), zero slope at both ends, cosine-blended trapezoid slope
 * in between — see {@link HUMP_BLEND}. The ONE owner of the hump's shape.
 */
export function profileDrop(q: number): number {
  const u = clamp01(q);
  const b = HUMP_BLEND;
  const total = 1 - b; // integral of the slope shape over [0, 1]
  let w: number;
  if (u < b) {
    w = u / 2 - (b / (2 * Math.PI)) * Math.sin((Math.PI * u) / b);
  } else if (u <= 1 - b) {
    w = b / 2 + (u - b);
  } else {
    const v = u - (1 - b);
    w = b / 2 + (1 - 2 * b) + v / 2 + (b / (2 * Math.PI)) * Math.sin((Math.PI * v) / b);
  }
  return w / total;
}

// ---------------------------------------------------------------------------
// The arch.
// ---------------------------------------------------------------------------

/** The tunnel's shape at one bridge, in the frame's own (along, height) plane. */
export interface ArchCurve {
  /** Height of the soffit `alongAbs` metres from the crown. */
  soffitAt(alongAbs: number): number;
  /** Height of the springing, where the intrados turns vertical. */
  readonly springY: number;
  /** Arc length of the intrados from the crown to one springing. */
  readonly arcHalf: number;
  /** The intrados point at signed arc length `s`, and the outward (away from
   * the tunnel) unit normal there, as `(along, y, normalAlong, normalY)`. */
  at(s: number): { along: number; y: number; normalAlong: number; normalY: number };
}

/**
 * **A three-centred arch**: a flat circular crown across the clear span, and a
 * tighter haunch either side that turns vertical at the springing. Curved
 * everywhere, with no tangent break at the joins (Jim, 29 Aug 2026: *"a genuine
 * arch-shaped tunnel"*).
 *
 * `clearHalf` is the half-span that must clear the train at full height,
 * `spanHalf` the half-span of the whole opening, and `crownY` the soffit's own
 * height at the crown (already raised by {@link ARCH_CROWN_DIP} by the caller,
 * so that `crownY - ARCH_CROWN_DIP` is the height the train actually gets).
 */
export function archCurve(clearHalf: number, spanHalf: number, crownY: number): ArchCurve {
  const d = ARCH_CROWN_DIP;
  const r1 = (clearHalf * clearHalf + d * d) / (2 * d);
  const phi1 = Math.asin(clearHalf / r1);
  const r2 = (spanHalf - clearHalf) / (1 - Math.sin(phi1));
  const centre2Along = clearHalf - r2 * Math.sin(phi1);
  const springY = crownY - d - r2 * Math.cos(phi1);
  const arcCrown = r1 * phi1;
  const arcHalf = arcCrown + r2 * (Math.PI / 2 - phi1);

  return {
    springY,
    arcHalf,
    soffitAt: (alongAbs: number): number => {
      if (alongAbs <= 0) return crownY;
      if (alongAbs >= spanHalf) return springY;
      if (alongAbs <= clearHalf) {
        return crownY - (r1 - Math.sqrt(Math.max(0, r1 * r1 - alongAbs * alongAbs)));
      }
      const dx = alongAbs - centre2Along;
      return springY + Math.sqrt(Math.max(0, r2 * r2 - dx * dx));
    },
    at: (s: number) => {
      const sign = s >= 0 ? 1 : -1;
      const t = Math.abs(s);
      let theta: number;
      let along: number;
      let y: number;
      if (t <= arcCrown) {
        theta = t / r1;
        along = r1 * Math.sin(theta);
        y = crownY - r1 * (1 - Math.cos(theta));
      } else {
        theta = phi1 + (t - arcCrown) / r2;
        along = centre2Along + r2 * Math.sin(theta);
        y = springY + r2 * Math.cos(theta);
      }
      return {
        along: sign * along,
        y,
        normalAlong: sign * Math.sin(theta),
        normalY: Math.cos(theta),
      };
    },
  };
}

// ---------------------------------------------------------------------------
// One bridge's shape.
// ---------------------------------------------------------------------------

/** What a bridge's shape is built from: where it stands in plan, and how big it is. */
export interface BridgePlan {
  readonly frame: SpineFrame;
  readonly shift: number;
  /** Half the masonry's width, road and both parapets. */
  readonly halfAcross: number;
  /** Half the road's width, between the parapets' inner faces. */
  readonly roadHalf: number;
  /** How far the bridge reaches along its spine either side of the crown. */
  readonly lengthNeg: number;
  readonly lengthPos: number;
}

export interface BridgeShape extends BridgePlan {
  readonly ground: BridgeGround;
  /** The crown's height above the ground beneath it, along the local up. */
  readonly crownAlt: number;
  /** World `y` of the road at the crown. */
  readonly crownY: number;
  /** The crossing's own tangent plane, which the rigid arch is built in. */
  readonly crownOrigin: Vector3;
  readonly crownUp: Vector3;
  /** The arch, its heights rises above that plane. */
  readonly arch: ArchCurve;
  /** World `y` at a plan point, `rise` metres above the crossing's tangent plane. */
  tangentY(x: number, z: number, rise: number): number;
  /** World `y` of the road surface at a plan point, `along` metres along the spine. */
  surfaceY(x: number, z: number, along: number): number;
  /** The road surface at a plan point — {@link surfaceY} at its own projection. */
  heightAt(x: number, z: number): number;
  /** World `y` of the soffit over a plan point `along` from the crown — the springing beyond the arch. */
  soffitY(x: number, z: number, along: number): number;
  /** World `y` of the springing plane at a plan point. */
  springY(x: number, z: number): number;
  /** World `y` of the masonry's foundation at a plan point. */
  foundationY(x: number, z: number): number;
  /** World `y` of the road bed (the masonry under the paving) at a plan point. */
  roadBedY(x: number, z: number, along: number): number;
  /** World `y` of the parapet's top on `side` (+1: across +, −1: across −), `along` the spine. */
  parapetTop(along: number, side: 1 | -1): number;
  /** How far a built surface stands above the ground beneath it, along the local up. */
  humpAbove(x: number, z: number, y: number): number;
}

/**
 * **A bridge's shape at a plan, on a ground** — the crown solve, the hump, the
 * arch, the parapet and the foundation, as functions of a plan point.
 */
export function bridgeShape(plan: BridgePlan, ground: BridgeGround): BridgeShape {
  const { frame, shift, halfAcross, lengthNeg, lengthPos } = plan;

  // --- the crown height ----------------------------------------------------
  // The worst (highest) ground sampled across the crown's own footprint —
  // any real route may cross the rail anywhere within this corridor, so
  // every point of the crown span has to clear `BRIDGE_RISE` over the worst
  // of it, not just the crossing's own centre point.
  //
  // **Measured as a rise above the crossing's own tangent plane, not as a world
  // `y`.** The crown span is the one genuinely rigid part of a bridge — a flat
  // slab, because the train needs its full height across its whole width — and
  // it is also small enough to be allowed to be rigid: `ARCH_CLEAR_HALF` is
  // 1.80 m, where `geo/Chart.ts`'s own table puts the departure of a flat patch
  // from this planet at **7.4 mm**. In world `y` this loop measured the planet
  // rather than the ground: over a 3.6 m span at the park's reach the dome
  // alone falls 3.9 m.
  const crownCentre = frame.worldAt(0, 0, shift);
  const crownOrigin = new Vector3();
  const crownUp = new Vector3();
  ground.groundFrame(crownCentre.x, crownCentre.z, crownOrigin, crownUp);
  const sampled = new Vector3();
  /** How far the ground at a plan point stands above the crossing's own
   * tangent plane. The planet cancels; what is left is the terrain wave. */
  const localRise = (x: number, z: number): number =>
    sampled.set(x, ground.groundY(x, z), z).sub(crownOrigin).dot(crownUp);

  /**
   * **World `y` at a plan point, `rise` metres above the crossing's own tangent
   * plane** — the conversion for the one genuinely *rigid* part of a bridge:
   * the arch, flat in the local frame and tilted in world `y`. `rise /
   * crownUp.y`, because stepping up the world `y` axis by `δ` gains only
   * `δ · crownUp.y` of perpendicular distance from the plane.
   */
  const tangentY = (x: number, z: number, rise: number): number =>
    crownOrigin.y -
    ((x - crownOrigin.x) * crownUp.x + (z - crownOrigin.z) * crownUp.z) / crownUp.y +
    rise / crownUp.y;

  let worstGroundRise = -Infinity;
  let lowestCrownEdgeRise = Infinity;
  const alongStep = Math.min(GROUND_SAMPLE_STEP, ARCH_CLEAR_HALF);
  const acrossStep = Math.min(GROUND_SAMPLE_STEP, halfAcross);
  for (let along = -ARCH_CLEAR_HALF; along <= ARCH_CLEAR_HALF + 1e-6; along += alongStep) {
    for (let across = -halfAcross; across <= halfAcross + 1e-6; across += acrossStep) {
      const { x, z } = frame.worldAt(along, across, shift);
      const rise = localRise(x, z);
      worstGroundRise = Math.max(worstGroundRise, rise);
      if (ARCH_CLEAR_HALF - Math.abs(along) < alongStep) {
        lowestCrownEdgeRise = Math.min(lowestCrownEdgeRise, rise);
      }
    }
  }
  // `ARCH_CROWN_DIP` on top, because the soffit is an arch rather than a flat
  // plate: `BRIDGE_RISE` is the air the train needs, and an arch delivers that
  // at the *edge* of the clear span, where it has already dipped by that much
  // below its own crown. An altitude, not a world `y` (`worldYAtAltitude`).
  const crownAltBase = worstGroundRise + BRIDGE_RISE + HEIGHT_MARGIN + ARCH_CROWN_DIP;
  // The hump's surface has already begun to fall away by the edge of the flat
  // crown span, and the slab under it does not: the road there must still
  // stand `BRIDGE_DECK_DEPTH` over the soffit, so the binding point is the
  // crown's EDGE —
  //
  //   surface(edge) = crown − (crown − ground)·dip  ≥  soffit + BRIDGE_DECK_DEPTH
  //
  // solved for `crown`. Every term is a local rise.
  const shorterLength = Math.min(lengthPos, lengthNeg);
  const dipFraction = profileDrop(ARCH_CLEAR_HALF / Math.max(shorterLength, ARCH_CLEAR_HALF + 0.1));
  const needed = (crownAltBase - lowestCrownEdgeRise * dipFraction) / (1 - dipFraction);
  const crownAlt = Math.max(crownAltBase, needed);
  const crownY = ground.yAtAltitude(crownCentre.x, crownCentre.z, crownAlt);
  /** The soffit's crown, as a rise in the crossing's own tangent frame. */
  const soffitCrownRise = crownAlt - BRIDGE_DECK_DEPTH;

  /**
   * **The hump, stated in altitudes, so it bends with the planet.** Jim, 14
   * Sep 2026: *"down is variable along the length of the bridge, effectively it
   * needs to be bent to cover the curvature of the earth."* A lerp from the
   * rigid crown plane down to the ground by the hump profile, every term a
   * height above the ground: `q = 1` is the ground exactly, and `q = 0` the
   * rigid crown plane (`crownAlt − localRise` is that slab's height above
   * whatever ground is under it). In world `y` instead, the ground's own slope
   * leaked into the deck and built ramps at twice the grade they were planned
   * at.
   */
  const surfaceY = (x: number, z: number, along: number): number => {
    const length = along >= 0 ? lengthPos : lengthNeg;
    const q = length > 0 ? clamp01(Math.abs(along) / length) : 1;
    return ground.yAtAltitude(x, z, (crownAlt - localRise(x, z)) * (1 - profileDrop(q)));
  };
  const heightAt = (x: number, z: number): number => surfaceY(x, z, frame.project(x, z, shift).along);
  const humpAbove = (x: number, z: number, y: number): number => ground.altitudeOf(x, y, z);

  const arch = archCurve(ARCH_CLEAR_HALF, ARCH_SPAN_HALF, soffitCrownRise);

  return {
    ...plan,
    ground,
    crownAlt,
    crownY,
    crownOrigin,
    crownUp,
    arch,
    tangentY,
    surfaceY,
    heightAt,
    soffitY: (x, z, along) => tangentY(x, z, arch.soffitAt(Math.abs(along))),
    springY: (x, z) => tangentY(x, z, arch.springY),
    foundationY: (x, z) => ground.yAtAltitude(x, z, -BRIDGE_FOUNDATION),
    roadBedY: (x, z, along) => surfaceY(x, z, along) - BRIDGE_ROAD_BED_DROP,
    parapetTop: (along, side) => {
      const outer = frame.worldAt(along, halfAcross * side, shift);
      const surface = surfaceY(outer.x, outer.z, along);
      return surface + parapetHeightFor(humpAbove(outer.x, outer.z, surface));
    },
    humpAbove,
  };
}

// ---------------------------------------------------------------------------
// The parapet line, and the coping on it.
// ---------------------------------------------------------------------------

/** How far apart the rings a bridge's parapet line is drawn straight between are, at most. */
export const PARAPET_RING_STEP = 0.6;
/**
 * A stretch of parapet between two rings carries a coping where the wall
 * stands at least this far over the road at both of them.
 */
export const COPING_MIN_PARAPET = 0.28;
/** How far the coping's top stands over the parapet's line, where one is laid. */
export const COPING_LIFT = 0.2;

/**
 * **A bridge's parapet line**: the parapet's top on each side, drawn straight
 * between rings at most {@link PARAPET_RING_STEP} apart, and the stretches of
 * it that carry a coping. The parapet's colliders stand to it (`bridges.ts`),
 * and the bent model's parapet top is carried onto it (`bridgeDeform.ts`).
 */
export interface ParapetLine {
  readonly rings: readonly {
    readonly along: number;
    /** The parapet's top, world height, `[side +1, side −1]`. */
    readonly top: readonly [number, number];
    /** The road's surface on the spine at that ring. */
    readonly surface: number;
  }[];
  /** The stretch over `along`: the index of the ring that starts it. */
  stretchAt(along: number): number;
  /** Whether stretch `i` on `side` carries a coping. */
  coped(i: number, side: 1 | -1): boolean;
  /** The line's top on `side` at `along`, straight between the rings round it (no coping). */
  lineTop(along: number, side: 1 | -1): number;
}

const parapetLines = new WeakMap<BridgeShape, ParapetLine>();
/** `shape`'s parapet line. */
export function parapetLineOf(shape: BridgeShape): ParapetLine {
  const cached = parapetLines.get(shape);
  if (cached) return cached;
  const { frame, shift, lengthNeg, lengthPos } = shape;
  const span = lengthPos + lengthNeg;
  const steps = Math.max(1, Math.round(span / PARAPET_RING_STEP));
  const rings: { along: number; top: [number, number]; surface: number }[] = [];
  for (let i = 0; i <= steps; i += 1) {
    const along = -lengthNeg + (span * i) / steps;
    const centre = frame.worldAt(along, 0, shift);
    rings.push({
      along,
      top: [shape.parapetTop(along, 1), shape.parapetTop(along, -1)],
      surface: shape.surfaceY(centre.x, centre.z, along),
    });
  }
  const stretchAt = (along: number): number => {
    let lo = 0;
    let hi = rings.length - 2;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if ((rings[mid] as (typeof rings)[number]).along <= along) lo = mid;
      else hi = mid - 1;
    }
    return Math.max(0, lo);
  };
  const coped = (i: number, side: 1 | -1): boolean => {
    const k = side === 1 ? 0 : 1;
    const a = rings[i] as (typeof rings)[number];
    const b = (rings[i + 1] ?? a) as (typeof rings)[number];
    return Math.min(a.top[k] - a.surface, b.top[k] - b.surface) >= COPING_MIN_PARAPET;
  };
  const lineTop = (along: number, side: 1 | -1): number => {
    const k = side === 1 ? 0 : 1;
    const i = stretchAt(along);
    const a = rings[i] as (typeof rings)[number];
    const b = (rings[i + 1] ?? a) as (typeof rings)[number];
    const f = b.along - a.along > 1e-9 ? Math.min(1, Math.max(0, (along - a.along) / (b.along - a.along))) : 0;
    return a.top[k] + (b.top[k] - a.top[k]) * f;
  };
  const line: ParapetLine = { rings, stretchAt, coped, lineTop };
  parapetLines.set(shape, line);
  return line;
}
